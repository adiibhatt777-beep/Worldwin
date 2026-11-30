import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';
import { ChipSelector } from './PlayingCard';

type DiceSpot = 'down' | 'seven' | 'up';

const DiceFace: React.FC<{ value: number; rolling: boolean }> = ({ value, rolling }) => {
  const pips: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const active = pips[value] || pips[1];

  return (
    <div
      className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-200 border-2 border-amber-500 p-2.5 grid grid-cols-3 grid-rows-3 gap-1 shadow-xl transition-transform ${
        rolling ? 'animate-spin' : ''
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-center">
          {active.includes(idx) && (
            <span className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full ${value === 1 ? 'bg-red-600' : 'bg-stone-900'}`} />
          )}
        </div>
      ))}
    </div>
  );
};

export const SevenUpDownGame: React.FC = () => {
  const { activeBalance, language, liveState, playRoundMutation, notifyToast } = useCasino();
  const t = useTranslator(language);

  const tbl = liveState?.tables?.seven_up_down;
  const roundId = tbl?.roundId ?? 'seven_up_down_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 14;
  const history = tbl?.history ?? [];

  const [selectedChip, setSelectedChip] = useState(10);
  const [bets, setBets] = useState<Record<DiceSpot, number>>({ down: 0, seven: 0, up: 0 });
  const [settledRoundId, setSettledRoundId] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const betsRef = useRef(bets);
  betsRef.current = bets;

  const totalBet = bets.down + bets.seven + bets.up;
  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 18) - elapsed));

  useEffect(() => {
    setBets({ down: 0, seven: 0, up: 0 });
    setResultMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { dice?: [number, number]; sum?: number; winner?: DiceSpot } | null | undefined;

  useEffect(() => {
    if (phase !== 'reveal' || !reveal?.winner || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const active = betsRef.current;
    const betSum = active.down + active.seven + active.up;
    const winSide = reveal.winner;
    const sum = reveal.sum || 7;

    if (betSum <= 0) {
      setResultMsg(`Total ${sum} (${winSide.toUpperCase()})`);
      return;
    }

    const payout = Number(
      (winSide === 'seven' ? active.seven * 5 : winSide === 'down' ? active.down * 2 : active.up * 2).toFixed(2)
    );
    playRoundMutation({
      gameId: 'seven_up_down',
      betAmount: betSum,
      payoutAmount: payout,
      outcome: payout > betSum ? 'win' : 'loss',
      summary: `Auto Round ${roundId}: Sum ${sum} (${winSide.toUpperCase()})`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setResultMsg(`Total ${sum}! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setResultMsg(`Total ${sum} — House Wins`);
      }
    });
  }, [phase, reveal, roundId, settledRoundId, playRoundMutation]);

  const placeChip = (spot: DiceSpot) => {
    if (!bettingOpen) {
      notifyToast('Betting closed! Next auto round starts soon.', 'red');
      return;
    }
    if (totalBet + selectedChip > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setBets((prev) => ({ ...prev, [spot]: prev[spot] + selectedChip }));
  };

  const dice: [number, number] = reveal?.dice || [3, 4];
  const winner = phase === 'reveal' ? reveal?.winner || null : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-amber-500/35 bg-[radial-gradient(ellipse_at_top,#451A03_0%,#1F0C06_70%,#120605_100%)] p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between text-xs mb-3">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `RESULT REVEALED (${secondsLeft}s)`}
          </span>
          <span className="font-mono-num text-amber-200/70">{roundId}</span>
        </div>

        <div className="flex flex-col items-center gap-3 py-3">
          <div className="flex items-center gap-5">
            <DiceFace value={dice[0]} rolling={!bettingOpen && !reveal} />
            <DiceFace value={dice[1]} rolling={!bettingOpen && !reveal} />
          </div>
          <div className="text-sm font-bold text-amber-200 font-mono-num">
            {bettingOpen ? `Place Bets (${secondsLeft}s)` : `Sum: ${dice[0] + dice[1]}`}
          </div>
          {resultMsg && (
            <div className="px-4 py-1 rounded-lg bg-black/70 border border-amber-400/50 text-amber-300 text-sm font-bold">
              {resultMsg}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 mt-4 max-w-3xl mx-auto">
          <button
            onClick={() => placeChip('down')}
            disabled={!bettingOpen}
            className={`rounded-2xl border-2 p-4 text-center cursor-pointer transition ${
              winner === 'down' ? 'border-amber-300 bg-amber-500/25' : 'border-amber-500/40 bg-black/40 hover:border-amber-400'
            }`}
          >
            <div className="font-display text-lg font-extrabold text-sky-300">2 - 6 DOWN</div>
            <div className="text-xs text-amber-100/70">Pays 1 : 1</div>
            <div className="mt-2 font-mono-num text-sm font-bold text-amber-200">{formatChips(bets.down)}</div>
          </button>

          <button
            onClick={() => placeChip('seven')}
            disabled={!bettingOpen}
            className={`rounded-2xl border-2 p-4 text-center cursor-pointer transition ${
              winner === 'seven' ? 'border-amber-300 bg-amber-500/25' : 'border-amber-400/60 bg-amber-950/40 hover:border-amber-300'
            }`}
          >
            <div className="font-display text-lg font-extrabold text-amber-300">LUCKY 7</div>
            <div className="text-xs text-amber-100/70">Pays 4 : 1</div>
            <div className="mt-2 font-mono-num text-sm font-bold text-amber-200">{formatChips(bets.seven)}</div>
          </button>

          <button
            onClick={() => placeChip('up')}
            disabled={!bettingOpen}
            className={`rounded-2xl border-2 p-4 text-center cursor-pointer transition ${
              winner === 'up' ? 'border-amber-300 bg-amber-500/25' : 'border-emerald-500/40 bg-black/40 hover:border-emerald-400'
            }`}
          >
            <div className="font-display text-lg font-extrabold text-emerald-300">8 - 12 UP</div>
            <div className="text-xs text-amber-100/70">Pays 1 : 1</div>
            <div className="mt-2 font-mono-num text-sm font-bold text-amber-200">{formatChips(bets.up)}</div>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-500/25 bg-[#1B0908]/95 p-4 flex flex-col lg:flex-row items-center justify-between gap-4">
        <ChipSelector selected={selectedChip} onSelect={setSelectedChip} disabled={!bettingOpen} />
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setBets({ down: 0, seven: 0, up: 0 })}
            disabled={!bettingOpen || totalBet === 0}
            className="px-4 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 cursor-pointer disabled:opacity-40"
          >
            {t('clear')}
          </button>
          <div className="px-5 py-2.5 rounded-xl border border-amber-400/40 bg-black/60 font-mono-num text-xs font-extrabold text-amber-200">
            {bettingOpen ? `BET: ${formatChips(totalBet)} · ${secondsLeft}s` : 'AUTO ROLLING...'}
          </div>
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="seven_up_down"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `ROLL ${secondsLeft}s`}
        liveResultText={
          winner && reveal?.sum !== undefined
            ? `Dice ${dice[0]} + ${dice[1]} = ${reveal.sum} (${winner.toUpperCase()})`
            : history[0]
              ? `Last Roll: ${history[0].toUpperCase()}`
              : 'Ready to Roll'
        }
        historyItems={history.map((h) => ({
          label: h.toUpperCase(),
          tone: h.toLowerCase().includes('7') || h.toLowerCase().includes('seven') ? 'gold' : h.toLowerCase().includes('up') ? 'green' : 'blue',
        }))}
        currentStake={totalBet}
        potentialPayout={
          totalBet > 0 ? Math.max(bets.down * 2, bets.seven * 5, bets.up * 2) : undefined
        }
      />
    </div>
  );
};
