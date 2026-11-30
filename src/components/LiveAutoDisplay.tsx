import React, { useEffect, useRef } from 'react';
import { Bomb, Car, Cherry, Clock, Crown, Diamond, Flame, Gem, Hand, Plane, Rocket, ShieldCheck, Trees } from 'lucide-react';
import { CASINO_GAMES } from '../context/CasinoContext';
import { GameId } from '../types/casino';
import { AutoTableId, PublicLiveSnapshot } from '../types/live';
import { RANK_LABELS } from './games/PlayingCard';

export function getLiveGameReadout(
  gameId: GameId,
  liveState: PublicLiveSnapshot | null
): { statusText: string; detailText: string; isHighlight: boolean } {
  if (!liveState) {
    return { statusText: 'SYNCING', detailText: 'Connecting live...', isHighlight: false };
  }

  if (gameId === 'aviator') {
    const av = liveState.aviator;
    if (av.phase === 'flying') {
      return {
        statusText: `${av.multiplier.toFixed(2)}× LIVE`,
        detailText: 'FLYING NOW',
        isHighlight: true,
      };
    }
    if (av.phase === 'crashed') {
      return {
        statusText: `FLEW ${(av.crashedAt || av.multiplier).toFixed(2)}×`,
        detailText: `NEXT ${Math.ceil(av.countdown)}s`,
        isHighlight: false,
      };
    }
    return {
      statusText: `BET ${Math.ceil(av.countdown)}s`,
      detailText: `Last ${av.history[0]?.toFixed(2) || '1.00'}×`,
      isHighlight: false,
    };
  }

  if (gameId === 'tiger_dragon') {
    const td = liveState.tigerDragon;
    if (td.phase === 'reveal' && td.tigerCard && td.dragonCard && td.winner) {
      return {
        statusText: `${td.winner.toUpperCase()} WON`,
        detailText: `T:${RANK_LABELS[td.tigerCard.rank]} vs D:${RANK_LABELS[td.dragonCard.rank]}`,
        isHighlight: true,
      };
    }
    if (td.phase === 'bet_closed') {
      return {
        statusText: `LOCKED ${Math.max(0, Math.ceil(25 - td.elapsed))}s`,
        detailText: `${td.elapsed.toFixed(0)}s / 30s`,
        isHighlight: false,
      };
    }
    return {
      statusText: `BET ${Math.max(0, Math.ceil(20 - td.elapsed))}s`,
      detailText: `${td.elapsed.toFixed(0)}s / 30s`,
      isHighlight: false,
    };
  }

  const tbl = liveState.tables[gameId as AutoTableId];
  if (!tbl) {
    return { statusText: 'AUTO LIVE', detailText: 'Ready', isHighlight: false };
  }

  const secsLeft =
    tbl.phase === 'betting'
      ? Math.max(0, Math.ceil(tbl.betDuration - tbl.elapsed))
      : Math.max(0, Math.ceil(tbl.totalDuration - tbl.elapsed));

  if (tbl.phase === 'reveal' && tbl.result) {
    const res = tbl.result;
    let outcomeLabel = tbl.history[0]?.toUpperCase() || 'RESULT';
    if (gameId === 'andar_bahar' && res.winner) {
      outcomeLabel = `${String(res.winner).toUpperCase()} WON`;
    } else if (gameId === 'seven_up_down' && res.sum !== undefined) {
      outcomeLabel = `${String(res.winner || '').toUpperCase()} (${res.sum})`;
    } else if (gameId === 'roulette' && res.winningNumber !== undefined) {
      outcomeLabel = `#${res.winningNumber} ${String(res.color || '').toUpperCase()}`;
    } else if ((gameId === 'car_roulette' || gameId === 'zoo_roulette') && res.winnerId) {
      outcomeLabel = `${String(res.winnerId).toUpperCase()} ${res.mult}×`;
    } else if (gameId === 'fruit_line' && Array.isArray(res.reels)) {
      outcomeLabel = (res.reels as string[]).join(' ');
    } else if (gameId === 'one_of_three' && res.winningCup !== undefined) {
      outcomeLabel = `BELL #${Number(res.winningCup) + 1}`;
    } else if (gameId === 'rps' && res.housePick) {
      outcomeLabel = `HOUSE ${String(res.housePick).toUpperCase()}`;
    } else if (gameId === 'mines') {
      outcomeLabel = res.bustedIndex !== null && res.bustedIndex !== undefined ? 'BOOM' : `${Number(res.mult || 0).toFixed(2)}× GEMS`;
    }
    return {
      statusText: outcomeLabel,
      detailText: `NEXT ${secsLeft}s`,
      isHighlight: true,
    };
  }

  return {
    statusText: `BET ${secsLeft}s`,
    detailText: tbl.history[0] ? `Last ${tbl.history[0].toUpperCase()}` : 'AUTO LIVE',
    isHighlight: false,
  };
}

