import 'dotenv/config';
import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import nodemailer from 'nodemailer';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AdminAutoTablePreview,
  AdminLivePreview,
  AdminTigerDragonPreview,
  AutoTableId,
  CardSuit,
  ControlMode,
  LiveCard,
  LiveServerMessage,
  PublicAutoTableState,
  PublicLiveSnapshot,
  PublicTigerDragonTableState,
  RoomVoiceMember,
  TdJoinResultMessage,
  TigerDragonTableId,
  TigerDragonWinner,
  VoiceAudioIncomingMessage,
  VoiceJoinResultMessage,
} from './src/types/live.ts';

const PORT = 3000;
const ROOT_ADMIN_EMAIL = 'adiibhatt777@gmail.com';
const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

interface FirebaseConfigFile {
  projectId: string;
  firestoreDatabaseId: string;
}

const firebaseConfig: FirebaseConfigFile = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
);

// --- Firebase ID Token Verification (RS256 via Google Public x509 Certs, Zero IAM needed) ---
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;
const adminUidCache = new Map<string, { isAdmin: boolean; expiresAt: number }>();

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase certs: ${resp.status}`);
  }
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 900;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseToken | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== firebaseConfig.projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;

    const certs = await getGoogleSecureTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    const valid = verifier.verify(certPem, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

function isVerifiedRootAdminToken(verified: VerifiedFirebaseToken | null): boolean {
  return Boolean(
    verified &&
      verified.emailVerified &&
      verified.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL
  );
}

async function checkIsAdminToken(token: string): Promise<boolean> {
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) return false;
  if (isVerifiedRootAdminToken(verified)) {
    return true;
  }
  const cached = adminUidCache.get(verified.uid);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.isAdmin;
  }
  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/admins/${encodeURIComponent(verified.uid)}`;
    const resp = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const isAdmin = resp.ok;
    adminUidCache.set(verified.uid, { isAdmin, expiresAt: Date.now() + 60_000 });
    return isAdmin;
  } catch {
    return false;
  }
}

// --- Card & Random Helpers ---
function randomSuit(): CardSuit {
  return SUITS[crypto.randomInt(0, 4)];
}

function drawCard(): LiveCard {
  return {
    rank: crypto.randomInt(1, 14),
    suit: randomSuit(),
  };
}

function cardsForWinner(desired: TigerDragonWinner): { tigerCard: LiveCard; dragonCard: LiveCard } {
  if (desired === 'tie') {
    const r = crypto.randomInt(1, 14);
    const s1 = randomSuit();
    const s2 = SUITS[(SUITS.indexOf(s1) + 1) % 4];
    return {
      tigerCard: { rank: r, suit: s1 },
      dragonCard: { rank: r, suit: s2 },
    };
  }
  if (desired === 'tiger') {
    const dRank = crypto.randomInt(1, 13); // 1..12
    const tRank = crypto.randomInt(dRank + 1, 14); // > dRank
    return {
      tigerCard: { rank: tRank, suit: randomSuit() },
      dragonCard: { rank: dRank, suit: randomSuit() },
    };
  }
  const tRank = crypto.randomInt(1, 13);
  const dRank = crypto.randomInt(tRank + 1, 14);
  return {
    tigerCard: { rank: tRank, suit: randomSuit() },
    dragonCard: { rank: dRank, suit: randomSuit() },
  };
}

function winnerFromCards(t: LiveCard, d: LiveCard): TigerDragonWinner {
  if (t.rank > d.rank) return 'tiger';
  if (d.rank > t.rank) return 'dragon';
  return 'tie';
}

function generateAutoAviatorCrash(houseEdgePercent = 3.5, maxCap = 50): number {
  const r = crypto.randomInt(1, 10000) / 10000;
  const edge = Math.max(0, Math.min(0.15, houseEdgePercent / 100));
  if (r < edge) return 1.01;
  const raw = (1 - edge) / (1 - r);
  return Math.min(maxCap, Math.max(1.05, Number(raw.toFixed(2))));
}

// --- Authoritative Live Casino Engine ---
const TD_TABLE_CONFIGS: Record<
  TigerDragonTableId,
  { label: string; minBet: number; maxBet: number; maxPlayers: number; offsetMs: number }
> = {
  table_1: {
    label: 'Table 1 · Standard (10–50K)',
    minBet: 10,
    maxBet: 50000,
    maxPlayers: 50,
    offsetMs: 0,
  },
  table_2: {
    label: 'Table 2 · VIP High (100–100K)',
    minBet: 100,
    maxBet: 100000,
    maxPlayers: 25,
    offsetMs: 8000,
  },
};

interface TdInternalTableState {
  roundNumber: number;
  roundStartedAt: number;
  mode: ControlMode;
  manualWinner: TigerDragonWinner | null;
  tigerCard: LiveCard;
  dragonCard: LiveCard;
  history: TigerDragonWinner[];
  recordedRound: number;
}

class LiveCasinoEngine {
  // 1. Dragon vs Tiger Two Group Tables (Each strict 20s synchronized round)
  // 0..13s betting | 5s early reveal to Admin | 13..16s bet locked | 16..20s reveal to ALL
  private tdTables = new Map<TigerDragonTableId, TdInternalTableState>();

  // 2. Aviator (4.5s fast betting -> rapid flying curve -> 2.5s crashed)
  private avRoundNumber = 1;
  private avPhase: 'betting' | 'flying' | 'crashed' = 'betting';
  private avPhaseStartedAt = Date.now();
  private avMode: ControlMode = 'auto';
  private avManualCrashAt: number | null = null;
  private avHouseEdgePercent = 3.5;
  private avMaxCap = 50;
  private avTargetCrashAt = generateAutoAviatorCrash(3.5, 50);
  private avCurrentMult = 1.0;
  private avHistory: number[] = [2.41, 1.32, 5.8, 1.08, 3.15, 1.94, 8.4, 1.45];

  // 3. Fast Synchronized Auto Tables (Andar Bahar, 7 Up Down, Roulette, Car, Zoo, Fruit Line, One of Three, RPS, Mines)
  private tableConfigs: Record<
    AutoTableId,
    { betDuration: number; revealDuration: number; defaultHistory: string[] }
  > = {
    andar_bahar: { betDuration: 10, revealDuration: 4, defaultHistory: ['andar', 'bahar', 'andar', 'andar'] },
    seven_up_down: { betDuration: 8, revealDuration: 3, defaultHistory: ['up', 'down', 'seven', 'up'] },
    roulette: { betDuration: 10, revealDuration: 3, defaultHistory: ['17', '32', '0', '8', '23'] },
    car_roulette: { betDuration: 8, revealDuration: 3, defaultHistory: ['bmw', 'audi', 'ferrari', 'vw'] },
    zoo_roulette: { betDuration: 8, revealDuration: 3, defaultHistory: ['panda', 'lion', 'monkey', 'eagle'] },
    fruit_line: { betDuration: 7, revealDuration: 3, defaultHistory: ['WIN', 'MISS', '777', 'WIN'] },
    one_of_three: { betDuration: 7, revealDuration: 3, defaultHistory: ['#1', '#3', '#2', '#1'] },
    rps: { betDuration: 7, revealDuration: 3, defaultHistory: ['rock', 'paper', 'scissors'] },
    mines: { betDuration: 8, revealDuration: 3, defaultHistory: ['1.84x', 'BOOM', '2.52x', '1.46x'] },
  };

  private tables = new Map<
    AutoTableId,
    {
      roundNumber: number;
      startedAt: number;
      mode: ControlMode;
      manualOverride: string | null;
      plannedResult: Record<string, unknown>;
      plannedLabel: string;
      history: string[];
      recordedRound: number;
    }
  >();

  constructor() {
    (['table_1', 'table_2'] as TigerDragonTableId[]).forEach((tableId) => {
      this.tdTables.set(tableId, {
        roundNumber: 1,
        roundStartedAt: Date.now() - TD_TABLE_CONFIGS[tableId].offsetMs,
        mode: 'auto',
        manualWinner: null,
        tigerCard: drawCard(),
        dragonCard: drawCard(),
        history: ['tiger', 'dragon', 'tiger', 'tie', 'dragon', 'tiger'],
        recordedRound: 0,
      });
    });

    (Object.keys(this.tableConfigs) as AutoTableId[]).forEach((id) => {
      const cfg = this.tableConfigs[id];
      const planned = this.generateTableOutcome(id, null);
      this.tables.set(id, {
        roundNumber: 1,
        startedAt: Date.now(),
        mode: 'auto',
        manualOverride: null,
        plannedResult: planned.result,
        plannedLabel: planned.label,
        history: [...cfg.defaultHistory],
        recordedRound: 0,
      });
    });
  }

