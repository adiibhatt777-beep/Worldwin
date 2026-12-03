import React from 'react';
import { Activity, Coins, History, Trophy } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { GameId } from '../../types/casino';
import { formatChips } from '../../utils/crypto';

interface GameLivePanelProps {
  gameId: GameId;
  liveResultText: string;
  livePhaseLabel: string;
  historyItems: { label: string; tone?: 'gold' | 'green' | 'red' | 'blue' | 'neutral' }[];
  currentStake?: number;
  potentialPayout?: number;
}

const TONE_CLASS: Record<string, string> = {
  gold: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  green: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  red: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  blue: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  neutral: 'bg-black/50 text-amber-100/85 border-amber-500/30',
};

export const GameLivePanel: React.FC<GameLivePanelProps> = ({
  gameId,
  liveResultText,
  livePhaseLabel,
  historyItems,
  currentStake = 0,
  potentialPayout,
}) => {
  const { myRounds, language } = useCasino();
  const t = useTranslator(language);

  const recentGameRounds = myRounds.filter((r) => r.gameId === gameId).slice(0, 6);

  return (
    <div className="rounded-2xl border border-[#E5C16C]/25 bg-gradient-to-b from-[#0D231B]/95 to-[#06130E]/98 p-4 shadow-xl space-y-3.5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* 1. Live Result */}
        <div className="rounded-xl border border-[#E5C16C]/20 bg-[#05100C]/70 p-3 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300/85">
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-amber-400" />
              <span>{t('liveResult')}</span>
            </span>
            <span className="font-mono-num text-[10px] text-emerald-300">{livePhaseLabel}</span>
          </div>
          <div className="font-mono-num text-sm sm:text-base font-extrabold text-amber-100 truncate">
            {liveResultText}
          </div>
        </div>

        {/* 2. Live History */}
        <div className="rounded-xl border border-amber-500/25 bg-black/45 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300/85">
            <History className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('liveHistory')}</span>
          </div>
          {historyItems.length === 0 ? (
            <div className="text-xs text-amber-200/55">Waiting for rounds...</div>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              {historyItems.slice(0, 8).map((item, idx) => (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded-md border font-mono-num text-[11px] font-bold ${
                    TONE_CLASS[item.tone || 'neutral']
                  }`}
                >
                  {item.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 3. Active Bet Summary */}
        <div className="rounded-xl border border-amber-500/25 bg-black/45 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300/85">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('liveBets')}</span>
          </div>
          <div className="flex items-center justify-between gap-2 font-mono-num text-sm">
            <span className="text-amber-100/80 text-xs">Active Stake:</span>
            <span className="font-extrabold text-amber-300">{formatChips(currentStake)}</span>
          </div>
          {typeof potentialPayout === 'number' && potentialPayout > 0 && (
            <div className="flex items-center justify-between gap-2 font-mono-num text-xs">
              <span className="text-emerald-200/75">Est. Payout:</span>
              <span className="font-bold text-emerald-300">+{formatChips(potentialPayout)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Recent Settled Bets for This Game */}
      {recentGameRounds.length > 0 && (
        <div className="border-t border-amber-500/20 pt-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200/75">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Your Recent Bets</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {recentGameRounds.map((rnd) => (
              <div
                key={rnd.roundId}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-black/40 px-3 py-1.5 text-xs"
              >
                <span className="text-amber-100/80 truncate">{rnd.summary}</span>
                <span
                  className={`font-mono-num font-bold shrink-0 ${
                    rnd.outcome === 'win'
                      ? 'text-emerald-400'
                      : rnd.outcome === 'tie'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {rnd.outcome === 'win'
                    ? `+${formatChips(rnd.payoutAmount)}`
                    : rnd.outcome === 'tie'
                      ? formatChips(rnd.payoutAmount)
                      : `-${formatChips(rnd.betAmount)}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
