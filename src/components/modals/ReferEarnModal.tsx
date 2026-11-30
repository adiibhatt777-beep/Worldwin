import React, { useState } from 'react';
import { Check, Copy, Gift, Share2, Users } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { ModalShell } from './ModalShell';

export const ReferEarnModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    profile,
    settings,
    myReferrals,
    applyReferralCode,
    claimReferralReward,
    isGuestMode,
    loginWithGoogle,
    language,
    notifyToast,
  } = useCasino();
  const t = useTranslator(language);

  const [friendCode, setFriendCode] = useState('');
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined' && profile
      ? `${window.location.origin}/?ref=${profile.referralCode}`
      : typeof window !== 'undefined'
        ? window.location.origin
        : '';

  const copyInvite = () => {
    navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    notifyToast('Invite link copied!', 'green');
    setTimeout(() => setCopied(false), 1800);
  };

  const nativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'WORLDWIN — Dragon vs Tiger & Andar Bahar',
          text: `Join me on WORLDWIN! Use my code ${profile?.referralCode || ''} for +100 Bonus Chips.`,
          url: shareUrl,
        });
      } catch {
        copyInvite();
      }
    } else {
      copyInvite();
    }
  };

  return (
    <ModalShell title={t('referTitle')} onClose={onClose}>
      {isGuestMode ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-3">
          <Users className="w-8 h-8 text-amber-400 mx-auto" />
          <p className="text-sm text-amber-100">{t('signInRequired')}</p>
          <button
            onClick={loginWithGoogle}
            className="px-5 py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-sm cursor-pointer"
          >
            {t('signInGoogle')}
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-amber-500/25 bg-black/40 p-3 text-center">
              <div className="text-xs text-amber-200/70">Reward / Invite</div>
              <div className="font-mono-num text-lg font-bold text-amber-300">+{formatChips(settings.referralBonusAmount)}</div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-black/40 p-3 text-center">
              <div className="text-xs text-amber-200/70">Invited Friends</div>
              <div className="font-mono-num text-lg font-bold text-amber-100">{myReferrals.length}</div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-black/40 p-3 text-center">
              <div className="text-xs text-amber-200/70">Total Earned</div>
              <div className="font-mono-num text-lg font-bold text-emerald-400">{formatChips(profile?.referralEarnings || 0)}</div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-black/45 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-200/80">Your Referral Code</span>
              <span className="font-mono-num text-base font-extrabold text-amber-300">{profile?.referralCode}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={shareUrl}
                className="w-full rounded-xl border border-amber-500/25 bg-black/50 px-3 py-2 text-xs font-mono-num text-amber-100/80"
              />
              <button
                onClick={copyInvite}
                className="px-3.5 py-2 rounded-xl border border-amber-500/35 bg-amber-500/15 text-xs font-bold text-amber-200 shrink-0 cursor-pointer flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
              <button
                onClick={nativeShare}
                className="px-3.5 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>

          {!profile?.referredBy && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await applyReferralCode(friendCode)) setFriendCode('');
              }}
              className="rounded-xl border border-amber-500/25 bg-black/35 p-4 space-y-2.5"
            >
              <label className="block text-xs font-semibold text-amber-200">Have a Friend&apos;s Referral Code? (+100 Chips)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  placeholder="Enter code (e.g. TAJ123456)"
                  value={friendCode}
                  onChange={(e) => setFriendCode(e.target.value)}
                  className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2 text-sm font-mono-num text-amber-100"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-stone-950 text-xs font-bold shrink-0 cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </form>
          )}

          {/* Referred Friends & Claimable Rewards */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Gift className="w-4 h-4" />
              <span>Invited Players</span>
            </div>
            {myReferrals.length === 0 ? (
              <p className="text-xs text-amber-200/55">Share your link on WhatsApp or Telegram to start earning commissions!</p>
            ) : (
              <div className="space-y-2">
                {myReferrals.map((r) => (
                  <div key={r.referralId} className="flex items-center justify-between rounded-xl bg-black/35 border border-amber-500/20 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-bold text-amber-100">{r.referredName}</div>
                      <div className="text-amber-200/60 font-mono-num">Reward: +{formatChips(r.bonusAmount)}</div>
                    </div>
                    {r.claimed ? (
                      <span className="text-emerald-400 font-bold uppercase">Claimed</span>
                    ) : (
                      <button
                        onClick={() => claimReferralReward(r)}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-stone-950 font-bold cursor-pointer hover:brightness-110"
                      >
                        Claim +{formatChips(r.bonusAmount)}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </ModalShell>
  );
};