  private initTigerDragonRound(tableId: TigerDragonTableId) {
    const st = this.tdTables.get(tableId)!;
    st.roundStartedAt = Date.now();
    st.manualWinner = st.mode === 'manual' ? st.manualWinner : null;
    if (st.mode === 'manual' && st.manualWinner) {
      const pair = cardsForWinner(st.manualWinner);
      st.tigerCard = pair.tigerCard;
      st.dragonCard = pair.dragonCard;
    } else {
      st.tigerCard = drawCard();
      st.dragonCard = drawCard();
    }
  }

  private generateTableOutcome(
    gameId: AutoTableId,
    override: string | null
  ): { result: Record<string, unknown>; label: string; historyTag: string } {
    switch (gameId) {
      case 'andar_bahar': {
        const joker = drawCard();
        const desiredWinner = override === 'andar' || override === 'bahar' ? override : null;
        const andarCards: LiveCard[] = [];
        const baharCards: LiveCard[] = [];
        let turn: 'andar' | 'bahar' = 'andar';
        let winner: 'andar' | 'bahar' = 'bahar';
        for (let i = 0; i < 18; i++) {
          let c = drawCard();
          if (desiredWinner) {
            // Avoid matching on the opposite side, force match on desired side by step 6..9
            if (turn !== desiredWinner && c.rank === joker.rank) {
              c = { ...c, rank: ((c.rank % 13) + 1) };
            } else if (turn === desiredWinner && i >= 4) {
              c = { rank: joker.rank, suit: randomSuit() };
            }
          }
          if (turn === 'andar') andarCards.push(c);
          else baharCards.push(c);
          if (c.rank === joker.rank) {
            winner = turn;
            break;
          }
          turn = turn === 'andar' ? 'bahar' : 'andar';
          if (i === 17) {
            const finalTurn = desiredWinner || 'bahar';
            const matchCard = { rank: joker.rank, suit: randomSuit() };
            if (finalTurn === 'andar') andarCards.push(matchCard);
            else baharCards.push(matchCard);
            winner = finalTurn;
          }
        }
        return {
          result: { jokerCard: joker, andarCards, baharCards, winner },
          label: winner.toUpperCase(),
          historyTag: winner,
        };
      }
      case 'seven_up_down': {
        let d1 = crypto.randomInt(1, 7);
        let d2 = crypto.randomInt(1, 7);
        if (override === 'down') {
          d1 = crypto.randomInt(1, 4);
          d2 = crypto.randomInt(1, Math.min(6, 6 - d1) + 1);
        } else if (override === 'seven') {
          d1 = crypto.randomInt(1, 7);
          d2 = 7 - d1;
        } else if (override === 'up') {
          d1 = crypto.randomInt(3, 7);
          d2 = crypto.randomInt(Math.max(1, 8 - d1), 7);
        }
        const sum = d1 + d2;
        const winner = sum < 7 ? 'down' : sum === 7 ? 'seven' : 'up';
        return {
          result: { dice: [d1, d2], sum, winner },
          label: `${winner.toUpperCase()} (${sum})`,
          historyTag: winner,
        };
      }
      case 'roulette': {
        const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
        let num = crypto.randomInt(0, 37);
        if (override === 'zero') num = 0;
        else if (override === 'red') {
          const reds = Array.from(RED);
          num = reds[crypto.randomInt(0, reds.length)];
        } else if (override === 'black') {
          const blacks = Array.from({ length: 36 }, (_, i) => i + 1).filter((n) => !RED.has(n));
          num = blacks[crypto.randomInt(0, blacks.length)];
        } else if (override && /^\d+$/.test(override)) {
          const parsed = Number(override);
          if (parsed >= 0 && parsed <= 36) num = parsed;
        }
        const color = num === 0 ? 'green' : RED.has(num) ? 'red' : 'black';
        return {
          result: { winningNumber: num, color },
          label: `${num} (${color.toUpperCase()})`,
          historyTag: String(num),
        };
      }
      case 'car_roulette': {
        const items = [
          { id: 'ferrari', mult: 15 },
          { id: 'lambo', mult: 10 },
          { id: 'bmw', mult: 5 },
          { id: 'benz', mult: 5 },
          { id: 'audi', mult: 3 },
          { id: 'vw', mult: 3 },
        ];
        const picked =
          (override && items.find((i) => i.id === override)) ||
          (() => {
            const w = items.map((i) => 1 / i.mult);
            let r = Math.random() * w.reduce((a, b) => a + b, 0);
            for (const it of items) {
              r -= 1 / it.mult;
              if (r <= 0) return it;
            }
            return items[items.length - 1];
          })();
        return {
          result: { winnerId: picked.id, mult: picked.mult },
          label: `${picked.id.toUpperCase()} (${picked.mult}x)`,
          historyTag: picked.id,
        };
      }
      case 'zoo_roulette': {
        const items = [
          { id: 'lion', mult: 12 },
          { id: 'eagle', mult: 8 },
          { id: 'panda', mult: 6 },
          { id: 'monkey', mult: 4 },
          { id: 'rabbit', mult: 3 },
          { id: 'turtle', mult: 3 },
        ];
        const picked =
          (override && items.find((i) => i.id === override)) ||
          (() => {
            const w = items.map((i) => 1 / i.mult);
            let r = Math.random() * w.reduce((a, b) => a + b, 0);
            for (const it of items) {
              r -= 1 / it.mult;
              if (r <= 0) return it;
            }
            return items[items.length - 1];
          })();
        return {
          result: { winnerId: picked.id, mult: picked.mult },
          label: `${picked.id.toUpperCase()} (${picked.mult}x)`,
          historyTag: picked.id,
        };
      }
      case 'fruit_line': {
        const SYMBOLS = ['7️⃣', '🍒', '🍋', '🍉', '🍇', '🔔'];
        let reels = [0, 1, 2].map(() => SYMBOLS[crypto.randomInt(0, SYMBOLS.length)]);
        if (override === '777') reels = ['7️⃣', '7️⃣', '7️⃣'];
        else if (override === 'triple') {
          const s = SYMBOLS[crypto.randomInt(1, SYMBOLS.length)];
          reels = [s, s, s];
        } else if (override === 'miss') {
          reels = ['🍒', '🍋', '🍉'];
        }
        return {
          result: { reels },
          label: reels.join(' '),
          historyTag: reels[0] === reels[1] && reels[1] === reels[2] ? '777' : 'SPIN',
        };
      }
      case 'one_of_three': {
        const cup =
          override === '0' || override === '1' || override === '2'
            ? Number(override)
            : crypto.randomInt(0, 3);
        return {
          result: { winningCup: cup },
          label: `Bell #${cup + 1}`,
          historyTag: `#${cup + 1}`,
        };
      }
      case 'rps': {
        const picks = ['rock', 'paper', 'scissors'];
        const housePick =
          override && picks.includes(override) ? override : picks[crypto.randomInt(0, 3)];
        return {
          result: { housePick },
          label: housePick.toUpperCase(),
          historyTag: housePick,
        };
      }
      case 'mines': {
        const minesCount = 3;
        const mineIndices: number[] = [];
        while (mineIndices.length < minesCount) {
          const idx = crypto.randomInt(0, 25);
          if (!mineIndices.includes(idx)) mineIndices.push(idx);
        }
        const safePool: number[] = [];
        for (let i = 0; i < 25; i++) {
          if (!mineIndices.includes(i)) safePool.push(i);
        }
        // Shuffle safePool
        for (let i = safePool.length - 1; i > 0; i--) {
          const j = crypto.randomInt(0, i + 1);
          const tmp = safePool[i];
          safePool[i] = safePool[j];
          safePool[j] = tmp;
        }
        const isBoom =
          override === 'boom'
            ? true
            : override === 'safe3' || override === 'safe5'
              ? false
              : crypto.randomInt(0, 100) < 28;
        const safePickedCount =
          override === 'safe5'
            ? 5
            : override === 'safe3'
              ? 3
              : isBoom
                ? crypto.randomInt(1, 3)
                : crypto.randomInt(3, 6);
        const revealedSafe = safePool.slice(0, safePickedCount);
        const bustedIndex = isBoom ? mineIndices[0] : null;
        let prob = 1;
        for (let i = 0; i < safePickedCount; i++) {
          prob *= (25 - minesCount - i) / (25 - i);
        }
        const mult = isBoom ? 0 : Number(Math.max(1.12, 0.965 / prob).toFixed(2));
        return {
          result: {
            minesCount,
            mineIndices,
            revealedSafe,
            bustedIndex,
            mult,
          },
          label: isBoom ? 'BOOM' : `${safePickedCount} GEMS (${mult.toFixed(2)}x)`,
          historyTag: isBoom ? 'BOOM' : `${mult.toFixed(2)}x`,
        };
      }
    }
  }