export const AviatorHeroDisplay: React.FC<{
  liveState: PublicLiveSnapshot | null;
  onPlayAviator: () => void;
}> = React.memo(({ liveState, onPlayAviator }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const av = liveState?.aviator;
  const phase = av?.phase || 'betting';
  const multiplier = av?.multiplier || 1.0;
  const countdown = av?.countdown || 0;
  const history = av?.history || [2.41, 1.32, 5.8, 1.08, 3.15];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle radar lines
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 55) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 28; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (phase === 'betting') {
      // Idle runway line with pulsing jet
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, h - 18);
      ctx.lineTo(w - 24, h - 18);
      ctx.stroke();
      return;
    }

    const progress = Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(10));
    const endX = 24 + progress * (w - 64);
    const endY = h - 20 - Math.pow(progress, 0.85) * (h - 46);
    const cpX = endX * 0.52;
    const cpY = h - 18;

    const grad = ctx.createLinearGradient(0, endY, 0, h);
    if (phase === 'crashed') {
      grad.addColorStop(0, 'rgba(220, 38, 38, 0.38)');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0.02)');
    } else {
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
      grad.addColorStop(1, 'rgba(225, 29, 72, 0.04)');
    }

    ctx.beginPath();
    ctx.moveTo(18, h - 16);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.lineTo(endX, h - 16);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(18, h - 16);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.strokeStyle = phase === 'crashed' ? '#EF4444' : '#FBBF24';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    if (phase === 'flying') {
      ctx.save();
      ctx.translate(endX, endY);
      ctx.rotate(-0.35);
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-12, 3);
      ctx.lineTo(15, -3);
      ctx.lineTo(10, 6);
      ctx.lineTo(-2, 6);
      ctx.lineTo(2, 12);
      ctx.lineTo(-4, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [phase, multiplier]);

  return (
    <div className="rounded-2xl border border-[#E4D6B5] bg-white p-4 sm:p-5 shadow-[0_14px_38px_rgba(165,120,34,0.12)] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
      {/* Live Mini Radar Display */}
      <div className="lg:col-span-7 relative rounded-xl border border-[#D4AF37]/55 bg-[radial-gradient(ellipse_at_top,#2D0B10_0%,#140608_65%,#080304_100%)] overflow-hidden h-40 sm:h-44 shadow-inner">
        <canvas ref={canvasRef} width={520} height={176} className="w-full h-full block" />
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-3 text-center">
          {phase === 'betting' && (
            <>
              <div className="flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-widest">
                <Plane className="w-4 h-4" />
                <span>AVIATOR · NEXT FLIGHT IN</span>
              </div>
              <div className="font-mono-num text-3xl sm:text-4xl font-extrabold text-amber-200 mt-1">
                {countdown.toFixed(1)}s
              </div>
            </>
          )}
          {phase === 'flying' && (
            <>
              <div className="font-mono-num text-4xl sm:text-5xl font-extrabold text-white drop-shadow-[0_0_20px_rgba(251,191,36,0.7)]">
                {multiplier.toFixed(2)}×
              </div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-300 mt-1">
                FLYING LIVE ON AUTO DISPLAY
              </div>
            </>
          )}
          {phase === 'crashed' && (
            <>
              <div className="text-xs font-extrabold uppercase tracking-widest text-rose-400">FLEW AWAY</div>
              <div className="font-mono-num text-4xl font-extrabold text-red-400">
                {(av?.crashedAt || multiplier).toFixed(2)}×
              </div>
              <div className="text-[11px] text-amber-200/80">Restarting in {countdown.toFixed(1)}s</div>
            </>
          )}
        </div>
        <div className="absolute top-2.5 left-3 flex items-center gap-1.5 text-[11px] font-bold text-amber-200/90">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>AUTO LIVE · {av?.roundId || 'av_1'}</span>
        </div>
      </div>

      {/* Aviator Details & Direct Bet Action */}
      <div className="lg:col-span-5 flex flex-col justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#9A6816] tracking-wide flex items-center gap-2">
              <Rocket className="w-5 h-5 text-rose-600" />
              <span>AVIATOR CRASH LIVE</span>
            </h2>
            <span className="text-[11px] font-mono-num font-extrabold text-[#0F7641]">MIN 10 COINS</span>
          </div>
          <p className="text-xs text-[#3A3024] font-medium">
            Live automatic flights running 24/7. Bet from 10 coins and cash out before takeoff ends.
          </p>
        </div>

        {/* Recent Crash Multipliers */}
        <div className="flex items-center gap-1.5 flex-wrap font-mono-num text-[11px]">
          <span className="text-[#5E5242] font-sans font-bold mr-1">Last:</span>
          {history.slice(0, 6).map((m, idx) => (
            <span
              key={idx}
              className={`px-2 py-0.5 rounded font-bold shadow-xs ${
                m >= 5
                  ? 'bg-gradient-to-b from-[#F5DA8D] to-[#D8A444] text-[#231706] border border-[#C58E29]/60'
                  : m >= 2
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
              }`}
            >
              {m.toFixed(2)}×
            </span>
          ))}
        </div>

        <button
          onClick={onPlayAviator}
          className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-display font-extrabold text-sm tracking-wider shadow-[0_6px_18px_rgba(176,120,27,0.3)] hover:brightness-105 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
        >
          <Rocket className="w-4 h-4 shrink-0" />
          <span>PLAY AVIATOR · BET 10 COINS</span>
        </button>
      </div>
    </div>
  );
});

