import React, { useState } from 'react';
import { Bell, Headphones, Send } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { SupportTicket } from '../../types/casino';
import { ModalShell } from './ModalShell';

export const SupportNoticeModal: React.FC<{ initialTab: 'notices' | 'support'; onClose: () => void }> = ({
  initialTab,
  onClose,
}) => {
  const {
    notices,
    myTickets,
    createSupportTicket,
    pushEnabled,
    requestPushPermission,
    isGuestMode,
    loginWithGoogle,
    language,
  } = useCasino();
  const t = useTranslator(language);

  const [tab, setTab] = useState<'notices' | 'support'>(initialTab);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('deposit');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    const ok = await createSupportTicket(subject, message, category);
    if (ok) {
      setSubject('');
      setMessage('');
    }
    setSending(false);
  };

  return (
    <ModalShell title={tab === 'notices' ? t('pushAlerts') : t('supportTitle')} onClose={onClose}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 bg-black/45 p-1 rounded-xl border border-amber-500/25">
          <button
            onClick={() => setTab('notices')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'notices' ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Notices & Alerts</span>
          </button>
          <button
            onClick={() => setTab('support')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'support' ? 'bg-amber-500 text-stone-950' : 'text-amber-200/80'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Customer Support</span>
          </button>
        </div>

        {!pushEnabled && (
          <button
            onClick={requestPushPermission}
            className="px-3 py-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            {t('enablePush')}
          </button>
        )}
      </div>

      {tab === 'notices' && (
        <div className="space-y-3">
          {notices.length === 0 ? (
            <div className="rounded-xl border border-amber-500/20 bg-black/35 p-5 text-center text-xs text-amber-200/65">
              Welcome to WORLDWIN! Deposit via Easypaisa, JazzCash, Bank or Universal QR for exact 1:1 Coins and play live tables.
            </div>
          ) : (
            notices.map((n) => (
              <div key={n.noticeId} className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-amber-300">{n.title}</span>
                  <span className="text-[11px] uppercase font-semibold text-amber-200/60">{n.category}</span>
                </div>
                <p className="text-xs text-amber-100/85 leading-relaxed">{n.body}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'support' && (
        <>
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
              <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-amber-500/25 bg-black/40 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="rounded-xl border border-amber-500/35 bg-black/60 px-3 py-2 text-xs font-semibold text-amber-100"
                  >
                    <option value="deposit">Deposit Issue</option>
                    <option value="withdrawal">Withdrawal Issue</option>
                    <option value="game">Game / Table</option>
                    <option value="account">Account & Security</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    placeholder="Subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-amber-500/35 bg-black/60 px-3 py-2 text-sm text-amber-100"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  maxLength={800}
                  placeholder="Describe your issue or transaction ID..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-amber-500/35 bg-black/60 px-3 py-2 text-sm text-amber-100"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Sending...' : 'Submit Ticket'}</span>
                </button>
              </form>

              {myTickets.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-amber-300">Your Support Tickets</div>
                  {myTickets.map((tkt) => (
                    <div key={tkt.ticketId} className="rounded-xl border border-amber-500/20 bg-black/35 p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-100">{tkt.subject}</span>
                        <span className={`uppercase font-bold text-[11px] ${tkt.status === 'resolved' ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {tkt.status}
                        </span>
                      </div>
                      <p className="text-amber-100/75">{tkt.message}</p>
                      {tkt.adminReply && (
                        <div className="mt-2 rounded-lg bg-emerald-950/40 border border-emerald-500/30 p-2.5 text-emerald-200">
                          <span className="font-bold">Support Reply: </span>
                          {tkt.adminReply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </ModalShell>
  );
};