  public tick() {
    const now = Date.now();

    // 1. Dragon vs Tiger 20s Loop (both Table 1 & Table 2)
    (['table_1', 'table_2'] as TigerDragonTableId[]).forEach((tableId) => {
      const st = this.tdTables.get(tableId)!;
      const tdElapsed = (now - st.roundStartedAt) / 1000;
      if (tdElapsed >= 16 && st.recordedRound !== st.roundNumber) {
        st.recordedRound = st.roundNumber;
        const w = winnerFromCards(st.tigerCard, st.dragonCard);
        st.history = [w, ...st.history.slice(0, 19)];
      }
      if (tdElapsed >= 20) {
        st.roundNumber += 1;
        if (st.mode === 'auto') {
          st.manualWinner = null;
        }
        this.initTigerDragonRound(tableId);
      }
    });

    // 2. Fast Aviator Loop (4.5s bet -> rapid climb -> 2.5s crash)
    const avElapsed = (now - this.avPhaseStartedAt) / 1000;
    if (this.avPhase === 'betting') {
      this.avCurrentMult = 1.0;
      if (avElapsed >= 4.5) {
        this.avPhase = 'flying';
        this.avPhaseStartedAt = now;
        if (this.avMode === 'manual' && this.avManualCrashAt && this.avManualCrashAt >= 1.01) {
          this.avTargetCrashAt = this.avManualCrashAt;
        } else {
          this.avTargetCrashAt = generateAutoAviatorCrash(this.avHouseEdgePercent, this.avMaxCap);
        }
      }
    } else if (this.avPhase === 'flying') {
      const nextMult = Number(Math.exp(0.145 * avElapsed).toFixed(2));
      if (nextMult >= this.avTargetCrashAt) {
        this.avCurrentMult = this.avTargetCrashAt;
        this.avPhase = 'crashed';
        this.avPhaseStartedAt = now;
        this.avHistory = [this.avTargetCrashAt, ...this.avHistory.slice(0, 14)];
      } else {
        this.avCurrentMult = nextMult;
      }
    } else if (this.avPhase === 'crashed') {
      if (avElapsed >= 2.5) {
        this.avRoundNumber += 1;
        this.avPhase = 'betting';
        this.avPhaseStartedAt = now;
        this.avCurrentMult = 1.0;
        if (this.avMode === 'manual' && this.avManualCrashAt && this.avManualCrashAt >= 1.01) {
          this.avTargetCrashAt = this.avManualCrashAt;
        } else {
          this.avTargetCrashAt = generateAutoAviatorCrash(this.avHouseEdgePercent, this.avMaxCap);
        }
      }
    }

    // 3. Other Synchronized Tables
    (Object.keys(this.tableConfigs) as AutoTableId[]).forEach((gameId) => {
      const cfg = this.tableConfigs[gameId];
      const state = this.tables.get(gameId)!;
      const totalDuration = cfg.betDuration + cfg.revealDuration;
      const elapsed = (now - state.startedAt) / 1000;

      if (elapsed >= cfg.betDuration && state.recordedRound !== state.roundNumber) {
        state.recordedRound = state.roundNumber;
        // Extract latest tag safely
        const tag =
          gameId === 'andar_bahar'
            ? String(state.plannedResult.winner || '')
            : gameId === 'seven_up_down'
              ? String(state.plannedResult.winner || '')
              : gameId === 'roulette'
                ? String(state.plannedResult.winningNumber ?? '')
                : gameId === 'car_roulette' || gameId === 'zoo_roulette'
                  ? String(state.plannedResult.winnerId || '')
                  : gameId === 'rps'
                    ? String(state.plannedResult.housePick || '')
                    : gameId === 'mines'
                      ? (state.plannedResult.bustedIndex !== null ? 'BOOM' : `${Number(state.plannedResult.mult || 0).toFixed(2)}x`)
                      : state.plannedLabel;
        state.history = [tag, ...state.history.slice(0, 14)];
      }

      if (elapsed >= totalDuration) {
        state.roundNumber += 1;
        state.startedAt = now;
        const override = state.mode === 'manual' ? state.manualOverride : null;
        const nextPlan = this.generateTableOutcome(gameId, override);
        state.plannedResult = nextPlan.result;
        state.plannedLabel = nextPlan.label;
      }
    });
  }

  public getPublicState(
    connectedPlayers: number,
    tdRoomMembers: Record<TigerDragonTableId, RoomVoiceMember[]> = { table_1: [], table_2: [] },
    globalVoiceMembers: RoomVoiceMember[] = []
  ): PublicLiveSnapshot {
    const now = Date.now();
    const tdTablesOut = {} as Record<TigerDragonTableId, PublicTigerDragonTableState>;

    (['table_1', 'table_2'] as TigerDragonTableId[]).forEach((tableId) => {
      const st = this.tdTables.get(tableId)!;
      const cfg = TD_TABLE_CONFIGS[tableId];
      const tdElapsed = Number(Math.min(20, (now - st.roundStartedAt) / 1000).toFixed(1));
      const tdPhase = tdElapsed < 13 ? 'betting' : tdElapsed < 16 ? 'bet_closed' : 'reveal';
      const revealCardsToAll = tdElapsed >= 16;
      const members = tdRoomMembers[tableId] || [];

      tdTablesOut[tableId] = {
        tableId,
        label: cfg.label,
        minBet: cfg.minBet,
        maxBet: cfg.maxBet,
        maxPlayers: cfg.maxPlayers,
        activePlayers: members.length,
        members,
        roundId: `${tableId}_td_${st.roundNumber}`,
        roundNumber: st.roundNumber,
        elapsed: tdElapsed,
        duration: 20,
        betCloseAt: 13,
        revealAt: 16,
        phase: tdPhase,
        mode: st.mode,
        tigerCard: revealCardsToAll ? st.tigerCard : null,
        dragonCard: revealCardsToAll ? st.dragonCard : null,
        winner: revealCardsToAll ? winnerFromCards(st.tigerCard, st.dragonCard) : null,
        history: st.history,
      };
    });

    const avElapsed = (now - this.avPhaseStartedAt) / 1000;
    const avCountdown =
      this.avPhase === 'betting'
        ? Math.max(0, Number((4.5 - avElapsed).toFixed(1)))
        : this.avPhase === 'crashed'
          ? Math.max(0, Number((2.5 - avElapsed).toFixed(1)))
          : 0;

    const tablesOut = {} as Record<AutoTableId, PublicAutoTableState>;
    (Object.keys(this.tableConfigs) as AutoTableId[]).forEach((gameId) => {
      const cfg = this.tableConfigs[gameId];
      const st = this.tables.get(gameId)!;
      const totalDuration = cfg.betDuration + cfg.revealDuration;
      const elapsed = Number(Math.min(totalDuration, (now - st.startedAt) / 1000).toFixed(1));
      const phase = elapsed < cfg.betDuration ? 'betting' : 'reveal';
      tablesOut[gameId] = {
        gameId,
        roundId: `${gameId}_${st.roundNumber}`,
        roundNumber: st.roundNumber,
        phase,
        elapsed,
        betDuration: cfg.betDuration,
        totalDuration,
        mode: st.mode,
        result: phase === 'reveal' ? st.plannedResult : null,
        history: st.history,
      };
    });

    return {
      serverTime: now,
      connectedPlayers,
      globalVoiceMembers,
      tigerDragon: tdTablesOut.table_1,
      tigerDragonTables: tdTablesOut,
      aviator: {
        roundId: `av_${this.avRoundNumber}`,
        roundNumber: this.avRoundNumber,
        phase: this.avPhase,
        countdown: avCountdown,
        multiplier: this.avCurrentMult,
        crashedAt: this.avPhase === 'crashed' ? this.avTargetCrashAt : null,
        mode: this.avMode,
        history: this.avHistory,
      },
      tables: tablesOut,
    };
  }

