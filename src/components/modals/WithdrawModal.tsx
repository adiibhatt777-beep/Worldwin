import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Lock, ShieldCheck } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { MAX_DAILY_WITHDRAWAL } from '../../types/casino';
import { formatChips } from '../../utils/crypto';
import { ModalShell } from './ModalShell';

export const WithdrawModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    profile,
    gateways,
    settings,
    myTransactions,
    withdrawnToday,
    remainingDailyWithdrawal,
    requestWithdrawal,
    isGuestMode,
    loginWithGoogle,
    language,
  } = useCasino();
  const t = useTranslator(language);

  const withdrawGateways = useMemo(
    () => gateways.filter((g) => g.enabled && g.supportsWithdrawal),
    [gateways]
  );
  const [selectedId, setSelectedId] = useState(withdrawGateways[0]?.gatewayId || '');
  const selectedGw = withdrawGateways.find((g) => g.gatewayId === selectedId) || withdrawGateways[0];

  const maxAllowedInput = Math.min(profile?.balance || 0, remainingDailyWithdrawal);
  const [amount, setAmount] = useState<number>(
    Math.min(Math.max(settings.minWithdrawal, 500), Math.max(settings.minWithdrawal, remainingDailyWithdrawal))
  );
  const [accountDetails, setAccountDetails] = useState(profile?.savedPaymentAccount || '');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const recentWithdrawals = myTransactions.filter((tx) => tx.type === 'withdrawal').slice(0, 6);
  const dailyPct = Math.min(100, Math.round((withdrawnToday / MAX_DAILY_WITHDRAWAL) * 100));
  const dailyExhausted = remainingDailyWithdrawal < settings.minWithdrawal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGw || dailyExhausted) return;
    setSubmitting(true);
    const ok = await requestWithdrawal(selectedGw, amount, accountDetails, pin);
    if (ok) {
      setPin('');
    }
    setSubmitting(false);
  };

  return (
    <ModalShell title={t('withdrawTitle')} onClose={onClose}>
      {isGuestMode ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-3">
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
          <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-xs text-amber-200/70">Withdrawable Balance</div>
                <div className="font-mono-num text-2xl font-bold text-amber-300">
                  {formatChips(profile?.balance || 0)}
                </div>
              </div>
              <div className="text-right text-xs text-amber-200/70">
                <div>
                  Min Withdrawal:{' '}
                  <span className="font-mono-num text-amber-100">{formatChips(settings.minWithdrawal)}</span>
                </div>
                <div>
                  Vault Balance:{' '}
                  <span className="font-mono-num text-amber-100">{formatChips(profile?.vaultBalance || 0)}</span>
                </div>
              </div>
            </div>

            {/* Strict 100K Daily Withdrawal Cap Tracker */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Daily Max Limit: {MAX_DAILY_WITHDRAWAL.toLocaleString()} Coins / Day</span>
                </span>
                <span className="font-mono-num font-bold text-amber-200">
                  Remaining: {formatChips(remainingDailyWithdrawal)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/60 overflow-hidden">
                <div
                  className={`h-full transition-all ${dailyPct >= 95 ? 'bg-rose-500' : 'bg-emerald-400'}`}
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
              <div className="text-[11px] text-amber-100/70 font-mono-num">
                Used Today: {formatChips(withdrawnToday)} / {MAX_DAILY_WITHDRAWAL.toLocaleString()}
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">Payout Method</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {withdrawGateways.map((gw) => (
                  <button
                    key={gw.gatewayId}
                    type="button"
                    onClick={() => setSelectedId(gw.gatewayId)}
                    className={`rounded-xl border p-2.5 text-xs font-bold text-center cursor-pointer transition ${
                      selectedGw?.gatewayId === gw.gatewayId
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-amber-500/25 bg-black/35 text-amber-100/80'
                    }`}
                  >
                    {gw.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">
                Your Account Number / IBAN / UPI ID / Wallet Title
              </label>
              <input
                type="text"
                required
                maxLength={160}
                placeholder="e.g. Easypaisa 03001234567 - Ali Khan"
                value={accountDetails}
                onChange={(e) => setAccountDetails(e.target.value)}
                className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 text-sm text-amber-100 placeholder:text-amber-200/35"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">
                  Withdrawal Amount (Max {MAX_DAILY_WITHDRAWAL.toLocaleString()}/day)
                </label>
                <input
                  type="number"
                  required
                  min={settings.minWithdrawal}
                  max={Math.max(settings.minWithdrawal, maxAllowedInput)}
                  value={amount}
                  onChange={(e) => setAmount(Math.min(MAX_DAILY_WITHDRAWAL, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 font-mono-num text-sm font-bold text-amber-100"
                />
              </div>

              {profile?.pinHash && (
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-amber-200/80 mb-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Security PIN</span>
                  </label>
                  <input
                    type="password"
                    required
                    maxLength={6}
                    placeholder="Enter 4-6 digit PIN"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 font-mono-num text-sm text-amber-100"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedGw || dailyExhausted || amount > remainingDailyWithdrawal}
              className="w-full py-3 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-display font-extrabold text-sm shadow-lg hover:brightness-110 disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>
                {dailyExhausted
                  ? 'Daily 100K Limit Reached'
                  : submitting
                    ? 'Processing...'
                    : `Request Withdrawal (${formatChips(amount)})`}
              </span>
            </button>
          </form>

          {recentWithdrawals.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-amber-500/20">
              <div className="text-xs font-semibold text-amber-300">Withdrawal History</div>
              <div className="space-y-1.5">
                {recentWithdrawals.map((tx) => (
                  <div
                    key={tx.txId}
                    className="flex items-center justify-between rounded-xl bg-black/35 border border-amber-500/15 px-3 py-2 text-xs"
                  >
                    <div className="truncate pr-2">
                      <span className="font-semibold text-amber-100">{tx.gatewayName}</span>
                      <span className="text-amber-200/60 ml-2">{tx.accountDetails}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-num font-bold text-amber-300">{formatChips(tx.amount)}</span>
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          tx.status === 'completed'
                            ? 'text-emerald-400'
                            : tx.status === 'rejected'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
};
