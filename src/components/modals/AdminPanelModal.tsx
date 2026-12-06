import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  BarChart3,
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  Headphones,
  Lock,
  Plane,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { CASINO_GAMES, useCasino } from '../../context/CasinoContext';
import { auth } from '../../firebase';
import { GatewayChannel, NoticeMessage, PaymentGateway } from '../../types/casino';
import { AutoTableId, TigerDragonTableId, TigerDragonWinner } from '../../types/live';
import { getApiUrl, getFallbackBackendApiUrl } from '../../utils/appUrls';
import { formatChips, makeSafeId } from '../../utils/crypto';
import { compressQrImageFile, isSafeRasterDataUrl, resolveQrRenderSrc } from '../../utils/qr';
import { RANK_LABELS } from '../games/PlayingCard';
import { ModalShell } from './ModalShell';

type AdminTab = 'live' | 'analytics' | 'requests' | 'gateways' | 'users' | 'games' | 'support' | 'security';

interface ProtectedEngineConfig {
  rootAdminEmail: string;
  aviatorHouseEdgePercent: number;
  aviatorMaxMultiplierCap: number;
  tdRoundDurationSec: number;
  tdAdminEarlyRevealSec: number;
  tdBetCloseSec: number;
  tdAllRevealSec: number;
  chatDisabled: boolean;
  sourcemapExposed: boolean;
}