  public getAdminPreview(): AdminLivePreview {
    const now = Date.now();
    const tdPreviews = {} as Record<TigerDragonTableId, AdminTigerDragonPreview>;

    (['table_1', 'table_2'] as TigerDragonTableId[]).forEach((tableId) => {
      const st = this.tdTables.get(tableId)!;
      const tdElapsed = Number(Math.min(20, (now - st.roundStartedAt) / 1000).toFixed(1));
      const earlyReady = tdElapsed >= 5;
      tdPreviews[tableId] = {
        tableId,
        label: TD_TABLE_CONFIGS[tableId].label,
        roundId: `${tableId}_td_${st.roundNumber}`,
        elapsed: tdElapsed,
        earlyRevealReady: earlyReady,
        mode: st.mode,
        manualWinner: st.manualWinner,
        tigerCard: earlyReady ? st.tigerCard : null,
        dragonCard: earlyReady ? st.dragonCard : null,
        winner: earlyReady ? winnerFromCards(st.tigerCard, st.dragonCard) : null,
      };
    });

    const tablesPreview = {} as Record<AutoTableId, AdminAutoTablePreview>;
    (Object.keys(this.tableConfigs) as AutoTableId[]).forEach((gameId) => {
      const cfg = this.tableConfigs[gameId];
      const st = this.tables.get(gameId)!;
      const elapsed = Number(((now - st.startedAt) / 1000).toFixed(1));
      tablesPreview[gameId] = {
        gameId,
        roundId: `${gameId}_${st.roundNumber}`,
        phase: elapsed < cfg.betDuration ? 'betting' : 'reveal',
        elapsed,
        mode: st.mode,
        manualOverride: st.manualOverride,
        upcomingOutcomeLabel: st.plannedLabel,
      };
    });

    return {
      tigerDragon: tdPreviews.table_1,
      tigerDragonTables: tdPreviews,
      aviator: {
        roundId: `av_${this.avRoundNumber}`,
        phase: this.avPhase,
        mode: this.avMode,
        targetCrashAt: this.avTargetCrashAt,
        manualCrashAt: this.avManualCrashAt,
      },
      tables: tablesPreview,
    };
  }

  public applyAdminAction(body: {
    target: 'tiger_dragon' | 'aviator' | AutoTableId;
    tableId?: TigerDragonTableId;
    mode?: ControlMode;
    manualWinner?: TigerDragonWinner | null;
    manualCrashAt?: number | null;
    crashNow?: boolean;
    manualOverride?: string | null;
  }) {
    const now = Date.now();

    if (body.target === 'tiger_dragon') {
      const tableId: TigerDragonTableId = body.tableId === 'table_2' ? 'table_2' : 'table_1';
      const st = this.tdTables.get(tableId)!;
      if (body.mode === 'auto' || body.mode === 'manual') {
        st.mode = body.mode;
        if (body.mode === 'auto') {
          st.manualWinner = null;
        }
      }
      const tdElapsed = (now - st.roundStartedAt) / 1000;
      if (body.manualWinner !== undefined) {
        st.manualWinner = body.manualWinner;
        if (body.manualWinner) {
          st.mode = 'manual';
          // Only modify cards if not yet revealed to all (< 16s)
          if (tdElapsed < 16) {
            const pair = cardsForWinner(body.manualWinner);
            st.tigerCard = pair.tigerCard;
            st.dragonCard = pair.dragonCard;
          }
        }
      }
      return;
    }

    if (body.target === 'aviator') {
      if (body.mode === 'auto' || body.mode === 'manual') {
        this.avMode = body.mode;
        if (body.mode === 'auto') {
          this.avManualCrashAt = null;
        }
      }
      if (typeof body.manualCrashAt === 'number' && body.manualCrashAt >= 1.01 && body.manualCrashAt <= 100) {
        this.avMode = 'manual';
        this.avManualCrashAt = Number(body.manualCrashAt.toFixed(2));
        if (this.avPhase === 'betting' || this.avManualCrashAt > this.avCurrentMult) {
          this.avTargetCrashAt = this.avManualCrashAt;
        }
      } else if (body.manualCrashAt === null) {
        this.avManualCrashAt = null;
      }
      if (body.crashNow && this.avPhase === 'flying') {
        this.avTargetCrashAt = this.avCurrentMult;
        this.avPhase = 'crashed';
        this.avPhaseStartedAt = now;
        this.avHistory = [this.avCurrentMult, ...this.avHistory.slice(0, 14)];
      }
      return;
    }

    const st = this.tables.get(body.target);
    const cfg = this.tableConfigs[body.target];
    if (st && cfg) {
      if (body.mode === 'auto' || body.mode === 'manual') {
        st.mode = body.mode;
        if (body.mode === 'auto') {
          st.manualOverride = null;
        }
      }
      if (body.manualOverride !== undefined) {
        st.manualOverride = body.manualOverride;
        if (body.manualOverride) st.mode = 'manual';
        const elapsed = (now - st.startedAt) / 1000;
        if (elapsed < cfg.betDuration) {
          const nextPlan = this.generateTableOutcome(body.target, st.manualOverride);
          st.plannedResult = nextPlan.result;
          st.plannedLabel = nextPlan.label;
        }
      }
    }
  }

  public getProtectedConfig() {
    return {
      rootAdminEmail: ROOT_ADMIN_EMAIL,
      aviatorHouseEdgePercent: this.avHouseEdgePercent,
      aviatorMaxMultiplierCap: this.avMaxCap,
      tdRoundDurationSec: 20,
      tdAdminEarlyRevealSec: 5,
      tdBetCloseSec: 13,
      tdAllRevealSec: 16,
      chatDisabled: true,
      sourcemapExposed: false,
    };
  }

  public updateProtectedConfig(updates: { aviatorHouseEdgePercent?: number; aviatorMaxMultiplierCap?: number }) {
    if (typeof updates.aviatorHouseEdgePercent === 'number' && Number.isFinite(updates.aviatorHouseEdgePercent)) {
      this.avHouseEdgePercent = Math.max(0, Math.min(15, Number(updates.aviatorHouseEdgePercent.toFixed(2))));
    }
    if (typeof updates.aviatorMaxMultiplierCap === 'number' && Number.isFinite(updates.aviatorMaxMultiplierCap)) {
      this.avMaxCap = Math.max(2, Math.min(100, Number(updates.aviatorMaxMultiplierCap.toFixed(1))));
    }
    return this.getProtectedConfig();
  }
}

// --- Email 6-Digit OTP Verification Service ---
const OTP_HMAC_SECRET =
  process.env.OTP_HMAC_SECRET?.trim() ||
  process.env.SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_SENDS = 12;
const MAX_OTP_STORE = 5000;

interface EmailOtpRecord {
  codeHash: string;
  expiresAt: number;
  attemptsLeft: number;
  lastSentAt: number;
}

const emailOtpStore = new Map<string, EmailOtpRecord>();
const ipSendBuckets = new Map<string, number[]>();

function normalizeEmailAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

const PUBLIC_APP_URL = 'https://worldwin447.com';

const ALLOWED_CORS_ORIGINS = new Set<string>([
  'https://worldwin447.com',
  'https://www.worldwin447.com',
  'https://worldwin447.pk',
  'https://www.worldwin447.pk',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
  'null',
]);

if (process.env.APP_URL?.trim()) {
  try {
    ALLOWED_CORS_ORIGINS.add(new URL(process.env.APP_URL.trim()).origin);
  } catch {
    // Ignore malformed APP_URL
  }
}

function isAllowedCorsOrigin(origin: string | undefined): origin is string {
  if (!origin) return false;
  if (origin === 'null' || origin.startsWith('file://')) return true;
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.ai.studio') ||
        parsed.hostname.endsWith('.netlify.app') ||
        parsed.hostname.endsWith('.netlify.live') ||
        parsed.hostname.endsWith('.github.io'))
    ) {
      return true;
    }
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname === 'adiibhatt777-beep.github.io'
    ) {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'worldwin447.com' ||
        parsed.hostname === 'www.worldwin447.com' ||
        parsed.hostname === 'worldwin447.pk' ||
        parsed.hostname === 'www.worldwin447.pk')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function hashOtpCode(email: string, code: string): string {
  return crypto.createHmac('sha256', OTP_HMAC_SECRET).update(`${email}:${code}`).digest('hex');
}

const consumedServerChallenges = new Map<string, number>();

function createStatelessOtpChallenge(email: string, code: string): string {
  const nonce = crypto.randomUUID();
  const codeHash = crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`otp:${nonce}:${email}:${code}`)
    .digest('hex');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      email,
      nonce,
      codeHash,
      exp: Date.now() + OTP_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`token:${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyStatelessOtpChallenge(
  challengeToken: string,
  email: string,
  code: string
): { ok: true } | { ok: false; reason: 'expired' | 'mismatch' | 'invalid' } {
  const parts = challengeToken.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'invalid' };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { ok: false, reason: 'invalid' };

  const expectedSig = crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`token:${payloadB64}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'invalid' };
  }

  let parsed: { email?: string; nonce?: string; codeHash?: string; exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (
    typeof parsed.email !== 'string' ||
    typeof parsed.nonce !== 'string' ||
    typeof parsed.codeHash !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, reason: 'invalid' };
  }
  const now = Date.now();
  for (const [k, expAt] of consumedServerChallenges.entries()) {
    if (expAt <= now) consumedServerChallenges.delete(k);
  }
  if (parsed.exp <= now || consumedServerChallenges.has(parsed.nonce)) {
    return { ok: false, reason: 'expired' };
  }
  if (parsed.email !== email) return { ok: false, reason: 'invalid' };

  const candidateHash = crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`otp:${parsed.nonce}:${email}:${code}`)
    .digest('hex');
  const candBuf = Buffer.from(candidateHash, 'hex');
  const savedBuf = Buffer.from(parsed.codeHash, 'hex');
  if (candBuf.length !== savedBuf.length || !crypto.timingSafeEqual(candBuf, savedBuf)) {
    return { ok: false, reason: 'mismatch' };
  }
  consumedServerChallenges.set(parsed.nonce, parsed.exp);
  return { ok: true };
}

