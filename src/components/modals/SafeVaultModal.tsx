import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, History, Lock, ShieldCheck } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { ModalShell } from './ModalShell';

export const SafeVaultModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    profile,
    myTransactions,
    myRounds,
    transferVault,
    setSecurityPin,
    isGuestMode,
    loginWithGoogle,
    language,
  } = useCasino();
  const t = useTranslator(language);

  const [tab, setTab] = useState<'vault' | 'ledger' | 'rounds'>('vault');
  const [amount, setAmount] = useState(500);
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');

  return (
    <ModalShell title={t('safeTitle')} onClose={onClose}>
      {isGuestMode ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 text-amber-400 mx-auto" />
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
          <div className="flex items-center gap-1.5 bg-black/45 p-1 rounded-xl border border-amber-500/25 w-fit">
            {[
              { id: 'vault' as const, label: 'Vault & PIN' },
              { id: 'ledger' as const, label: 'Transactions' },
              { id: 'rounds' as const, label: 'Bet History' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === item.id ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'vault' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4">
                  <div className="text-xs text-amber-200/70">Playable Wallet</div>
                  <div className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{formatChips(profile?.balance || 0)}</div>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-4">
                  <div className="text-xs text-emerald-200/70">Protected Safe Vault</div>
                  <div className="font-mono-num text-xl font-bold text-emerald-300 mt-0.5">{formatChips(profile?.vaultBalance || 0)}</div>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-black/40 p-4 space-y-3">
                <label className="block text-xs font-semibold text-amber-200">Transfer Amount</label>
                <input
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 font-mono-num text-sm font-bold text-amber-100"
                />
                {profile?.pinHash && (
                  <input
                    type="password"
                    maxLength={6}
                    placeholder="Security PIN (required to withdraw from Vault)"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 font-mono-num text-sm text-amber-100"
                  />
                )}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => transferVault('in', amount)}
                    className="py-2.5 rounded-xl bg-emerald-500 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Move to Vault</span>
                  </button>
                  <button
                    onClick={() => transferVault('out', amount, pin)}
                    className="py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpFromLine className="w-4 h-4" />
                    <span>Take from Vault</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await setSecurityPin(newPin)) setNewPin('');
                }}
                className="rounded-xl border border-amber-500/25 bg-black/35 p-4 space-y-2.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{profile?.pinHash ? 'Update Security PIN (Active)' : 'Set 4–6 Digit Withdrawal & Vault PIN'}</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    maxLength={6}
                    pattern="\d{4,6}"
                    required
                    placeholder="Enter 4-6 digits"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-sm text-amber-100"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold shrink-0 cursor-pointer">
                    Save PIN
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'ledger' && (
            <div className="space-y-2">
              {myTransactions.length === 0 ? (
                <p className="text-xs text-amber-200/60 py-6 text-center">No wallet transactions yet.</p>
              ) : (
                myTransactions.map((tx) => (
                  <div key={tx.txId} className="flex items-center justify-between rounded-xl bg-black/35 border border-amber-500/20 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-bold text-amber-100 uppercase">{tx.type.replace('_', ' ')}</div>
                      <div className="text-amber-200/60">{tx.gatewayName || tx.adminNote || tx.txId}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-bold text-amber-300">{formatChips(tx.amount)}</div>
                      <div
                        className={`uppercase font-semibold text-[11px] ${
                          tx.status === 'completed' ? 'text-emerald-400' : tx.status === 'rejected' ? 'text-red-400' : 'text-amber-400'
                        }`}
                      >
                        {tx.status}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'rounds' && (
            <div className="space-y-2">
              {myRounds.length === 0 ? (
                <div className="text-xs text-amber-200/60 py-6 text-center flex flex-col items-center gap-2">
                  <History className="w-6 h-6 text-amber-500/50" />
                  <span>Play a round to see your cloud game ledger.</span>
                </div>
              ) : (
                myRounds.map((r) => (
                  <div key={r.roundId} className="flex items-center justify-between rounded-xl bg-black/35 border border-amber-500/20 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-amber-100 uppercase">{r.gameId.replace('_', ' ')}</div>
                      <div className="text-amber-200/60 truncate">{r.summary}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-mono-num font-bold ${r.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {r.netProfit >= 0 ? `+${formatChips(r.netProfit)}` : formatChips(r.netProfit)}
                      </div>
                      <div className="text-amber-200/50 font-mono-num">Bet: {formatChips(r.betAmount)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
};
