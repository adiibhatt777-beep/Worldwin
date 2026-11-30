import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Coins, RotateCw, Sparkles } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { FORTUNE_WHEEL_SEGMENTS, FortuneWheelSegment } from '../../types/casino';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { ModalShell } from './ModalShell';

const WHEEL_SIZE = 320;
const WHEEL_CENTER = WHEEL_SIZE / 2;
const OUTER_RADIUS = 136;
const TEXT_RADIUS = 92;
const SEGMENT_COUNT = FORTUNE_WHEEL_SEGMENTS.length;
const SEGMENT_ANGLE = 360 / SEGMENT_COUNT; // 45deg

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedgePath(cx: number, cy: number, r: number, startAngleDeg: number, endAngleDeg: number) {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArcFlag = endAngleDeg - startAngleDeg <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

const WheelCountdown: React.FC<{ unlockAtMs: number; readyText: string }> = ({ unlockAtMs, readyText }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (unlockAtMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [unlockAtMs]);

  const remaining = Math.max(0, unlockAtMs - nowMs);
  if (remaining <= 0) return <span>{readyText}</span>;
  const totalSec = Math.ceil(remaining / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return (
    <span className="font-mono-num">
      {`${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </span>
  );
};

export const FortuneWheelModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    language,
    activeBalance,
    fortuneWheelEligible,
    fortuneWheelUnlockAtMs,
    fortuneWheelLastReward,
    beginFortuneWheelSpin,
    commitFortuneWheelSpin,
    cancelFortuneWheelSpin,
  } = useCasino();
  const t = useTranslator(language);

  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinDurationMs, setSpinDurationMs] = useState(4100);
  const [wonSegment, setWonSegment] = useState<FortuneWheelSegment | null>(null);
  const [committing, setCommitting] = useState(false);

  const timersRef = useRef<number[]>([]);
  const committedRef = useRef(true);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearTimers();
      if (!committedRef.current) {
        cancelFortuneWheelSpin();
      }
    };
  }, [cancelFortuneWheelSpin]);

  const handleClose = () => {
    if (isSpinning || committing) return;
    onClose();
  };

  const handleSpin = () => {
    if (isSpinning || committing || !fortuneWheelEligible) return;
    const target = beginFortuneWheelSpin();
    if (!target) return;

    clearTimers();
    committedRef.current = false;
    setWonSegment(null);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const duration = prefersReducedMotion ? 350 : 4100;
    setSpinDurationMs(duration);
    setIsSpinning(true);

    // Exact alignment: wedge i is centered at (-90 + i * 45)deg, pointer is at -90deg (top).
    const desiredMod = (360 - ((target.index * SEGMENT_ANGLE) % 360)) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    let intraOffset = 0;
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      intraOffset = (arr[0] / 4294967296) * 18 - 9; // stay safely inside +/- 22.5deg wedge
    }
    const extraTurns = prefersReducedMotion ? 360 : 360 * 6;
    const nextRotation = rotation - currentMod + extraTurns + desiredMod + intraOffset;

    requestAnimationFrame(() => {
      setRotation(nextRotation);
    });

    if (!prefersReducedMotion) {
      const tickOffsets = [90, 180, 280, 390, 520, 670, 840, 1040, 1270, 1540, 1850, 2210, 2630, 3120, 3660];
      tickOffsets.forEach((ms) => {
        const id = window.setTimeout(() => {
          casinoSound.playTick();
        }, ms);
        timersRef.current.push(id);
      });
    } else {
      casinoSound.playTick();
    }

    const doneId = window.setTimeout(async () => {
      setIsSpinning(false);
      setCommitting(true);
      const ok = await commitFortuneWheelSpin(target);
      committedRef.current = true;
      setCommitting(false);
      if (ok) {
        setWonSegment(target);
      }
    }, duration + 60);
    timersRef.current.push(doneId);
  };

  return (
    <ModalShell title={t('fortuneWheel')} onClose={handleClose}>
      <div className="space-y-5">
        {/* Top Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-3 text-xs">
          <div className="flex items-center gap-2 text-amber-100/90">
            <Coins className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {t('balance')}: <strong className="font-mono-num text-amber-300">{formatChips(activeBalance)}</strong>
            </span>
            {fortuneWheelLastReward > 0 && (
              <>
                <span className="text-amber-500/50">·</span>
                <span className="text-amber-200/80">
                  {t('wheelLastWin')}:{' '}
                  <strong className="font-mono-num text-emerald-300">+{formatChips(fortuneWheelLastReward)}</strong>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            {fortuneWheelEligible ? (
              <span className="font-bold text-emerald-300">{t('spinReadyNow')}</span>
            ) : (
              <span>
                {t('nextSpinIn')}{' '}
                <strong className="text-amber-300">
                  <WheelCountdown unlockAtMs={fortuneWheelUnlockAtMs} readyText={t('spinReadyNow')} />
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Wheel Arena */}
        <div className="flex flex-col items-center justify-center py-2">
          <div className="relative flex items-center justify-center">
            {/* Top Pointer */}
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]">
              <svg width="34" height="36" viewBox="0 0 34 36" aria-hidden="true">
                <defs>
                  <linearGradient id="pointerGold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FEF08A" />
                    <stop offset="55%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#92400E" />
                  </linearGradient>
                </defs>
                <path
                  d="M17 34 L3 8 Q17 0 31 8 Z"
                  fill="url(#pointerGold)"
                  stroke="#451A03"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <circle cx="17" cy="10" r="3.5" fill="#7F1D1D" stroke="#FEF08A" strokeWidth="1.2" />
              </svg>
            </div>

            {/* Outer Ambient Glow */}
            <div className="relative rounded-full p-2 bg-gradient-to-b from-amber-300 via-amber-600 to-amber-900 shadow-[0_0_45px_rgba(245,158,11,0.28)]">
              <div
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transition: `transform ${spinDurationMs}ms cubic-bezier(0.12, 0.85, 0.16, 1)`,
                }}
                className="rounded-full overflow-hidden will-change-transform"
              >
                <svg
                  width={WHEEL_SIZE}
                  height={WHEEL_SIZE}
                  viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
                  className="block w-[272px] h-[272px] sm:w-[320px] sm:h-[320px]"
                  role="img"
                  aria-label={t('fortuneWheel')}
                >
                  <defs>
                    <radialGradient id="wheelBezel" cx="50%" cy="50%" r="50%">
                      <stop offset="82%" stopColor="#78350F" />
                      <stop offset="93%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#451A03" />
                    </radialGradient>
                    {FORTUNE_WHEEL_SEGMENTS.map((seg) => (
                      <radialGradient key={seg.index} id={`wedgeGrad-${seg.index}`} cx="50%" cy="50%" r="55%">
                        <stop offset="20%" stopColor={seg.fillTo} />
                        <stop offset="100%" stopColor={seg.fillFrom} />
                      </radialGradient>
                    ))}
                  </defs>

                  {/* Bezel Backdrop */}
                  <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r={156} fill="url(#wheelBezel)" />

                  {/* 16 Metallic Rim Rivets */}
                  {Array.from({ length: 16 }).map((_, idx) => {
                    const pos = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, 146, idx * 22.5 - 90);
                    return (
                      <circle
                        key={idx}
                        cx={pos.x}
                        cy={pos.y}
                        r={idx % 2 === 0 ? 3.4 : 2.4}
                        fill={idx % 2 === 0 ? '#FEF08A' : '#FBBF24'}
                        stroke="#451A03"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* 8 Prize Wedges */}
                  {FORTUNE_WHEEL_SEGMENTS.map((seg) => {
                    const centerAngle = seg.index * SEGMENT_ANGLE - 90;
                    const startAngle = centerAngle - SEGMENT_ANGLE / 2;
                    const endAngle = centerAngle + SEGMENT_ANGLE / 2;
                    const textPos = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, TEXT_RADIUS, centerAngle);
                    const subPos = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, TEXT_RADIUS - 22, centerAngle);

                    return (
                      <g key={seg.index}>
                        <path
                          d={describeWedgePath(WHEEL_CENTER, WHEEL_CENTER, OUTER_RADIUS, startAngle, endAngle)}
                          fill={`url(#wedgeGrad-${seg.index})`}
                          stroke="#FBBF24"
                          strokeWidth="1.8"
                        />
                        <text
                          x={textPos.x}
                          y={textPos.y}
                          fill={seg.textColor}
                          fontSize="16"
                          fontWeight="800"
                          fontFamily="JetBrains Mono, monospace"
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(${centerAngle + 90}, ${textPos.x}, ${textPos.y})`}
                        >
                          {seg.label}
                        </text>
                        <text
                          x={subPos.x}
                          y={subPos.y}
                          fill={seg.textColor}
                          fillOpacity="0.82"
                          fontSize="8.5"
                          fontWeight="700"
                          letterSpacing="0.8"
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(${centerAngle + 90}, ${subPos.x}, ${subPos.y})`}
                        >
                          COINS
                        </text>
                      </g>
                    );
                  })}

                  {/* Inner Gold Ring */}
                  <circle
                    cx={WHEEL_CENTER}
                    cy={WHEEL_CENTER}
                    r={OUTER_RADIUS}
                    fill="none"
                    stroke="#FDE68A"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>

              {/* Center Interactive Hub */}
              <button
                type="button"
                onClick={handleSpin}
                disabled={isSpinning || committing || !fortuneWheelEligible}
                aria-label={t('spinWheel')}
                className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-[72px] h-[72px] rounded-full border-[3px] border-amber-200 font-display text-xs font-extrabold tracking-wider shadow-[0_0_25px_rgba(0,0,0,0.85)] flex flex-col items-center justify-center transition ${
                  isSpinning || committing || !fortuneWheelEligible
                    ? 'bg-stone-900 text-amber-200/70 cursor-not-allowed'
                    : 'bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-stone-950 hover:brightness-110 active:scale-95 cursor-pointer'
                }`}
              >
                <RotateCw className={`w-4 h-4 mb-0.5 ${isSpinning ? 'animate-spin' : ''}`} />
                <span>{isSpinning ? '...' : t('spin')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Reward Reveal Banner */}
        {wonSegment && (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-extrabold text-emerald-200">
                  +{wonSegment.amount.toLocaleString()} Free Coins Credited!
                </div>
                <div className="text-xs text-emerald-100/80">
                  Added to your playable balance. Come back in 24 hours for your next free spin.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Primary Action CTA */}
        <button
          type="button"
          onClick={handleSpin}
          disabled={isSpinning || committing || !fortuneWheelEligible}
          className={`w-full min-h-[48px] rounded-xl font-display text-sm sm:text-base font-extrabold tracking-wider flex items-center justify-center gap-2 transition ${
            isSpinning || committing
              ? 'bg-amber-700/60 border border-amber-400/40 text-amber-100 cursor-wait'
              : fortuneWheelEligible
                ? 'bg-gradient-to-b from-amber-300 via-amber-500 to-amber-600 text-stone-950 shadow-lg hover:brightness-110 active:scale-[0.99] cursor-pointer'
                : 'bg-black/60 border border-amber-500/25 text-amber-200/75 cursor-not-allowed'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          {isSpinning ? (
            <span>{t('spinning')}</span>
          ) : committing ? (
            <span>Crediting Bonus...</span>
          ) : fortuneWheelEligible ? (
            <span>{t('spinWheel')} · Win Up To 2,500 Coins</span>
          ) : (
            <span>
              {t('nextSpinIn')}{' '}
              <WheelCountdown unlockAtMs={fortuneWheelUnlockAtMs} readyText={t('spinReadyNow')} />
            </span>
          )}
        </button>

        {/* Prize Tiers Legend */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300/80">
            Daily Wheel Prize Tiers (1 Free Spin / 24h)
          </div>
          <div className="grid grid-cols-4 gap-2">
            {FORTUNE_WHEEL_SEGMENTS.slice()
              .sort((a, b) => a.amount - b.amount)
              .map((seg) => (
                <div
                  key={seg.index}
                  className={`rounded-lg border px-2.5 py-2 text-center transition ${
                    wonSegment?.index === seg.index
                      ? 'border-emerald-400 bg-emerald-950/60'
                      : 'border-amber-500/20 bg-black/45'
                  }`}
                >
                  <div className="font-mono-num text-xs sm:text-sm font-extrabold text-amber-200">
                    +{seg.label}
                  </div>
                  <div className="text-[10px] text-amber-200/60">Coins</div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
