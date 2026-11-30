import React, { useEffect, useRef, useState } from 'react';
import { Plane, Rocket, ShieldCheck, TrendingUp } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';

const AVIATOR_CHIPS = [10, 20, 50, 100, 500, 1000];

export const AviatorGame: React.FC = () => {
  const { activeBalance, language, liveState, playRoundMutation, notifyToast } = useCasino();
  const t = useTranslator(language);

  const av = liveState?.aviator;
  const phase = av?.phase || 'betting';
  const multiplier = av?.multiplier || 1.0;
  const countdown = av?.countdown || 0;
  const roundId = av?.roundId || 'av_0';
  const history = av?.history || [];

  const [betInput, setBetInput] = useState(10);
  const [autoBetOn, setAutoBetOn] = useState(false);
  const [autoCashoutOn, setAutoCashoutOn] = useState(false);
  const [autoCashoutTarget, setAutoCashoutTarget] = useState(2.0);

  // Active round bet state
  const [activeBet, setActiveBet] = useState<{
    roundId: string;
    amount: number;
    cashedOutAt: number | null;
    settled: boolean;
  } | null>(null);
  const [queuedBet, setQueuedBet] = useState<number | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cashingOutRef = useRef(false);

  // Promote queued bet or Auto-Bet when a new betting round opens
  useEffect(() => {
    if (phase !== 'betting') return;
    if (activeBet && activeBet.roundId === roundId) return;

    const desiredStake = queuedBet !== null ? queuedBet : autoBetOn ? betInput : null;
    if (desiredStake === null) return;

    if (desiredStake >= 10 && desiredStake <= activeBalance) {
      setActiveBet({ roundId, amount: desiredStake, cashedOutAt: null, settled: false });
      setStatusBanner(
        queuedBet !== null
          ? `Queued bet ${formatChips(desiredStake)} active for ${roundId}!`
          : `Auto-Bet ${formatChips(desiredStake)} locked for ${roundId}!`
      );
      casinoSound.playChip();
    } else if (queuedBet !== null || autoBetOn) {
      if (autoBetOn) setAutoBetOn(false);
      notifyToast('Insufficient balance for Aviator auto-bet.', 'red');
    }
    if (queuedBet !== null) {
      setQueuedBet(null);
    }
  }, [phase, roundId, queuedBet, autoBetOn, betInput, activeBet, activeBalance, notifyToast]);

  // Handle cashout action
  const handleCashOut = async (cashMult: number) => {
    if (!activeBet || activeBet.roundId !== roundId || activeBet.cashedOutAt !== null || activeBet.settled) return;
    if (cashingOutRef.current || phase !== 'flying') return;
    cashingOutRef.current = true;

    const payout = Number((activeBet.amount * cashMult).toFixed(2));
    setActiveBet((prev) => (prev ? { ...prev, cashedOutAt: cashMult, settled: true } : null));
    casinoSound.playWin();
    setStatusBanner(`CASHED OUT @ ${cashMult.toFixed(2)}×! Won +${formatChips(payout)}`);

    await playRoundMutation({
      gameId: 'aviator',
      betAmount: activeBet.amount,
      payoutAmount: payout,
      outcome: 'win',
      summary: `Aviator cashed out at ${cashMult.toFixed(2)}x`,
    });
    cashingOutRef.current = false;
  };

  // Auto-cashout check during flight
  useEffect(() => {
    if (
      phase === 'flying' &&
      autoCashoutOn &&
      activeBet &&
      activeBet.roundId === roundId &&
      activeBet.cashedOutAt === null &&
      !activeBet.settled &&
      multiplier >= autoCashoutTarget
    ) {
      handleCashOut(autoCashoutTarget);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, multiplier, autoCashoutOn, autoCashoutTarget, roundId]);

  // Settle uncashed active bet as loss when plane crashes
  useEffect(() => {
    if (
      phase === 'crashed' &&
      activeBet &&
      activeBet.roundId === roundId &&
      activeBet.cashedOutAt === null &&
      !activeBet.settled
    ) {
      setActiveBet((prev) => (prev ? { ...prev, settled: true } : null));
      casinoSound.playLose();
      setStatusBanner(`Flew away @ ${(av?.crashedAt || multiplier).toFixed(2)}× — Better luck next flight!`);
      playRoundMutation({
        gameId: 'aviator',
        betAmount: activeBet.amount,
        payoutAmount: 0,
        outcome: 'loss',
        summary: `Aviator crashed at ${(av?.crashedAt || multiplier).toFixed(2)}x`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, roundId]);

  // Draw live flight curve on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 30; y < h; y += 45) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (phase === 'betting') return;

    const progress = Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(12));
    const endX = 36 + progress * (w - 92);
    const endY = h - 32 - Math.pow(progress, 0.85) * (h - 76);

    const cpX = endX * 0.55;
    const cpY = h - 28;

    // Area fill under trajectory
    const grad = ctx.createLinearGradient(0, endY, 0, h);
    if (phase === 'crashed') {
      grad.addColorStop(0, 'rgba(220, 38, 38, 0.35)');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0.02)');
    } else {
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.38)');
      grad.addColorStop(1, 'rgba(225, 29, 72, 0.03)');
    }

    ctx.beginPath();
    ctx.moveTo(24, h - 24);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.lineTo(endX, h - 24);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Glowing curve stroke
    ctx.beginPath();
    ctx.moveTo(24, h - 24);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.strokeStyle = phase === 'crashed' ? '#EF4444' : '#FBBF24';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Jet / Plane icon at curve tip (unless crashed away)
    if (phase === 'flying') {
      ctx.save();
      ctx.translate(endX, endY);
      ctx.rotate(-0.35);
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.lineTo(18, -3);
      ctx.lineTo(12, 7);
      ctx.lineTo(-2, 7);
      ctx.lineTo(3, 14);
      ctx.lineTo(-4, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [phase, multiplier]);

  const placeBet = () => {
    if (betInput < 10) {
      notifyToast('Minimum bet in Aviator is 10 coins.', 'red');
      return;
    }
    if (betInput > activeBalance) {
      notifyToast('Insufficient balance for this bet.', 'red');
      return;
    }
    casinoSound.playChip();
    if (phase === 'betting') {
      setActiveBet({ roundId, amount: betInput, cashedOutAt: null, settled: false });
      setStatusBanner(`Bet ${formatChips(betInput)} locked for takeoff!`);
    } else {
      setQueuedBet(betInput);
      setStatusBanner(`Bet ${formatChips(betInput)} queued for next flight.`);
    }
  };

  const hasLiveActiveBet = Boolean(activeBet && activeBet.roundId === roundId && !activeBet.settled);
  const canCashOut = phase === 'flying' && hasLiveActiveBet && activeBet?.cashedOutAt === null;

  return (
    <div className="flex flex-col gap-4">
      {/* Recent Multipliers Strip */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#1B0908]/90 px-4 py-2.5 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <TrendingUp className="w-4 h-4 text-rose-400" />
          <span className="text-xs font-semibold text-amber-200 uppercase tracking-wider">Recent Flights</span>
        </div>
        <div className="flex items-center gap-1.5">
          {history.map((m, idx) => (
            <span
              key={idx}
              className={`px-2.5 py-0.5 rounded-md font-mono-num text-[11px] font-bold shrink-0 ${
                m >= 5
                  ? 'bg-amber-500 text-stone-950'
                  : m >= 2
                    ? 'bg-emerald-600/80 text-white'
                    : 'bg-rose-900/80 text-rose-200 border border-rose-500/40'
              }`}
            >
              {m.toFixed(2)}×
            </span>
          ))}
        </div>
      </div>

      {/* Main Flight Radar Arena */}
      <div className="relative rounded-2xl border border-amber-500/35 bg-[radial-gradient(ellipse_at_bottom_left,#3B0A16_0%,#19060B_58%,#0D0406_100%)] overflow-hidden shadow-2xl min-h-[280px] sm:min-h-[340px] flex flex-col justify-between">
        <canvas ref={canvasRef} width={760} height={320} className="w-full h-[270px] sm:h-[330px] block" />

        {/* Center Multiplier & Phase Overlay */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
          {phase === 'betting' && (
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-bold uppercase tracking-widest">
                <Plane className="w-4 h-4 animate-pulse" />
                <span>PREPARING FOR TAKEOFF</span>
              </div>
              <div className="font-mono-num text-4xl sm:text-5xl font-extrabold text-amber-300">
                {countdown.toFixed(1)}s
              </div>
              <p className="text-xs text-amber-100/75">Place bets starting from 10 Coins</p>
            </div>
          )}

          {phase === 'flying' && (
            <div className="space-y-1">
              <div className="font-mono-num text-5xl sm:text-7xl font-extrabold text-white drop-shadow-[0_0_24px_rgba(251,191,36,0.65)]">
                {multiplier.toFixed(2)}×
              </div>
              <div className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                FLYING LIVE · AUTO ENGINE
              </div>
            </div>
          )}

          {phase === 'crashed' && (
            <div className="space-y-2">
              <div className="text-sm font-display font-extrabold uppercase tracking-widest text-rose-400">
                FLEW AWAY!
              </div>
              <div className="font-mono-num text-5xl sm:text-6xl font-extrabold text-red-400">
                {(av?.crashedAt || multiplier).toFixed(2)}×
              </div>
              <div className="text-xs text-amber-200/70">Next round starting in {countdown.toFixed(1)}s...</div>
            </div>
          )}
        </div>

        {/* Top-Right Status Badge */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-lg bg-black/65 border border-amber-500/30 px-2.5 py-1 text-[11px] text-amber-200">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-mono-num">Round {roundId} · {av?.mode === 'manual' ? 'MANUAL' : 'AUTO'}</span>
        </div>

        {statusBanner && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-xl border border-amber-400/50 bg-black/80 px-4 py-1.5 text-xs sm:text-sm font-bold text-amber-300 whitespace-nowrap">
            {statusBanner}
          </div>
        )}
      </div>

      {/* Betting & Cash Out Controls */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#1B0908]/95 p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Stake Selector (Min 10 Coins) */}
        <div className="lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-amber-200">Bet Amount (Min 10 Coins)</span>
            <span className="font-mono-num text-amber-300 font-bold">Balance: {formatChips(activeBalance)}</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={10}
              max={1000000}
              value={betInput}
              onChange={(e) => setBetInput(Math.max(10, Number(e.target.value) || 10))}
              className="w-28 rounded-xl border border-amber-500/40 bg-black/60 px-3 py-2.5 font-mono-num text-sm font-bold text-amber-100"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              {AVIATOR_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setBetInput(chip);
                  }}
                  className={`px-3 py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                    betInput === chip
                      ? 'bg-amber-500 text-stone-950 border-amber-300'
                      : 'bg-black/45 text-amber-200 border-amber-500/30 hover:border-amber-400'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Auto Bet & Auto Cashout Options */}
        <div className="lg:col-span-3 rounded-xl border border-amber-500/20 bg-black/40 p-3 space-y-2">
          <label className="flex items-center justify-between text-xs font-bold text-emerald-300 cursor-pointer">
            <span>Auto Bet Every Round</span>
            <input
              type="checkbox"
              checked={autoBetOn}
              onChange={(e) => setAutoBetOn(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
          </label>
          <label className="flex items-center justify-between text-xs font-bold text-amber-200 cursor-pointer pt-1 border-t border-amber-500/15">
            <span>Auto Cash Out</span>
            <input
              type="checkbox"
              checked={autoCashoutOn}
              onChange={(e) => setAutoCashoutOn(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="0.1"
              min={1.1}
              max={50}
              disabled={!autoCashoutOn}
              value={autoCashoutTarget}
              onChange={(e) => setAutoCashoutTarget(Math.max(1.1, Number(e.target.value) || 1.5))}
              className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-2.5 py-1.5 font-mono-num text-xs font-bold text-amber-100 disabled:opacity-45"
            />
            <span className="text-xs font-bold text-amber-300">×</span>
          </div>
        </div>

        {/* Primary Action Button */}
        <div className="lg:col-span-4">
          {canCashOut && activeBet ? (
            <button
              onClick={() => handleCashOut(multiplier)}
              className="w-full py-4 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-stone-950 font-display font-extrabold text-base tracking-wider shadow-[0_0_24px_rgba(16,185,129,0.5)] hover:brightness-110 active:scale-95 transition cursor-pointer flex flex-col items-center justify-center"
            >
              <span>{t('aviatorCashout')}</span>
              <span className="font-mono-num text-sm">
                +{formatChips(Number((activeBet.amount * multiplier).toFixed(2)))} ({multiplier.toFixed(2)}×)
              </span>
            </button>
          ) : hasLiveActiveBet && phase === 'betting' ? (
            <button
              disabled
              className="w-full py-4 rounded-2xl border border-emerald-400/50 bg-emerald-950/60 text-emerald-200 font-display font-bold text-sm cursor-default"
            >
              BET LOCKED: {formatChips(activeBet?.amount || 0)} · WAITING TAKEOFF
            </button>
          ) : queuedBet !== null ? (
            <button
              onClick={() => setQueuedBet(null)}
              className="w-full py-4 rounded-2xl border border-amber-400/60 bg-amber-950/60 text-amber-200 font-display font-bold text-sm cursor-pointer hover:bg-red-950/50"
            >
              QUEUED {formatChips(queuedBet)} (TAP TO CANCEL)
            </button>
          ) : (
            <button
              onClick={placeBet}
              className="w-full py-4 rounded-2xl bg-gradient-to-b from-rose-500 via-red-600 to-red-700 border border-amber-300/60 text-white font-display font-extrabold text-base tracking-wider shadow-lg hover:brightness-110 active:scale-95 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Rocket className="w-5 h-5" />
              <span>
                {phase === 'betting'
                  ? `PLACE BET (${formatChips(betInput)})`
                  : `BET NEXT ROUND (${formatChips(betInput)})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="aviator"
        livePhaseLabel={
          phase === 'flying' ? 'FLYING' : phase === 'crashed' ? 'CRASHED' : `NEXT ${countdown.toFixed(0)}s`
        }
        liveResultText={
          phase === 'flying'
            ? `${multiplier.toFixed(2)}× Climbing`
            : phase === 'crashed'
              ? `Flew Away @ ${(av?.crashedAt || multiplier).toFixed(2)}×`
              : history[0]
                ? `Last Flight: ${history[0].toFixed(2)}×`
                : 'Ready for Takeoff'
        }
        historyItems={history.map((m) => ({
          label: `${m.toFixed(2)}×`,
          tone: m >= 5 ? 'gold' : m >= 2 ? 'green' : 'red',
        }))}
        currentStake={hasLiveActiveBet && activeBet ? activeBet.amount : queuedBet || 0}
        potentialPayout={
          canCashOut && activeBet ? Number((activeBet.amount * multiplier).toFixed(2)) : undefined
        }
      />
    </div>
  );
};
