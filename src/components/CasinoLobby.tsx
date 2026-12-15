import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Bell,
  Coins,
  Crown,
  Globe,
  Headphones,
  LayoutGrid,
  LogIn,
  Mail,
  Megaphone,
  Mic,
  MicOff,
  Music,
  Plus,
  Radio,
  Settings,
  Share2,
  Shield,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Vault,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { CASINO_GAMES, useCasino } from '../context/CasinoContext';
import { useTranslator } from '../i18n/translations';
import { GameCategory, GameId, LanguageCode } from '../types/casino';
import { getPublicAppUrl, getShareInviteUrl, PK_APP_URL, PRIMARY_APP_URL } from '../utils/appUrls';
import { formatChips } from '../utils/crypto';
import { casinoSound } from '../utils/sound';
import { GameArtwork } from './GameArtwork';
import { AllGamesAutoWall, AviatorHeroDisplay, getLiveGameReadout } from './LiveAutoDisplay';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { SignInGate } from './SignInGate';
import { WorldWinLogo } from './WorldWinLogo';
import { AndarBaharGame } from './games/AndarBaharGame';
import { FruitLineGame, OneOfThreeGame, RockPaperScissorsGame, WheelPickerGame } from './games/ArcadeGames';
import { AviatorGame } from './games/AviatorGame';
import { MinesGame } from './games/MinesGame';
import { RouletteGame } from './games/RouletteGame';
import { SevenUpDownGame } from './games/SevenUpDownGame';
import { TigerDragonGame } from './games/TigerDragonGame';
import { AdminPanelModal } from './modals/AdminPanelModal';
import { LeaderboardModal } from './modals/LeaderboardModal';
import { ReferEarnModal } from './modals/ReferEarnModal';
import { SafeVaultModal } from './modals/SafeVaultModal';
import { SettingsModal } from './modals/SettingsModal';
import { ShopModal } from './modals/ShopModal';
import { SupportNoticeModal } from './modals/SupportNoticeModal';
import { WithdrawModal } from './modals/WithdrawModal';

type ActiveModal =
  | null
  | 'shop'
  | 'withdraw'
  | 'rank'
  | 'refer'
  | 'safe'
  | 'notices'
  | 'support'
  | 'settings'
  | 'admin';

