import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bomb, Clock, Diamond, Sparkles } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';

const TOTAL_TILES = 25;

function calcMultiplier(minesCount: number, revealedSafe: number): number {
  if (revealedSafe === 0) return 1;
  let prob = 1;
  for (let i = 0; i < revealedSafe; i++) {
    prob *= (TOTAL_TILES - minesCount - i) / (TOTAL_TILES - i);
  }
  const fairMult = 0.965 / prob;
  return Number(Math.max(1.05, fairMult).toFixed(2));
}

export const MinesGame: React.FC = () => {
  const { activeBalance, liveState, playRoundMutation, notifyToast } = useCasino();

  const [playMode, setPlayMode] = useState<'auto' | 'manual'>('auto');
  const [betAmount, setBetAmount] = useState(10);

  // --- Synchronized Auto Mode State ---
  const tbl = liveState?.tables?.mines;
  const roundId = tbl?.roundId ?? 'mines_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 14;
  const history = tbl?.history ?? [];
  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 19) - elapsed));

  const [autoLockedBet, setAutoLockedBet] = useState(0);
  const [settledRoundId, setSettledRoundId] = useState('');
  const [autoMsg, setAutoMsg] = useState<string | null>(null);
  const autoBetRef = useRef(autoLockedBet);
  autoBetRef.current = autoLockedBet;

  useEffect(() => {
    setAutoLockedBet(0);
    setAutoMsg(null);
  }, [roundId]);

  const revealPayload = tbl?.result as
    | {
        minesCount?: number;
        mineIndices?: number[];
        revealedSafe?: number[];
        bustedIndex?: number | null;
        mult?: number;
      }
    | null
    | undefined;

  useEffect(() => {
    if (playMode !== 'auto') return;
    if (phase !== 'reveal' || !revealPayload || settledRoundId === roundId) return;
    setSettledRoundId(roundId);

    const active = autoBetRef.current;
    const isBoom = revealPayload.bustedIndex !== null && revealPayload.bustedIndex !== undefined;
    const mult = Number(revealPayload.mult || 0);
    const gemCount = revealPayload.revealedSafe?.length || 0;

    if (active <= 0) {
      setAutoMsg(isBoom ? 'Auto Board: BOOM! Next round starting...' : `Auto Board: ${gemCount} Gems (${mult.toFixed(2)}×)`);
      return;
    }

    const payout = isBoom ? 0 : Number((active * mult).toFixed(2));
    playRoundMutation({
      gameId: 'mines',
      betAmount: active,
      payoutAmount: payout,
      outcome: payout > 0 ? 'win' : 'loss',
      summary: isBoom
        ? `Auto Mines ${roundId}: Busted`
        : `Auto Mines ${roundId}: ${gemCount} Gems (${mult.toFixed(2)}x)`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setAutoMsg(`${gemCount} GEMS (${mult.toFixed(2)}×)! Won +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setAutoMsg('BOOM! Hit a Mine on Auto Board');
      }
    });
  }, [playMode, phase, revealPayload, roundId, settledRoundId, playRoundMutation]);

  const lockAutoBet = () => {
    if (!bettingOpen) return;
    if (betAmount < 10 || betAmount > activeBalance) {
      notifyToast('Invalid bet or insufficient balance (Min 10 coins).', 'red');
      return;
    }
    casinoSound.playChip();
    setAutoLockedBet(betAmount);
    setAutoMsg(`Locked ${formatChips(betAmount)} for Auto Reveal!`);
  };

  // --- Manual Mode State ---
  const [minesCount, setMinesCount] = useState(3);
  const [inGame, setInGame] = useState(false);
  const [mineIndices, setMineIndices] = useState<Set<number>>(new Set());
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [bustedIndex, setBustedIndex] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const safeCount = revealed.size;
  const currentMultiplier = useMemo(() => calcMultiplier(minesCount, safeCount), [minesCount, safeCount]);
  const nextMultiplier = useMemo(() => calcMultiplier(minesCount, safeCount + 1), [minesCount, safeCount]);
  const cashoutValue = Number((betAmount * currentMultiplier).toFixed(2));

  const startRound = () => {
    if (betAmount < 10 || betAmount > activeBalance) {
      notifyToast('Invalid bet or insufficient balance.', 'red');
      return;
    }
    const indices = new Set<number>();
    while (indices.size < minesCount) {
      indices.add(Math.floor(Math.random() * TOTAL_TILES));
    }
    setMineIndices(indices);
    setRevealed(new Set());
    setBustedIndex(null);
    setStatusMsg(null);
    setInGame(true);
    casinoSound.playChip();
  };

  const revealTile = async (idx: number) => {
    if (!inGame || revealed.has(idx)) return;

    if (mineIndices.has(idx)) {
      setBustedIndex(idx);
      setInGame(false);
      casinoSound.playLose();
      setStatusMsg('BOOM! Hit a Mine.');
      await playRoundMutation({
        gameId: 'mines',
        betAmount,
        payoutAmount: 0,
        outcome: 'loss',
        summary: `Mines(${minesCount}) busted after ${safeCount} gems`,
      });
      return;
    }

    const nextRevealed = new Set(revealed);
    nextRevealed.add(idx);
    setRevealed(nextRevealed);
    casinoSound.playWin();

    if (nextRevealed.size === TOTAL_TILES - minesCount) {
      const fullMult = calcMultiplier(minesCount, nextRevealed.size);
      const payout = Number((betAmount * fullMult).toFixed(2));
      setInGame(false);
      setStatusMsg(`MAX CLEAR! Won +${formatChips(payout)}`);
      await playRoundMutation({
        gameId: 'mines',
        betAmount,
        payoutAmount: payout,
        outcome: 'win',
        summary: `Mines(${minesCount}) full board clear ${fullMult}x`,
      });
    }
  };

  const cashOut = async () => {
    if (!inGame || safeCount === 0) return;
    setInGame(false);
    casinoSound.playWin();
    setStatusMsg(`Cashed Out ${currentMultiplier}x · +${formatChips(cashoutValue)}`);
    await playRoundMutation({
      gameId: 'mines',
      betAmount,
      payoutAmount: cashoutValue,
      outcome: 'win',
      summary: `Mines(${minesCount}) cashed out at ${currentMultiplier}x`,
    });
  };

  // Progressive gem count during 5s auto reveal
  const revealElapsed = phase === 'reveal' ? Math.max(0, elapsed - betDuration) : 0;
  const autoSafeList = revealPayload?.revealedSafe || [];
  const autoVisibleGems =
    phase === 'reveal'
      ? Math.min(autoSafeList.length, Math.max(1, Math.floor(revealElapsed * 1.4) + 1))
      : 0;
  const autoMineSet = new Set(revealPayload?.mineIndices || []);
  const autoSafeSet = new Set(autoSafeList.slice(0, autoVisibleGems));
  const autoBustedIdx =
    phase === 'reveal' && revealPayload?.bustedIndex !== null && revealPayload?.bustedIndex !== undefined && autoVisibleGems >= autoSafeList.length
      ? revealPayload.bustedIndex
      : null;

  return (
    <div className="space-y-4">
      {/* Live Auto Bar + Mode Switch */}
      <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-amber-500/25 bg-[#1B0908]/95 px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {playMode === 'auto'
              ? bettingOpen
                ? `AUTO BET OPEN (${secondsLeft}s)`
                : `AUTO REVEALING (${secondsLeft}s)`
              : 'MANUAL MINES'}
          </span>
          {playMode === 'auto' && history.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 font-mono-num">
              {history.slice(0, 5).map((h, i) => (
                <span
                  key={i}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                    h === 'BOOM' ? 'bg-red-900/70 text-red-200' : 'bg-emerald-700/70 text-emerald-100'
                  }`}
                >
                  {h}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-black/50 p-1 text-xs">
          <button
            type="button"
            onClick={() => setPlayMode('auto')}
            className={`px-3 py-1.5 rounded-md font-bold cursor-pointer transition ${
              playMode === 'auto' ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80'
            }`}
          >
            Auto Display
          </button>
          <button
            type="button"
            disabled={inGame}
            onClick={() => setPlayMode('manual')}
            className={`px-3 py-1.5 rounded-md font-bold cursor-pointer transition disabled:opacity-45 ${
              playMode === 'manual' ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80'
            }`}
          >
            Manual Pick
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Config Panel */}
        <div className="lg:col-span-4 rounded-2xl border border-amber-500/30 bg-[#1B0908]/95 p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">Bet Amount (Min 10 Coins)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={10}
                max={1000000}
                disabled={playMode === 'manual' ? inGame : !bettingOpen || autoLockedBet > 0}
                value={betAmount}
                onChange={(e) => setBetAmount(Math.max(10, Number(e.target.value) || 10))}
                className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2.5 font-mono-num text-sm font-bold text-amber-100 focus:outline-none focus:border-amber-400"
              />
              <button
                disabled={playMode === 'manual' ? inGame : !bettingOpen || autoLockedBet > 0}
                onClick={() => setBetAmount((b) => Math.max(10, Math.floor(b / 2)))}
                className="px-3 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-40"
              >
                ½
              </button>
              <button
                disabled={playMode === 'manual' ? inGame : !bettingOpen || autoLockedBet > 0}
                onClick={() => setBetAmount((b) => Math.min(activeBalance, b * 2))}
                className="px-3 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-40"
              >
                2×
              </button>
            </div>
          </div>

          {playMode === 'manual' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">Mines Count</label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 3, 5, 10].map((m) => (
                    <button
                      key={m}
                      disabled={inGame}
                      onClick={() => setMinesCount(m)}
                      className={`py-2 rounded-xl font-mono-num text-sm font-bold border transition cursor-pointer disabled:opacity-50 ${
                        minesCount === m
                          ? 'bg-amber-500 text-stone-950 border-amber-300'
                          : 'bg-black/40 text-amber-200 border-amber-500/30 hover:border-amber-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/20 bg-black/40 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-amber-100/75">
                  <span>Current Multiplier</span>
                  <span className="font-mono-num font-bold text-emerald-400">{currentMultiplier}×</span>
                </div>
                <div className="flex justify-between text-amber-100/75">
                  <span>Next Gem</span>
                  <span className="font-mono-num font-bold text-amber-300">{nextMultiplier}×</span>
                </div>
              </div>

              {!inGame ? (
                <button
                  onClick={startRound}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-display font-extrabold text-sm tracking-wider shadow-lg hover:brightness-110 cursor-pointer"
                >
                  START ROUND
                </button>
              ) : (
                <button
                  onClick={cashOut}
                  disabled={safeCount === 0}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-stone-950 font-display font-extrabold text-sm tracking-wider shadow-lg hover:brightness-110 disabled:opacity-45 cursor-pointer"
                >
                  CASH OUT {formatChips(cashoutValue)}
                </button>
              )}

              {statusMsg && (
                <div className="rounded-xl border border-amber-400/40 bg-black/60 p-3 text-center text-sm font-bold text-amber-300">
                  {statusMsg}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-amber-500/20 bg-black/40 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-amber-100/75">
                  <span>Auto Table Mines</span>
                  <span className="font-mono-num font-bold text-amber-300">3 Mines · 5×5</span>
                </div>
                <div className="flex justify-between text-amber-100/75">
                  <span>Round Status</span>
                  <span className="font-mono-num font-bold text-emerald-400">
                    {bettingOpen ? `OPEN ${secondsLeft}s` : `REVEAL ${secondsLeft}s`}
                  </span>
                </div>
              </div>

              <button
                onClick={lockAutoBet}
                disabled={!bettingOpen || autoLockedBet > 0}
                className="w-full py-3.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-display font-extrabold text-sm tracking-wider shadow-lg hover:brightness-110 cursor-pointer disabled:opacity-50"
              >
                {autoLockedBet > 0
                  ? `LOCKED ${formatChips(autoLockedBet)} · REVEAL IN ${secondsLeft}s`
                  : bettingOpen
                    ? `BET AUTO BOARD (${formatChips(betAmount)})`
                    : 'AUTO REVEAL IN PROGRESS...'}
              </button>

              {autoMsg && (
                <div className="rounded-xl border border-amber-400/40 bg-black/60 p-3 text-center text-sm font-bold text-amber-300">
                  {autoMsg}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right 5x5 Grid */}
        <div className="lg:col-span-8 rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_center,#23110D_0%,#120706_100%)] p-4 sm:p-6 shadow-2xl">
          <div className="grid grid-cols-5 gap-2.5 sm:gap-3 max-w-md mx-auto">
            {Array.from({ length: TOTAL_TILES }).map((_, idx) => {
              if (playMode === 'auto') {
                const isGem = autoSafeSet.has(idx);
                const isBusted = autoBustedIdx === idx;
                const showMinesEnd = phase === 'reveal' && (autoBustedIdx !== null || autoVisibleGems >= autoSafeList.length);
                const isMine = showMinesEnd && autoMineSet.has(idx);

                return (
                  <div
                    key={idx}
                    className={`aspect-square rounded-xl border-2 flex items-center justify-center transition-all ${
                      isBusted
                        ? 'bg-red-600/80 border-red-300 scale-95'
                        : isGem
                          ? 'bg-emerald-500/25 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                          : isMine
                            ? 'bg-red-950/70 border-red-500/50'
                            : 'bg-slate-800/90 border-amber-500/30'
                    }`}
                  >
                    {isGem ? (
                      <Diamond className="w-7 h-7 sm:w-8 sm:h-8 text-sky-300 drop-shadow" />
                    ) : isBusted || isMine ? (
                      <Bomb className="w-7 h-7 sm:w-8 sm:h-8 text-red-400" />
                    ) : (
                      <Sparkles className={`w-4 h-4 ${bettingOpen ? 'text-amber-500/35' : 'text-amber-400/60 animate-pulse'}`} />
                    )}
                  </div>
                );
              }

              const isRevealed = revealed.has(idx);
              const isMine = mineIndices.has(idx);
              const showEndState = !inGame && bustedIndex !== null;
              const isBusted = bustedIndex === idx;

              return (
                <button
                  key={idx}
                  disabled={!inGame || isRevealed}
                  onClick={() => revealTile(idx)}
                  className={`aspect-square rounded-xl border-2 flex items-center justify-center transition-all cursor-pointer ${
                    isBusted
                      ? 'bg-red-600/80 border-red-300 scale-95'
                      : isRevealed
                        ? 'bg-emerald-500/25 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                        : showEndState && isMine
                          ? 'bg-red-950/70 border-red-500/50'
                          : 'bg-slate-800/90 border-amber-500/30 hover:border-amber-400 hover:-translate-y-0.5 active:scale-95'
                  }`}
                >
                  {isRevealed ? (
                    <Diamond className="w-7 h-7 sm:w-8 sm:h-8 text-sky-300 drop-shadow" />
                  ) : isBusted || (showEndState && isMine) ? (
                    <Bomb className="w-7 h-7 sm:w-8 sm:h-8 text-red-400" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-500/30" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="mines"
        livePhaseLabel={
          playMode === 'manual'
            ? inGame
              ? `MANUAL · ${safeCount} GEMS`
              : 'MANUAL READY'
            : bettingOpen
              ? `AUTO BET ${secondsLeft}s`
              : `REVEAL ${secondsLeft}s`
        }
        liveResultText={
          playMode === 'manual'
            ? statusMsg || (inGame ? `${currentMultiplier}× Active` : 'Pick a tile or Switch to Auto')
            : autoMsg || (history[0] ? `Last Auto Board: ${history[0]}` : 'Auto Board Ready')
        }
        historyItems={history.map((h) => ({
          label: h,
          tone: h === 'BOOM' ? 'red' : 'green',
        }))}
        currentStake={playMode === 'manual' ? (inGame ? betAmount : 0) : autoLockedBet}
        potentialPayout={
          playMode === 'manual' && inGame && safeCount > 0 ? cashoutValue : undefined
        }
      />
    </div>
  );
};
