import {
  AutoTableId,
  CardSuit,
  LiveCard,
  PublicAutoTableState,
  PublicAviatorState,
  PublicLiveSnapshot,
  PublicTigerDragonTableState,
  TigerDragonTableId,
  TigerDragonWinner,
} from '../types/live';

const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const BASE_EPOCH_MS = 1767225600000; // Fixed UTC reference epoch for cross-device sync

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string): () => number {
  let a = hashSeed(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, minInclusive: number, maxExclusive: number): number {
  return minInclusive + Math.floor(rng() * (maxExclusive - minInclusive));
}

function drawSeededCard(rng: () => number): LiveCard {
  return {
    rank: randInt(rng, 1, 14),
    suit: SUITS[randInt(rng, 0, 4)],
  };
}

function winnerFromCards(t: LiveCard, d: LiveCard): TigerDragonWinner {
  if (t.rank > d.rank) return 'tiger';
  if (d.rank > t.rank) return 'dragon';
  return 'tie';
}

// --- Tiger Dragon (20s synchronized loop for Table 1 & Table 2) ---
const TD_META: Record<
  TigerDragonTableId,
  { label: string; minBet: number; maxBet: number; maxPlayers: number; offsetMs: number }
> = {
  table_1: {
    label: 'Table 1 · Standard (10–50K)',
    minBet: 10,
    maxBet: 50000,
    maxPlayers: 999999,
    offsetMs: 0,
  },
  table_2: {
    label: 'Table 2 · VIP High (100–100K)',
    minBet: 100,
    maxBet: 100000,
    maxPlayers: 999999,
    offsetMs: 8000,
  },
};

function computeTdRoundOutcome(tableId: TigerDragonTableId, roundNum: number): {
  tigerCard: LiveCard;
  dragonCard: LiveCard;
  winner: TigerDragonWinner;
} {
  const rng = createRng(`td:${tableId}:${roundNum}`);
  const tigerCard = drawSeededCard(rng);
  const dragonCard = drawSeededCard(rng);
  return {
    tigerCard,
    dragonCard,
    winner: winnerFromCards(tigerCard, dragonCard),
  };
}

function buildTdTableState(tableId: TigerDragonTableId, nowMs: number): PublicTigerDragonTableState {
  const meta = TD_META[tableId];
  const cycleMs = 20000;
  const shiftedMs = Math.max(0, nowMs - BASE_EPOCH_MS + meta.offsetMs);
  const roundNumber = Math.floor(shiftedMs / cycleMs) + 1;
  const elapsed = Number(((shiftedMs % cycleMs) / 1000).toFixed(2));
  const phase: PublicTigerDragonTableState['phase'] =
    elapsed >= 16 ? 'reveal' : elapsed >= 13 ? 'bet_closed' : 'betting';

  const currentOutcome = computeTdRoundOutcome(tableId, roundNumber);
  const history: TigerDragonWinner[] = [];
  const latestCompleted = elapsed >= 16 ? roundNumber : roundNumber - 1;
  for (let i = 0; i < 12; i++) {
    const r = latestCompleted - i;
    if (r >= 1) {
      history.push(computeTdRoundOutcome(tableId, r).winner);
    }
  }

  return {
    tableId,
    label: meta.label,
    minBet: meta.minBet,
    maxBet: meta.maxBet,
    maxPlayers: meta.maxPlayers,
    activePlayers: 0,
    members: [],
    roundId: `${tableId}_td_${roundNumber}`,
    roundNumber,
    elapsed,
    duration: 20,
    betCloseAt: 13,
    revealAt: 16,
    phase,
    mode: 'auto',
    tigerCard: phase === 'reveal' ? currentOutcome.tigerCard : null,
    dragonCard: phase === 'reveal' ? currentOutcome.dragonCard : null,
    winner: phase === 'reveal' ? currentOutcome.winner : null,
    history,
  };
}

// --- Aviator (Fast Deterministic 64-round super-cycle synced to UTC clock) ---
const AV_BET_SEC = 4.5;
const AV_CRASH_SEC = 2.5;
const AV_GROWTH_RATE = 0.145;
const AV_SLOTS = 64;

interface AviatorSlot {
  crashAt: number;
  flightSec: number;
  totalMs: number;
}

const AV_SCHEDULE: AviatorSlot[] = Array.from({ length: AV_SLOTS }, (_, idx) => {
  const rng = createRng(`aviator:slot:${idx}`);
  const r = Math.min(0.9995, Math.max(0.0001, rng()));
  const edge = 0.035;
  const crashAt =
    r < edge ? 1.01 : Math.min(28, Math.max(1.06, Number(((1 - edge) / (1 - r)).toFixed(2))));
  const flightSec = Math.max(0.2, Math.log(crashAt) / AV_GROWTH_RATE);
  const totalMs = Math.round((AV_BET_SEC + flightSec + AV_CRASH_SEC) * 1000);
  return { crashAt, flightSec, totalMs };
});

const AV_SUPER_CYCLE_MS = AV_SCHEDULE.reduce((acc, s) => acc + s.totalMs, 0);

function buildAviatorState(nowMs: number): PublicAviatorState {
  const sinceEpoch = Math.max(0, nowMs - BASE_EPOCH_MS);
  const superIdx = Math.floor(sinceEpoch / AV_SUPER_CYCLE_MS);
  let remMs = sinceEpoch % AV_SUPER_CYCLE_MS;

  let slotIdx = 0;
  for (let i = 0; i < AV_SLOTS; i++) {
    if (remMs < AV_SCHEDULE[i].totalMs) {
      slotIdx = i;
      break;
    }
    remMs -= AV_SCHEDULE[i].totalMs;
  }

  const slot = AV_SCHEDULE[slotIdx];
  const roundNumber = superIdx * AV_SLOTS + slotIdx + 1;
  const elapsedSec = remMs / 1000;

  let phase: PublicAviatorState['phase'] = 'betting';
  let countdown = 0;
  let multiplier = 1.0;
  let crashedAt: number | null = null;

  if (elapsedSec < AV_BET_SEC) {
    phase = 'betting';
    countdown = Number(Math.max(0, AV_BET_SEC - elapsedSec).toFixed(1));
    multiplier = 1.0;
  } else if (elapsedSec < AV_BET_SEC + slot.flightSec) {
    phase = 'flying';
    const flightElapsed = elapsedSec - AV_BET_SEC;
    multiplier = Math.min(slot.crashAt, Number(Math.exp(AV_GROWTH_RATE * flightElapsed).toFixed(2)));
    countdown = 0;
  } else {
    phase = 'crashed';
    multiplier = slot.crashAt;
    crashedAt = slot.crashAt;
    countdown = Number(Math.max(0, AV_BET_SEC + slot.flightSec + AV_CRASH_SEC - elapsedSec).toFixed(1));
  }

  const history: number[] = [];
  const completedCount = phase === 'crashed' ? 0 : 1;
  for (let i = 0; i < 12; i++) {
    const prevIdx = (slotIdx - completedCount - i + AV_SLOTS * 4) % AV_SLOTS;
    history.push(AV_SCHEDULE[prevIdx].crashAt);
  }

  return {
    roundId: `av_${roundNumber}`,
    roundNumber,
    phase,
    countdown,
    multiplier,
    crashedAt,
    mode: 'auto',
    history,
  };
}

// --- 9 Fast Synchronized Auto Tables ---
const AUTO_TABLE_CONFIGS: Record<AutoTableId, { betDuration: number; revealDuration: number; offsetSec: number }> = {
  andar_bahar: { betDuration: 10, revealDuration: 4, offsetSec: 2 },
  seven_up_down: { betDuration: 8, revealDuration: 3, offsetSec: 4 },
  roulette: { betDuration: 10, revealDuration: 3, offsetSec: 3 },
  car_roulette: { betDuration: 8, revealDuration: 3, offsetSec: 5 },
  zoo_roulette: { betDuration: 8, revealDuration: 3, offsetSec: 1 },
  fruit_line: { betDuration: 7, revealDuration: 3, offsetSec: 3 },
  one_of_three: { betDuration: 7, revealDuration: 3, offsetSec: 4 },
  rps: { betDuration: 7, revealDuration: 3, offsetSec: 6 },
  mines: { betDuration: 8, revealDuration: 3, offsetSec: 7 },
};

function computeTableOutcome(
  gameId: AutoTableId,
  roundNum: number
): { result: Record<string, unknown>; historyTag: string } {
  const rng = createRng(`table:${gameId}:${roundNum}`);

  switch (gameId) {
    case 'andar_bahar': {
      const joker = drawSeededCard(rng);
      const andarCards: LiveCard[] = [];
      const baharCards: LiveCard[] = [];
      let turn: 'andar' | 'bahar' = 'andar';
      let winner: 'andar' | 'bahar' = 'bahar';
      for (let i = 0; i < 18; i++) {
        const c = drawSeededCard(rng);
        if (turn === 'andar') andarCards.push(c);
        else baharCards.push(c);
        if (c.rank === joker.rank) {
          winner = turn;
          break;
        }
        turn = turn === 'andar' ? 'bahar' : 'andar';
        if (i === 17) {
          const matchCard = { rank: joker.rank, suit: SUITS[randInt(rng, 0, 4)] };
          baharCards.push(matchCard);
          winner = 'bahar';
        }
      }
      return {
        result: { jokerCard: joker, andarCards, baharCards, winner },
        historyTag: winner,
      };
    }

    case 'seven_up_down': {
      const d1 = randInt(rng, 1, 7);
      const d2 = randInt(rng, 1, 7);
      const sum = d1 + d2;
      const winner = sum < 7 ? 'down' : sum === 7 ? 'seven' : 'up';
      return {
        result: { dice: [d1, d2], sum, winner },
        historyTag: winner,
      };
    }

    case 'roulette': {
      const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
      const winningNumber = randInt(rng, 0, 37);
      const color = winningNumber === 0 ? 'green' : RED.has(winningNumber) ? 'red' : 'black';
      return {
        result: { winningNumber, color },
        historyTag: String(winningNumber),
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
      const totalWeight = items.reduce((s, it) => s + 1 / it.mult, 0);
      let r = rng() * totalWeight;
      let picked = items[items.length - 1];
      for (const it of items) {
        r -= 1 / it.mult;
        if (r <= 0) {
          picked = it;
          break;
        }
      }
      return {
        result: { winnerId: picked.id, mult: picked.mult },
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
      const totalWeight = items.reduce((s, it) => s + 1 / it.mult, 0);
      let r = rng() * totalWeight;
      let picked = items[items.length - 1];
      for (const it of items) {
        r -= 1 / it.mult;
        if (r <= 0) {
          picked = it;
          break;
        }
      }
      return {
        result: { winnerId: picked.id, mult: picked.mult },
        historyTag: picked.id,
      };
    }

    case 'fruit_line': {
      const SYMBOLS = ['7️⃣', '🍒', '🍋', '🍉', '🍇', '🔔'];
      const reels = [0, 1, 2].map(() => SYMBOLS[randInt(rng, 0, SYMBOLS.length)]);
      return {
        result: { reels },
        historyTag: reels[0] === reels[1] && reels[1] === reels[2] ? '777' : 'SPIN',
      };
    }

    case 'one_of_three': {
      const winningCup = randInt(rng, 0, 3);
      return {
        result: { winningCup },
        historyTag: `#${winningCup + 1}`,
      };
    }

    case 'rps': {
      const picks = ['rock', 'paper', 'scissors'];
      const housePick = picks[randInt(rng, 0, 3)];
      return {
        result: { housePick },
        historyTag: housePick,
      };
    }

    case 'mines': {
      const minesCount = 3;
      const mineIndices: number[] = [];
      while (mineIndices.length < minesCount) {
        const idx = randInt(rng, 0, 25);
        if (!mineIndices.includes(idx)) mineIndices.push(idx);
      }
      const safePool: number[] = [];
      for (let i = 0; i < 25; i++) {
        if (!mineIndices.includes(i)) safePool.push(i);
      }
      for (let i = safePool.length - 1; i > 0; i--) {
        const j = randInt(rng, 0, i + 1);
        const tmp = safePool[i];
        safePool[i] = safePool[j];
        safePool[j] = tmp;
      }
      const isBoom = randInt(rng, 0, 100) < 28;
      const safePickedCount = isBoom ? randInt(rng, 1, 3) : randInt(rng, 3, 6);
      const revealedSafe = safePool.slice(0, safePickedCount);
      const bustedIndex = isBoom ? mineIndices[0] : null;
      let prob = 1;
      for (let i = 0; i < safePickedCount; i++) {
        prob *= (25 - minesCount - i) / (25 - i);
      }
      const mult = isBoom ? 0 : Number(Math.max(1.12, 0.965 / prob).toFixed(2));
      return {
        result: { minesCount, mineIndices, revealedSafe, bustedIndex, mult },
        historyTag: isBoom ? 'BOOM' : `${mult.toFixed(2)}x`,
      };
    }
  }
}

function buildAutoTableState(gameId: AutoTableId, nowMs: number): PublicAutoTableState {
  const cfg = AUTO_TABLE_CONFIGS[gameId];
  const totalDuration = cfg.betDuration + cfg.revealDuration;
  const cycleMs = totalDuration * 1000;
  const shiftedMs = Math.max(0, nowMs - BASE_EPOCH_MS + cfg.offsetSec * 1000);
  const roundNumber = Math.floor(shiftedMs / cycleMs) + 1;
  const elapsed = Number(((shiftedMs % cycleMs) / 1000).toFixed(2));
  const phase: PublicAutoTableState['phase'] = elapsed >= cfg.betDuration ? 'reveal' : 'betting';

  const currentOutcome = computeTableOutcome(gameId, roundNumber);
  const history: string[] = [];
  const latestCompleted = phase === 'reveal' ? roundNumber : roundNumber - 1;
  for (let i = 0; i < 10; i++) {
    const r = latestCompleted - i;
    if (r >= 1) {
      history.push(computeTableOutcome(gameId, r).historyTag);
    }
  }

  return {
    gameId,
    roundId: `${gameId}_${roundNumber}`,
    roundNumber,
    phase,
    elapsed,
    betDuration: cfg.betDuration,
    totalDuration,
    mode: 'auto',
    result: phase === 'reveal' ? currentOutcome.result : null,
    history,
  };
}

export function computeDeterministicLiveSnapshot(nowMs = Date.now()): PublicLiveSnapshot {
  const table1 = buildTdTableState('table_1', nowMs);
  const table2 = buildTdTableState('table_2', nowMs);

  const tables = {} as Record<AutoTableId, PublicAutoTableState>;
  (Object.keys(AUTO_TABLE_CONFIGS) as AutoTableId[]).forEach((gameId) => {
    tables[gameId] = buildAutoTableState(gameId, nowMs);
  });

  return {
    serverTime: nowMs,
    connectedPlayers: 1,
    tigerDragon: {
      roundId: table1.roundId,
      roundNumber: table1.roundNumber,
      elapsed: table1.elapsed,
      duration: table1.duration,
      betCloseAt: table1.betCloseAt,
      revealAt: table1.revealAt,
      phase: table1.phase,
      mode: table1.mode,
      tigerCard: table1.tigerCard,
      dragonCard: table1.dragonCard,
      winner: table1.winner,
      history: table1.history,
    },
    tigerDragonTables: {
      table_1: table1,
      table_2: table2,
    },
    aviator: buildAviatorState(nowMs),
    tables,
  };
}
