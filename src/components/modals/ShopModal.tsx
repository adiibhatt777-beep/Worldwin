import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, CreditCard, Download, QrCode, ShieldCheck, Wallet } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { formatChips } from '../../utils/crypto';
import { resolveQrRenderSrc } from '../../utils/qr';
import { ModalShell } from './ModalShell';

const PRESET_PACKS = [500, 1000, 2500, 5000, 10000, 25000];

export const ShopModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { activeBalance, gateways, myTransactions, requestDeposit, isGuestMode, loginWithGoogle, language, notifyToast } = useCasino();
  const t = useTranslator(language);

  const depositGateways = useMemo(() => gateways.filter((g) => g.enabled && g.supportsDeposit), [gateways]);
  const [selectedId, setSelectedId] = useState(depositGateways[0]?.gatewayId || '');
  const selectedGw = depositGateways.find((g) => g.gatewayId === selectedId) || depositGateways[0];

  const [amount, setAmount] = useState<number>(1000);
  const [referenceCode, setReferenceCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrSrc, setQrSrc] = useState('');

  const recentDeposits = myTransactions.filter((tx) => tx.type === 'deposit').slice(0, 6);

  const hasQrOption = Boolean(
    selectedGw &&
      (selectedGw.channel === 'qr' ||
        selectedGw.channel === 'easypaisa' ||
        selectedGw.channel === 'jazzcash' ||
        selectedGw.qrCodeData ||
        selectedGw.qrImageUrl)
  );

  useEffect(() => {
    let cancelled = false;
    if (!selectedGw || !hasQrOption) {
      setQrSrc('');
      return;
    }
    resolveQrRenderSrc({
      qrCodeData: selectedGw.qrCodeData,
      qrImageUrl: selectedGw.qrImageUrl,
      fallbackPayload: `${selectedGw.channel.toUpperCase()}|${selectedGw.accountTitle}|${selectedGw.accountNumber}`,
    })
      .then((src) => {
        if (!cancelled) setQrSrc(src);
      })
      .catch(() => {
        if (!cancelled) setQrSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedGw, hasQrOption]);

  const copyAccount = () => {
    if (!selectedGw) return;
    const textToCopy =
      selectedGw.qrCodeData && !selectedGw.qrCodeData.startsWith('data:')
        ? selectedGw.qrCodeData
        : selectedGw.accountNumber;
    navigator.clipboard?.writeText(textToCopy);
    setCopied(true);
    notifyToast('Payment details copied!', 'green');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGw) return;
    setSubmitting(true);
    const ok = await requestDeposit(selectedGw, amount, referenceCode);
    if (ok) {
      setReferenceCode('');
    }
    setSubmitting(false);
  };

  return (
    <ModalShell title={t('depositTitle')} onClose={onClose}>
      {isGuestMode && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-amber-100">{t('signInRequired')}</p>
          <button
            onClick={loginWithGoogle}
            className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs whitespace-nowrap cursor-pointer"
          >
            {t('signInGoogle')}
          </button>
        </div>
      )}

      <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3.5 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-bold text-emerald-300">1 Real Money = 1 Game Coin (Exact 1:1 Credit)</span>
          <span className="font-mono-num font-extrabold text-amber-300">
            Wallet Balance: {formatChips(activeBalance)} Coins
          </span>
        </div>
        <p className="text-amber-100/80 leading-relaxed">
          1) Choose a receiving wallet below &rarr; 2) Send exact money from your wallet/bank app &amp; enter Amount + TID/UTR &rarr; 3) Verified exact amount appears as Coins in your game balance to bet &amp; withdraw.
        </p>
      </div>

      {/* Gateway Tabs */}
      <div>
        <div className="text-xs font-semibold text-amber-200/80 mb-2">Select Receiving Wallet / QR</div>
        {depositGateways.length === 0 ? (
          <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-xs text-red-200">
            No deposit gateways are currently enabled by Admin.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {depositGateways.map((gw) => (
              <button
                key={gw.gatewayId}
                type="button"
                onClick={() => setSelectedId(gw.gatewayId)}
                className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                  selectedGw?.gatewayId === gw.gatewayId
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-amber-500/25 bg-black/35 hover:border-amber-400/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-amber-100 truncate flex items-center gap-1">
                    {(gw.channel === 'qr' ||
                      gw.channel === 'easypaisa' ||
                      gw.channel === 'jazzcash' ||
                      gw.qrCodeData ||
                      gw.qrImageUrl) && <QrCode className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    <span className="truncate">{gw.name}</span>
                  </span>
                  <span className="text-[10px] font-mono-num font-bold text-emerald-400 shrink-0">1:1</span>
                </div>
                <div className="text-[11px] text-amber-200/60 mt-1 font-mono-num">
                  {formatChips(gw.minAmount)} – {formatChips(gw.maxAmount)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedGw && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Merchant Details + Universal QR Scanner Card */}
          <div className="rounded-xl border border-amber-500/30 bg-black/45 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                {hasQrOption ? <QrCode className="w-4 h-4 text-emerald-400" /> : <Wallet className="w-4 h-4" />}
                <span>{selectedGw.accountTitle}</span>
              </div>
              <button
                type="button"
                onClick={copyAccount}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/35 bg-amber-500/15 text-xs font-semibold text-amber-200 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {hasQrOption && qrSrc && (
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/35 to-black/60 p-3.5">
                <div className="bg-white p-2.5 rounded-xl shadow-lg shrink-0">
                  <img
                    src={qrSrc}
                    alt={`${selectedGw.name} Deposit QR`}
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 object-contain block"
                  />
                </div>
                <div className="space-y-2 text-xs text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                    <QrCode className="w-3.5 h-3.5" />
                    <span>
                      {selectedGw.channel === 'easypaisa'
                        ? 'Easypaisa QR Code'
                        : selectedGw.channel === 'jazzcash'
                          ? 'JazzCash QR Code'
                          : 'Universal Bank & Wallet QR'}
                    </span>
                  </div>
                  <p className="text-amber-100/85 leading-relaxed">
                    {selectedGw.channel === 'easypaisa' ? (
                      <>
                        Scan this QR code in your <strong>Easypaisa App</strong> (or save QR &amp; scan from gallery) to pay directly, then enter your Transaction Ref / TID below.
                      </>
                    ) : selectedGw.channel === 'jazzcash' ? (
                      <>
                        Scan this QR code in your <strong>JazzCash App</strong> (or save QR &amp; scan from gallery) to pay directly, then enter your Transaction Ref / TID below.
                      </>
                    ) : (
                      <>
                        Scan from <strong>any Bank App, Raast, Easypaisa, JazzCash, UPI, or Wallet</strong> to deposit directly, then enter your Transaction Ref / TID below.
                      </>
                    )}
                  </p>
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <a
                      href={qrSrc}
                      download={`${selectedGw.gatewayId}-deposit-qr.png`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-stone-950 font-bold text-[11px] hover:brightness-110"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save QR</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

            <div className="font-mono-num text-base font-bold text-white break-all">{selectedGw.accountNumber}</div>
            {selectedGw.instructions && <p className="text-xs text-amber-100/70">{selectedGw.instructions}</p>}
          </div>

          {/* Preset Chip Packs */}
          <div>
            <div className="text-xs font-semibold text-amber-200/80 mb-2">Choose Deposit Amount</div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-3">
              {PRESET_PACKS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className={`py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer ${
                    amount === val
                      ? 'bg-amber-500 text-stone-950 border-amber-300'
                      : 'bg-black/40 text-amber-200 border-amber-500/30'
                  }`}
                >
                  {formatChips(val)}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={selectedGw.minAmount}
              max={selectedGw.maxAmount}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 font-mono-num text-sm font-bold text-amber-100"
            />
            <p className="text-xs text-emerald-400 mt-1 font-mono-num">
              You will receive {formatChips(amount)} Game Coins (exact 1:1) once payment is verified
            </p>
          </div>

          {/* Reference TID / UTR */}
          <div>
            <label className="block text-xs font-semibold text-amber-200/80 mb-1.5">
              Transaction ID / UTR / Payment Reference
            </label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="e.g. TID-9842104821"
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
              className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 text-sm text-amber-100 placeholder:text-amber-200/35"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || isGuestMode}
            className="w-full py-3 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-display font-extrabold text-sm shadow-lg hover:brightness-110 disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>{submitting ? 'Submitting...' : `Submit Deposit (${formatChips(amount)})`}</span>
          </button>
        </form>
      )}

      {/* Recent Deposits */}
      {recentDeposits.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-amber-500/20">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Recent Deposits</span>
          </div>
          <div className="space-y-1.5">
            {recentDeposits.map((tx) => (
              <div key={tx.txId} className="flex items-center justify-between rounded-xl bg-black/35 border border-amber-500/15 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-amber-100">{tx.gatewayName}</span>
                  <span className="text-amber-200/50 ml-2 font-mono-num">Ref: {tx.referenceCode}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num font-bold text-amber-300">+{formatChips(tx.amount)}</span>
                  <span
                    className={`font-semibold uppercase text-[11px] ${
                      tx.status === 'completed' ? 'text-emerald-400' : tx.status === 'rejected' ? 'text-red-400' : 'text-amber-400'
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
    </ModalShell>
  );
};