function createVerificationProof(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      exp: Date.now() + 15 * 60 * 1000,
      jti: crypto.randomUUID(),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', OTP_HMAC_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class EmailDeliveryError extends Error {
  public readonly sandboxRestricted: boolean;
  public readonly needsConfig: boolean;
  constructor(message: string, opts?: { sandboxRestricted?: boolean; needsConfig?: boolean }) {
    super(message);
    this.sandboxRestricted = Boolean(opts?.sandboxRestricted);
    this.needsConfig = Boolean(opts?.needsConfig);
  }
}

function getEmailProviderConfigs() {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resend = resendKey
    ? {
        provider: 'resend' as const,
        apiKey: resendKey,
        from: process.env.SMTP_FROM?.trim() || 'WORLDWIN <onboarding@resend.dev>',
      }
    : null;

  const user = (
    process.env.SMTP_USER ||
    process.env.SMTP_USERNAME ||
    process.env.SMTP_EMAIL ||
    process.env.GMAIL_USER ||
    process.env.EMAIL_USER ||
    process.env.MAIL_USER ||
    ''
  ).trim();
  const rawPass = (
    process.env.SMTP_PASS ||
    process.env.SMTP_PASSWORD ||
    process.env.GMAIL_APP_PASSWORD ||
    process.env.GMAIL_PASS ||
    process.env.GMAIL_PASSWORD ||
    process.env.EMAIL_PASS ||
    process.env.EMAIL_PASSWORD ||
    process.env.MAIL_PASS ||
    process.env.MAIL_PASSWORD ||
    ''
  ).trim();
  const explicitHost = (
    process.env.SMTP_HOST ||
    process.env.EMAIL_HOST ||
    process.env.MAIL_HOST ||
    ''
  ).trim();
  const inferredGmailHost = /@(gmail|googlemail)\.com$/i.test(user) ? 'smtp.gmail.com' : '';
  const host = explicitHost || inferredGmailHost;
  const isGmailHost = /gmail\.com$/i.test(host);
  const pass =
    isGmailHost && /^([a-z0-9]{4}\s+){3}[a-z0-9]{4}$/i.test(rawPass)
      ? rawPass.replace(/\s+/g, '')
      : rawPass;
  const port = Number(process.env.SMTP_PORT || process.env.EMAIL_PORT || process.env.MAIL_PORT || 465);
  const rawFrom = process.env.SMTP_FROM?.trim();
  const smtpFrom = rawFrom && !/onboarding@resend\.dev/i.test(rawFrom) ? rawFrom : `WORLDWIN <${user}>`;
  const smtp =
    host && user && pass
      ? {
          provider: 'smtp' as const,
          host,
          port: Number.isFinite(port) && port > 0 ? port : 465,
          user,
          pass,
          from: smtpFrom,
        }
      : null;

  return { resend, smtp };
}

function getEmailProviderConfig():
  | { provider: 'resend'; apiKey: string; from: string }
  | { provider: 'smtp'; host: string; port: number; user: string; pass: string; from: string }
  | { provider: 'none' } {
  const { resend, smtp } = getEmailProviderConfigs();
  if (smtp) return smtp;
  if (resend) return resend;
  return { provider: 'none' };
}

function pruneOtpStores(now: number) {
  for (const [key, rec] of emailOtpStore.entries()) {
    if (rec.expiresAt <= now) emailOtpStore.delete(key);
  }
  if (emailOtpStore.size > MAX_OTP_STORE) {
    const oldestKey = emailOtpStore.keys().next().value;
    if (oldestKey) emailOtpStore.delete(oldestKey);
  }
  for (const [ip, hits] of ipSendBuckets.entries()) {
    const fresh = hits.filter((ts) => now - ts < IP_WINDOW_MS);
    if (fresh.length === 0) ipSendBuckets.delete(ip);
    else ipSendBuckets.set(ip, fresh);
  }
}

