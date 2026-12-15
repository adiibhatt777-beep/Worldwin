import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Eye,
  Flame,
  Lock,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { CardSuit, TigerDragonTableId } from '../../types/live';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';
import { CardObj, ChipSelector, PlayingCard, RANK_LABELS } from './PlayingCard';

type BetSpot = 'tiger' | 'tie' | 'dragon';

const BASE_ONLINE_PLAYERS = 300;
const UNLIMITED_TABLE_PLAYERS = 999999;

const TABLE_UI_META: Record<
  TigerDragonTableId,
  {
    title: string;
    subtitle: string;
    minBet: number;
    maxBet: number;
    maxPlayers: number;
    chips: number[];
  }
> = {
  table_1: {
    title: 'Table 1 · Standard Group',
    subtitle: '10 – 50,000 Coins · Unlimited Players',
    minBet: 10,
    maxBet: 50000,
    maxPlayers: UNLIMITED_TABLE_PLAYERS,
    chips: [10, 50, 100, 500, 1000, 5000, 10000],
  },
  table_2: {
    title: 'Table 2 · VIP High Roller',
    subtitle: '100 – 100,000 Coins · Unlimited Players',
    minBet: 100,
    maxBet: 100000,
    maxPlayers: UNLIMITED_TABLE_PLAYERS,
    chips: [100, 500, 1000, 5000, 10000, 25000, 50000],
  },
};

function floatToInt16Base64(samples: Float32Array): string {
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return window.btoa(bin);
}