export const CasinoLobby: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    awaitingEmailVerification,
    profile,
    isAdmin,
    isGuestMode,
    activeBalance,
    language,
    setLanguage,
    soundEnabled,
    toggleSound,
    vibrationEnabled,
    toggleVibration,
    bgMusicMuted,
    toggleBgMusic,
    bgMusicVolume,
    setBgMusicVolume,
    globalMuted,
    toggleGlobalAudio,
    settings,
    leaderboard,
    liveState,
    toasts,
    loginWithGoogle,
    globalVoiceMembers,
    globalVoiceMemberId,
    voiceMicOn,
    voiceIsSpeaking,
    voiceMicLevel,
    voiceSpeakerMuted,
    mutedVoiceMemberIds,
    toggleVoiceMic,
    toggleVoiceSpeakerMute,
    toggleMuteVoiceMember,
    notifyToast,
  } = useCasino();
  const t = useTranslator(language);

  const [category, setCategory] = useState<GameCategory>('all');
  const [displayMode, setDisplayMode] = useState<'grid' | 'auto_wall'>('grid');
  const [activeGame, setActiveGame] = useState<GameId | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [showVolumeMenu, setShowVolumeMenu] = useState(false);
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);

  const displayOnlineMembers =
    300 + Math.max(globalVoiceMembers.length, liveState?.connectedPlayers ?? 0);

  const disabledSet = useMemo(() => {
    return new Set(
      (settings.disabledGames || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }, [settings.disabledGames]);

  const filteredGames = useMemo(() => {
    if (category === 'all') return CASINO_GAMES;
    return CASINO_GAMES.filter((g) => g.category === category);
  }, [category]);

  const latestBigWinner = useMemo(() => {
    const withWin = leaderboard.find((e) => (e.lastWinAmount || 0) > 0);
    return withWin || leaderboard[0] || null;
  }, [leaderboard]);

  const openGame = (id: GameId) => {
    if (settings.maintenanceMode && !isAdmin) {
      notifyToast(t('maintenanceNotice'), 'red');
      return;
    }
    if (disabledSet.has(id) && !isAdmin) {
      notifyToast(t('maintenanceNotice'), 'red');
      return;
    }
    casinoSound.playChip();
    setActiveGame(id);
  };

  const handleShareApp = async () => {
    const url = getShareInviteUrl(profile?.referralCode);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'WORLDWIN',
          text: 'Play Aviator, Dragon vs Tiger, Andar Bahar, Roulette & Mines on WORLDWIN!',
          url,
        });
        return;
      } catch {
        // Fallback
      }
    }
    navigator.clipboard?.writeText(url);
    notifyToast(`Share link copied (${getPublicAppUrl()})!`, 'green');
  };

  const activeGameMeta = CASINO_GAMES.find((g) => g.id === activeGame);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#06130F] flex flex-col items-center justify-center text-[#F2D37D] gap-4">
        <WorldWinLogo variant="crown3d" theme="dark" size="lg" align="center" subtitle="Royal Emerald Salon" />
      </div>
    );
  }

  if (!firebaseUser || awaitingEmailVerification) {
    return <SignInGate />;
  }

  return (
    <div className="min-h-screen flex flex-col relative bg-[#06130F] text-[#F5EFE0] overflow-x-hidden">
      {/* Deep Emerald Baize & Subtle Champagne Radial Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 90% 55% at 50% 0%, rgba(16,185,129,0.16) 0%, rgba(9,28,21,0.92) 50%, #040D0A 100%)',
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 12%, rgba(229,193,108,0.12) 0%, transparent 40%), radial-gradient(circle at 86% 78%, rgba(16,185,129,0.12) 0%, transparent 45%)',
        }}
      />

      {/* Toast Stack */}
      <div className="fixed top-16 right-4 z-[60] flex flex-col gap-2 max-w-xs pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-md ${
              toast.tone === 'green'
                ? 'border-emerald-400/50 bg-[#082419]/95 text-emerald-100'
                : toast.tone === 'red'
                  ? 'border-rose-400/50 bg-[#2A0B10]/95 text-rose-100'
                  : 'border-[#E5C16C]/50 bg-[#0D231B]/95 text-[#FFF7DF]'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>

      {/* TOP EMERALD & CHAMPAGNE HEADER */}
      <header className="relative z-30 border-b border-[#E5C16C]/20 bg-[#081712]/95 backdrop-blur-md px-3 sm:px-5 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5 flex-wrap">
          {/* Brand Logo + Player Identity + Wallet Cluster */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="cursor-pointer hover:brightness-105 transition shrink-0"
              title="WORLDWIN Home"
            >
              <WorldWinLogo size="sm" theme="dark" subtitle="Royal Emerald Salon" />
            </button>

            <div className="h-7 w-px bg-[#E5C16C]/20 hidden sm:block" />

            <button
              type="button"
              onClick={() => {
                casinoSound.playChip();
                setModal('settings');
              }}
              title="Edit Profile Name & Picture"
              className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-[#E5C16C]/10 transition cursor-pointer text-left"
            >
              <div className="relative shrink-0">
                <img
                  src={profile?.avatarUrl || '/src/assets/images/casino_avatar_vip_1795894786405.jpg'}
                  alt="Player Avatar"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-[#E5C16C]/70 shadow-xs"
                />
                <span className="absolute -bottom-1 -right-1 rounded bg-gradient-to-r from-[#F2D37D] to-[#B6821E] px-1 text-[9px] font-extrabold text-[#140E04] shadow">
                  VIP{profile?.vipLevel || 1}
                </span>
              </div>
              <div className="leading-tight">
                <div className="text-xs sm:text-sm font-bold text-[#F5EFE0] truncate max-w-[110px] sm:max-w-[140px]">
                  {profile?.displayName || t('guestMode')}
                </div>
                <div className="font-mono-num text-[11px] font-bold text-[#F2D37D]">
                  ID:{profile?.numericId || 'WALLET'}
                </div>
              </div>
            </button>

            {/* Balance + Deposit & Withdraw Wallet Cluster */}
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] px-2.5 py-1.5 shadow-inner">
              <Coins className="w-4 h-4 text-[#F2D37D] shrink-0" />
              <span className="font-mono-num text-sm font-extrabold text-[#FFF7DF]">{formatChips(activeBalance)}</span>
              <button
                onClick={() => {
                  casinoSound.playChip();
                  setModal('shop');
                }}
                title={t('deposit')}
                className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#16A364] to-[#0B663E] border border-emerald-400/30 text-white font-bold text-[11px] hover:brightness-110 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ArrowDownToLine className="w-3 h-3 stroke-[2.5]" />
                <span>{t('deposit')}</span>
              </button>
              <button
                onClick={() => {
                  casinoSound.playChip();
                  setModal('withdraw');
                }}
                title={t('withdraw')}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] font-extrabold text-[11px] hover:brightness-105 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ArrowUpFromLine className="w-3 h-3 stroke-[2.5]" />
                <span className="hidden sm:inline">{t('withdraw')}</span>
              </button>
            </div>

            {/* Safe Vault Quick Balance */}
            <button
              type="button"
              onClick={() => {
                casinoSound.playChip();
                setModal('safe');
              }}
              className="hidden xl:flex items-center gap-2 rounded-xl border border-[#E5C16C]/20 bg-[#05100C] hover:border-[#E5C16C]/55 px-3 py-1.5 text-xs cursor-pointer transition"
              title={t('safeTitle')}
            >
              <Vault className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[#9AB0A3] font-semibold">{t('vault')}:</span>
              <span className="font-mono-num font-bold text-[#F2D37D]">{formatChips(profile?.vaultBalance || 0)}</span>
            </button>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {isGuestMode && (
              <button
                onClick={loginWithGoogle}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 px-3 py-2 text-xs font-extrabold text-[#140E04] shadow hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('signInGoogle')}</span>
              </button>
            )}

            {isAdmin && (
              <button
                onClick={() => setModal('admin')}
                className="flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-gradient-to-b from-rose-600 to-red-800 px-3 py-2 text-xs font-bold text-white shadow hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5 text-amber-200" />
                <span className="hidden sm:inline">{t('adminPanel')}</span>
              </button>
            )}

            {/* Quick Language EN / UR / HI */}
            <div className="hidden sm:flex items-center gap-0.5 rounded-xl border border-[#E5C16C]/20 bg-[#05100C] p-1">
              <Globe className="w-3.5 h-3.5 text-[#E5C16C] mx-1" />
              {(['en', 'ur', 'hi'] as LanguageCode[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setLanguage(lang);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer transition ${
                    language === lang
                      ? 'bg-gradient-to-b from-[#F6DF98] to-[#D9A744] text-[#140E04]'
                      : 'text-[#B4C4BA] hover:text-[#F5EFE0]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            <PWAInstallButton label={t('installApp')} compact alwaysShow />

            {/* Live Members Voice Chat (Mic, Speaker & Mute) */}
            <div className="relative flex items-center gap-1">
              <button
                type="button"
                onClick={toggleVoiceMic}
                aria-label={voiceMicOn ? 'Mute microphone' : 'Turn on microphone'}
                aria-pressed={voiceMicOn}
                title={voiceMicOn ? 'Mic ON — tap to mute mic' : 'Mic OFF — tap to talk with members'}
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition whitespace-nowrap ${
                  voiceMicOn
                    ? 'border-emerald-400/60 bg-emerald-950/80 text-emerald-200'
                    : 'border-[#E5C16C]/25 bg-[#05100C] text-[#DCE7E0] hover:border-[#E5C16C]/60'
                }`}
              >
                {voiceMicOn ? (
                  <Mic className="w-4 h-4 text-emerald-400" />
                ) : (
                  <MicOff className="w-4 h-4 text-[#E5C16C]" />
                )}
                <span className="hidden sm:inline">{voiceMicOn ? 'Mic ON' : 'Mic'}</span>
              </button>

              <button
                type="button"
                onClick={toggleVoiceSpeakerMute}
                aria-label={voiceSpeakerMuted ? 'Turn speaker on' : 'Mute speaker'}
                aria-pressed={voiceSpeakerMuted}
                title={
                  voiceSpeakerMuted
                    ? 'Speaker Muted — tap to hear members'
                    : 'Speaker ON — tap to mute member voices'
                }
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition whitespace-nowrap ${
                  voiceSpeakerMuted
                    ? 'border-rose-500/45 bg-rose-950/60 text-rose-200'
                    : 'border-emerald-400/45 bg-emerald-950/60 text-emerald-200 hover:border-emerald-400'
                }`}
              >
                {voiceSpeakerMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
                <span className="hidden sm:inline">{voiceSpeakerMuted ? 'Muted' : 'Speaker'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowVoiceMenu((v) => !v);
                  setShowVolumeMenu(false);
                }}
                aria-label="Open members voice chat & mute controls"
                title="Members Voice Chat & Mute Controls"
                className={`h-10 px-2 rounded-xl border flex items-center gap-1 text-[11px] font-mono-num font-bold cursor-pointer shrink-0 transition ${
                  showVoiceMenu
                    ? 'border-[#E5C16C] bg-[#123326] text-[#F2D37D]'
                    : 'border-[#E5C16C]/25 bg-[#05100C] text-[#DCE7E0] hover:border-[#E5C16C]/60'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#F2D37D]" />
                <span>{displayOnlineMembers}</span>
              </button>

              {showVoiceMenu && (
                <div className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-[#E5C16C]/35 bg-[#0B2019] p-3.5 shadow-2xl space-y-3 text-[#F5EFE0]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#F5EFE0] flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      Members Voice Chat
                    </span>
                    <span className="rounded-lg bg-[#05100C] border border-[#E5C16C]/25 px-2 py-0.5 text-[10px] font-mono-num font-extrabold text-[#F2D37D]">
                      {displayOnlineMembers} Online
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={toggleVoiceMic}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        voiceMicOn
                          ? 'border-emerald-400/60 bg-emerald-950 text-emerald-200'
                          : 'border-[#E5C16C]/20 bg-[#05100C] text-[#DCE7E0]'
                      }`}
                    >
                      {voiceMicOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                      <span>{voiceMicOn ? 'Mic ON' : 'Mic OFF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (voiceSpeakerMuted) toggleVoiceSpeakerMute();
                      }}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        !voiceSpeakerMuted
                          ? 'border-emerald-400/60 bg-emerald-950 text-emerald-200'
                          : 'border-[#E5C16C]/20 bg-[#05100C] text-[#DCE7E0]'
                      }`}
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>Speaker</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleVoiceSpeakerMute}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        voiceSpeakerMuted
                          ? 'border-rose-400/60 bg-rose-950 text-rose-200'
                          : 'border-[#E5C16C]/20 bg-[#05100C] text-[#DCE7E0]'
                      }`}
                    >
                      <VolumeX className="w-3 h-3" />
                      <span>{voiceSpeakerMuted ? 'Unmute' : 'Mute All'}</span>
                    </button>
                  </div>

                  {voiceMicOn && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/50 p-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-emerald-200">
                        <span>{voiceIsSpeaking ? 'Speaking live...' : 'Mic active'}</span>
                        <span className="font-mono-num">{voiceMicLevel}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-[#05100C] overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-100"
                          style={{ width: `${Math.max(4, voiceMicLevel)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                    {globalVoiceMembers.length === 0 ? (
                      <div className="text-[11px] text-[#9AB0A3] bg-[#05100C] border border-[#E5C16C]/15 rounded-xl p-2.5 text-center">
                        {displayOnlineMembers} members playing online across WORLDWIN. Turn Mic ON to talk live.
                      </div>
                    ) : (
                      globalVoiceMembers.map((member) => {
                        const isSelf = member.memberId === globalVoiceMemberId;
                        const isPeerMuted = mutedVoiceMemberIds.includes(member.memberId);
                        return (
                          <div
                            key={member.memberId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#E5C16C]/15 bg-[#05100C] px-2.5 py-1.5"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  member.isSpeaking
                                    ? 'bg-emerald-400'
                                    : member.micOn
                                      ? 'bg-emerald-600'
                                      : 'bg-slate-500'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-[#F5EFE0] truncate">
                                  {member.displayName} {isSelf ? '(You)' : ''}
                                </div>
                                <div className="text-[10px] text-[#9AB0A3]">
                                  {member.isSpeaking ? 'Speaking' : member.micOn ? 'Mic ON' : 'Listening'}
                                </div>
                              </div>
                            </div>

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => toggleMuteVoiceMember(member.memberId)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer shrink-0 ${
                                  isPeerMuted
                                    ? 'border-rose-400/50 bg-rose-950 text-rose-200'
                                    : 'border-[#E5C16C]/25 bg-[#0B2019] text-[#F5EFE0] hover:border-[#E5C16C]/60'
                                }`}
                              >
                                {isPeerMuted ? 'Muted' : 'Mute'}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Audio, Music & Vibration Quick Bar */}
            <div className="relative flex items-center gap-1">
              <button
                onClick={toggleGlobalAudio}
                aria-label={globalMuted ? 'Unmute all game sounds and music' : 'Mute all game sounds and music'}
                aria-pressed={globalMuted}
                title={globalMuted ? 'Sound OFF (Tap to turn ON)' : 'Sound ON (Tap to Mute)'}
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition whitespace-nowrap ${
                  globalMuted
                    ? 'border-rose-500/45 bg-rose-950/60 text-rose-200'
                    : 'border-emerald-400/45 bg-emerald-950/60 text-emerald-200 hover:border-emerald-400'
                }`}
              >
                {globalMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
                <span className="hidden lg:inline">{globalMuted ? 'Sound OFF' : 'Sound ON'}</span>
              </button>

              <button
                onClick={toggleVibration}
                aria-pressed={vibrationEnabled}
                title={vibrationEnabled ? 'Vibration ON' : 'Vibration OFF'}
                className={`h-10 w-10 rounded-xl border flex items-center justify-center cursor-pointer shrink-0 transition ${
                  vibrationEnabled
                    ? 'border-[#E5C16C]/50 bg-[#123326] text-[#F2D37D]'
                    : 'border-[#E5C16C]/20 bg-[#05100C] text-[#9AB0A3] hover:border-[#E5C16C]/50'
                }`}
              >
                <Smartphone className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  setShowVolumeMenu((v) => !v);
                  setShowVoiceMenu(false);
                }}
                title={t('musicVolume')}
                aria-label="Open audio & vibration mixer"
                className={`h-10 px-2 rounded-xl border flex items-center gap-1 text-[11px] font-mono-num font-bold cursor-pointer shrink-0 transition ${
                  showVolumeMenu
                    ? 'border-[#E5C16C] bg-[#123326] text-[#F2D37D]'
                    : 'border-[#E5C16C]/25 bg-[#05100C] text-[#DCE7E0] hover:border-[#E5C16C]/60'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F2D37D]" />
                <span className="hidden sm:inline">{bgMusicMuted ? 0 : bgMusicVolume}%</span>
              </button>

              {showVolumeMenu && (
                <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-[#E5C16C]/35 bg-[#0B2019] p-3.5 shadow-2xl space-y-3 text-[#F5EFE0]">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={toggleSound}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        soundEnabled
                          ? 'border-emerald-400/50 bg-emerald-950 text-emerald-200'
                          : 'border-rose-400/50 bg-rose-950 text-rose-200'
                      }`}
                    >
                      {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                      <span>SFX {soundEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      onClick={toggleBgMusic}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        !bgMusicMuted && bgMusicVolume > 0
                          ? 'border-[#E5C16C]/50 bg-[#123326] text-[#F2D37D]'
                          : 'border-rose-400/50 bg-rose-950 text-rose-200'
                      }`}
                    >
                      <Music className="w-3 h-3" />
                      <span>BGM {!bgMusicMuted && bgMusicVolume > 0 ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      onClick={toggleVibration}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        vibrationEnabled
                          ? 'border-[#E5C16C]/50 bg-[#123326] text-[#F2D37D]'
                          : 'border-[#E5C16C]/20 bg-[#05100C] text-[#9AB0A3]'
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>VIB {vibrationEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#DCE7E0] flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-[#F2D37D]" />
                      {t('sadMusic')}
                    </span>
                    <span className="font-mono-num text-[11px] font-extrabold text-[#F2D37D]">
                      {bgMusicMuted ? 0 : bgMusicVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={bgMusicMuted ? 0 : bgMusicVolume}
                    onChange={(e) => setBgMusicVolume(Number(e.target.value))}
                    aria-label={t('musicVolume')}
                    className="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-[#D9A744] bg-[#05100C] border border-[#E5C16C]/25"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'Mute', val: 0 },
                      { label: '40%', val: 40 },
                      { label: '75%', val: 75 },
                      { label: '100%', val: 100 },
                    ].map((p) => (
                      <button
                        key={p.val}
                        onClick={() => setBgMusicVolume(p.val)}
                        className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                          (bgMusicMuted ? 0 : bgMusicVolume) === p.val
                            ? 'bg-gradient-to-b from-[#F6DF98] to-[#D9A744] text-[#140E04] border-[#F6DF98]/40'
                            : 'bg-[#05100C] text-[#DCE7E0] border-[#E5C16C]/20 hover:border-[#E5C16C]/60'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setModal('notices')}
              title={t('mail')}
              className="w-10 h-10 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] flex items-center justify-center text-[#F2D37D] hover:border-[#E5C16C]/60 cursor-pointer shrink-0"
            >
              <Mail className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                casinoSound.playChip();
                setModal('support');
              }}
              title={t('liveSupport')}
              className="h-10 px-2.5 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] flex items-center gap-1.5 text-xs font-bold text-[#F5EFE0] hover:border-[#E5C16C]/60 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Headphones className="w-4 h-4 text-emerald-400" />
              <span className="hidden md:inline">{t('liveSupport')}</span>
            </button>

            <button
              onClick={() => setModal('settings')}
              title={t('setting')}
              className="w-10 h-10 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] flex items-center justify-center text-[#F2D37D] hover:border-[#E5C16C]/60 cursor-pointer shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ANNOUNCEMENT MARQUEE & LIVE BIG WIN TICKER */}
      <div className="relative z-20 border-b border-[#E5C16C]/15 bg-[#05100C]/90 px-3 sm:px-5 py-1.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <button
            onClick={() => setModal('notices')}
            className="flex items-center gap-1.5 text-xs font-bold text-[#F2D37D] hover:text-[#FFF7DF] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Megaphone className="w-3.5 h-3.5 text-[#E5C16C]" />
            <span>{t('notice')}</span>
          </button>

          <div className="flex-1 overflow-hidden text-xs font-medium text-[#DCE7E0]">
            <div className="animate-marquee">
              {settings.marqueeText || 'Welcome to WORLDWIN — Aviator, Dragon vs Tiger & 11 Live Auto Games!'}
            </div>
          </div>

          {latestBigWinner && (
            <button
              onClick={() => setModal('rank')}
              className="hidden sm:flex items-center gap-2 rounded-xl border border-[#E5C16C]/25 bg-[#0B2019] px-3 py-1 text-xs cursor-pointer shrink-0 hover:border-[#E5C16C]/60"
            >
              <Crown className="w-3.5 h-3.5 text-[#F2D37D]" />
              <span className="font-bold text-[#F5EFE0] truncate max-w-[100px]">{latestBigWinner.displayName}</span>
              <span className="text-emerald-300 font-extrabold">{t('bigWin')}</span>
              <span className="font-mono-num font-extrabold text-[#F2D37D]">
                {formatChips(latestBigWinner.lastWinAmount || latestBigWinner.biggestWin || latestBigWinner.totalWon)}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN LOBBY OR ACTIVE GAME TABLE */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 pb-24">
        {activeGame === null ? (
          <div className="space-y-4">
            {/* Featured Live Aviator Auto Radar Display */}
            <AviatorHeroDisplay liveState={liveState} onPlayAviator={() => openGame('aviator')} />

            {/* Real-Money Wallet & 1:1 Coin Conversion Banner */}
            <div className="rounded-2xl border border-[#E5C16C]/25 bg-gradient-to-r from-[#0D241C] via-[#0B2019] to-[#0D241C] px-4 py-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.35)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl border border-[#E5C16C]/40 bg-[#05100C] text-[#F2D37D] flex items-center justify-center shrink-0 shadow-inner">
                  <Wallet className="w-6 h-6 text-emerald-400" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-sm sm:text-base font-extrabold text-[#F2D37D] tracking-wide">
                      Real-Money Coin Wallet · 1:1 Rate
                    </h2>
                    <span className="text-[#E5C16C]/40">·</span>
                    <span className="font-mono-num text-xs font-extrabold text-emerald-300">
                      Balance: {formatChips(activeBalance)} Coins
                    </span>
                  </div>
                  <p className="text-xs text-[#B4C4BA] font-medium">
                    Send payment via Easypaisa, JazzCash, Bank, or QR — exact paid amount converts 1:1 to playable Coins for real betting &amp; cashout.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('shop');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-b from-[#16A364] to-[#0B663E] border border-emerald-400/40 text-white font-display text-xs sm:text-sm font-extrabold tracking-wide flex items-center justify-center gap-1.5 shadow-lg hover:brightness-110 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                >
                  <ArrowDownToLine className="w-4 h-4 shrink-0" />
                  <span>{t('deposit')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('withdraw');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 text-[#140E04] font-display text-xs sm:text-sm font-extrabold tracking-wide flex items-center justify-center gap-1.5 shadow-lg hover:brightness-105 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpFromLine className="w-4 h-4 shrink-0" />
                  <span>{t('withdraw')}</span>
                </button>
              </div>
            </div>

            {/* WORLDWIN Quick Hub: Top Winners Leaderboard + Shortcuts */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Top Winners Showcase */}
              <div className="lg:col-span-7 rounded-2xl border border-[#E5C16C]/20 bg-[#0B2019] p-3.5 sm:p-4 shadow-[0_12px_30px_rgba(0,0,0,0.3)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#F2D37D]" />
                    <h2 className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-[#F2D37D] uppercase">
                      {t('topWinners')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      casinoSound.playChip();
                      setModal('rank');
                    }}
                    className="text-xs font-extrabold text-[#DCE7E0] hover:text-[#F2D37D] cursor-pointer whitespace-nowrap"
                  >
                    Full Leaderboard →
                  </button>
                </div>

                {leaderboard.length === 0 ? (
                  <div className="text-xs text-[#9AB0A3] py-2">Play any table to claim the #1 Top Winner spot.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {leaderboard.slice(0, 3).map((entry, idx) => (
                      <button
                        key={entry.uid}
                        type="button"
                        onClick={() => {
                          casinoSound.playChip();
                          setModal('rank');
                        }}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E5C16C]/15 bg-[#05100C] px-3 py-2 text-left hover:border-[#E5C16C]/50 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full font-mono-num text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-gradient-to-b from-[#F6DF98] to-[#D9A744] text-[#140E04]'
                                : idx === 1
                                  ? 'bg-slate-200 text-slate-900'
                                  : 'bg-amber-700 text-white'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#F5EFE0] truncate">{entry.displayName}</div>
                            <div className="text-[10px] font-mono-num text-[#9AB0A3]">ID:{entry.numericId}</div>
                          </div>
                        </div>
                        <div className="font-mono-num text-xs font-extrabold text-emerald-300 shrink-0">
                          {formatChips(entry.totalWon || entry.biggestWin || entry.balance)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Feature Shortcuts: Deposit Wallet · Safe & Ledger · Refer & Invite · Live Support */}
              <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('shop');
                  }}
                  className="min-h-[48px] rounded-xl border border-emerald-400/50 bg-[#0D2D21] hover:border-emerald-300 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#F5EFE0] truncate">Deposit &amp; QR</div>
                    <div className="font-mono-num text-[10px] text-emerald-300 font-bold">1:1 Real Coins</div>
                  </div>
                  <ArrowDownToLine className="w-4 h-4 text-emerald-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('safe');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#E5C16C]/20 bg-[#0B2019] hover:border-[#E5C16C]/55 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#F5EFE0] truncate">Safe &amp; History</div>
                    <div className="font-mono-num text-[10px] text-[#F2D37D] font-extrabold">
                      {formatChips(profile?.vaultBalance || 0)}
                    </div>
                  </div>
                  <Vault className="w-4 h-4 text-[#F2D37D] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('refer');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#E5C16C]/20 bg-[#0B2019] hover:border-[#E5C16C]/55 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#F5EFE0] truncate">{t('referEarn')}</div>
                    <div className="text-[10px] text-[#F2D37D] font-bold">Invite Friends</div>
                  </div>
                  <Users className="w-4 h-4 text-[#F2D37D] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('support');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#E5C16C]/20 bg-[#0B2019] hover:border-[#E5C16C]/55 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#F5EFE0] truncate">{t('liveSupport')}</div>
                    <div className="text-[10px] text-emerald-300 font-bold">24/7 Desk</div>
                  </div>
                  <Headphones className="w-4 h-4 text-emerald-400 shrink-0" />
                </button>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4 lg:gap-6 items-start">
              {/* Category & Auto Display Sidebar */}
              <aside className="w-full md:w-44 shrink-0 flex md:flex-col gap-2 overflow-x-auto pb-1 md:pb-0">
                <button
                  onClick={() => {
                    casinoSound.playChip();
                    setDisplayMode((m) => (m === 'grid' ? 'auto_wall' : 'grid'));
                  }}
                  className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] ${
                    displayMode === 'auto_wall'
                      ? 'border-emerald-400/60 bg-gradient-to-b from-[#16A364] to-[#0B663E] text-white shadow-md'
                      : 'border-emerald-500/35 bg-[#0B2019] text-emerald-300 hover:border-emerald-400'
                  }`}
                >
                  <Radio className="w-4 h-4 shrink-0" />
                  <span>{displayMode === 'auto_wall' ? 'All Auto Live' : 'Auto Display'}</span>
                </button>

                {[
                  { id: 'all' as GameCategory, label: t('all'), icon: LayoutGrid },
                  { id: 'players' as GameCategory, label: t('players'), icon: Users },
                  { id: 'skill' as GameCategory, label: t('skill'), icon: Sparkles },
                  { id: 'slots' as GameCategory, label: t('slots'), icon: Coins },
                ].map((cat) => {
                  const Icon = cat.icon;
                  const active = displayMode === 'grid' && category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => {
                        casinoSound.playChip();
                        setDisplayMode('grid');
                        setCategory(cat.id);
                      }}
                      className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] ${
                        active
                          ? 'border-[#F6DF98]/50 bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] text-[#140E04] shadow-md'
                          : 'border-[#E5C16C]/20 bg-[#0B2019] text-[#DCE7E0] hover:border-[#E5C16C]/55'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}

                {/* Mobile Deposit shortcut */}
                <button
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('shop');
                  }}
                  className="md:hidden flex items-center gap-1.5 px-3.5 py-3 rounded-xl border border-emerald-500/40 bg-[#0B2019] text-xs font-bold text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  <ArrowDownToLine className="w-4 h-4 text-emerald-400" />
                  <span>{t('deposit')}</span>
                </button>
              </aside>

              {/* Games Grid or 11-Game Live Auto Display Wall */}
              <section className="flex-1 w-full">
                {displayMode === 'auto_wall' ? (
                  <AllGamesAutoWall liveState={liveState} onOpenGame={openGame} />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                    {filteredGames.map((game) => {
                      const isDisabled = (settings.maintenanceMode || disabledSet.has(game.id)) && !isAdmin;
                      const liveReadout = getLiveGameReadout(game.id, liveState);
                      return (
                        <button
                          key={game.id}
                          onClick={() => openGame(game.id)}
                          className={`group relative rounded-2xl border border-[#E5C16C]/25 bg-[#0B2019] overflow-hidden shadow-[0_12px_28px_rgba(0,0,0,0.45)] hover:border-[#E5C16C]/70 hover:-translate-y-1 transition-all duration-200 text-left cursor-pointer ${
                            isDisabled ? 'opacity-50' : ''
                          }`}
                        >
                          {game.hot && (
                            <span className="absolute top-2 right-2 z-10 rounded-md bg-gradient-to-r from-rose-600 to-amber-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white shadow-md">
                              {t('hot')}
                            </span>
                          )}
                          <div className="relative aspect-square w-full overflow-hidden bg-[#05100C]">
                            <GameArtwork gameId={game.id} title={game.fallbackTitle} />
                            {/* Live Auto Play Readout Scrim */}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030A07]/95 via-[#030A07]/75 to-transparent px-2.5 pt-5 pb-2 flex items-center justify-between gap-1.5">
                              <span
                                className={`font-mono-num text-[11px] font-extrabold truncate ${
                                  liveReadout.isHighlight ? 'text-emerald-300' : 'text-[#F2D37D]'
                                }`}
                              >
                                {liveReadout.statusText}
                              </span>
                              <span className="font-mono-num text-[10px] text-[#DCE7E0]/85 shrink-0">
                                {liveReadout.detailText}
                              </span>
                            </div>
                          </div>
                          <div className="px-3 py-2.5 bg-[#091B15] border-t border-[#E5C16C]/15 flex items-center justify-between gap-2">
                            <span className="font-display text-xs sm:text-sm font-extrabold text-[#F5EFE0] truncate">
                              {game.fallbackTitle}
                            </span>
                            <span className="text-[11px] font-extrabold text-[#F2D37D] group-hover:translate-x-0.5 transition-transform shrink-0 whitespace-nowrap">
                              {isDisabled ? 'OFF' : t('playNow')}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Table Header */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5C16C]/25 bg-[#0B2019] px-4 py-3 shadow-lg">
              <button
                onClick={() => {
                  casinoSound.playChip();
                  setActiveGame(null);
                }}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E5C16C]/30 bg-[#05100C] text-xs font-bold text-[#F5EFE0] hover:border-[#E5C16C]/65 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 text-[#F2D37D]" />
                <span>{t('backToLobby')}</span>
              </button>

              <h1 className="font-display text-base sm:text-xl font-extrabold text-[#F2D37D] tracking-wide truncate">
                {activeGameMeta?.fallbackTitle}
              </h1>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono-num text-sm font-extrabold text-[#FFF7DF]">{formatChips(activeBalance)}</span>
                <button
                  onClick={() => setModal('shop')}
                  className="w-8 h-8 rounded-lg bg-gradient-to-b from-[#F6DF98] to-[#D9A744] border border-[#F6DF98]/40 text-[#140E04] flex items-center justify-center font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Game Component (Emerald Obsidian table wrapper) */}
            <div className="rounded-3xl bg-[#05120D] text-[#F5EFE0] p-2 sm:p-4 border border-[#E5C16C]/30 shadow-2xl">
              {activeGame === 'tiger_dragon' && <TigerDragonGame />}
              {activeGame === 'aviator' && <AviatorGame />}
              {activeGame === 'andar_bahar' && <AndarBaharGame />}
              {activeGame === 'seven_up_down' && <SevenUpDownGame />}
              {activeGame === 'mines' && <MinesGame />}
              {activeGame === 'roulette' && <RouletteGame />}
              {activeGame === 'fruit_line' && <FruitLineGame />}
              {activeGame === 'rps' && <RockPaperScissorsGame />}
              {activeGame === 'one_of_three' && <OneOfThreeGame />}
              {activeGame === 'car_roulette' && <WheelPickerGame mode="car_roulette" />}
              {activeGame === 'zoo_roulette' && <WheelPickerGame mode="zoo_roulette" />}
            </div>
          </div>
        )}

        {/* WORLDWIN Branded Emerald Footer */}
        <footer className="mt-8 rounded-2xl border border-[#E5C16C]/20 bg-[#0B2019] px-4 py-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <WorldWinLogo size="xs" theme="dark" subtitle="Royal Emerald Salon" />
          <div className="flex items-center gap-3 flex-wrap justify-center text-[#DCE7E0] font-bold">
            <button onClick={() => setModal('support')} className="hover:text-[#F2D37D] cursor-pointer">
              {t('liveSupport')}
            </button>
            <span className="text-[#E5C16C]/30">·</span>
            <button onClick={() => setModal('rank')} className="hover:text-[#F2D37D] cursor-pointer">
              {t('topWinners')}
            </button>
            <span className="text-[#E5C16C]/30">·</span>
            <button onClick={() => setModal('refer')} className="hover:text-[#F2D37D] cursor-pointer">
              {t('referEarn')}
            </button>
            <span className="text-[#E5C16C]/30">·</span>
            <button onClick={() => setModal('shop')} className="hover:text-[#F2D37D] cursor-pointer">
              {t('deposit')}
            </button>
          </div>
          <div className="text-[11px] text-[#9AB0A3] font-medium text-center sm:text-right flex items-center gap-1.5 flex-wrap justify-center">
            <a
              href={PRIMARY_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num font-bold text-[#F2D37D] hover:underline"
            >
              worldwin447.com
            </a>
            <span className="text-[#E5C16C]/30">·</span>
            <a
              href={PK_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num font-bold text-[#F2D37D] hover:underline"
            >
              worldwin447.pk
            </a>
            <span className="text-[#E5C16C]/30">·</span>
            <span>© {new Date().getFullYear()} WORLDWIN</span>
          </div>
        </footer>
      </main>

      {/* COMPACT EMERALD & CHAMPAGNE DOCK BAR */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E5C16C]/25 bg-[#081712]/95 backdrop-blur-md pb-safe shadow-[0_-8px_28px_rgba(0,0,0,0.5)]">
        <div className="max-w-7xl mx-auto px-2 sm:px-5 h-16 flex items-center justify-between gap-1 sm:gap-3 overflow-x-auto">
          {[
            { id: 'refer' as ActiveModal, label: t('referEarn'), icon: Users, accent: 'text-[#F2D37D]' },
            { id: 'notices' as ActiveModal, label: t('notice'), icon: Bell, accent: 'text-amber-300' },
            { id: null, label: t('share'), icon: Share2, accent: 'text-sky-300', onClick: handleShareApp },
            { id: 'rank' as ActiveModal, label: t('rank'), icon: Trophy, accent: 'text-[#F2D37D]' },
            { id: 'safe' as ActiveModal, label: t('safe'), icon: Vault, accent: 'text-emerald-400' },
            { id: 'withdraw' as ActiveModal, label: t('withdraw'), icon: Wallet, accent: 'text-rose-300' },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                onClick={() => {
                  casinoSound.playChip();
                  if (item.onClick) item.onClick();
                  else if (item.id) setModal(item.id);
                }}
                className="flex flex-col items-center justify-center min-w-[54px] sm:min-w-[78px] min-h-[44px] px-2 py-1 rounded-xl hover:bg-[#102920] transition cursor-pointer shrink-0"
              >
                <Icon className={`w-5 h-5 ${item.accent}`} />
                <span className="text-[10px] sm:text-xs font-bold text-[#F5EFE0] mt-0.5 whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}

          {/* Champagne Gold Shop CTA */}
          <button
            onClick={() => {
              casinoSound.playChip();
              setModal('shop');
            }}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 px-4 sm:px-6 h-11 text-[#140E04] font-display font-extrabold text-xs sm:text-sm shadow-lg hover:brightness-105 active:scale-95 transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>{t('shop')}</span>
          </button>
        </div>
      </nav>

      {/* MODALS */}
      {modal === 'shop' && <ShopModal onClose={() => setModal(null)} />}
      {modal === 'withdraw' && <WithdrawModal onClose={() => setModal(null)} />}
      {modal === 'rank' && <LeaderboardModal onClose={() => setModal(null)} />}
      {modal === 'refer' && <ReferEarnModal onClose={() => setModal(null)} />}
      {modal === 'safe' && <SafeVaultModal onClose={() => setModal(null)} />}
      {modal === 'notices' && <SupportNoticeModal initialTab="notices" onClose={() => setModal(null)} />}
      {modal === 'support' && <SupportNoticeModal initialTab="support" onClose={() => setModal(null)} />}
      {modal === 'settings' && (
        <SettingsModal onClose={() => setModal(null)} onOpenAdmin={() => setModal('admin')} />
      )}
      {modal === 'admin' && <AdminPanelModal onClose={() => setModal(null)} />}

      <OfflineIndicator />
    </div>
  );
};
