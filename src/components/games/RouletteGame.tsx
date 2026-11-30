import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';
import { ChipSelector } from './PlayingCard';

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
type RouletteBetKey = 'red' | 'black' | 'even' | 'odd' | 'low' | 'high' | 'zero' | `num_${number}`;

export const RouletteGame: React.FC = () => {
  const { activeBalance, language, liveState, playRoundMutation, notifyToast } = useCasino();
  const t = useTranslator(language);

  const tbl = liveState?.tables?.roulette;
  const roundId = tbl?.roundId ?? 'roulette_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 17;
  const history = (tbl?.history || ['17', '32', '0', '8', '23']).map((s) => Number(s));

  const [selectedChip, setSelectedChip] = useState(10);
  const [bets, setBets] = useState<Partial<Record<RouletteBetKey, number>>>({});
  const [wheelAngle, setWheelAngle] = useState(0);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const betsRef = useRef(bets);
  betsRef.current = bets;

  const totalBet = Object.values(bets).reduce<number>((sum, v) => sum + (v || 0), 0);
  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 22) - elapsed));

  useEffect(() => {
    setBets({});
    setResultMsg(null);
  }, [roundId]);

  const reveal = tbl?.result as { winningNumber?: number; color?: string } | null | undefined;

  useEffect(() => {
    if (phase !== 'reveal' || reveal?.winningNumber === undefined || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    const winningNum = reveal.winningNumber;
    setWheelAngle((prev) => prev + 720 + winningNum * 9.7);
    casinoSound.playTick();

    const active = betsRef.current;
    const betSum = Object.values(active).reduce<number>((sum, v) => sum + (v || 0), 0);

    if (betSum <= 0) {
      setResultMsg(`Landed on ${winningNum}`);
      return;
    }

    const isRed = RED_NUMBERS.has(winningNum);
    const isBlack = winningNum !== 0 && !isRed;
    const isEven = winningNum !== 0 && winningNum % 2 === 0;
    const isOdd = winningNum !== 0 && winningNum % 2 === 1;
    const isLow = winningNum >= 1 && winningNum <= 18;
    const isHigh = winningNum >= 19 && winningNum <= 36;

    let payout = 0;
    if (isRed && active.red) payout += active.red * 2;
    if (isBlack && active.black) payout += active.black * 2;
    if (isEven && active.even) payout += active.even * 2;
    if (isOdd && active.odd) payout += active.odd * 2;
    if (isLow && active.low) payout += active.low * 2;
    if (isHigh && active.high) payout += active.high * 2;
    if (winningNum === 0 && active.zero) payout += active.zero * 36;
    const straightBet = active[`num_${winningNum}`];
    if (straightBet) payout += straightBet * 36;
    payout = Number(payout.toFixed(2));

    playRoundMutation({
      gameId: 'roulette',
      betAmount: betSum,
      payoutAmount: payout,
      outcome: payout > betSum ? 'win' : 'loss',
      summary: `Auto Round ${roundId}: Roulette ${winningNum} (${winningNum === 0 ? 'GREEN' : isRed ? 'RED' : 'BLACK'})`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setResultMsg(`Ball landed on ${winningNum}! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setResultMsg(`Landed on ${winningNum}`);
      }
    });
  }, [phase, reveal, roundId, settledRoundId, playRoundMutation]);

  const placeBet = (key: RouletteBetKey) => {
    if (!bettingOpen) {
      notifyToast('Betting closed! Next spin starts shortly.', 'red');
      return;
    }
    if (totalBet + selectedChip > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setBets((prev) => ({ ...prev, [key]: (prev[key] || 0) + selectedChip }));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-[#1B0908]/90 px-4 py-2 text-xs">
        <span className="flex items-center gap-1.5 font-bold text-emerald-300">
          <Clock className="w-3.5 h-3.5" />
          {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `SPIN RESULT (${secondsLeft}s)`}
        </span>
        <span className="font-mono-num text-amber-200/70">{roundId}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_center,#2D100D_0%,#170706_70%,#0D0404_100%)] p-5 shadow-2xl">
        {/* Wheel */}
        <div className="lg:col-span-5 flex flex-col items-center gap-3">
          <div className="relative w-52 h-52 sm:w-60 sm:h-60">
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[10px] border-r-[10px] border-t-[16px] border-l-transparent border-r-transparent border-t-amber-300 drop-shadow" />
            <svg
              viewBox="0 0 200 200"
              style={{ transform: `rotate(${wheelAngle}deg)`, transition: 'transform 1.2s cubic-bezier(0.16, 1, 0.3, 1)' }}
              className="w-full h-full drop-shadow-2xl"
            >
              <circle cx="100" cy="100" r="96" fill="#451A03" stroke="#F59E0B" strokeWidth="5" />
              {Array.from({ length: 18 }).map((_, i) => {
                const a1 = (i * 20 * Math.PI) / 180;
                const a2 = ((i + 1) * 20 * Math.PI) / 180;
                const x1 = 100 + 84 * Math.cos(a1);
                const y1 = 100 + 84 * Math.sin(a1);
                const x2 = 100 + 84 * Math.cos(a2);
                const y2 = 100 + 84 * Math.sin(a2);
                const fill = i === 0 ? '#059669' : i % 2 === 1 ? '#DC2626' : '#1C1917';
                return <path key={i} d={`M100,100 L${x1},${y1} A84,84 0 0,1 ${x2},${y2} Z`} fill={fill} stroke="#FDE68A" strokeWidth="0.7" />;
              })}
              <circle cx="100" cy="100" r="46" fill="#291206" stroke="#FBBF24" strokeWidth="3" />
              <circle cx="100" cy="100" r="14" fill="#F59E0B" />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="font-mono-num text-xl font-extrabold text-amber-200 bg-black/75 px-3 py-1 rounded-full border border-amber-400/50">
                {phase === 'reveal' && reveal?.winningNumber !== undefined ? reveal.winningNumber : `${secondsLeft}s`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {history.map((n, idx) => (
              <span
                key={idx}
                className={`w-7 h-7 rounded-full text-xs font-mono-num font-bold flex items-center justify-center ${
                  n === 0 ? 'bg-emerald-600 text-white' : RED_NUMBERS.has(n) ? 'bg-red-600 text-white' : 'bg-stone-900 text-amber-100 border border-stone-600'
                }`}
              >
                {n}
              </span>
            ))}
          </div>

          {resultMsg && (
            <div className="px-4 py-1.5 rounded-lg bg-black/75 border border-amber-400/50 text-amber-300 text-xs sm:text-sm font-bold text-center">
              {resultMsg}
            </div>
          )}
        </div>

        {/* Betting Board */}
        <div className="lg:col-span-7 space-y-3">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {[
              { key: 'low' as RouletteBetKey, label: '1 - 18', cls: 'bg-black/45 border-amber-500/40' },
              { key: 'even' as RouletteBetKey, label: 'EVEN', cls: 'bg-black/45 border-amber-500/40' },
              { key: 'red' as RouletteBetKey, label: 'RED', cls: 'bg-red-700/75 border-red-400/60' },
              { key: 'black' as RouletteBetKey, label: 'BLACK', cls: 'bg-stone-900/90 border-stone-500/60' },
              { key: 'odd' as RouletteBetKey, label: 'ODD', cls: 'bg-black/45 border-amber-500/40' },
              { key: 'high' as RouletteBetKey, label: '19 - 36', cls: 'bg-black/45 border-amber-500/40' },
            ].map((b) => (
              <button
                key={b.key}
                disabled={!bettingOpen}
                onClick={() => placeBet(b.key)}
                className={`rounded-xl border-2 p-2.5 text-center cursor-pointer hover:brightness-115 transition ${b.cls}`}
              >
                <div className="text-xs font-bold text-amber-100">{b.label}</div>
                <div className="font-mono-num text-xs text-amber-300 font-bold mt-1">{formatChips(bets[b.key] || 0)}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
            <button
              disabled={!bettingOpen}
              onClick={() => placeBet('zero')}
              className={`rounded-lg border border-emerald-400/60 bg-emerald-700/80 py-2 text-xs font-mono-num font-bold text-white cursor-pointer hover:brightness-115 ${
                bets.zero ? 'ring-2 ring-amber-300' : ''
              }`}
            >
              0
            </button>
            {Array.from({ length: 36 }).map((_, i) => {
              const num = i + 1;
              const isR = RED_NUMBERS.has(num);
              const betVal = bets[`num_${num}`] || 0;
              return (
                <button
                  key={num}
                  disabled={!bettingOpen}
                  onClick={() => placeBet(`num_${num}`)}
                  className={`rounded-lg border py-2 text-xs font-mono-num font-bold text-white cursor-pointer hover:brightness-115 ${
                    isR ? 'bg-red-700/80 border-red-400/40' : 'bg-stone-900/90 border-amber-500/30'
                  } ${betVal > 0 ? 'ring-2 ring-amber-300' : ''}`}
                >
                  {num}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-emerald-200/70">Outside bets pay 1:1 · Straight numbers pay 35:1 · Auto Round</p>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#1B0908]/95 p-4 flex flex-col lg:flex-row items-center justify-between gap-4">
        <ChipSelector selected={selectedChip} onSelect={setSelectedChip} disabled={!bettingOpen} />
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setBets({})}
            disabled={!bettingOpen || totalBet === 0}
            className="px-4 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 cursor-pointer disabled:opacity-40"
          >
            {t('clear')}
          </button>
          <div className="px-5 py-2.5 rounded-xl border border-amber-400/40 bg-black/60 font-mono-num text-xs font-extrabold text-amber-200">
            {bettingOpen ? `BET: ${formatChips(totalBet)} · ${secondsLeft}s` : 'AUTO SPINNING...'}
          </div>
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="roulette"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `SPIN ${secondsLeft}s`}
        liveResultText={
          phase === 'reveal' && reveal?.winningNumber !== undefined
            ? `#${reveal.winningNumber} (${reveal.winningNumber === 0 ? 'GREEN' : RED_NUMBERS.has(reveal.winningNumber) ? 'RED' : 'BLACK'})`
            : history[0] !== undefined
              ? `Last Number: #${history[0]}`
              : 'Wheel Ready'
        }
        historyItems={history.map((n) => ({
          label: `#${n}`,
          tone: n === 0 ? 'green' : RED_NUMBERS.has(n) ? 'red' : 'neutral',
        }))}
        currentStake={totalBet}
      />
    </div>
  );
};
