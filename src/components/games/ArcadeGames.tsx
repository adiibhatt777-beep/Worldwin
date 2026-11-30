import React, { useEffect, useRef, useState } from 'react';
import { Car, Cherry, Clock, Gem, Hand, Trees } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { GameId } from '../../types/casino';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';

// 1. Fruit Line 777 Slots (Auto Synchronized Rounds)
export const FruitLineGame: React.FC = () => {
  const { activeBalance, liveState, playRoundMutation, notifyToast } = useCasino();
  const tbl = liveState?.tables?.fruit_line;
  const roundId = tbl?.roundId ?? 'fruit_line_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 12;
  const history = tbl?.history ?? [];

  const [bet, setBet] = useState(10);
  const [lockedBet, setLockedBet] = useState(0);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const lockedBetRef = useRef(lockedBet);
  lockedBetRef.current = lockedBet;

  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 16) - elapsed));

  useEffect(() => {
    setLockedBet(0);
    setMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { reels?: string[] } | null | undefined;
  const SPIN_POOL = ['7️⃣', '🍒', '🍋', '🍉', '🍇', '🔔'];
  const tickIdx = Math.floor(elapsed * 5);
  const spinningReels = [
    SPIN_POOL[tickIdx % SPIN_POOL.length],
    SPIN_POOL[(tickIdx + 2) % SPIN_POOL.length],
    SPIN_POOL[(tickIdx + 4) % SPIN_POOL.length],
  ];
  const reels = phase === 'reveal' && reveal?.reels ? reveal.reels : spinningReels;

  useEffect(() => {
    if (phase !== 'reveal' || !reveal?.reels || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const active = lockedBetRef.current;
    const next = reveal.reels;
    if (active <= 0) {
      setMsg(`Result [${next.join(' ')}]`);
      return;
    }

    let payout = 0;
    if (next[0] === next[1] && next[1] === next[2]) {
      payout = next[0] === '7️⃣' ? active * 15 : active * 8;
    } else if (next[0] === next[1] || next[1] === next[2] || next[0] === next[2]) {
      payout = Number((active * 1.8).toFixed(2));
    }

    playRoundMutation({
      gameId: 'fruit_line',
      betAmount: active,
      payoutAmount: payout,
      outcome: payout > active ? 'win' : 'loss',
      summary: `Auto Round ${roundId}: [${next.join(' ')}]`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setMsg(`JACKPOT LINE! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setMsg('No Match — Next Spin Ready');
      }
    });
  }, [phase, reveal, roundId, settledRoundId, playRoundMutation]);

  const lockSpinBet = () => {
    if (!bettingOpen) return;
    if (bet > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setLockedBet(bet);
    setMsg(`Bet ${formatChips(bet)} locked for auto spin!`);
  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_top,#3D121A_0%,#1D080D_70%,#100407_100%)] p-6 text-center space-y-5 shadow-2xl">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `SPIN RESULT (${secondsLeft}s)`}
          </span>
          <span className="font-mono-num text-amber-200/70">{roundId}</span>
        </div>

        <div className="flex items-center justify-center gap-2 text-amber-300 font-display text-xl font-bold">
          <Cherry className="w-5 h-5 text-rose-400" />
          <span>FRUIT LINE 777</span>
        </div>

        <div className="grid grid-cols-3 gap-3 bg-black/55 p-4 rounded-2xl border-2 border-amber-500/50">
          {reels.map((sym, i) => (
            <div
              key={i}
              className={`h-24 rounded-xl bg-gradient-to-b from-amber-50 to-amber-100 flex items-center justify-center text-4xl sm:text-5xl shadow-inner transition-transform ${
                bettingOpen ? 'scale-[0.98]' : 'scale-105 ring-2 ring-amber-400'
              }`}
            >
              {sym}
            </div>
          ))}
        </div>

        {msg && <div className="text-sm font-bold text-amber-300 bg-black/60 py-2 px-4 rounded-xl inline-block">{msg}</div>}

        <div className="flex items-center justify-center gap-2 flex-wrap">
          {[10, 50, 100, 500, 1000].map((v) => (
            <button
              key={v}
              disabled={!bettingOpen}
              onClick={() => {
                casinoSound.playChip();
                setBet(v);
              }}
              className={`px-4 py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                bet === v ? 'bg-amber-500 text-stone-950 border-amber-300' : 'bg-black/40 text-amber-200 border-amber-500/30'
              }`}
            >
              {v}
            </button>
          ))}
        </div>

        <button
          onClick={lockSpinBet}
          disabled={!bettingOpen || lockedBet > 0}
          className="w-full py-3.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-display font-extrabold text-base tracking-wider shadow-lg cursor-pointer disabled:opacity-50"
        >
          {lockedBet > 0
            ? `LOCKED ${formatChips(lockedBet)} · REVEAL IN ${secondsLeft}s`
            : bettingOpen
              ? `PLACE AUTO BET (${formatChips(bet)})`
              : 'REVEALING RESULT...'}
        </button>
      </div>

      <GameLivePanel
        gameId="fruit_line"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `SPIN ${secondsLeft}s`}
        liveResultText={
          phase === 'reveal' && reveal?.reels
            ? `Reels: ${reveal.reels.join(' ')}`
            : history[0]
              ? `Last Line: ${history[0]}`
              : 'Reels Ready'
        }
        historyItems={history.map((h) => ({ label: h, tone: 'gold' }))}
        currentStake={lockedBet}
        potentialPayout={lockedBet > 0 ? lockedBet * 15 : undefined}
      />
    </div>
  );
};

// 2. Rock! Paper! Scissors! (Auto Synchronized Rounds)
type RpsPick = 'rock' | 'paper' | 'scissors';
const RPS_EMOJI: Record<RpsPick, string> = { rock: '✊', paper: '✋', scissors: '✌️' };

export const RockPaperScissorsGame: React.FC = () => {
  const { activeBalance, liveState, playRoundMutation, notifyToast } = useCasino();
  const tbl = liveState?.tables?.rps;
  const roundId = tbl?.roundId ?? 'rps_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 12;
  const history = tbl?.history ?? [];

  const [bet, setBet] = useState(10);
  const [picked, setPicked] = useState<RpsPick | null>(null);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const pickedRef = useRef<{ pick: RpsPick | null; bet: number }>({ pick: null, bet: 10 });
  pickedRef.current = { pick: picked, bet };

  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 16) - elapsed));

  useEffect(() => {
    setPicked(null);
    setResultMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { housePick?: RpsPick } | null | undefined;

  useEffect(() => {
    if (phase !== 'reveal' || !reveal?.housePick || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const house = reveal.housePick;
    const { pick, bet: activeBet } = pickedRef.current;

    if (!pick) {
      setResultMsg(`House threw ${RPS_EMOJI[house]} ${house.toUpperCase()}`);
      return;
    }

    let outcome: 'win' | 'loss' | 'tie' = 'loss';
    let payout = 0;
    if (pick === house) {
      outcome = 'tie';
      payout = activeBet;
    } else if (
      (pick === 'rock' && house === 'scissors') ||
      (pick === 'paper' && house === 'rock') ||
      (pick === 'scissors' && house === 'paper')
    ) {
      outcome = 'win';
      payout = Number((activeBet * 1.95).toFixed(2));
    }

    playRoundMutation({
      gameId: 'rps',
      betAmount: activeBet,
      payoutAmount: payout,
      outcome,
      summary: `Auto Round ${roundId}: ${pick.toUpperCase()} vs ${house.toUpperCase()}`,
    }).then((ok) => {
      if (!ok) return;
      if (outcome === 'win') {
        casinoSound.playWin();
        setResultMsg(`YOU WIN +${formatChips(payout)}`);
      } else if (outcome === 'tie') {
        setResultMsg('DRAW — Stake Returned');
      } else {
        casinoSound.playLose();
        setResultMsg('HOUSE WINS');
      }
    });
  }, [phase, reveal, roundId, settledRoundId, playRoundMutation]);

  const choose = (p: RpsPick) => {
    if (!bettingOpen) return;
    if (bet > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playCard();
    setPicked(p);
    setResultMsg(`Locked ${p.toUpperCase()} (${formatChips(bet)})`);
  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_top,#2B1330_0%,#16091A_70%,#0E0510_100%)] p-6 text-center space-y-5 shadow-2xl">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `REVEALED (${secondsLeft}s)`}
          </span>
          <span className="font-mono-num text-amber-200/70">{roundId}</span>
        </div>

        <div className="flex items-center justify-center gap-2 text-amber-300 font-display text-xl font-bold">
          <Hand className="w-5 h-5 text-amber-400" />
          <span>ROCK · PAPER · SCISSORS</span>
        </div>

        {phase === 'reveal' && reveal?.housePick && (
          <div className="flex items-center justify-center gap-8 py-3 bg-black/45 rounded-2xl border border-amber-500/25">
            <div>
              <div className="text-xs text-amber-200/70">YOU</div>
              <div className="text-4xl mt-1">{picked ? RPS_EMOJI[picked] : '—'}</div>
            </div>
            <div className="font-display font-bold text-amber-400">VS</div>
            <div>
              <div className="text-xs text-amber-200/70">HOUSE</div>
              <div className="text-4xl mt-1">{RPS_EMOJI[reveal.housePick]}</div>
            </div>
          </div>
        )}

        {resultMsg && <div className="text-sm font-bold text-amber-300">{resultMsg}</div>}

        <div className="flex items-center justify-center gap-2 flex-wrap">
          {[10, 50, 100, 500, 1000].map((v) => (
            <button
              key={v}
              disabled={!bettingOpen}
              onClick={() => {
                casinoSound.playChip();
                setBet(v);
              }}
              className={`px-3.5 py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                bet === v ? 'bg-amber-500 text-stone-950 border-amber-300' : 'bg-black/40 text-amber-200 border-amber-500/30'
              }`}
            >
              {v}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {(['rock', 'paper', 'scissors'] as RpsPick[]).map((p) => (
            <button
              key={p}
              disabled={!bettingOpen}
              onClick={() => choose(p)}
              className={`rounded-2xl border-2 p-4 transition cursor-pointer ${
                picked === p
                  ? 'border-amber-300 bg-amber-500/25'
                  : 'border-amber-400/40 bg-black/40 hover:border-amber-300'
              }`}
            >
              <div className="text-4xl">{RPS_EMOJI[p]}</div>
              <div className="mt-2 text-xs font-bold uppercase text-amber-200">{p}</div>
            </button>
          ))}
        </div>
      </div>

      <GameLivePanel
        gameId="rps"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `RESULT ${secondsLeft}s`}
        liveResultText={
          phase === 'reveal' && reveal?.housePick
            ? `House: ${RPS_EMOJI[reveal.housePick]} ${reveal.housePick.toUpperCase()}`
            : history[0]
              ? `Last House: ${history[0].toUpperCase()}`
              : 'Pick Your Hand'
        }
        historyItems={history.map((h) => ({ label: h.toUpperCase(), tone: 'gold' }))}
        currentStake={picked ? bet : 0}
        potentialPayout={picked ? Number((bet * 1.95).toFixed(2)) : undefined}
      />
    </div>
  );
};

// 3. One of Three (Diamond Bell - Auto Synchronized)
export const OneOfThreeGame: React.FC = () => {
  const { activeBalance, liveState, playRoundMutation, notifyToast } = useCasino();
  const tbl = liveState?.tables?.one_of_three;
  const roundId = tbl?.roundId ?? 'one_of_three_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 12;
  const history = tbl?.history ?? [];

  const [bet, setBet] = useState(10);
  const [pickedCup, setPickedCup] = useState<number | null>(null);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const pickRef = useRef<{ cup: number | null; bet: number }>({ cup: null, bet: 10 });
  pickRef.current = { cup: pickedCup, bet };

  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 16) - elapsed));

  useEffect(() => {
    setPickedCup(null);
    setMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { winningCup?: number } | null | undefined;
  const winningCup = phase === 'reveal' && reveal?.winningCup !== undefined ? reveal.winningCup : null;

  useEffect(() => {
    if (phase !== 'reveal' || reveal?.winningCup === undefined || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const winCup = reveal.winningCup;
    const { cup, bet: activeBet } = pickRef.current;

    if (cup === null) {
      setMsg(`Diamond was under Bell #${winCup + 1}`);
      return;
    }

    const won = cup === winCup;
    const payout = won ? Number((activeBet * 2.85).toFixed(2)) : 0;

    playRoundMutation({
      gameId: 'one_of_three',
      betAmount: activeBet,
      payoutAmount: payout,
      outcome: won ? 'win' : 'loss',
      summary: `Auto Round ${roundId}: Picked #${cup + 1} (Diamond #${winCup + 1})`,
    }).then((ok) => {
      if (!ok) return;
      if (won) {
        casinoSound.playWin();
        setMsg(`DIAMOND FOUND! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setMsg(`Empty Bell — Diamond was under #${winCup + 1}`);
      }
    });
  }, [phase, reveal, roundId, settledRoundId, playRoundMutation]);

  const chooseBell = (idx: number) => {
    if (!bettingOpen) return;
    if (bet > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setPickedCup(idx);
    setMsg(`Locked Bell #${idx + 1} (${formatChips(bet)})`);
  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_top,#3A1F08_0%,#1B0E05_70%,#0F0703_100%)] p-6 text-center space-y-5 shadow-2xl">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `REVEALED (${secondsLeft}s)`}
          </span>
          <span className="font-mono-num text-amber-200/70">{roundId}</span>
        </div>

        <div className="flex items-center justify-center gap-2 text-amber-300 font-display text-xl font-bold">
          <Gem className="w-5 h-5 text-sky-300" />
          <span>ONE OF THREE (2.85×)</span>
        </div>

        <div className="flex items-center justify-center gap-2 flex-wrap">
          {[10, 50, 100, 500, 1000].map((v) => (
            <button
              key={v}
              disabled={!bettingOpen}
              onClick={() => {
                casinoSound.playChip();
                setBet(v);
              }}
              className={`px-3.5 py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                bet === v ? 'bg-amber-500 text-stone-950 border-amber-300' : 'bg-black/40 text-amber-200 border-amber-500/30'
              }`}
            >
              {v}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-4 py-3">
          {[0, 1, 2].map((idx) => {
            const isDiamond = winningCup === idx;
            const isPicked = pickedCup === idx;
            return (
              <button
                key={idx}
                disabled={!bettingOpen}
                onClick={() => chooseBell(idx)}
                className={`rounded-2xl border-2 p-5 transition cursor-pointer ${
                  isPicked && isDiamond
                    ? 'border-emerald-400 bg-emerald-500/20'
                    : isPicked
                      ? 'border-amber-300 bg-amber-500/20'
                      : 'border-amber-500/40 bg-black/40 hover:border-amber-300 hover:-translate-y-1'
                }`}
              >
                <div className="text-4xl">{winningCup !== null ? (isDiamond ? '💎' : '❌') : '🔔'}</div>
                <div className="mt-2 text-xs font-bold text-amber-200">Bell #{idx + 1}</div>
              </button>
            );
          })}
        </div>

        {msg && <div className="text-sm font-bold text-amber-300">{msg}</div>}
      </div>

      <GameLivePanel
        gameId="one_of_three"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `REVEAL ${secondsLeft}s`}
        liveResultText={
          winningCup !== null
            ? `Diamond under Bell #${winningCup + 1}`
            : history[0]
              ? `Last Diamond: ${history[0].toUpperCase()}`
              : 'Select a Bell'
        }
        historyItems={history.map((h) => ({ label: h.toUpperCase(), tone: 'blue' }))}
        currentStake={pickedCup !== null ? bet : 0}
        potentialPayout={pickedCup !== null ? Number((bet * 2.85).toFixed(2)) : undefined}
      />
    </div>
  );
};

// 4. Multiplier Wheel Arena (Car Roulette & Zoo Roulette - Auto Synchronized)
interface WheelItem {
  id: string;
  label: string;
  emoji: string;
  mult: number;
}

const CAR_ITEMS: WheelItem[] = [
  { id: 'ferrari', label: 'Ferrari', emoji: '🏎️', mult: 15 },
  { id: 'lambo', label: 'Lambo', emoji: '⚡', mult: 10 },
  { id: 'bmw', label: 'BMW', emoji: '🚙', mult: 5 },
  { id: 'benz', label: 'Mercedes', emoji: '🚘', mult: 5 },
  { id: 'audi', label: 'Audi', emoji: '🚗', mult: 3 },
  { id: 'vw', label: 'VW', emoji: '🚕', mult: 3 },
];

const ZOO_ITEMS: WheelItem[] = [
  { id: 'lion', label: 'Lion', emoji: '🦁', mult: 12 },
  { id: 'eagle', label: 'Eagle', emoji: '🦅', mult: 8 },
  { id: 'panda', label: 'Panda', emoji: '🐼', mult: 6 },
  { id: 'monkey', label: 'Monkey', emoji: '🐒', mult: 4 },
  { id: 'rabbit', label: 'Rabbit', emoji: '🐇', mult: 3 },
  { id: 'turtle', label: 'Turtle', emoji: '🐢', mult: 3 },
];

export const WheelPickerGame: React.FC<{ mode: 'car_roulette' | 'zoo_roulette' }> = ({ mode }) => {
  const { activeBalance, liveState, playRoundMutation, notifyToast } = useCasino();
  const items = mode === 'car_roulette' ? CAR_ITEMS : ZOO_ITEMS;
  const tbl = liveState?.tables?.[mode];
  const roundId = tbl?.roundId ?? `${mode}_1`;
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 14;
  const history = tbl?.history ?? [];

  const [betPerSlot, setBetPerSlot] = useState(10);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const stateRef = useRef({ selectedIds, betPerSlot });
  stateRef.current = { selectedIds, betPerSlot };

  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 18) - elapsed));

  useEffect(() => {
    setSelectedIds([]);
    setMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { winnerId?: string; mult?: number } | null | undefined;
  const landedId = phase === 'reveal' ? reveal?.winnerId || null : null;
  const sweepIdx = Math.floor(elapsed * 2) % items.length;
  const activeSweepId = bettingOpen && secondsLeft <= 3 ? items[sweepIdx].id : null;

  useEffect(() => {
    if (phase !== 'reveal' || !reveal?.winnerId || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const picked = items.find((i) => i.id === reveal.winnerId) || items[0];
    const { selectedIds: picks, betPerSlot: stake } = stateRef.current;
    const totalBet = picks.length * stake;

    if (totalBet <= 0) {
      setMsg(`Landed on ${picked.emoji} ${picked.label} (${picked.mult}×)`);
      return;
    }

    const won = picks.includes(picked.id);
    const payout = won ? Number((stake * picked.mult).toFixed(2)) : 0;

    playRoundMutation({
      gameId: mode as GameId,
      betAmount: totalBet,
      payoutAmount: payout,
      outcome: payout > totalBet ? 'win' : 'loss',
      summary: `Auto Round ${roundId}: ${picked.label} (${picked.mult}x)`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setMsg(`${picked.emoji} ${picked.label} (${picked.mult}×)! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setMsg(`Landed on ${picked.emoji} ${picked.label}`);
      }
    });
  }, [phase, reveal, roundId, settledRoundId, items, mode, playRoundMutation]);

  const toggleSlot = (id: string) => {
    if (!bettingOpen) return;
    const next = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
    if (next.length * betPerSlot > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setSelectedIds(next);
  };

  const totalBet = selectedIds.length * betPerSlot;

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_top,#2D100D_0%,#180807_70%,#0E0404_100%)] p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `LANDED (${secondsLeft}s)`}
          </span>
          <span className="font-mono-num text-amber-200/70">{roundId}</span>
        </div>

        <div className="flex items-center justify-center gap-2 text-amber-300 font-display text-xl font-bold">
          {mode === 'car_roulette' ? <Car className="w-5 h-5 text-red-400" /> : <Trees className="w-5 h-5 text-emerald-400" />}
          <span>{mode === 'car_roulette' ? 'CAR ROULETTE' : 'ZOO ROULETTE'}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {items.map((it) => {
            const isPicked = selectedIds.includes(it.id);
            const isWinner = landedId === it.id;
            const isSweep = activeSweepId === it.id;
            return (
              <button
                key={it.id}
                disabled={!bettingOpen}
                onClick={() => toggleSlot(it.id)}
                className={`rounded-2xl border-2 p-4 text-center transition cursor-pointer ${
                  isWinner
                    ? 'border-emerald-400 bg-emerald-500/25 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                    : isSweep
                      ? 'border-rose-400 bg-rose-500/20'
                      : isPicked
                        ? 'border-amber-400 bg-amber-500/20'
                        : 'border-amber-500/25 bg-black/40 hover:border-amber-400/60'
                }`}
              >
                <div className="text-3xl">{it.emoji}</div>
                <div className="mt-1 text-sm font-bold text-amber-100">{it.label}</div>
                <div className="font-mono-num text-xs font-bold text-amber-400">{it.mult}×</div>
              </button>
            );
          })}
        </div>

        {msg && <div className="text-center text-sm font-bold text-amber-300 bg-black/50 py-2 rounded-xl">{msg}</div>}

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 flex-wrap">
            {[10, 50, 100, 500, 1000].map((v) => (
              <button
                key={v}
                disabled={!bettingOpen}
                onClick={() => {
                  casinoSound.playChip();
                  setBetPerSlot(v);
                }}
                className={`px-3 py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                  betPerSlot === v ? 'bg-amber-500 text-stone-950 border-amber-300' : 'bg-black/40 text-amber-200 border-amber-500/30'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="px-5 py-2.5 rounded-xl border border-amber-400/40 bg-black/60 font-mono-num text-xs font-extrabold text-amber-200">
            {bettingOpen ? `BET: ${formatChips(totalBet)} · ${secondsLeft}s` : 'AUTO SPINNING...'}
          </div>
        </div>
      </div>

      <GameLivePanel
        gameId={mode as GameId}
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `LANDED ${secondsLeft}s`}
        liveResultText={
          landedId
            ? `Winner: ${items.find((i) => i.id === landedId)?.label || landedId}`
            : history[0]
              ? `Last Winner: ${history[0].toUpperCase()}`
              : 'Wheel Ready'
        }
        historyItems={history.map((h) => ({ label: h.toUpperCase(), tone: 'gold' }))}
        currentStake={totalBet}
      />
    </div>
  );
};