function int16Base64ToFloat32(b64: string): Float32Array {
  const bin = window.atob(b64);
  const len = Math.floor(bin.length / 2);
  const out = new Float32Array(len);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export const TigerDragonGame: React.FC = () => {
  const {
    activeBalance,
    language,
    liveState,
    adminPreview,
    isAdmin,
    tdJoinedTableId,
    tdRoomMemberId,
    tdRoomError,
    joinTigerDragonTable,
    leaveTigerDragonTable,
    sendVoiceState,
    sendVoiceAudio,
    subscribeVoiceAudio,
    sendAdminLiveControl,
    playRoundMutation,
    notifyToast,
  } = useCasino();
  const t = useTranslator(language);

  const [selectedTableId, setSelectedTableId] = useState<TigerDragonTableId>('table_1');
  const activeTableMeta = TABLE_UI_META[selectedTableId];

  const tdTable = liveState?.tigerDragonTables?.[selectedTableId] || null;
  const td = tdTable || liveState?.tigerDragon;
  const elapsed = td?.elapsed ?? 0;
  const phase = td?.phase ?? 'betting';
  const roundId = td?.roundId ?? `${selectedTableId}_td_1`;
  const history = td?.history ?? [];
  const members = tdTable?.members ?? [];

  const minBet = tdTable?.minBet ?? activeTableMeta.minBet;
  const maxBet = tdTable?.maxBet ?? activeTableMeta.maxBet;

  const [selectedChip, setSelectedChip] = useState<number>(10);
  const [bets, setBets] = useState<Record<BetSpot, number>>({ tiger: 0, tie: 0, dragon: 0 });
  const [lastBets, setLastBets] = useState<Record<BetSpot, number>>({ tiger: 0, tie: 0, dragon: 0 });
  const [settledRoundId, setSettledRoundId] = useState<string>('');
  const [resultText, setResultText] = useState<string | null>(null);

  // Voice Chat & Per-Member Mute Mode State
  const [micOn, setMicOn] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [muteAllVoices, setMuteAllVoices] = useState(false);
  const [mutedPeerIds, setMutedPeerIds] = useState<Set<string>>(new Set());

  const betsRef = useRef(bets);
  betsRef.current = bets;
  const muteAllRef = useRef(muteAllVoices);
  muteAllRef.current = muteAllVoices;
  const mutedPeerIdsRef = useRef(mutedPeerIds);
  mutedPeerIdsRef.current = mutedPeerIds;

  // Web Audio Capture & Playback Refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const lastSpeakSentRef = useRef<boolean>(false);

  const stopMicCapture = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;
    try {
      captureCtxRef.current?.close();
    } catch {
      // Ignore
    }
    captureCtxRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    setMicOn(false);
    setIsSpeaking(false);
    setMicLevel(0);
    lastSpeakSentRef.current = false;
    sendVoiceState(false, false);
  }, [sendVoiceState]);

  // Join selected table room on mount / table switch, leave on unmount
  useEffect(() => {
    joinTigerDragonTable(selectedTableId);
  }, [selectedTableId, joinTigerDragonTable]);

  useEffect(() => {
    return () => {
      stopMicCapture();
      leaveTigerDragonTable();
      try {
        playbackCtxRef.current?.close();
      } catch {
        // Ignore
      }
      playbackCtxRef.current = null;
    };
  }, [leaveTigerDragonTable, stopMicCapture]);

  // Ensure selectedChip fits current table range when switching between Table 1 and Table 2
  useEffect(() => {
    if (selectedTableId === 'table_2') {
      setSelectedChip((c) => (c < 100 ? 100 : c));
      setLastBets({ tiger: 0, tie: 0, dragon: 0 });
    } else {
      setSelectedChip((c) => (c > 10000 ? 1000 : c));
      setLastBets({ tiger: 0, tie: 0, dragon: 0 });
    }
    setBets({ tiger: 0, tie: 0, dragon: 0 });
    setResultText(null);
  }, [selectedTableId]);

  // Subscribe to live voice audio packets from fellow table members
  useEffect(() => {
    const unsub = subscribeVoiceAudio((packet) => {
      if (packet.tableId !== selectedTableId) return;
      if (muteAllRef.current || mutedPeerIdsRef.current.has(packet.fromMemberId)) return;

      try {
        if (!playbackCtxRef.current) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          playbackCtxRef.current = new AudioCtx();
        }
        const ctx = playbackCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const floatData = int16Base64ToFloat32(packet.pcm16B64);
        if (floatData.length === 0) return;

        const audioBuf = ctx.createBuffer(1, floatData.length, packet.sampleRate || 16000);
        audioBuf.getChannelData(0).set(floatData);

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
        src.start(startAt);
        nextPlayTimeRef.current = startAt + audioBuf.duration;
      } catch {
        // Ignore decode errors
      }
    });

    return () => unsub();
  }, [selectedTableId, subscribeVoiceAudio]);

  const toggleMic = async () => {
    if (micOn) {
      stopMicCapture();
      notifyToast('Microphone muted.', 'gold');
      return;
    }

    if (tdJoinedTableId !== selectedTableId) {
      notifyToast('Join this table first to use voice mic.', 'red');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notifyToast('Microphone is not supported on this browser.', 'red');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      captureCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      setMicOn(true);
      sendVoiceState(true, false);
      notifyToast('Microphone ON — everyone at this table can hear you.', 'green');

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / input.length);
        const speakingNow = rms > 0.014;
        setMicLevel(Math.min(100, Math.round(rms * 450)));

        if (speakingNow !== lastSpeakSentRef.current) {
          lastSpeakSentRef.current = speakingNow;
          setIsSpeaking(speakingNow);
          sendVoiceState(true, speakingNow);
        }

        if (speakingNow) {
          const b64 = floatToInt16Base64(input);
          sendVoiceAudio(ctx.sampleRate || 16000, b64);
        }
      };
    } catch {
      stopMicCapture();
      notifyToast('Microphone permission denied. Allow mic access in browser settings.', 'red');
    }
  };

  const togglePeerMute = (memberId: string) => {
    setMutedPeerIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) {
        next.delete(memberId);
      } else {
        next.add(memberId);
      }
      return next;
    });
  };

  const handleSelectTable = (tableId: TigerDragonTableId) => {
    if (tableId === selectedTableId) return;
    if (micOn) stopMicCapture();
    casinoSound.playChip();
    setSelectedTableId(tableId);
  };

  const totalBet = bets.tiger + bets.tie + bets.dragon;
  const bettingOpen = phase === 'betting';

  // Reset per-round bets & banner when a new 20s round starts
  useEffect(() => {
    setResultText(null);
    setBets({ tiger: 0, tie: 0, dragon: 0 });
  }, [roundId]);

  // Sound cues at 13s bet lock & 16s simultaneous reveal + Tiger / Dragon Roar on winner reveal
  const prevPhaseRef = useRef(phase);
  const roaredRoundRef = useRef<string>('');
  useEffect(() => {
    if (prevPhaseRef.current !== phase) {
      if (phase === 'bet_closed') {
        casinoSound.playTick();
      } else if (phase === 'reveal') {
        casinoSound.playCard();
      }
      prevPhaseRef.current = phase;
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== 'reveal' || !td?.winner || roaredRoundRef.current === roundId) return;
    roaredRoundRef.current = roundId;
    if (td.winner === 'tiger') {
      casinoSound.playTigerRoar();
    } else if (td.winner === 'dragon') {
      casinoSound.playDragonRoar();
    } else {
      casinoSound.playWin();
    }
  }, [phase, td?.winner, roundId]);

  // Settle player's bets automatically when server broadcasts cards simultaneously at 16s
  useEffect(() => {
    if (
      phase !== 'reveal' ||
      !td?.tigerCard ||
      !td?.dragonCard ||
      !td?.winner ||
      settledRoundId === roundId
    ) {
      return;
    }

    setSettledRoundId(roundId);
    const active = betsRef.current;
    const betSum = active.tiger + active.tie + active.dragon;
    const winSide = td.winner;

    if (betSum <= 0) {
      setResultText(`${winSide.toUpperCase()} WINS`);
      return;
    }

    if (betSum < minBet || betSum > maxBet) {
      notifyToast(`Bet must be between ${formatChips(minBet)} and ${formatChips(maxBet)} on this table.`, 'red');
      return;
    }

    setLastBets({ ...active });
    let payout = 0;
    if (winSide === 'tiger') {
      payout = active.tiger * 2;
    } else if (winSide === 'dragon') {
      payout = active.dragon * 2;
    } else {
      payout = active.tie * 9 + active.tiger * 0.5 + active.dragon * 0.5;
    }
    payout = Number(payout.toFixed(2));

    const outcome: 'win' | 'loss' | 'tie' = payout > betSum ? 'win' : payout === betSum ? 'tie' : 'loss';
    playRoundMutation({
      gameId: 'tiger_dragon',
      betAmount: betSum,
      payoutAmount: payout,
      outcome,
      summary: `${selectedTableId.toUpperCase()} ${roundId}: Tiger(${td.tigerCard.rank}) vs Dragon(${td.dragonCard.rank}) -> ${winSide.toUpperCase()}`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > betSum) {
        window.setTimeout(() => casinoSound.playWin(), 520);
        setResultText(`${winSide.toUpperCase()} WINS! +${formatChips(payout)}`);
      } else if (payout > 0) {
        setResultText(`${winSide.toUpperCase()}! Returned ${formatChips(payout)}`);
      } else {
        if (winSide === 'tie') casinoSound.playLose();
        setResultText(`${winSide.toUpperCase()} WINS`);
      }
    });
  }, [phase, td, roundId, settledRoundId, minBet, maxBet, selectedTableId, playRoundMutation, notifyToast]);

  const placeChip = (spot: BetSpot) => {
    if (tdJoinedTableId !== selectedTableId) {
      notifyToast('Waiting to join table seat...', 'red');
      return;
    }
    if (!bettingOpen) {
      notifyToast('Betting closed at 13s! Wait for next round.', 'red');
      return;
    }
    if (selectedChip < minBet && totalBet + selectedChip < minBet) {
      notifyToast(`Minimum bet on this table is ${formatChips(minBet)} coins.`, 'red');
      return;
    }
    if (totalBet + selectedChip > maxBet) {
      notifyToast(`Maximum bet on this table is ${formatChips(maxBet)} coins.`, 'red');
      return;
    }
    if (totalBet + selectedChip > activeBalance) {
      notifyToast('Insufficient balance for this chip.', 'red');
      return;
    }
    casinoSound.playChip();
    setBets((prev) => ({ ...prev, [spot]: prev[spot] + selectedChip }));
  };

  const tigerCard: CardObj | null = td?.tigerCard
    ? { rank: td.tigerCard.rank, suit: td.tigerCard.suit as CardSuit }
    : null;
  const dragonCard: CardObj | null = td?.dragonCard
    ? { rank: td.dragonCard.rank, suit: td.dragonCard.suit as CardSuit }
    : null;
  const winner = td?.winner ?? null;

  const roundDuration = td?.duration ?? 20;
  const betCloseAt = td?.betCloseAt ?? 13;
  const revealAt = td?.revealAt ?? 16;

  const secondsLeftInPhase =
    phase === 'betting'
      ? Math.max(0, Math.ceil(betCloseAt - elapsed))
      : phase === 'bet_closed'
        ? Math.max(0, Math.ceil(revealAt - elapsed))
        : Math.max(0, Math.ceil(roundDuration - elapsed));

  const progressPct = Math.min(100, Math.round((elapsed / roundDuration) * 100));

  const adminTd = adminPreview?.tigerDragonTables?.[selectedTableId] || adminPreview?.tigerDragon;

  return (
    <div className="flex flex-col gap-4">
      {/* 2 Group Tables Selector (Unlimited Real Players + 300 Online Base) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(['table_1', 'table_2'] as TigerDragonTableId[]).map((tid) => {
          const meta = TABLE_UI_META[tid];
          const room = liveState?.tigerDragonTables?.[tid];
          const seated = room?.activePlayers ?? 0;
          const displayOnline = BASE_ONLINE_PLAYERS + seated;
          const isCurrent = selectedTableId === tid;
          const isJoined = tdJoinedTableId === tid;
          const isFull = false;

          return (
            <button
              key={tid}
              type="button"
              onClick={() => handleSelectTable(tid)}
              className={`relative overflow-hidden rounded-2xl border-2 p-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3 ${
                isCurrent
                  ? 'border-amber-300 bg-[#240909] shadow-[0_0_24px_rgba(245,158,11,0.28)]'
                  : 'border-amber-500/30 bg-[#1B0908] hover:border-amber-400/70'
              }`}
            >
              <img
                src="/assets/aistudio/IMG-20261207-WA0648_a2254844.jpg"
                alt=""
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 w-full h-full object-cover object-center animate-td-arena-breathe ${
                  isCurrent ? 'opacity-45' : 'opacity-25'
                }`}
              />
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 ${
                  isCurrent
                    ? 'bg-gradient-to-r from-[#2D0B0B]/85 via-[#1C0607]/65 to-[#130508]/85'
                    : 'bg-gradient-to-r from-[#1A0808]/90 via-[#150607]/80 to-[#110506]/90'
                }`}
              />

              <div className="relative z-10 space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-sm sm:text-base font-extrabold text-amber-300">
                    {meta.title}
                  </span>
                  {isJoined && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-300">
                      JOINED
                    </span>
                  )}
                  {isFull && (
                    <span className="px-2 py-0.5 rounded bg-red-500/25 border border-red-400/50 text-[10px] font-bold text-red-200">
                      FULL
                    </span>
                  )}
                </div>
                <div className="text-xs text-amber-100/80 font-mono-num">
                  Bet: <strong className="text-amber-300">{formatChips(meta.minBet)}</strong> –{' '}
                  <strong className="text-amber-300">{formatChips(meta.maxBet)}</strong> Coins
                </div>
              </div>

              <div className="relative z-10 shrink-0 text-right">
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-black/55 px-3 py-1.5 font-mono-num text-xs font-extrabold text-amber-200">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{displayOnline} Online</span>
                </div>
                <div className="text-[10px] text-amber-200/60 mt-1">Unlimited · Group Voice</div>
              </div>
            </button>
          );
        })}
      </div>

      {tdRoomError && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 px-4 py-2.5 text-xs font-semibold text-red-100">
          {tdRoomError}
        </div>
      )}

      {/* Synchronized 30s Clock & Roadmap Header */}
      <div className="rounded-xl border border-amber-500/30 bg-[#1B0908]/95 px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold tracking-wider ${
                phase === 'betting'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                  : phase === 'bet_closed'
                    ? 'bg-rose-500/25 text-rose-200 border border-rose-400/60'
                    : 'bg-amber-500/25 text-amber-200 border border-amber-400/60'
              }`}
            >
              {phase === 'betting' ? (
                <Clock className="w-3.5 h-3.5" />
              ) : phase === 'bet_closed' ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Flame className="w-3.5 h-3.5" />
              )}
              <span>
                {phase === 'betting'
                  ? `${t('betOpen')} (${secondsLeftInPhase}s)`
                  : phase === 'bet_closed'
                    ? `${t('betLocked')} (${secondsLeftInPhase}s)`
                    : `${t('cardsRevealed')} (${secondsLeftInPhase}s)`}
              </span>
            </div>
            <span className="font-mono-num text-xs text-amber-200/75">
              {elapsed.toFixed(0)}s / {roundDuration}s · {activeTableMeta.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {history.slice(0, 14).map((h, i) => (
              <span
                key={i}
                className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  h === 'tiger'
                    ? 'bg-amber-500 text-stone-950'
                    : h === 'dragon'
                      ? 'bg-sky-500 text-stone-950'
                      : 'bg-emerald-500 text-stone-950'
                }`}
              >
                {h === 'tiger' ? 'T' : h === 'dragon' ? 'D' : 'Tie'}
              </span>
            ))}
          </div>
        </div>

        {/* 20-second timeline bar with 13s bet close & 16s reveal markers */}
        <div className="relative h-2 rounded-full bg-black/65 overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              phase === 'betting'
                ? 'bg-gradient-to-r from-emerald-500 to-amber-400'
                : phase === 'bet_closed'
                  ? 'bg-rose-500'
                  : 'bg-amber-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
          <span className="absolute top-0 bottom-0 left-[65%] w-0.5 bg-white/60" title="13s Bet Close" />
          <span className="absolute top-0 bottom-0 left-[80%] w-0.5 bg-amber-300" title="16s Reveal" />
        </div>
      </div>

      {/* Admin-Only Secret Early Card Preview (Visible ONLY to verified Admin at t >= 5s) */}
      {isAdmin && adminTd && (
        <div className="rounded-xl border-2 border-rose-400/60 bg-gradient-to-r from-rose-950/90 via-[#2B0B0D] to-amber-950/80 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Eye className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <div className="font-bold text-amber-300">
                ADMIN LIVE CONTROL · {selectedTableId.toUpperCase()} ({adminTd.mode.toUpperCase()})
              </div>
              {adminTd.earlyRevealReady && adminTd.tigerCard && adminTd.dragonCard ? (
                <div className="text-amber-100 font-mono-num">
                  5s Preview: Tiger={adminTd.tigerCard.rank} vs Dragon={adminTd.dragonCard.rank} (
                  {adminTd.winner?.toUpperCase()})
                </div>
              ) : (
                <div className="text-amber-200/75">
                  Early cards unlock for Admin at 5s ({Math.max(0, Math.ceil(5 - elapsed))}s)...
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() =>
                sendAdminLiveControl({
                  target: 'tiger_dragon',
                  tableId: selectedTableId,
                  mode: adminTd.mode === 'auto' ? 'manual' : 'auto',
                })
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                adminTd.mode === 'auto'
                  ? 'bg-emerald-500 text-stone-950'
                  : 'bg-amber-500 text-stone-950'
              }`}
            >
              Mode: {adminTd.mode.toUpperCase()}
            </button>
            {(['tiger', 'dragon', 'tie'] as BetSpot[]).map((side) => (
              <button
                key={side}
                disabled={phase === 'reveal'}
                onClick={() =>
                  sendAdminLiveControl({
                    target: 'tiger_dragon',
                    tableId: selectedTableId,
                    mode: 'manual',
                    manualWinner: side,
                  })
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold uppercase cursor-pointer border disabled:opacity-40 ${
                  adminTd.manualWinner === side
                    ? 'bg-rose-500 text-white border-amber-300'
                    : 'bg-black/50 text-amber-200 border-amber-500/35 hover:border-amber-300'
                }`}
              >
                Force {side}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Felt Arena */}
      <div className="rounded-2xl border border-amber-500/35 bg-[#0A131A] p-4 sm:p-6 shadow-2xl relative overflow-hidden">
        {/* Animated Dragon vs Tiger Table Background Picture */}
        <img
          src="/assets/aistudio/IMG-20261207-WA0648_a2254844.jpg"
          alt="Dragon vs Tiger Table Arena"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-75 animate-td-arena-breathe"
        />
        {/* Animated Dragon Lightning (Left) vs Tiger Fire (Right) Clash Aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-td-energy-pulse"
          style={{
            background:
              phase === 'reveal'
                ? 'radial-gradient(circle at 22% 45%, rgba(56,189,248,0.36), transparent 44%), radial-gradient(circle at 78% 45%, rgba(245,158,11,0.36), transparent 44%)'
                : 'radial-gradient(circle at 22% 45%, rgba(56,189,248,0.22), transparent 42%), radial-gradient(circle at 78% 45%, rgba(245,158,11,0.22), transparent 42%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-td-lightning-flash"
          style={{
            background:
              'radial-gradient(ellipse at 50% 22%, rgba(186,230,253,0.22), transparent 55%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#091118]/50 via-[#0E1318]/30 to-[#0B0605]/72"
        />

        <div className="relative z-10 grid grid-cols-3 items-center gap-2 sm:gap-6 max-w-3xl mx-auto py-2">
          <div className="flex flex-col items-center gap-2">
            <span className="font-display text-sm sm:text-base font-bold text-amber-300 tracking-wider drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {t('tiger')}
            </span>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
              {phase === 'reveal' && winner === 'tiger' && (
                <div className="animate-td-winner-pop relative w-16 h-16 sm:w-22 sm:h-28 rounded-xl overflow-hidden border-2 border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.75)] bg-black/75 shrink-0">
                  <img
                    src="/src/assets/images/tiger_win_portrait_1796627650823.jpg"
                    alt="Tiger Wins"
                    className="w-full h-full object-cover animate-td-arena-breathe"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent py-0.5 text-center text-[9px] sm:text-[10px] font-extrabold tracking-wider text-amber-300">
                    TIGER WIN!
                  </div>
                </div>
              )}
              <PlayingCard card={tigerCard} faceDown={!tigerCard} highlight={winner === 'tiger' ? 'gold' : undefined} />
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 text-center">
            <div className="w-14 h-14 rounded-full bg-gradient-to-b from-amber-400 to-red-700 border-2 border-amber-200 flex items-center justify-center shadow-lg">
              <span className="font-display font-extrabold text-sm text-white">
                {phase === 'reveal' ? 'OPEN' : `${secondsLeftInPhase}s`}
              </span>
            </div>
            {resultText && (
              <div className="px-3 py-1 rounded-lg bg-black/80 border border-amber-400/50 text-amber-300 font-bold text-xs sm:text-sm">
                {resultText}
              </div>
            )}
            <div className="flex items-center gap-1 text-[11px] text-amber-100/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {formatChips(minBet)}–{formatChips(maxBet)} Limit · {revealAt}s Reveal
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            <span className="font-display text-sm sm:text-base font-bold text-sky-300 tracking-wider drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {t('dragon')}
            </span>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
              <PlayingCard card={dragonCard} faceDown={!dragonCard} highlight={winner === 'dragon' ? 'blue' : undefined} />
              {phase === 'reveal' && winner === 'dragon' && (
                <div className="animate-td-winner-pop relative w-16 h-16 sm:w-22 sm:h-28 rounded-xl overflow-hidden border-2 border-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.75)] bg-black/75 shrink-0">
                  <img
                    src="/src/assets/images/dragon_win_portrait_1796627651335.jpg"
                    alt="Dragon Wins"
                    className="w-full h-full object-cover animate-td-arena-breathe"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent py-0.5 text-center text-[9px] sm:text-[10px] font-extrabold tracking-wider text-sky-300">
                    DRAGON WIN!
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Betting Zones */}
        <div className="relative z-10 grid grid-cols-3 gap-3 sm:gap-4 mt-5 max-w-3xl mx-auto">
          <button
            onClick={() => placeChip('tiger')}
            disabled={!bettingOpen}
            className={`group rounded-2xl border-2 p-3 sm:p-5 text-center transition-all cursor-pointer disabled:opacity-75 backdrop-blur-[2px] ${
              winner === 'tiger'
                ? 'border-amber-300 bg-amber-500/30 shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                : 'border-amber-500/45 bg-[#2A0E06]/65 hover:border-amber-400 hover:bg-[#3A1408]/75'
            }`}
          >
            <div className="font-display text-base sm:text-xl font-extrabold text-amber-300">{t('tiger')}</div>
            <div className="text-xs text-amber-200/80 mt-0.5">Pays 1 : 1</div>
            <div className="mt-3 inline-flex items-center justify-center min-w-[72px] px-3 py-1 rounded-full bg-black/60 border border-amber-400/45 font-mono-num text-sm font-bold text-amber-200">
              {formatChips(bets.tiger)}
            </div>
          </button>

          <button
            onClick={() => placeChip('tie')}
            disabled={!bettingOpen}
            className={`group rounded-2xl border-2 p-3 sm:p-5 text-center transition-all cursor-pointer disabled:opacity-75 backdrop-blur-[2px] ${
              winner === 'tie'
                ? 'border-emerald-300 bg-emerald-500/30 shadow-[0_0_24px_rgba(16,185,129,0.45)]'
                : 'border-emerald-500/45 bg-[#072318]/65 hover:border-emerald-400 hover:bg-[#0B3323]/75'
            }`}
          >
            <div className="font-display text-base sm:text-xl font-extrabold text-emerald-300">{t('tie')}</div>
            <div className="text-xs text-emerald-200/80 mt-0.5">Pays 8 : 1</div>
            <div className="mt-3 inline-flex items-center justify-center min-w-[72px] px-3 py-1 rounded-full bg-black/60 border border-emerald-400/45 font-mono-num text-sm font-bold text-emerald-200">
              {formatChips(bets.tie)}
            </div>
          </button>

          <button
            onClick={() => placeChip('dragon')}
            disabled={!bettingOpen}
            className={`group rounded-2xl border-2 p-3 sm:p-5 text-center transition-all cursor-pointer disabled:opacity-75 backdrop-blur-[2px] ${
              winner === 'dragon'
                ? 'border-sky-300 bg-sky-500/30 shadow-[0_0_24px_rgba(56,189,248,0.45)]'
                : 'border-sky-500/45 bg-[#071D2B]/65 hover:border-sky-400 hover:bg-[#0B2B3F]/75'
            }`}
          >
            <div className="font-display text-base sm:text-xl font-extrabold text-sky-300">{t('dragon')}</div>
            <div className="text-xs text-sky-200/80 mt-0.5">Pays 1 : 1</div>
            <div className="mt-3 inline-flex items-center justify-center min-w-[72px] px-3 py-1 rounded-full bg-black/60 border border-sky-400/45 font-mono-num text-sm font-bold text-sky-200">
              {formatChips(bets.dragon)}
            </div>
          </button>
        </div>
      </div>

      {/* Controls & Chips Dock */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#1B0908]/95 p-4 flex flex-col lg:flex-row items-center justify-between gap-4">
        <ChipSelector
          selected={selectedChip}
          onSelect={setSelectedChip}
          disabled={!bettingOpen}
          values={activeTableMeta.chips}
        />

        <div className="flex items-center gap-2.5 flex-wrap justify-center">
          <button
            onClick={() => setBets({ tiger: 0, tie: 0, dragon: 0 })}
            disabled={!bettingOpen || totalBet === 0}
            className="px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer"
          >
            {t('clear')}
          </button>
          <button
            onClick={() => {
              const sum = lastBets.tiger + lastBets.tie + lastBets.dragon;
              if (sum < minBet || sum > maxBet) {
                notifyToast(`Rebet must be between ${formatChips(minBet)} and ${formatChips(maxBet)}.`, 'red');
                return;
              }
              if (sum > activeBalance) {
                notifyToast('Insufficient balance to rebet.', 'red');
                return;
              }
              casinoSound.playChip();
              setBets({ ...lastBets });
            }}
            disabled={!bettingOpen}
            className="flex items-center gap-1 px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('rebet')}</span>
          </button>
          <button
            onClick={() => {
              if (totalBet === 0) return;
              if (totalBet * 2 > maxBet) {
                notifyToast(`Table max bet is ${formatChips(maxBet)} coins.`, 'red');
                return;
              }
              if (totalBet * 2 > activeBalance) {
                notifyToast('Insufficient balance to double.', 'red');
                return;
              }
              casinoSound.playChip();
              setBets({ tiger: bets.tiger * 2, tie: bets.tie * 2, dragon: bets.dragon * 2 });
            }}
            disabled={!bettingOpen || totalBet === 0}
            className="px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer"
          >
            {t('double')}
          </button>
          <div className="px-5 py-2.5 rounded-xl border border-amber-400/40 bg-black/60 text-amber-200 font-mono-num text-xs font-extrabold">
            {bettingOpen
              ? `BET: ${formatChips(totalBet)} / ${formatChips(maxBet)}`
              : phase === 'bet_closed'
                ? `BETS LOCKED · REVEALING AT ${revealAt}s`
                : 'ROUND SETTLED'}
          </div>
        </div>
      </div>

      {/* Live Group Voice Chat & Per-Player Mute Controls */}
      <div className="rounded-2xl border border-amber-500/35 bg-[#1B0908]/95 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-amber-400" />
            <div>
              <div className="text-xs sm:text-sm font-display font-bold text-amber-200">
                Table Voice Chat · {BASE_ONLINE_PLAYERS + members.length} Online (Unlimited Players)
              </div>
              <div className="text-[11px] text-amber-200/65">
                Speak via Microphone, listen to group players, or mute anyone individually.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition border ${
                micOn
                  ? 'bg-emerald-500 text-stone-950 border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                  : 'bg-black/55 text-amber-200 border-amber-500/40 hover:border-amber-300'
              }`}
            >
              {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-red-400" />}
              <span>{micOn ? (isSpeaking ? 'Speaking Live...' : 'Mic ON') : 'Mic OFF (Tap to Speak)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMuteAllVoices((m) => !m);
                notifyToast(!muteAllVoices ? 'All table voices muted.' : 'Table voices unmuted.', 'gold');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer border transition ${
                muteAllVoices
                  ? 'bg-red-950/70 text-red-200 border-red-400/50'
                  : 'bg-black/55 text-emerald-200 border-emerald-500/35 hover:border-emerald-300'
              }`}
            >
              {muteAllVoices ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              <span>{muteAllVoices ? 'All Muted' : 'Speaker ON'}</span>
            </button>
          </div>
        </div>

        {/* Live Mic Input Level Meter when Mic is ON */}
        {micOn && (
          <div className="flex items-center gap-2 text-[11px] text-emerald-300 font-mono-num">
            <span>Mic Level:</span>
            <div className="flex-1 h-1.5 rounded-full bg-black/65 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>
        )}

        {/* Active Players Roster with Individual Mute Mode Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
          {members.map((m) => {
            const isSelf = m.memberId === tdRoomMemberId;
            const peerMuted = mutedPeerIds.has(m.memberId);
            return (
              <div
                key={m.memberId}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  m.isSpeaking
                    ? 'border-emerald-400 bg-emerald-950/45 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                    : 'border-amber-500/25 bg-black/45'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      m.isSpeaking
                        ? 'bg-emerald-400 animate-ping'
                        : m.micOn
                          ? 'bg-emerald-400'
                          : 'bg-stone-500'
                    }`}
                  />
                  <span className="font-semibold text-amber-100 truncate">
                    {m.displayName} {isSelf ? '(You)' : ''}
                  </span>
                </div>

                {isSelf ? (
                  <span className="text-[10px] font-bold text-amber-300 shrink-0">
                    {micOn ? 'MIC ON' : 'MUTED'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => togglePeerMute(m.memberId)}
                    title={peerMuted ? 'Unmute this player' : 'Mute this player'}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer border shrink-0 ${
                      peerMuted
                        ? 'bg-red-950/70 text-red-200 border-red-400/50'
                        : 'bg-black/50 text-emerald-300 border-emerald-500/35 hover:border-emerald-300'
                    }`}
                  >
                    {peerMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    <span>{peerMuted ? 'Muted' : 'Mute'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="tiger_dragon"
        livePhaseLabel={
          phase === 'betting'
            ? `BET OPEN ${secondsLeftInPhase}s`
            : phase === 'bet_closed'
              ? `LOCKED ${secondsLeftInPhase}s`
              : `REVEAL ${secondsLeftInPhase}s`
        }
        liveResultText={
          winner && tigerCard && dragonCard
            ? `${winner.toUpperCase()} WON · T:${RANK_LABELS[tigerCard.rank]} vs D:${RANK_LABELS[dragonCard.rank]}`
            : history[0]
              ? `Last Winner: ${history[0].toUpperCase()}`
              : `Waiting for Reveal (${revealAt}s)`
        }
        historyItems={history.map((h) => ({
          label: h === 'tiger' ? 'TIGER' : h === 'dragon' ? 'DRAGON' : 'TIE',
          tone: h === 'tiger' ? 'gold' : h === 'dragon' ? 'blue' : 'green',
        }))}
        currentStake={totalBet}
        potentialPayout={
          totalBet > 0
            ? Math.max(bets.tiger * 2, bets.dragon * 2, bets.tie * 9)
            : undefined
        }
      />
    </div>
  );
};