async function deliverVerificationEmail(toEmail: string, code: string): Promise<void> {
  const { resend, smtp } = getEmailProviderConfigs();
  if (!resend && !smtp) {
    throw new EmailDeliveryError('SMTP not configured', { needsConfig: true });
  }

  const safeCode = escapeHtml(code);
  const safeRecipient = escapeHtml(toEmail);
  const subject = `${code} — WORLDWIN Verification Code`;
  const text = `Your WORLDWIN (${PUBLIC_APP_URL} / worldwin447.pk) verification code is ${code}. Enter this code inside the game within 10 minutes to verify your email and create your Game ID.`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#1A0706;color:#FEF3C7;border:2px solid #D97706;border-radius:16px;padding:24px;">
      <h2 style="margin:0 0 8px;color:#FBBF24;font-size:22px;">WORLDWIN</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#FDE68A;">Use the 6-digit verification code below for <strong>${safeRecipient}</strong> to verify your email on <a href="https://worldwin447.com" style="color:#FCD34D;">worldwin447.com</a> · <a href="https://worldwin447.pk" style="color:#FCD34D;">worldwin447.pk</a> and create your real-money Game ID:</p>
      <div style="background:#0B0202;border:1px solid #F59E0B;border-radius:12px;padding:16px;text-align:center;margin:16px 0;">
        <span style="font-size:32px;font-weight:800;letter-spacing:10px;color:#FCD34D;font-family:monospace;">${safeCode}</span>
      </div>
      <p style="margin:0;font-size:12px;color:#FDE68A;opacity:0.8;">This code expires in 10 minutes. Never share it with anyone.</p>
    </div>
  `;

  let lastError: EmailDeliveryError | null = null;

  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      await transporter.sendMail({
        from: smtp.from,
        to: toEmail,
        subject,
        text,
        html,
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuthErr = /535|EAUTH|Invalid login|Username and Password not accepted/i.test(msg);
      lastError = new EmailDeliveryError(
        isAuthErr
          ? 'SMTP login rejected. Set a valid Gmail App Password in SMTP_PASS.'
          : 'Could not send verification email via SMTP.',
        { needsConfig: isAuthErr }
      );
    }
  }

  if (resend) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [toEmail],
          subject,
          text,
          html,
        }),
      });
      if (resp.ok) {
        return;
      }
      const errBody = await resp.text().catch(() => '');
      const isSandbox =
        resp.status === 403 ||
        /testing emails|verify a domain|onboarding@resend\.dev/i.test(errBody);
      lastError = new EmailDeliveryError(
        isSandbox
          ? 'Email 6-digit sender is in Resend testing mode (only sends to owner email until a domain or Gmail SMTP is verified).'
          : `Could not send 6-digit email code (Resend ${resp.status}).`,
        { sandboxRestricted: isSandbox, needsConfig: true }
      );
    } catch {
      lastError = new EmailDeliveryError('Network error reaching Resend email service.');
    }
  }

  throw lastError || new EmailDeliveryError('Could not send verification email.');
}

function sanitizeJsonObject(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map(sanitizeJsonObject);
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      clean[key] = sanitizeJsonObject(val);
    }
    return clean;
  }
  return input;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const reqPath = (req.path || '').toLowerCase();
    const isProdSourceRequest =
      process.env.NODE_ENV === 'production' &&
      reqPath.startsWith('/src/') &&
      /\.(ts|tsx|mjs|cjs|js)$/.test(reqPath);
    if (
      isProdSourceRequest ||
      reqPath.endsWith('.map') ||
      reqPath.startsWith('/.git') ||
      reqPath.startsWith('/.env') ||
      reqPath.startsWith('/android-apk') ||
      reqPath.startsWith('/scripts') ||
      reqPath === '/package.json' ||
      reqPath === '/package-lock.json' ||
      reqPath === '/bun.lock' ||
      reqPath === '/tsconfig.json' ||
      reqPath === '/vite.config.ts' ||
      reqPath === '/eslint.config.mjs' ||
      reqPath === '/firebase-blueprint.json' ||
      reqPath === '/firestore.rules' ||
      reqPath === '/security_spec.md' ||
      reqPath === '/metadata.json' ||
      reqPath === '/server.ts'
    ) {
      res.status(404).end();
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const origin = req.headers.origin;
    if (isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
      req.body = sanitizeJsonObject(req.body);
    }
    next();
  });

  const engine = new LiveCasinoEngine();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  const clientAdminMap = new WeakMap<WebSocket, boolean>();
  const clientMemberIdMap = new WeakMap<WebSocket, string>();
  const clientRoomMap = new WeakMap<WebSocket, TigerDragonTableId>();

  interface InternalRoomMember {
    ws: WebSocket;
    memberId: string;
    displayName: string;
    micOn: boolean;
    isSpeaking: boolean;
    joinedAt: number;
    audioWindowStart: number;
    audioPacketsInWindow: number;
  }

  const tdRooms: Record<TigerDragonTableId, Map<WebSocket, InternalRoomMember>> = {
    table_1: new Map(),
    table_2: new Map(),
  };
  const globalVoiceRoom = new Map<WebSocket, InternalRoomMember>();
  const httpVoiceMembers = new Map<string, RoomVoiceMember & { lastSeenAt: number }>();
  const globalVoiceAudioQueue: Array<VoiceAudioIncomingMessage & { seq: number; ts: number }> = [];
  let globalVoiceAudioSeq = 0;

  function pruneHttpVoiceState() {
    const cutoff = Date.now() - 20000;
    let changed = false;
    httpVoiceMembers.forEach((m, id) => {
      if (m.lastSeenAt < cutoff) {
        httpVoiceMembers.delete(id);
        changed = true;
      }
    });
    const audioCutoff = Date.now() - 6000;
    while (globalVoiceAudioQueue.length > 0 && (globalVoiceAudioQueue[0].ts < audioCutoff || globalVoiceAudioQueue.length > 140)) {
      globalVoiceAudioQueue.shift();
    }
    return changed;
  }

  function pushGlobalVoiceAudioPacket(packet: VoiceAudioIncomingMessage) {
    globalVoiceAudioSeq += 1;
    globalVoiceAudioQueue.push({ ...packet, seq: globalVoiceAudioSeq, ts: Date.now() });
    if (globalVoiceAudioQueue.length > 140) {
      globalVoiceAudioQueue.shift();
    }
  }

  function getRoomSnapshotMembers(): Record<TigerDragonTableId, RoomVoiceMember[]> {
    return {
      table_1: Array.from(tdRooms.table_1.values()).map((m) => ({
        memberId: m.memberId,
        displayName: m.displayName,
        micOn: m.micOn,
        isSpeaking: m.isSpeaking,
        joinedAt: m.joinedAt,
      })),
      table_2: Array.from(tdRooms.table_2.values()).map((m) => ({
        memberId: m.memberId,
        displayName: m.displayName,
        micOn: m.micOn,
        isSpeaking: m.isSpeaking,
        joinedAt: m.joinedAt,
      })),
    };
  }

  function getGlobalVoiceMembers(): RoomVoiceMember[] {
    pruneHttpVoiceState();
    const byId = new Map<string, RoomVoiceMember>();
    globalVoiceRoom.forEach((m) => {
      byId.set(m.memberId, {
        memberId: m.memberId,
        displayName: m.displayName,
        micOn: m.micOn,
        isSpeaking: m.isSpeaking,
        joinedAt: m.joinedAt,
      });
    });
    httpVoiceMembers.forEach((m) => {
      if (!byId.has(m.memberId)) {
        byId.set(m.memberId, {
          memberId: m.memberId,
          displayName: m.displayName,
          micOn: m.micOn,
          isSpeaking: m.isSpeaking,
          joinedAt: m.joinedAt,
        });
      }
    });
    return Array.from(byId.values());
  }

  function broadcastLiveSnapshot() {
    const pub = engine.getPublicState(wss.clients.size, getRoomSnapshotMembers(), getGlobalVoiceMembers());
    let cachedAdminPreview: AdminLivePreview | null = null;
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const isAdmin = clientAdminMap.get(client) === true;
      if (isAdmin && !cachedAdminPreview) {
        cachedAdminPreview = engine.getAdminPreview();
      }
      const msg: LiveServerMessage = {
        type: 'state',
        publicState: pub,
        adminPreview: isAdmin ? cachedAdminPreview : null,
      };
      client.send(JSON.stringify(msg));
    });
  }

  function removeSocketFromRooms(ws: WebSocket): boolean {
    const currentRoom = clientRoomMap.get(ws);
    if (!currentRoom) return false;
    tdRooms[currentRoom].delete(ws);
    clientRoomMap.delete(ws);
    return true;
  }

  wss.on('connection', (ws, req) => {
    const wsOrigin = req.headers.origin;
    if (wsOrigin) {
      let sameHost = false;
      try {
        sameHost = new URL(wsOrigin).host === req.headers.host;
      } catch {
        sameHost = false;
      }
      if (!sameHost && !isAllowedCorsOrigin(wsOrigin)) {
        ws.close(1008, 'Unauthorized origin');
        return;
      }
    }
    const connMemberId = crypto.randomUUID().slice(0, 10);
    clientAdminMap.set(ws, false);
    clientMemberIdMap.set(ws, connMemberId);

    // Send immediate initial live state snapshot (chat is disabled for safety)
    const pub = engine.getPublicState(wss.clients.size, getRoomSnapshotMembers(), getGlobalVoiceMembers());
    const msg: LiveServerMessage = { type: 'state', publicState: pub, adminPreview: null };
    ws.send(JSON.stringify(msg));

    ws.on('close', () => {
      const removedTd = removeSocketFromRooms(ws);
      const removedGlobal = globalVoiceRoom.delete(ws);
      if (removedTd || removedGlobal) {
        broadcastLiveSnapshot();
      }
    });

    ws.on('message', async (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          tableId?: string;
          roomId?: string;
          displayName?: string;
          vipLevel?: number;
          gameTag?: string;
          text?: string;
          micOn?: boolean;
          isSpeaking?: boolean;
          sampleRate?: number;
          pcm16B64?: string;
        };

        if (parsed.type === 'auth' && typeof parsed.token === 'string') {
          const isAdmin = await checkIsAdminToken(parsed.token);
          clientAdminMap.set(ws, isAdmin);
          const payload: LiveServerMessage = {
            type: 'state',
            publicState: engine.getPublicState(wss.clients.size, getRoomSnapshotMembers(), getGlobalVoiceMembers()),
            adminPreview: isAdmin ? engine.getAdminPreview() : null,
          };
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(payload));
          }
        } else if (parsed.type === 'signout') {
          clientAdminMap.set(ws, false);
          const removedTd = removeSocketFromRooms(ws);
          const removedGlobal = globalVoiceRoom.delete(ws);
          if (removedTd || removedGlobal) {
            broadcastLiveSnapshot();
          }
        } else if (parsed.type === 'voice_join') {
          const memberId = clientMemberIdMap.get(ws) || crypto.randomUUID().slice(0, 10);
          const safeName =
            typeof parsed.displayName === 'string' && parsed.displayName.trim()
              ? parsed.displayName.trim().slice(0, 32)
              : `Player_${memberId.slice(0, 4)}`;
          const existing = globalVoiceRoom.get(ws);
          if (existing) {
            existing.displayName = safeName;
          } else {
            globalVoiceRoom.set(ws, {
              ws,
              memberId,
              displayName: safeName,
              micOn: false,
              isSpeaking: false,
              joinedAt: Date.now(),
              audioWindowStart: Date.now(),
              audioPacketsInWindow: 0,
            });
          }
          const okMsg: VoiceJoinResultMessage = {
            type: 'voice_join_result',
            ok: true,
            roomId: 'global',
            memberId,
          };
          ws.send(JSON.stringify(okMsg));
          broadcastLiveSnapshot();
        } else if (parsed.type === 'td_join') {
          const tableId: TigerDragonTableId = parsed.tableId === 'table_2' ? 'table_2' : 'table_1';
          const currentRoom = clientRoomMap.get(ws);
          if (currentRoom === tableId && tdRooms[tableId].has(ws)) {
            const existing = tdRooms[tableId].get(ws)!;
            const resMsg: TdJoinResultMessage = {
              type: 'td_join_result',
              ok: true,
              tableId,
              memberId: existing.memberId,
            };
            ws.send(JSON.stringify(resMsg));
            return;
          }

          const cap = TD_TABLE_CONFIGS[tableId].maxPlayers;
          if (tdRooms[tableId].size >= cap) {
            const errMsg: TdJoinResultMessage = {
              type: 'td_join_result',
              ok: false,
              tableId,
              error: `${TD_TABLE_CONFIGS[tableId].label} is full (${cap}/${cap} players). Please try the other table.`,
            };
            ws.send(JSON.stringify(errMsg));
            return;
          }

          removeSocketFromRooms(ws);
          const memberId = clientMemberIdMap.get(ws) || crypto.randomUUID().slice(0, 10);
          const safeName =
            typeof parsed.displayName === 'string' && parsed.displayName.trim()
              ? parsed.displayName.trim().slice(0, 32)
              : `Player_${memberId.slice(0, 4)}`;

          tdRooms[tableId].set(ws, {
            ws,
            memberId,
            displayName: safeName,
            micOn: false,
            isSpeaking: false,
            joinedAt: Date.now(),
            audioWindowStart: Date.now(),
            audioPacketsInWindow: 0,
          });
          clientRoomMap.set(ws, tableId);

          const okMsg: TdJoinResultMessage = {
            type: 'td_join_result',
            ok: true,
            tableId,
            memberId,
          };
          ws.send(JSON.stringify(okMsg));
          broadcastLiveSnapshot();
        } else if (parsed.type === 'td_leave') {
          if (removeSocketFromRooms(ws)) {
            broadcastLiveSnapshot();
          }
        } else if (parsed.type === 'voice_state') {
          const tdRoomId = clientRoomMap.get(ws);
          const useGlobal = parsed.roomId === 'global' || !tdRoomId;
          const member = useGlobal ? globalVoiceRoom.get(ws) : tdRooms[tdRoomId].get(ws);
          if (!member) return;
          member.micOn = Boolean(parsed.micOn);
          member.isSpeaking = member.micOn && Boolean(parsed.isSpeaking);
          broadcastLiveSnapshot();
        } else if (parsed.type === 'voice_audio') {
          const tdRoomId = clientRoomMap.get(ws);
          const useGlobal = parsed.roomId === 'global' || !tdRoomId;
          const sender = useGlobal ? globalVoiceRoom.get(ws) : tdRooms[tdRoomId].get(ws);
          if (!sender || !sender.micOn) return;

          if (
            typeof parsed.pcm16B64 !== 'string' ||
            parsed.pcm16B64.length === 0 ||
            parsed.pcm16B64.length > 32768
          ) {
            return;
          }
          const sampleRate =
            typeof parsed.sampleRate === 'number' && parsed.sampleRate >= 8000 && parsed.sampleRate <= 48000
              ? Math.round(parsed.sampleRate)
              : 16000;

          const now = Date.now();
          if (now - sender.audioWindowStart > 1000) {
            sender.audioWindowStart = now;
            sender.audioPacketsInWindow = 0;
          }
          sender.audioPacketsInWindow += 1;
          if (sender.audioPacketsInWindow > 25) {
            return;
          }

          const targetRoomId = useGlobal ? 'global' : tdRoomId;
          const targetMap = useGlobal ? globalVoiceRoom : tdRooms[tdRoomId];
          const relayPacket: VoiceAudioIncomingMessage = {
            type: 'voice_audio',
            tableId: targetRoomId,
            fromMemberId: sender.memberId,
            displayName: sender.displayName,
            sampleRate,
            pcm16B64: parsed.pcm16B64,
          };
          if (useGlobal) {
            pushGlobalVoiceAudioPacket(relayPacket);
          }
          const serialized = JSON.stringify(relayPacket);
          targetMap.forEach((peer, peerWs) => {
            if (peerWs !== ws && peerWs.readyState === WebSocket.OPEN) {
              peerWs.send(serialized);
            }
          });
        }
      } catch {
        // Ignore malformed WS frames
      }
    });
  });

  // Authoritative 100ms ticker for fast Aviator curve + exact 20s Dragon vs Tiger checkpoints
  let tickCounter = 0;
  setInterval(() => {
    engine.tick();
    tickCounter += 1;

    // Broadcast every 100ms while Aviator is flying, and every 200ms otherwise for snappy countdowns
    const pub = engine.getPublicState(wss.clients.size, getRoomSnapshotMembers(), getGlobalVoiceMembers());
    const shouldBroadcast = pub.aviator.phase === 'flying' || tickCounter % 2 === 0;
    if (!shouldBroadcast) return;

    let cachedAdminPreview: AdminLivePreview | null = null;
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const isAdmin = clientAdminMap.get(client) === true;
      if (isAdmin && !cachedAdminPreview) {
        cachedAdminPreview = engine.getAdminPreview();
      }
      const msg: LiveServerMessage = {
        type: 'state',
        publicState: pub,
        adminPreview: isAdmin ? cachedAdminPreview : null,
      };
      client.send(JSON.stringify(msg));
    });
  }, 100);

  // REST fallback & Admin Override API
  app.get('/api/live/state', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const isAdmin = token ? await checkIsAdminToken(token) : false;
    res.json({
      publicState: engine.getPublicState(wss.clients.size, getRoomSnapshotMembers(), getGlobalVoiceMembers()),
      adminPreview: isAdmin ? engine.getAdminPreview() : null,
    });
  });

  // --- HTTP Voice Chat Relay (works seamlessly when WebSocket upgrade is unavailable/connecting) ---
  app.post('/api/voice/join', (req, res) => {
    const rawId = typeof req.body?.memberId === 'string' ? req.body.memberId.trim().slice(0, 24) : '';
    const memberId = rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : `h_${crypto.randomUUID().slice(0, 8)}`;
    const safeName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 32)
        : `Player_${memberId.slice(0, 4)}`;
    const existing = httpVoiceMembers.get(memberId);
    const now = Date.now();
    httpVoiceMembers.set(memberId, {
      memberId,
      displayName: safeName,
      micOn: existing ? existing.micOn : false,
      isSpeaking: existing ? existing.isSpeaking : false,
      joinedAt: existing ? existing.joinedAt : now,
      lastSeenAt: now,
    });
    broadcastLiveSnapshot();
    res.json({
      ok: true,
      memberId,
      members: getGlobalVoiceMembers(),
      latestSeq: globalVoiceAudioSeq,
    });
  });

  app.post('/api/voice/state', (req, res) => {
    const rawId = typeof req.body?.memberId === 'string' ? req.body.memberId.trim().slice(0, 24) : '';
    if (!rawId || !/^[a-zA-Z0-9_-]+$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid memberId' });
      return;
    }
    const safeName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 32)
        : `Player_${rawId.slice(0, 4)}`;
    const existing = httpVoiceMembers.get(rawId);
    const now = Date.now();
    const micOn = Boolean(req.body?.micOn);
    httpVoiceMembers.set(rawId, {
      memberId: rawId,
      displayName: existing ? existing.displayName : safeName,
      micOn,
      isSpeaking: micOn && Boolean(req.body?.isSpeaking),
      joinedAt: existing ? existing.joinedAt : now,
      lastSeenAt: now,
    });
    broadcastLiveSnapshot();
    res.json({ ok: true, members: getGlobalVoiceMembers() });
  });

  app.post('/api/voice/audio', (req, res) => {
    const rawId = typeof req.body?.memberId === 'string' ? req.body.memberId.trim().slice(0, 24) : '';
    const pcm16B64 = typeof req.body?.pcm16B64 === 'string' ? req.body.pcm16B64 : '';
    if (!rawId || !/^[a-zA-Z0-9_-]+$/.test(rawId) || !pcm16B64 || pcm16B64.length > 32768) {
      res.status(400).json({ error: 'Invalid voice audio payload' });
      return;
    }
    const safeName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 32)
        : httpVoiceMembers.get(rawId)?.displayName || `Player_${rawId.slice(0, 4)}`;
    const existing = httpVoiceMembers.get(rawId);
    const now = Date.now();
    httpVoiceMembers.set(rawId, {
      memberId: rawId,
      displayName: safeName,
      micOn: true,
      isSpeaking: true,
      joinedAt: existing ? existing.joinedAt : now,
      lastSeenAt: now,
    });
    const sampleRate =
      typeof req.body?.sampleRate === 'number' && req.body.sampleRate >= 8000 && req.body.sampleRate <= 48000
        ? Math.round(req.body.sampleRate)
        : 16000;

    const relayPacket: VoiceAudioIncomingMessage = {
      type: 'voice_audio',
      tableId: 'global',
      fromMemberId: rawId,
      displayName: safeName,
      sampleRate,
      pcm16B64,
    };
    pushGlobalVoiceAudioPacket(relayPacket);

    const serialized = JSON.stringify(relayPacket);
    globalVoiceRoom.forEach((peer, peerWs) => {
      if (peer.memberId !== rawId && peerWs.readyState === WebSocket.OPEN) {
        peerWs.send(serialized);
      }
    });

    res.json({ ok: true, latestSeq: globalVoiceAudioSeq });
  });

  app.get('/api/voice/poll', (req, res) => {
    pruneHttpVoiceState();
    const rawId = typeof req.query?.memberId === 'string' ? req.query.memberId.trim().slice(0, 24) : '';
    const sinceSeq = Math.max(0, Number(req.query?.sinceSeq) || 0);
    if (rawId && httpVoiceMembers.has(rawId)) {
      const m = httpVoiceMembers.get(rawId)!;
      m.lastSeenAt = Date.now();
    }
    const packets = globalVoiceAudioQueue
      .filter((p) => p.seq > sinceSeq && p.fromMemberId !== rawId)
      .map(({ seq: _seq, ts: _ts, ...pkt }) => pkt);
    res.json({
      ok: true,
      members: getGlobalVoiceMembers(),
      packets,
      latestSeq: globalVoiceAudioSeq,
    });
  });

  app.post('/api/voice/leave', (req, res) => {
    const rawId = typeof req.body?.memberId === 'string' ? req.body.memberId.trim().slice(0, 24) : '';
    if (rawId && httpVoiceMembers.delete(rawId)) {
      broadcastLiveSnapshot();
    }
    res.json({ ok: true });
  });

  app.post('/api/live/admin-control', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization token' });
      return;
    }
    const isAdmin = await checkIsAdminToken(token);
    if (!isAdmin) {
      res.status(403).json({ error: 'Admin privileges required' });
      return;
    }
    engine.applyAdminAction(req.body);
    const pub = engine.getPublicState(wss.clients.size, getRoomSnapshotMembers());
    const preview = engine.getAdminPreview();

    // Immediately push update to all connected clients
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const clientIsAdmin = clientAdminMap.get(client) === true;
      const msg: LiveServerMessage = {
        type: 'state',
        publicState: pub,
        adminPreview: clientIsAdmin ? preview : null,
      };
      client.send(JSON.stringify(msg));
    });

    res.json({ ok: true, publicState: pub, adminPreview: preview });
  });

  // --- Root-Admin-Exclusive Protected Engine & Security Controls (AdiiBhatt777@gmail.com only) ---
  app.get('/api/admin/protected-config', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization token' });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    if (!isVerifiedRootAdminToken(verified)) {
      res.status(403).json({ error: 'Restricted exclusively to verified Root Admin.' });
      return;
    }
    res.json({ ok: true, config: engine.getProtectedConfig() });
  });

  app.post('/api/admin/protected-config', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization token' });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    if (!isVerifiedRootAdminToken(verified)) {
      res.status(403).json({ error: 'Restricted exclusively to verified Root Admin.' });
      return;
    }
    const updated = engine.updateProtectedConfig({
      aviatorHouseEdgePercent: req.body?.aviatorHouseEdgePercent,
      aviatorMaxMultiplierCap: req.body?.aviatorMaxMultiplierCap,
    });
    res.json({ ok: true, config: updated });
  });

  // --- Email OTP Auth Routes ---
  app.get('/api/auth/email/status', (_req, res) => {
    const cfg = getEmailProviderConfig();
    res.json({
      configured: cfg.provider !== 'none',
      provider: cfg.provider,
    });
  });

  app.post('/api/auth/email/send-otp', async (req, res) => {
    const email = normalizeEmailAddress(req.body?.email);
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const cfg = getEmailProviderConfig();
    if (cfg.provider === 'none') {
      res.status(503).json({
        error: 'SMTP not configured',
        needsEmailConfig: true,
      });
      return;
    }

    const now = Date.now();
    pruneOtpStores(now);

    const ip = getClientIp(req);
    const hits = (ipSendBuckets.get(ip) || []).filter((ts) => now - ts < IP_WINDOW_MS);
    if (hits.length >= IP_MAX_SENDS) {
      res.status(429).json({ error: 'Too many code requests. Please wait a few minutes.' });
      return;
    }

    const existingRec = emailOtpStore.get(email);
    if (existingRec && now - existingRec.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existingRec.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashOtpCode(email, code);
    const challengeToken = createStatelessOtpChallenge(email, code);

    emailOtpStore.set(email, {
      codeHash,
      expiresAt: now + OTP_TTL_MS,
      attemptsLeft: OTP_MAX_ATTEMPTS,
      lastSentAt: now,
    });
    ipSendBuckets.set(ip, [...hits, now]);

    try {
      await deliverVerificationEmail(email, code);
      res.json({ ok: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000), challengeToken });
    } catch (err) {
      emailOtpStore.delete(email);
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Email OTP send error:', msg);
      const isDeliveryErr = err instanceof EmailDeliveryError;
      res.status(502).json({
        error: isDeliveryErr
          ? err.message
          : 'Could not send verification email. Check SMTP/Resend settings and try again.',
        needsEmailConfig: isDeliveryErr ? err.needsConfig : true,
        resendSandboxRestricted: isDeliveryErr ? err.sandboxRestricted : false,
      });
    }
  });

  app.post('/api/auth/email/verify-otp', (req, res) => {
    const email = normalizeEmailAddress(req.body?.email);
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken.trim() : '';
    if (!email || !/^\d{6}$/.test(rawCode)) {
      res.status(400).json({ error: 'Enter a valid email address and 6-digit code.' });
      return;
    }

    const now = Date.now();
    const rec = emailOtpStore.get(email);
    if (rec && rec.expiresAt > now) {
      if (rec.attemptsLeft <= 0) {
        emailOtpStore.delete(email);
        res.status(429).json({ error: 'Too many wrong attempts. Please request a new code.' });
        return;
      }

      const candidateHash = hashOtpCode(email, rawCode);
      const matches = crypto.timingSafeEqual(
        Buffer.from(candidateHash, 'hex'),
        Buffer.from(rec.codeHash, 'hex')
      );

      if (!matches) {
        rec.attemptsLeft -= 1;
        if (rec.attemptsLeft <= 0) {
          emailOtpStore.delete(email);
          res.status(429).json({ error: 'Too many wrong attempts. Please request a new code.' });
          return;
        }
        emailOtpStore.set(email, rec);
        res.status(400).json({
          error: `Incorrect code. ${rec.attemptsLeft} attempts remaining.`,
          attemptsLeft: rec.attemptsLeft,
        });
        return;
      }

      // Consume OTP immediately so it cannot be replayed
      emailOtpStore.delete(email);
      const verificationProof = createVerificationProof(email);
      res.json({ ok: true, email, verificationProof });
      return;
    }

    emailOtpStore.delete(email);
    if (challengeToken) {
      const verdict = verifyStatelessOtpChallenge(challengeToken, email, rawCode);
      if (verdict.ok === true) {
        const verificationProof = createVerificationProof(email);
        res.json({ ok: true, email, verificationProof });
        return;
      }
      if (verdict.reason === 'mismatch') {
        res.status(400).json({ error: 'Incorrect code. Please check your inbox and try again.' });
        return;
      }
    }

    res.status(400).json({ error: 'Verification code expired or not found. Please send a new code.' });
  });

  // Downloadable self-contained single-file HTML build (APK-ready)
  let pendingHtmlBuild: Promise<string | null> | null = null;
  const findSingleHtmlPath = () => {
    const candidates = [
      path.resolve(process.cwd(), 'dist', 'downloads', 'worldwin-game.html'),
      path.resolve(process.cwd(), 'public', 'downloads', 'worldwin-game.html'),
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
  };
  const ensureSingleHtmlBuilt = (): Promise<string | null> => {
    const existing = findSingleHtmlPath();
    if (existing) return Promise.resolve(existing);
    if (!pendingHtmlBuild) {
      pendingHtmlBuild = new Promise<string | null>((resolve) => {
        execFile(
          'npm',
          ['run', 'build'],
          { cwd: process.cwd(), timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
          (err) => {
            if (err) {
              console.error('On-demand single-file HTML build failed:', err);
            }
            resolve(findSingleHtmlPath());
          }
        );
      }).finally(() => {
        pendingHtmlBuild = null;
      });
    }
    return pendingHtmlBuild;
  };
  const serveSingleHtmlDownload = async (_req: express.Request, res: express.Response) => {
    const target = await ensureSingleHtmlBuilt();
    if (!target) {
      res.status(500).json({ error: 'Could not generate standalone HTML bundle on server.' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="worldwin-game.html"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(target);
  };
  app.get('/download/worldwin-game.html', serveSingleHtmlDownload);
  app.get('/api/download/html', serveSingleHtmlDownload);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // HMR is intentionally disabled in AI Studio; keep Vite CSS/module helpers while preventing
    // @vite/client from opening a failing WebSocket to default middleware port 24678.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const safeCode = transformed.code
          .replaceAll('await wsTransport.connect(handlers);', 'return;')
          .replaceAll('await wsTransport.disconnect();', 'return;')
          .replaceAll('wsTransport.send(data);', 'return;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`WORLDWIN Live Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