export const AllGamesAutoWall: React.FC<{
  liveState: PublicLiveSnapshot | null;
  onOpenGame: (id: GameId) => void;
}> = React.memo(({ liveState, onOpenGame }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
      {CASINO_GAMES.map((game) => {
        const readout = getLiveGameReadout(game.id, liveState);
        const av = liveState?.aviator;
        const td = liveState?.tigerDragon;
        const tbl = game.id !== 'aviator' && game.id !== 'tiger_dragon' ? liveState?.tables[game.id as AutoTableId] : null;

        return (
          <div
            key={game.id}
            onClick={() => onOpenGame(game.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onOpenGame(game.id);
            }}
            className="rounded-2xl border-[1.5px] border-[#E4D6B5] bg-white p-4 hover:border-[#C58E29] transition cursor-pointer flex flex-col justify-between gap-3 shadow-[0_8px_22px_rgba(165,120,34,0.1)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {game.id === 'aviator' && <Plane className="w-4 h-4 text-rose-600 shrink-0" />}
                {game.id === 'tiger_dragon' && <Flame className="w-4 h-4 text-[#B8821D] shrink-0" />}
                {game.id === 'andar_bahar' && <Crown className="w-4 h-4 text-[#B8821D] shrink-0" />}
                {game.id === 'mines' && <Bomb className="w-4 h-4 text-sky-600 shrink-0" />}
                {game.id === 'fruit_line' && <Cherry className="w-4 h-4 text-rose-600 shrink-0" />}
                {game.id === 'car_roulette' && <Car className="w-4 h-4 text-red-600 shrink-0" />}
                {game.id === 'zoo_roulette' && <Trees className="w-4 h-4 text-emerald-700 shrink-0" />}
                {game.id === 'one_of_three' && <Gem className="w-4 h-4 text-sky-600 shrink-0" />}
                {game.id === 'rps' && <Hand className="w-4 h-4 text-purple-700 shrink-0" />}
                {(game.id === 'roulette' || game.id === 'seven_up_down') && (
                  <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
                <h3 className="font-display text-sm font-extrabold text-[#1D1710] truncate">{game.fallbackTitle}</h3>
              </div>
              <span
                className={`font-mono-num text-xs font-extrabold whitespace-nowrap ${
                  readout.isHighlight ? 'text-[#0F7641]' : 'text-[#9A6816]'
                }`}
              >
                {readout.statusText}
              </span>
            </div>

            {/* Live Visual Mini Arena per Game */}
            <div className="rounded-xl border border-[#E6DAC0] bg-[#FAF7EE] p-3 min-h-[78px] flex items-center justify-center">
              {game.id === 'aviator' && av && (
                <div className="w-full flex items-center justify-between">
                  <div className="font-mono-num text-2xl font-extrabold text-[#1D1710]">
                    {av.phase === 'crashed' ? `${(av.crashedAt || av.multiplier).toFixed(2)}×` : `${av.multiplier.toFixed(2)}×`}
                  </div>
                  <div className="text-right text-[11px] font-mono-num text-[#6E604C] font-semibold">
                    <div className="text-[#9A6816] font-bold">{av.phase.toUpperCase()}</div>
                    <div>Last: {av.history.slice(0, 3).map((x) => `${x.toFixed(1)}×`).join(' · ')}</div>
                  </div>
                </div>
              )}

              {game.id === 'tiger_dragon' && td && (
                <div className="w-full flex items-center justify-between font-mono-num">
                  <div className="text-center">
                    <div className="text-[10px] text-[#9A6816] font-bold">TIGER</div>
                    <div className="text-lg font-extrabold text-[#1D1710]">
                      {td.phase === 'reveal' && td.tigerCard ? RANK_LABELS[td.tigerCard.rank] : '?'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-xs font-bold text-[#2A2218]">{td.elapsed.toFixed(0)}s / 30s</div>
                    <div className="text-[10px] text-[#0F7641] font-bold uppercase">
                      {td.phase === 'betting' ? 'Bet Open' : td.phase === 'bet_closed' ? 'Locked' : `${td.winner} Won`}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-[10px] text-sky-700 font-bold">DRAGON</div>
                    <div className="text-lg font-extrabold text-[#1D1710]">
                      {td.phase === 'reveal' && td.dragonCard ? RANK_LABELS[td.dragonCard.rank] : '?'}
                    </div>
                  </div>
                </div>
              )}

              {game.id === 'mines' && tbl && (
                <div className="w-full flex items-center justify-between">
                  <div className="grid grid-cols-5 gap-1">
                    {Array.from({ length: 10 }).map((_, idx) => {
                      const revealRes = tbl.result as { revealedSafe?: number[]; bustedIndex?: number | null } | null;
                      const hitGem = tbl.phase === 'reveal' && revealRes?.revealedSafe?.includes(idx);
                      const hitBomb = tbl.phase === 'reveal' && revealRes?.bustedIndex === idx;
                      return (
                        <div
                          key={idx}
                          className={`w-4 h-4 rounded flex items-center justify-center ${
                            hitBomb ? 'bg-red-600' : hitGem ? 'bg-emerald-500/35 border border-emerald-600/40' : 'bg-[#E8DEC3]'
                          }`}
                        >
                          {hitGem && <Diamond className="w-2.5 h-2.5 text-sky-700" />}
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-right font-mono-num text-xs">
                    <div className="font-bold text-[#1D1710]">{readout.statusText}</div>
                    <div className="text-[11px] text-[#6E604C]">{readout.detailText}</div>
                  </div>
                </div>
              )}

              {game.id !== 'aviator' && game.id !== 'tiger_dragon' && game.id !== 'mines' && tbl && (
                <div className="w-full flex items-center justify-between font-mono-num text-xs">
                  <div>
                    <div className="text-sm font-extrabold text-[#1D1710]">{readout.statusText}</div>
                    <div className="text-[11px] text-[#6E604C] mt-0.5">{readout.detailText}</div>
                  </div>
                  <div className="text-right text-[11px] font-bold text-[#0F7641]">
                    {tbl.history.slice(0, 3).join(' · ')}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="text-[#6E604C] font-mono-num font-semibold">{readout.detailText}</span>
              <span className="font-extrabold text-[#9A6816]">Open &amp; Bet →</span>
            </div>
          </div>
        );
      })}
    </div>
  );
});
