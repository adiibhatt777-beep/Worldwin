import React, { useMemo, useState } from 'react';
import { Crown, Medal, Trophy } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { ModalShell } from './ModalShell';

export const LeaderboardModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { leaderboard, profile, isGuestMode, loginWithGoogle, language } = useCasino();
  const t = useTranslator(language);
  const [sortBy, setSortBy] = useState<'totalWon' | 'balance' | 'biggestWin'>('totalWon');

  const sorted = useMemo(() => {
    return [...leaderboard].sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0));
  }, [leaderboard, sortBy]);

  return (
    <ModalShell title={t('leaderboardTitle')} onClose={onClose}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 bg-black/45 p-1 rounded-xl border border-amber-500/25">
          {[
            { id: 'totalWon' as const, label: 'Total Winnings' },
            { id: 'balance' as const, label: 'Top Chips' },
            { id: 'biggestWin' as const, label: 'Biggest Hit' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSortBy(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                sortBy === tab.id ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80 hover:text-amber-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-emerald-400 font-semibold">Live Cloud Sync</span>
      </div>

      {isGuestMode ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-3">
          <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
          <p className="text-sm text-amber-100">{t('signInRequired')}</p>
          <button
            onClick={loginWithGoogle}
            className="px-5 py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-sm cursor-pointer"
          >
            {t('signInGoogle')}
          </button>
        </div>
      ) : sorted.length === 0 ? (
        <div className="py-10 text-center text-sm text-amber-200/60">No players ranked yet. Play a round to claim #1!</div>
      ) : (
        <div className="space-y-2">
          {sorted.map((entry, idx) => {
            const isMe = entry.uid === profile?.uid;
            return (
              <div
                key={entry.uid}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                  isMe
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-amber-500/20 bg-black/35'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center font-mono-num font-bold text-sm shrink-0 bg-black/50 border border-amber-500/30">
                    {idx === 0 ? (
                      <Crown className="w-4 h-4 text-amber-400" />
                    ) : idx === 1 ? (
                      <Medal className="w-4 h-4 text-slate-300" />
                    ) : idx === 2 ? (
                      <Medal className="w-4 h-4 text-amber-600" />
                    ) : (
                      <span className="text-amber-200/80">{idx + 1}</span>
                    )}
                  </div>
                  <img
                    src={entry.avatarUrl || '/src/assets/images/casino_avatar_vip_1795894786405.jpg'}
                    alt={entry.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-amber-400/50 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-amber-100 truncate">
                      {entry.displayName} {isMe && <span className="text-xs text-amber-400">(You)</span>}
                    </div>
                    <div className="text-[11px] text-amber-200/60">
                      ID:{entry.numericId} · VIP{entry.vipLevel}
                      {entry.lastWinGame ? ` · ${entry.lastWinGame}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <div className="font-mono-num text-sm font-bold text-amber-300">{formatChips(entry[sortBy] || 0)}</div>
                  <div className="text-[11px] text-amber-200/60">Chips: {formatChips(entry.balance)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
};