export const AdminPanelModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    isAdmin,
    isRootAdmin,
    adminUsers,
    adminTransactions,
    adminTickets,
    adminRounds,
    adminLoading,
    refreshAdminData,
    adminProcessTransaction,
    adminUpdateUser,
    adminSaveGateway,
    adminBroadcastNotice,
    adminReplyTicket,
    adminUpdateSettings,
    gateways,
    settings,
    liveState,
    adminPreview,
    sendAdminLiveControl,
    notifyToast,
  } = useCasino();

  const [tab, setTab] = useState<AdminTab>('live');
  const [selectedAdminTdTable, setSelectedAdminTdTable] = useState<TigerDragonTableId>('table_1');
  const [userSearch, setUserSearch] = useState('');
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, number>>({});
  const [aviatorTargetInput, setAviatorTargetInput] = useState(2.5);

  // Gateway & Universal QR editor state
  const [editingGw, setEditingGw] = useState<PaymentGateway | null>(null);
  const [gwQrPreviewSrc, setGwQrPreviewSrc] = useState('');
  const [uploadingQr, setUploadingQr] = useState(false);

  // Root-Admin-only Code & Security config state
  const [protectedConfig, setProtectedConfig] = useState<ProtectedEngineConfig | null>(null);
  const [edgeInput, setEdgeInput] = useState<number>(3.5);
  const [maxCapInput, setMaxCapInput] = useState<number>(50);
  const [savingSecurity, setSavingSecurity] = useState(false);

  // Notice broadcast state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeCat, setNoticeCat] = useState<NoticeMessage['category']>('promo');

  // Ticket reply state
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Settings form state
  const [houseEdge, setHouseEdge] = useState(settings.houseEdgePercent);
  const [minWdr, setMinWdr] = useState(settings.minWithdrawal);
  const [maintenance, setMaintenance] = useState(settings.maintenanceMode);
  const [marquee, setMarquee] = useState(settings.marqueeText || '');
  const [disabledList, setDisabledList] = useState<string[]>(
    (settings.disabledGames || '').split(',').map((s) => s.trim()).filter(Boolean)
  );

  useEffect(() => {
    if (isAdmin) {
      refreshAdminData();
    }
  }, [isAdmin, refreshAdminData]);

  useEffect(() => {
    let cancelled = false;
    if (!editingGw) {
      setGwQrPreviewSrc('');
      return;
    }
    const hasQr = Boolean(
      editingGw.channel === 'qr' ||
        editingGw.channel === 'easypaisa' ||
        editingGw.channel === 'jazzcash' ||
        editingGw.qrCodeData ||
        editingGw.qrImageUrl
    );
    if (!hasQr) {
      setGwQrPreviewSrc('');
      return;
    }
    resolveQrRenderSrc({
      qrCodeData: editingGw.qrCodeData,
      qrImageUrl: editingGw.qrImageUrl,
      fallbackPayload: `${editingGw.channel.toUpperCase()}|${editingGw.accountTitle}|${editingGw.accountNumber}`,
    })
      .then((src) => {
        if (!cancelled) setGwQrPreviewSrc(src);
      })
      .catch(() => {
        if (!cancelled) setGwQrPreviewSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [editingGw]);

  useEffect(() => {
    if (!isRootAdmin || tab !== 'security' || !auth.currentUser) return;
    let cancelled = false;
    auth.currentUser
      .getIdToken()
      .then(async (token) => {
        const init = { headers: { Authorization: `Bearer ${token}` } };
        const resp = await fetch(getApiUrl('/api/admin/protected-config'), init);
        if (resp.status === 404) {
          return fetch(getFallbackBackendApiUrl('/api/admin/protected-config'), init);
        }
        return resp;
      })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.config) {
          setProtectedConfig(data.config);
          setEdgeInput(data.config.aviatorHouseEdgePercent);
          setMaxCapInput(data.config.aviatorMaxMultiplierCap);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isRootAdmin, tab]);

  const stats = useMemo(() => {
    const approvedDeposits = adminTransactions
      .filter((t) => t.type === 'deposit' && t.status === 'completed')
      .reduce((s, t) => s + t.amount, 0);
    const approvedWithdrawals = adminTransactions
      .filter((t) => t.type === 'withdrawal' && t.status === 'completed')
      .reduce((s, t) => s + t.amount, 0);
    const pendingDeposits = adminTransactions.filter((t) => t.type === 'deposit' && t.status === 'pending');
    const pendingWithdrawals = adminTransactions.filter((t) => t.type === 'withdrawal' && t.status === 'pending');
    const totalWagered = adminRounds.reduce((s, r) => s + r.betAmount, 0);
    const totalPaid = adminRounds.reduce((s, r) => s + r.payoutAmount, 0);
    const houseProfit = totalWagered - totalPaid;

    // Breakdown by game
    const byGame: Record<string, number> = {};
    adminRounds.forEach((r) => {
      byGame[r.gameId] = (byGame[r.gameId] || 0) + r.betAmount;
    });
    const gameBars = Object.entries(byGame)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const maxGameVol = Math.max(1, ...gameBars.map((g) => g[1]));

    return {
      approvedDeposits,
      approvedWithdrawals,
      pendingDeposits,
      pendingWithdrawals,
      totalWagered,
      houseProfit,
      gameBars,
      maxGameVol,
    };
  }, [adminTransactions, adminRounds]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q) ||
        u.numericId.includes(q)
    );
  }, [adminUsers, userSearch]);

  if (!isAdmin) {
    return (
      <ModalShell title="Restricted Access" onClose={onClose}>
        <div className="py-8 text-center text-sm text-red-300">Admin authorization required.</div>
      </ModalShell>
    );
  }

  return (
    <ModalShell title="Admin Control Center" onClose={onClose} wide>
      {/* Top Tab Navigation */}
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-amber-500/20 pb-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'live' as AdminTab, label: 'Live Auto / Manual', icon: Radio },
            { id: 'analytics' as AdminTab, label: 'Analytics', icon: BarChart3 },
            {
              id: 'requests' as AdminTab,
              label: `Withdrawals & Deposits (${stats.pendingWithdrawals.length + stats.pendingDeposits.length})`,
              icon: Activity,
            },
            { id: 'gateways' as AdminTab, label: 'Payment Gateways', icon: CreditCard },
            { id: 'users' as AdminTab, label: `Users (${adminUsers.length})`, icon: Users },
            { id: 'games' as AdminTab, label: 'Games & Config', icon: Settings2 },
            { id: 'support' as AdminTab, label: 'Notices & Support', icon: Headphones },
            ...(isRootAdmin ? [{ id: 'security' as AdminTab, label: 'Code & Security', icon: Lock }] : []),
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-black/40 text-amber-200/85 border border-amber-500/25 hover:border-amber-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={refreshAdminData}
          disabled={adminLoading}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${adminLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* TAB 0: LIVE AUTO + MANUAL CONTROL */}
      {tab === 'live' && (
        <div className="space-y-4">
          {/* Dragon vs Tiger 20s Monitor with 5s Early Preview (Table 1 & Table 2) */}
          {(() => {
            const adminTd =
              adminPreview?.tigerDragonTables?.[selectedAdminTdTable] || adminPreview?.tigerDragon;
            const liveTd =
              liveState?.tigerDragonTables?.[selectedAdminTdTable] || liveState?.tigerDragon;
            const tdElapsed = liveTd?.elapsed || 0;
            const activeCount = liveState?.tigerDragonTables?.[selectedAdminTdTable]?.activePlayers ?? 0;
            const maxPlayers = liveState?.tigerDragonTables?.[selectedAdminTdTable]?.maxPlayers ?? (selectedAdminTdTable === 'table_1' ? 50 : 25);

            return (
              <div className="rounded-xl border-2 border-amber-400/50 bg-gradient-to-br from-[#341010] to-[#170606] p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Eye className="w-4 h-4 text-amber-300" />
                    <span className="font-display font-bold text-sm text-amber-200">
                      Dragon vs Tiger · {selectedAdminTdTable === 'table_1' ? 'Table 1 (10–50K)' : 'Table 2 (100–100K)'} ({activeCount}/{maxPlayers} seated)
                    </span>
                    <div className="flex items-center gap-1 rounded-lg bg-black/50 p-0.5 border border-amber-500/30">
                      {(['table_1', 'table_2'] as TigerDragonTableId[]).map((tid) => (
                        <button
                          key={tid}
                          onClick={() => setSelectedAdminTdTable(tid)}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                            selectedAdminTdTable === tid
                              ? 'bg-amber-500 text-stone-950'
                              : 'text-amber-200/80 hover:text-amber-100'
                          }`}
                        >
                          {tid === 'table_1' ? 'Table 1 (50)' : 'Table 2 (25)'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xs text-amber-300 font-bold">
                      Clock: {tdElapsed.toFixed(0)}s / 20s
                    </span>
                    <button
                      onClick={() =>
                        sendAdminLiveControl({
                          target: 'tiger_dragon',
                          tableId: selectedAdminTdTable,
                          mode: adminTd?.mode === 'auto' ? 'manual' : 'auto',
                        })
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                        adminTd?.mode === 'manual'
                          ? 'bg-rose-500 text-white'
                          : 'bg-emerald-500 text-stone-950'
                      }`}
                    >
                      {adminTd?.mode === 'manual' ? 'MANUAL MODE' : 'AUTO MODE'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
                  <div className="rounded-xl border border-amber-500/25 bg-black/45 p-3 text-xs space-y-1">
                    <div className="font-bold text-amber-300">5-Second Admin Early Card Reveal</div>
                    {adminTd?.earlyRevealReady && adminTd.tigerCard && adminTd.dragonCard ? (
                      <div className="flex items-center gap-4 pt-1 font-mono-num text-sm">
                        <span className="text-amber-300 font-bold">
                          Tiger: {RANK_LABELS[adminTd.tigerCard.rank]} ({adminTd.tigerCard.suit})
                        </span>
                        <span className="text-sky-300 font-bold">
                          Dragon: {RANK_LABELS[adminTd.dragonCard.rank]} ({adminTd.dragonCard.suit})
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold uppercase text-xs">
                          {adminTd.winner}
                        </span>
                      </div>
                    ) : (
                      <div className="text-amber-200/70">
                        Cards appear for Admin at 5s ({Math.max(0, Math.ceil(5 - tdElapsed))}s left). Players see cards at 16s.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap justify-start md:justify-end">
                    {(['tiger', 'dragon', 'tie'] as TigerDragonWinner[]).map((side) => (
                      <button
                        key={side}
                        disabled={tdElapsed >= 16}
                        onClick={() =>
                          sendAdminLiveControl({
                            target: 'tiger_dragon',
                            tableId: selectedAdminTdTable,
                            mode: 'manual',
                            manualWinner: side,
                          })
                        }
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold uppercase border cursor-pointer disabled:opacity-40 ${
                          adminTd?.manualWinner === side
                            ? 'bg-rose-600 text-white border-amber-300'
                            : 'bg-black/50 text-amber-200 border-amber-500/35 hover:border-amber-300'
                        }`}
                      >
                        Force {side}
                      </button>
                    ))}
                    <button
                      onClick={() =>
                        sendAdminLiveControl({
                          target: 'tiger_dragon',
                          tableId: selectedAdminTdTable,
                          mode: 'auto',
                          manualWinner: null,
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-emerald-400/40 bg-emerald-950/50 text-emerald-300 text-xs font-bold cursor-pointer"
                    >
                      Reset Auto
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Aviator Live Control */}
          <div className="rounded-xl border border-rose-500/40 bg-black/45 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Plane className="w-4 h-4 text-rose-400" />
                <span className="font-display font-bold text-sm text-amber-200">
                  Aviator Live Engine ({liveState?.aviator.roundId || '—'})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs text-emerald-300 font-bold">
                  Phase: {liveState?.aviator.phase.toUpperCase()} · {liveState?.aviator.multiplier.toFixed(2)}× (Target:{' '}
                  {adminPreview?.aviator.targetCrashAt.toFixed(2)}×)
                </span>
                <button
                  onClick={() =>
                    sendAdminLiveControl({
                      target: 'aviator',
                      mode: adminPreview?.aviator.mode === 'auto' ? 'manual' : 'auto',
                    })
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                    adminPreview?.aviator.mode === 'manual'
                      ? 'bg-rose-500 text-white'
                      : 'bg-emerald-500 text-stone-950'
                  }`}
                >
                  {adminPreview?.aviator.mode === 'manual' ? 'MANUAL' : 'AUTO'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <input
                type="number"
                step="0.1"
                min={1.05}
                max={50}
                value={aviatorTargetInput}
                onChange={(e) => setAviatorTargetInput(Math.max(1.05, Number(e.target.value) || 1.5))}
                className="w-28 rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 font-mono-num text-xs text-amber-100"
              />
              <button
                onClick={() =>
                  sendAdminLiveControl({
                    target: 'aviator',
                    mode: 'manual',
                    manualCrashAt: aviatorTargetInput,
                  })
                }
                className="px-3.5 py-2 rounded-lg bg-amber-500 text-stone-950 text-xs font-bold cursor-pointer"
              >
                Set Crash Multiplier
              </button>
              <button
                disabled={liveState?.aviator.phase !== 'flying'}
                onClick={() => sendAdminLiveControl({ target: 'aviator', crashNow: true })}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40"
              >
                CRASH PLANE NOW!
              </button>
              <button
                onClick={() => sendAdminLiveControl({ target: 'aviator', mode: 'auto', manualCrashAt: null })}
                className="px-3 py-2 rounded-lg border border-emerald-400/40 bg-emerald-950/40 text-emerald-300 text-xs font-bold cursor-pointer"
              >
                Back to Auto
              </button>
            </div>
          </div>

          {/* All Automatic Table Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(
              [
                { id: 'andar_bahar', label: 'Andar Bahar', opts: ['andar', 'bahar'] },
                { id: 'seven_up_down', label: '7 Up Down', opts: ['down', 'seven', 'up'] },
                { id: 'roulette', label: 'Roulette', opts: ['red', 'black', 'zero'] },
                { id: 'car_roulette', label: 'Car Roulette', opts: ['ferrari', 'bmw', 'audi', 'vw'] },
                { id: 'zoo_roulette', label: 'Zoo Roulette', opts: ['lion', 'panda', 'monkey', 'rabbit'] },
                { id: 'fruit_line', label: 'Fruit Line', opts: ['777', 'triple', 'miss'] },
                { id: 'one_of_three', label: 'One of Three', opts: ['0', '1', '2'] },
                { id: 'rps', label: 'Rock Paper Scissors', opts: ['rock', 'paper', 'scissors'] },
                { id: 'mines', label: 'Mines (5×5 Auto)', opts: ['safe3', 'safe5', 'boom'] },
              ] as { id: AutoTableId; label: string; opts: string[] }[]
            ).map((tbl) => {
              const preview = adminPreview?.tables?.[tbl.id];
              return (
                <div key={tbl.id} className="rounded-xl border border-amber-500/25 bg-black/40 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-amber-200">{tbl.label}</div>
                      <div className="text-amber-200/60 font-mono-num">
                        Next: {preview?.upcomingOutcomeLabel || '—'} ({preview?.phase || 'betting'})
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        sendAdminLiveControl({
                          target: tbl.id,
                          mode: preview?.mode === 'manual' ? 'auto' : 'manual',
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        preview?.mode === 'manual' ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-stone-950'
                      }`}
                    >
                      {preview?.mode === 'manual' ? 'MANUAL' : 'AUTO'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {tbl.opts.map((opt) => (
                      <button
                        key={opt}
                        onClick={() =>
                          sendAdminLiveControl({
                            target: tbl.id,
                            mode: 'manual',
                            manualOverride: opt,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border uppercase font-bold cursor-pointer ${
                          preview?.manualOverride === opt
                            ? 'bg-amber-500 text-stone-950 border-amber-300'
                            : 'bg-black/50 text-amber-200 border-amber-500/30 hover:border-amber-400'
                        }`}
                      >
                        {tbl.id === 'one_of_three' ? `Bell #${Number(opt) + 1}` : opt}
                      </button>
                    ))}
                    <button
                      onClick={() => sendAdminLiveControl({ target: tbl.id, mode: 'auto', manualOverride: null })}
                      className="px-2 py-1 rounded-lg text-emerald-300 border border-emerald-500/30 cursor-pointer"
                    >
                      Auto
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4">
              <div className="text-xs text-amber-200/70">Registered Players</div>
              <div className="font-mono-num text-2xl font-bold text-amber-300 mt-1">{adminUsers.length}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-black/40 p-4">
              <div className="text-xs text-emerald-200/70">Approved Deposits</div>
              <div className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">{formatChips(stats.approvedDeposits)}</div>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-black/40 p-4">
              <div className="text-xs text-rose-200/70">Paid Withdrawals</div>
              <div className="font-mono-num text-2xl font-bold text-rose-300 mt-1">{formatChips(stats.approvedWithdrawals)}</div>
            </div>
            <div className="rounded-xl border border-amber-400/35 bg-black/40 p-4">
              <div className="text-xs text-amber-200/70">House Net Profit</div>
              <div className={`font-mono-num text-2xl font-bold mt-1 ${stats.houseProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatChips(stats.houseProfit)}
              </div>
            </div>
          </div>

          {/* Game Wager Volume Chart */}
          <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-300">Wager Volume by Game</h3>
              <span className="font-mono-num text-xs text-amber-200/70">Total Wagered: {formatChips(stats.totalWagered)}</span>
            </div>
            {stats.gameBars.length === 0 ? (
              <p className="text-xs text-amber-200/50 py-4">No cloud rounds played yet.</p>
            ) : (
              <div className="space-y-2.5">
                {stats.gameBars.map(([gId, vol]) => (
                  <div key={gId} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-amber-100 uppercase">{gId.replace(/_/g, ' ')}</span>
                      <span className="font-mono-num text-amber-300">{formatChips(vol)}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-black/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                        style={{ width: `${Math.max(4, Math.round((vol / stats.maxGameVol) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Game Rounds Feed */}
          <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-2">
            <h3 className="text-sm font-bold text-amber-300">Recent Player Activity</h3>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {adminRounds.slice(0, 15).map((r) => (
                <div key={r.roundId} className="flex items-center justify-between text-xs rounded-lg bg-black/35 px-3 py-2 border border-amber-500/10">
                  <div className="truncate pr-2">
                    <span className="font-bold text-amber-200">{r.displayName}</span>
                    <span className="text-amber-100/60 ml-2">{r.summary}</span>
                  </div>
                  <div className="font-mono-num shrink-0">
                    <span className="text-amber-200/70 mr-2">Bet {formatChips(r.betAmount)}</span>
                    <span className={r.netProfit >= 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                      {r.netProfit >= 0 ? `+${formatChips(r.netProfit)}` : formatChips(r.netProfit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WITHDRAWALS & DEPOSITS */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <div className="text-xs text-amber-200/70">
            Approving a Deposit credits the exact paid amount 1:1 into the member&apos;s Coin balance. Rejecting a Withdrawal automatically refunds the held Coins to the player.
          </div>
          <div className="space-y-2.5">
            {adminTransactions
              .filter((tx) => tx.type === 'deposit' || tx.type === 'withdrawal')
              .map((tx) => (
                <div
                  key={tx.txId}
                  className="rounded-xl border border-amber-500/25 bg-black/45 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                          tx.type === 'deposit' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tx.type}
                      </span>
                      <span className="font-bold text-amber-100 text-sm">{tx.displayName}</span>
                      <span className="font-mono-num font-bold text-amber-300 text-sm">{formatChips(tx.amount)}</span>
                    </div>
                    <div className="text-amber-200/70">
                      {tx.gatewayName} · {tx.accountDetails || 'Merchant'} {tx.referenceCode ? `· Ref: ${tx.referenceCode}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {tx.status === 'pending' ? (
                      <>
                        <button
                          onClick={() => adminProcessTransaction(tx, 'completed')}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-stone-950 font-bold text-xs cursor-pointer hover:brightness-110"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          onClick={() => adminProcessTransaction(tx, 'rejected')}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs cursor-pointer hover:brightness-110"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className={`text-xs font-bold uppercase ${
                          tx.status === 'completed' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {tx.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 3: PAYMENT GATEWAYS & UNIVERSAL QR */}
      {tab === 'gateways' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-amber-200/75">
              Configure active receiving wallets, Universal Bank/Wallet QR code, account numbers, and 1:1 Coin limits.
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {!gateways.some((g) => g.gatewayId === 'easypaisa_qr') && (
                <button
                  onClick={() =>
                    setEditingGw({
                      gatewayId: 'easypaisa_qr',
                      name: 'Easypaisa QR Code',
                      channel: 'easypaisa',
                      accountTitle: 'WORLDWIN Easypaisa QR',
                      accountNumber: '0345-0000000',
                      qrCodeData: 'EASYPAISA-QR|WORLDWIN Easypaisa QR|0345-0000000',
                      instructions: 'Scan this QR directly in Easypaisa App, pay exact amount, and enter TID (1:1 Coins).',
                      minAmount: 100,
                      maxAmount: 100000,
                      bonusPercent: 0,
                      supportsDeposit: true,
                      supportsWithdrawal: false,
                      enabled: true,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 text-stone-950 text-xs font-bold cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Setup Easypaisa QR</span>
                </button>
              )}
              {!gateways.some((g) => g.gatewayId === 'jazzcash_qr') && (
                <button
                  onClick={() =>
                    setEditingGw({
                      gatewayId: 'jazzcash_qr',
                      name: 'JazzCash QR Code',
                      channel: 'jazzcash',
                      accountTitle: 'WORLDWIN JazzCash QR',
                      accountNumber: '0300-0000000',
                      qrCodeData: 'JAZZCASH-QR|WORLDWIN JazzCash QR|0300-0000000',
                      instructions: 'Scan this QR directly in JazzCash App, pay exact amount, and enter TID (1:1 Coins).',
                      minAmount: 100,
                      maxAmount: 100000,
                      bonusPercent: 0,
                      supportsDeposit: true,
                      supportsWithdrawal: false,
                      enabled: true,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Setup JazzCash QR</span>
                </button>
              )}
              {!gateways.some((g) => g.channel === 'qr' || g.gatewayId === 'universal_qr') && (
                <button
                  onClick={() =>
                    setEditingGw({
                      gatewayId: 'universal_qr',
                      name: 'Universal Bank / Wallet QR',
                      channel: 'qr',
                      accountTitle: 'WORLDWIN Universal QR',
                      accountNumber: 'QR-PAY-WORLDWIN',
                      qrCodeData: 'WORLDWIN-UNIVERSAL-QR|PAY-VIA-ANY-BANK-OR-WALLET',
                      instructions: 'Scan from any Bank App, Raast, Easypaisa, JazzCash, or Wallet and enter TID (1:1 Coins).',
                      minAmount: 100,
                      maxAmount: 200000,
                      bonusPercent: 0,
                      supportsDeposit: true,
                      supportsWithdrawal: false,
                      enabled: true,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Setup Universal QR</span>
                </button>
              )}
              <button
                onClick={() =>
                  setEditingGw({
                    gatewayId: makeSafeId('gw').slice(0, 24),
                    name: 'New Gateway',
                    channel: 'qr',
                    accountTitle: 'WORLDWIN Merchant',
                    accountNumber: 'QR-MERCHANT',
                    qrCodeData: '',
                    qrImageUrl: '',
                    instructions: 'Scan QR or transfer and submit TID (1:1 Coins).',
                    minAmount: 100,
                    maxAmount: 100000,
                    bonusPercent: 0,
                    supportsDeposit: true,
                    supportsWithdrawal: false,
                    enabled: true,
                  })
                }
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Gateway</span>
              </button>
            </div>
          </div>

          {editingGw && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await adminSaveGateway(editingGw)) setEditingGw(null);
              }}
              className="rounded-xl border border-amber-400/50 bg-black/60 p-4 space-y-4"
            >
              <div className="text-sm font-bold text-amber-300">Edit Payment Gateway: {editingGw.name}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-amber-200/70 mb-1">Display Name</label>
                  <input
                    required
                    value={editingGw.name}
                    onChange={(e) => setEditingGw({ ...editingGw, name: e.target.value })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 text-amber-100"
                  />
                </div>
                <div>
                  <label className="block text-amber-200/70 mb-1">Channel Type</label>
                  <select
                    value={editingGw.channel}
                    onChange={(e) => setEditingGw({ ...editingGw, channel: e.target.value as GatewayChannel })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 text-amber-100"
                  >
                    <option value="qr">Universal QR (Any Bank / Wallet)</option>
                    <option value="easypaisa">Easypaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="card">Card Checkout</option>
                    <option value="usdt">USDT Crypto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-amber-200/70 mb-1">Account Title</label>
                  <input
                    required
                    value={editingGw.accountTitle}
                    onChange={(e) => setEditingGw({ ...editingGw, accountTitle: e.target.value })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 text-amber-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-amber-200/70 mb-1">Account Number / UPI ID / IBAN / Wallet / QR Ref</label>
                  <input
                    required
                    value={editingGw.accountNumber}
                    onChange={(e) => setEditingGw({ ...editingGw, accountNumber: e.target.value })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
                  />
                </div>
                <div>
                  <label className="block text-amber-200/70 mb-1">Conversion Rate</label>
                  <input
                    type="text"
                    readOnly
                    value="1:1 Exact Real Coins"
                    className="w-full rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 font-mono-num text-emerald-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-amber-200/70 mb-1">Min Amount</label>
                  <input
                    type="number"
                    min={1}
                    value={editingGw.minAmount}
                    onChange={(e) => setEditingGw({ ...editingGw, minAmount: Number(e.target.value) || 1 })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
                  />
                </div>
                <div>
                  <label className="block text-amber-200/70 mb-1">Max Amount</label>
                  <input
                    type="number"
                    min={1}
                    value={editingGw.maxAmount}
                    onChange={(e) => setEditingGw({ ...editingGw, maxAmount: Number(e.target.value) || 1000 })}
                    className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
                  />
                </div>
                <div className="flex items-center gap-3 pt-4">
                  <label className="flex items-center gap-1.5 text-amber-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingGw.enabled}
                      onChange={(e) => setEditingGw({ ...editingGw, enabled: e.target.checked })}
                    />
                    <span>Enabled</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-amber-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingGw.supportsDeposit}
                      onChange={(e) => setEditingGw({ ...editingGw, supportsDeposit: e.target.checked })}
                    />
                    <span>Deposit</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-amber-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingGw.supportsWithdrawal}
                      onChange={(e) => setEditingGw({ ...editingGw, supportsWithdrawal: e.target.checked })}
                    />
                    <span>Withdraw</span>
                  </label>
                </div>
              </div>

              {/* Universal QR Code Manager */}
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 font-bold text-emerald-300">
                    <QrCode className="w-4 h-4" />
                    <span>Universal Bank / Wallet QR Code (Upload Image or Enter QR Payload)</span>
                  </div>
                  {(editingGw.qrCodeData || editingGw.qrImageUrl) && (
                    <button
                      type="button"
                      onClick={() => setEditingGw({ ...editingGw, qrCodeData: '', qrImageUrl: '' })}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-950/50 text-red-200 font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear QR</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-8 space-y-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 text-stone-950 font-bold cursor-pointer hover:brightness-110">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingQr ? 'Processing...' : 'Upload New QR Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            setUploadingQr(true);
                            try {
                              const compressed = await compressQrImageFile(file);
                              setEditingGw((prev) =>
                                prev ? { ...prev, qrCodeData: compressed, qrImageUrl: '' } : prev
                              );
                              notifyToast('QR image ready! Click Save Gateway to publish.', 'green');
                            } catch (err) {
                              notifyToast(err instanceof Error ? err.message : 'Failed to process QR image.', 'red');
                            } finally {
                              setUploadingQr(false);
                            }
                          }}
                        />
                      </label>
                      <span className="text-[11px] text-amber-200/70">
                        Upload any Raast / Bank / Easypaisa / JazzCash / UPI QR screenshot
                      </span>
                    </div>

                    <div>
                      <label className="block text-amber-200/75 mb-1">
                        Or Enter Universal QR String / UPI / Raast / Payment URI
                      </label>
                      <input
                        placeholder="e.g. upi://pay?pa=... or 000201010211... or Bank IBAN QR string"
                        value={isSafeRasterDataUrl(editingGw.qrCodeData) ? '' : editingGw.qrCodeData || ''}
                        onChange={(e) => setEditingGw({ ...editingGw, qrCodeData: e.target.value })}
                        className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
                      />
                    </div>

                    <div>
                      <label className="block text-amber-200/75 mb-1">Optional HTTPS QR Image URL</label>
                      <input
                        placeholder="https://..."
                        value={editingGw.qrImageUrl || ''}
                        onChange={(e) => setEditingGw({ ...editingGw, qrImageUrl: e.target.value })}
                        className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 text-amber-100"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-4 flex flex-col items-center justify-center">
                    {gwQrPreviewSrc ? (
                      <div className="bg-white p-2 rounded-xl shadow-lg">
                        <img
                          src={gwQrPreviewSrc}
                          alt="Live QR Preview"
                          referrerPolicy="no-referrer"
                          className="w-28 h-28 object-contain block"
                        />
                      </div>
                    ) : (
                      <div className="w-28 h-28 rounded-xl border border-dashed border-amber-500/35 flex flex-col items-center justify-center text-amber-200/50 text-[11px] text-center p-2">
                        <QrCode className="w-6 h-6 mb-1 opacity-60" />
                        <span>QR Preview</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-amber-200/70 mb-1">Player Instructions</label>
                <input
                  value={editingGw.instructions || ''}
                  onChange={(e) => setEditingGw({ ...editingGw, instructions: e.target.value })}
                  className="w-full rounded-lg border border-amber-500/35 bg-black/50 px-3 py-2 text-xs text-amber-100"
                />
              </div>
              <div className="flex items-center gap-2">
                <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-500 text-stone-950 text-xs font-bold cursor-pointer">
                  Save Gateway
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGw(null)}
                  className="px-4 py-2 rounded-lg border border-amber-500/30 text-amber-200 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {gateways.map((gw) => {
              const hasQr = Boolean(gw.channel === 'qr' || gw.qrCodeData || gw.qrImageUrl);
              return (
                <div key={gw.gatewayId} className="rounded-xl border border-amber-500/25 bg-black/40 p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 text-xs min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-amber-200">{gw.name}</span>
                      {hasQr && (
                        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">
                          <QrCode className="w-3 h-3" />
                          QR
                        </span>
                      )}
                      <span className={`font-bold ${gw.enabled ? 'text-emerald-400' : 'text-red-400'}`}>
                        {gw.enabled ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </div>
                    <div className="font-mono-num text-amber-100 break-all">{gw.accountTitle} · {gw.accountNumber}</div>
                    <div className="text-amber-200/60">
                      Limits: {formatChips(gw.minAmount)}–{formatChips(gw.maxAmount)} · Rate: 1:1 Coins
                    </div>
                  </div>
                  <button
                    onClick={() => setEditingGw(gw)}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 text-xs font-bold text-amber-200 shrink-0 cursor-pointer"
                  >
                    {hasQr ? 'Change QR / Edit' : 'Edit'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: USER MANAGEMENT */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-amber-400/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by player name, email, or numeric ID..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="w-full rounded-xl border border-amber-500/30 bg-black/45 pl-10 pr-4 py-2.5 text-sm text-amber-100"
            />
          </div>

          <div className="space-y-2.5">
            {filteredUsers.map((u) => {
              const delta = adjustAmounts[u.uid] ?? 500;
              return (
                <div key={u.uid} className="rounded-xl border border-amber-500/25 bg-black/40 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-amber-100">{u.displayName}</span>
                      <span className="font-mono-num text-amber-300">ID:{u.numericId}</span>
                      <span className="text-amber-400 font-bold">VIP{u.vipLevel}</span>
                      {u.role === 'admin' && <span className="text-emerald-400 font-bold">ADMIN</span>}
                      {u.isBanned && <span className="text-red-400 font-bold">BANNED</span>}
                    </div>
                    <div className="text-amber-200/65">
                      {u.phoneNumber || u.email || 'Phone Player'} · Wallet: <strong className="text-amber-200 font-mono-num">{formatChips(u.balance)}</strong> · Vault:{' '}
                      <span className="font-mono-num">{formatChips(u.vaultBalance)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="number"
                      value={delta}
                      onChange={(e) => setAdjustAmounts((p) => ({ ...p, [u.uid]: Number(e.target.value) || 0 }))}
                      className="w-24 rounded-lg border border-amber-500/35 bg-black/60 px-2.5 py-1.5 font-mono-num text-xs text-amber-100"
                    />
                    <button
                      onClick={() => adminUpdateUser(u.uid, { balance: Math.max(0, u.balance + delta) })}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-stone-950 font-bold text-xs cursor-pointer"
                    >
                      +Coins
                    </button>
                    <button
                      onClick={() => adminUpdateUser(u.uid, { balance: Math.max(0, u.balance - delta) })}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-stone-950 font-bold text-xs cursor-pointer"
                    >
                      -Coins
                    </button>
                    <button
                      onClick={() => adminUpdateUser(u.uid, { vipLevel: Math.min(10, u.vipLevel + 1) })}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-black/45 text-amber-200 text-xs font-semibold cursor-pointer"
                    >
                      +VIP
                    </button>
                    <button
                      onClick={() => adminUpdateUser(u.uid, { isBanned: !u.isBanned })}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        u.isBanned ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                      }`}
                    >
                      <Ban className="w-3 h-3" />
                      <span>{u.isBanned ? 'Unban' : 'Ban'}</span>
                    </button>
                    {u.role !== 'admin' && (
                      <button
                        onClick={() => adminUpdateUser(u.uid, { role: 'admin' }, u.email)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-200 text-xs font-bold cursor-pointer"
                      >
                        <Shield className="w-3 h-3" />
                        <span>Make Admin</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: GAMES & CONFIG */}
      {tab === 'games' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await adminUpdateSettings({
              houseEdgePercent: houseEdge,
              referralBonusAmount: 0,
              dailyBonusBase: 0,
              minWithdrawal: minWdr,
              maintenanceMode: maintenance,
              marqueeText: marquee,
              disabledGames: disabledList.join(','),
            });
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-amber-200/75 mb-1">House Edge %</label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={25}
                value={houseEdge}
                onChange={(e) => setHouseEdge(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
              />
            </div>
            <div>
              <label className="block text-amber-200/75 mb-1">Min Withdrawal</label>
              <input
                type="number"
                min={1}
                value={minWdr}
                onChange={(e) => setMinWdr(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2 font-mono-num text-amber-100"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-amber-200/75 mb-1">Live Lobby Announcement Marquee</label>
            <input
              maxLength={300}
              value={marquee}
              onChange={(e) => setMarquee(e.target.value)}
              className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3 py-2 text-amber-100"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300">Active Game Tables</span>
              <label className="flex items-center gap-2 text-xs text-red-300 font-semibold cursor-pointer">
                <input type="checkbox" checked={maintenance} onChange={(e) => setMaintenance(e.target.checked)} />
                <span>Global Maintenance Mode</span>
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {CASINO_GAMES.map((g) => {
                const isOff = disabledList.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setDisabledList((prev) => (prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]))
                    }
                    className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                      isOff
                        ? 'border-red-500/40 bg-red-950/35 text-red-300'
                        : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    }`}
                  >
                    {g.fallbackTitle} · {isOff ? 'OFF' : 'ON'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-3 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-bold text-sm cursor-pointer"
          >
            Save Global Casino Config
          </button>
        </form>
      )}

      {/* TAB 6: NOTICES & SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await adminBroadcastNotice(noticeTitle, noticeBody, noticeCat)) {
                setNoticeTitle('');
                setNoticeBody('');
              }
            }}
            className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-3 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Bell className="w-4 h-4" />
              <span>Broadcast Push Notice</span>
            </div>
            <select
              value={noticeCat}
              onChange={(e) => setNoticeCat(e.target.value as NoticeMessage['category'])}
              className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 text-xs text-amber-100"
            >
              <option value="promo">Promotion</option>
              <option value="payout">Payout Update</option>
              <option value="event">Tournament / Event</option>
              <option value="system">System Alert</option>
            </select>
            <input
              required
              maxLength={100}
              placeholder="Notice Title"
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 text-sm text-amber-100"
            />
            <textarea
              required
              rows={3}
              maxLength={500}
              placeholder="Message pushed to all connected players..."
              value={noticeBody}
              onChange={(e) => setNoticeBody(e.target.value)}
              className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 text-sm text-amber-100"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs cursor-pointer">
              Send Push Notification
            </button>
          </form>

          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            <div className="text-sm font-bold text-amber-300">Player Support Tickets ({adminTickets.length})</div>
            {adminTickets.map((tkt) => (
              <div key={tkt.ticketId} className="rounded-xl border border-amber-500/25 bg-black/40 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-100">{tkt.displayName} · {tkt.subject}</span>
                  <span className={`font-bold uppercase ${tkt.status === 'resolved' ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {tkt.status}
                  </span>
                </div>
                <p className="text-amber-100/75">{tkt.message}</p>
                <div className="flex gap-2">
                  <input
                    placeholder={tkt.adminReply || 'Write reply...'}
                    value={ticketReplies[tkt.ticketId] ?? tkt.adminReply ?? ''}
                    onChange={(e) => setTicketReplies((p) => ({ ...p, [tkt.ticketId]: e.target.value }))}
                    className="w-full rounded-lg border border-amber-500/30 bg-black/60 px-2.5 py-1.5 text-amber-100"
                  />
                  <button
                    onClick={() => adminReplyTicket(tkt.ticketId, ticketReplies[tkt.ticketId] || 'Resolved by Support', true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-stone-950 font-bold shrink-0 cursor-pointer"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: ROOT-ADMIN-ONLY CODE & SECURITY VAULT */}
      {tab === 'security' && isRootAdmin && (
        <div className="space-y-4">
          <div className="rounded-xl border-2 border-emerald-400/45 bg-gradient-to-br from-emerald-950/40 to-black/70 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Lock className="w-4 h-4" />
              <span>Protected Platform Controls · Root Admin Exclusive</span>
            </div>
            <p className="text-xs text-amber-100/80">
              Only verified Root Admin (<strong>{protectedConfig?.rootAdminEmail || 'adiibhatt777@gmail.com'}</strong>) can inspect and modify protected game engine code rules. Lobby text chat is permanently disabled, source code maps are hidden in production builds, and live results remain server-authoritative.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-amber-500/25 bg-black/45 p-4 space-y-2 text-xs">
              <div className="font-bold text-amber-300 text-sm">Active Security & Anti-Tamper Guardrails</div>
              <ul className="space-y-1.5 text-amber-100/85">
                <li>• Lobby Member Chat: <strong className="text-emerald-400">Disabled & Blocked on Server</strong></li>
                <li>• Production JS Source Maps: <strong className="text-emerald-400">Hidden & Stripped</strong></li>
                <li>• Firestore Live Sync: <strong className="text-emerald-400">Members Read Live/Active Only</strong></li>
                <li>• Private Rounds, Bets & Balances: <strong className="text-emerald-400">Owner-Isolated</strong></li>
                <li>• Security Headers & JSON Guards: <strong className="text-emerald-400">Enforced</strong></li>
                <li>• Dragon vs Tiger Clock: <strong className="text-amber-200 font-mono-num">5s Admin / 13s Lock / 16s All (20s Round)</strong></li>
              </ul>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!auth.currentUser) return;
                setSavingSecurity(true);
                try {
                  const token = await auth.currentUser.getIdToken();
                  const postInit: RequestInit = {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                      aviatorHouseEdgePercent: edgeInput,
                      aviatorMaxMultiplierCap: maxCapInput,
                    }),
                  };
                  let resp = await fetch(getApiUrl('/api/admin/protected-config'), postInit);
                  if (resp.status === 404) {
                    resp = await fetch(getFallbackBackendApiUrl('/api/admin/protected-config'), postInit);
                  }
                  const data = await resp.json();
                  if (resp.ok && data?.config) {
                    setProtectedConfig(data.config);
                    notifyToast('Protected game engine configuration updated!', 'green');
                  } else {
                    notifyToast(data?.error || 'Could not update protected configuration.', 'red');
                  }
                } catch {
                  notifyToast('Network error updating protected configuration.', 'red');
                } finally {
                  setSavingSecurity(false);
                }
              }}
              className="rounded-xl border border-amber-500/30 bg-black/45 p-4 space-y-3 text-xs"
            >
              <div className="font-bold text-amber-300 text-sm">Protected Server Engine Parameters</div>
              <div>
                <label className="block text-amber-200/75 mb-1">Aviator Server House Edge % (0 – 15%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={15}
                  value={edgeInput}
                  onChange={(e) => setEdgeInput(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 font-mono-num text-amber-100"
                />
              </div>
              <div>
                <label className="block text-amber-200/75 mb-1">Aviator Auto Max Multiplier Cap (2× – 100×)</label>
                <input
                  type="number"
                  step="1"
                  min={2}
                  max={100}
                  value={maxCapInput}
                  onChange={(e) => setMaxCapInput(Number(e.target.value) || 50)}
                  className="w-full rounded-lg border border-amber-500/35 bg-black/60 px-3 py-2 font-mono-num text-amber-100"
                />
              </div>
              <button
                type="submit"
                disabled={savingSecurity}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-stone-950 font-bold cursor-pointer disabled:opacity-50"
              >
                {savingSecurity ? 'Saving Protected Config...' : 'Save Protected Engine Parameters'}
              </button>
            </form>
          </div>
        </div>
      )}
    </ModalShell>
  );
};
