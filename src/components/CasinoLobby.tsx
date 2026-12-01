import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Bell,
  Coins,
  Crown,
  Gift,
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
import { getPublicAppUrl, getShareInviteUrl, PK_APP_URL, PRIMARY_APP_URL, VERCEL_APP_URL } from '../utils/appUrls';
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
import { FortuneWheelModal } from './modals/FortuneWheelModal';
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
  | 'admin'
  | 'fortune_wheel';

const CheckInCountdown: React.FC<{ unlockAtMs: number; fallback: string }> = ({ unlockAtMs, fallback }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (unlockAtMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [unlockAtMs]);

  const remaining = Math.max(0, unlockAtMs - nowMs);
  if (remaining <= 0) return <>{fallback}</>;
  const totalSec = Math.ceil(remaining / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return <>{`${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}</>;
};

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
    dailyCheckInEligible,
    dailyCheckInUnlockAtMs,
    dailyCheckInStreak,
    lastCheckInReward,
    dismissCheckInReward,
    fortuneWheelEligible,
    fortuneWheelUnlockAtMs,
    fortuneWheelLastReward,
    claimDailyBonus,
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
      <div className="min-h-screen bg-[#FAF8F2] flex flex-col items-center justify-center text-[#9A6816] gap-4">
        <WorldWinLogo variant="crown3d" theme="light" size="lg" align="center" subtitle="Best game in the World" />
      </div>
    );
  }

  if (!firebaseUser || awaitingEmailVerification) {
    return <SignInGate />;
  }

  return (
    <div className="min-h-screen flex flex-col relative bg-[#FAF8F2] text-[#1D1710] overflow-x-hidden">
      {/* White + Soft Golden Ambient Glow & Delicate Marble Vein Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 95% 50% at 50% 0%, rgba(246,217,138,0.34) 0%, rgba(255,255,255,0.97) 52%, #F7F1E3 100%)',
        }}
      />
      <svg
        viewBox="0 0 1200 1200"
        preserveAspectRatio="xMidYMid slice"
        className="fixed inset-0 w-full h-full opacity-30 pointer-events-none select-none"
        aria-hidden="true"
      >
        <path
          d="M-60 220 C240 160, 420 340, 740 260 C960 205, 1100 120, 1260 180"
          fill="none"
          stroke="#D6B15E"
          strokeWidth="1.4"
          strokeOpacity="0.45"
        />
        <path
          d="M-40 520 C190 610, 480 420, 760 540 C980 635, 1120 460, 1260 510"
          fill="none"
          stroke="#C89E42"
          strokeWidth="1.1"
          strokeOpacity="0.32"
        />
        <path
          d="M-40 940 C280 860, 560 1030, 880 910 C1040 850, 1160 930, 1260 880"
          fill="none"
          stroke="#D6B15E"
          strokeWidth="1.2"
          strokeOpacity="0.36"
        />
      </svg>

      {/* Toast Stack */}
      <div className="fixed top-16 right-4 z-[60] flex flex-col gap-2 max-w-xs pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-md ${
              toast.tone === 'green'
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : toast.tone === 'red'
                  ? 'border-red-300 bg-red-50 text-red-950'
                  : 'border-[#DFC78E] bg-white text-[#231B12]'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>

      {/* TOP WHITE + GOLD BAR */}
      <header className="relative z-30 border-b border-[#E4D6B5] bg-white/95 backdrop-blur-md px-3 sm:px-5 py-2.5 shadow-[0_4px_20px_rgba(165,120,34,0.08)]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          {/* Brand Logo + Player Identity + Wallet Cluster */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="cursor-pointer hover:brightness-105 transition shrink-0"
              title="WORLDWIN Home"
            >
              <WorldWinLogo size="sm" theme="light" subtitle="Best game in the World" />
            </button>

            <div className="h-7 w-px bg-[#E4D6B5] hidden sm:block" />

            <div className="flex items-center gap-2">
              <div className="relative shrink-0">
                <img
                  src={profile?.avatarUrl || '/src/assets/images/casino_avatar_vip_1795894786405.jpg'}
                  alt="Player Avatar"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border-2 border-[#D4A23E] shadow-xs"
                />
                <span className="absolute -bottom-1 -right-1 rounded bg-gradient-to-r from-[#C88E28] to-[#9A6816] px-1 text-[9px] font-extrabold text-white shadow">
                  VIP{profile?.vipLevel || 1}
                </span>
              </div>
              <div className="leading-tight">
                <div className="text-xs sm:text-sm font-bold text-[#1D1710] truncate max-w-[110px] sm:max-w-[140px]">
                  {profile?.displayName || t('guestMode')}
                </div>
                <div className="font-mono-num text-[11px] font-bold text-[#8A5A10]">
                  ID:{profile?.numericId || 'PRACTICE'}
                </div>
              </div>
            </div>

            {/* Balance + Clear Deposit & Withdraw Wallet Buttons */}
            <div className="flex items-center gap-1.5 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] px-2.5 py-1.5 shadow-inner">
              <Coins className="w-4 h-4 text-[#C08B27] shrink-0" />
              <span className="font-mono-num text-sm font-extrabold text-[#1D1710]">{formatChips(activeBalance)}</span>
              <button
                onClick={() => {
                  casinoSound.playChip();
                  setModal('shop');
                }}
                title={t('deposit')}
                className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#2C8B4F] to-[#134E29] text-white font-bold text-[11px] hover:brightness-110 cursor-pointer shrink-0 shadow-xs"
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
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/60 text-[#231706] font-extrabold text-[11px] hover:brightness-105 cursor-pointer shrink-0 shadow-xs"
              >
                <ArrowUpFromLine className="w-3 h-3 stroke-[2.5]" />
                <span className="hidden sm:inline">{t('withdraw')}</span>
              </button>
            </div>

            {/* 24h Daily Check-In Bonus & Countdown */}
            <div className="hidden xl:flex items-center gap-2 rounded-xl border border-[#E4D6B5] bg-[#FAF8F2] px-3 py-1.5 text-xs">
              <span className="text-[#5E5242] font-semibold">{t('bonus')}:</span>
              <span className="font-mono-num font-bold text-[#9A6816]">{formatChips(profile?.bonusBalance || 0)}</span>
              {dailyCheckInStreak > 0 && (
                <span className="rounded bg-emerald-100 border border-emerald-400/50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                  {dailyCheckInStreak}d
                </span>
              )}
              <button
                onClick={() => claimDailyBonus(false)}
                disabled={!dailyCheckInEligible}
                title={t('dailyCheckIn')}
                className={`ml-1 flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  !dailyCheckInEligible
                    ? 'bg-white text-[#5E5242] border border-[#DFC78E] cursor-default font-mono-num'
                    : 'bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] text-[#231706] border border-[#9C6812]/70 hover:brightness-105 cursor-pointer'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>
                  {dailyCheckInEligible ? (
                    t('claim')
                  ) : (
                    <CheckInCountdown unlockAtMs={dailyCheckInUnlockAtMs} fallback={t('claimed')} />
                  )}
                </span>
              </button>
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {isGuestMode && (
              <button
                onClick={loginWithGoogle}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/70 px-3 py-2 text-xs font-extrabold text-[#231706] shadow hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('signInGoogle')}</span>
              </button>
            )}

            {isAdmin && (
              <button
                onClick={() => setModal('admin')}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-gradient-to-b from-rose-600 to-red-800 px-3 py-2 text-xs font-bold text-white shadow hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5 text-amber-200" />
                <span className="hidden sm:inline">{t('adminPanel')}</span>
              </button>
            )}

            {/* Quick Language EN / UR / HI */}
            <div className="hidden sm:flex items-center gap-0.5 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] p-1">
              <Globe className="w-3.5 h-3.5 text-[#B88422] mx-1" />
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
                      ? 'bg-gradient-to-b from-[#F5DA8D] to-[#D8A444] text-[#231706] shadow-xs'
                      : 'text-[#3A3125] hover:bg-white'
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
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition ${
                  voiceMicOn
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-xs'
                    : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218] hover:border-[#C58E29]'
                }`}
              >
                {voiceMicOn ? (
                  <Mic className={`w-4 h-4 text-emerald-700 ${voiceIsSpeaking ? 'animate-pulse' : ''}`} />
                ) : (
                  <MicOff className="w-4 h-4 text-[#8A5A10]" />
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
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition ${
                  voiceSpeakerMuted
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-emerald-400/70 bg-emerald-50 text-emerald-900 hover:border-emerald-500'
                }`}
              >
                {voiceSpeakerMuted ? (
                  <VolumeX className="w-4 h-4 text-red-600" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-700" />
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
                    ? 'border-[#C58E29] bg-[#FDF5DC] text-[#231706]'
                    : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218] hover:border-[#C58E29]'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#9A6816]" />
                <span>{globalVoiceMembers.length}</span>
              </button>

              {showVoiceMenu && (
                <div className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-[#DFC78E] bg-white p-3.5 shadow-2xl space-y-3 text-[#1D1710]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#1D1710] flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-emerald-700" />
                      Members Voice Chat
                    </span>
                    <span className="rounded-lg bg-[#FAF8F2] border border-[#DFC78E] px-2 py-0.5 text-[10px] font-mono-num font-extrabold text-[#9A6816]">
                      {globalVoiceMembers.length} Online
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={toggleVoiceMic}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        voiceMicOn
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218]'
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
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218]'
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
                          ? 'border-red-400 bg-red-50 text-red-800'
                          : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218]'
                      }`}
                    >
                      <VolumeX className="w-3 h-3" />
                      <span>{voiceSpeakerMuted ? 'Unmute' : 'Mute All'}</span>
                    </button>
                  </div>

                  {voiceMicOn && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-emerald-900">
                        <span>{voiceIsSpeaking ? 'Speaking live...' : 'Mic active'}</span>
                        <span className="font-mono-num">{voiceMicLevel}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-emerald-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-100"
                          style={{ width: `${Math.max(4, voiceMicLevel)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                    {globalVoiceMembers.length === 0 ? (
                      <div className="text-[11px] text-[#5E5242] bg-[#FAF8F2] border border-[#E7DAC0] rounded-xl p-2.5 text-center">
                        Turn Mic ON to talk live with online members across the game.
                      </div>
                    ) : (
                      globalVoiceMembers.map((member) => {
                        const isSelf = member.memberId === globalVoiceMemberId;
                        const isPeerMuted = mutedVoiceMemberIds.includes(member.memberId);
                        return (
                          <div
                            key={member.memberId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#E7DAC0] bg-[#FAF8F2] px-2.5 py-1.5"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  member.isSpeaking
                                    ? 'bg-emerald-500 animate-ping'
                                    : member.micOn
                                      ? 'bg-emerald-600'
                                      : 'bg-stone-400'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-[#1D1710] truncate">
                                  {member.displayName} {isSelf ? '(You)' : ''}
                                </div>
                                <div className="text-[10px] text-[#5E5242]">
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
                                    ? 'border-red-300 bg-red-50 text-red-800'
                                    : 'border-[#DFC78E] bg-white text-[#2A2218] hover:border-[#C58E29]'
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
                className={`h-10 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition ${
                  globalMuted
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-emerald-400/60 bg-emerald-50 text-emerald-900 hover:border-emerald-500'
                }`}
              >
                {globalMuted ? (
                  <VolumeX className="w-4 h-4 text-red-600" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-700" />
                )}
                <span className="hidden lg:inline">{globalMuted ? 'Sound OFF' : 'Sound ON'}</span>
              </button>

              <button
                onClick={toggleVibration}
                aria-pressed={vibrationEnabled}
                title={vibrationEnabled ? 'Vibration ON' : 'Vibration OFF'}
                className={`h-10 w-10 rounded-xl border flex items-center justify-center cursor-pointer shrink-0 transition ${
                  vibrationEnabled
                    ? 'border-[#D4A23E] bg-[#FDF7E4] text-[#8A5A10] hover:border-[#B8821D]'
                    : 'border-[#E2D5B5] bg-white text-[#7A7062] hover:border-[#C58E29]'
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
                    ? 'border-[#C58E29] bg-[#FDF5DC] text-[#231706]'
                    : 'border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218] hover:border-[#C58E29]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#9A6816]" />
                <span className="hidden sm:inline">{bgMusicMuted ? 0 : bgMusicVolume}%</span>
              </button>

              {showVolumeMenu && (
                <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-[#DFC78E] bg-white p-3.5 shadow-2xl space-y-3 text-[#1D1710]">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={toggleSound}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        soundEnabled
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                          : 'border-red-300 bg-red-50 text-red-800'
                      }`}
                    >
                      {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                      <span>SFX {soundEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      onClick={toggleBgMusic}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        !bgMusicMuted && bgMusicVolume > 0
                          ? 'border-rose-300 bg-rose-50 text-rose-900'
                          : 'border-red-300 bg-red-50 text-red-800'
                      }`}
                    >
                      <Music className="w-3 h-3" />
                      <span>BGM {!bgMusicMuted && bgMusicVolume > 0 ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      onClick={toggleVibration}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer border flex items-center justify-center gap-1 ${
                        vibrationEnabled
                          ? 'border-[#DFC78E] bg-[#FDF7E4] text-[#8A5A10]'
                          : 'border-stone-300 bg-stone-50 text-stone-600'
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>VIB {vibrationEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#2A2218] flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-rose-600" />
                      {t('sadMusic')}
                    </span>
                    <span className="font-mono-num text-[11px] font-extrabold text-[#9A6816]">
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
                    className="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-[#C58E29] bg-[#EFE5CE] border border-[#DFC78E]"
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
                            ? 'bg-gradient-to-b from-[#F5DA8D] to-[#D8A444] text-[#231706] border-[#B0781B]'
                            : 'bg-[#FAF8F2] text-[#2A2218] border-[#DFC78E] hover:border-[#C58E29]'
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
              className="w-10 h-10 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] flex items-center justify-center text-[#8A5A10] hover:border-[#B8821D] cursor-pointer shrink-0"
            >
              <Mail className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                casinoSound.playChip();
                setModal('support');
              }}
              title={t('liveSupport')}
              className="h-10 px-2.5 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] flex items-center gap-1.5 text-xs font-bold text-[#1D1710] hover:border-[#B8821D] cursor-pointer shrink-0"
            >
              <Headphones className="w-4 h-4 text-[#0F7641]" />
              <span className="hidden md:inline">{t('liveSupport')}</span>
            </button>

            <button
              onClick={() => setModal('settings')}
              title={t('setting')}
              className="w-10 h-10 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] flex items-center justify-center text-[#8A5A10] hover:border-[#B8821D] cursor-pointer shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ANNOUNCEMENT MARQUEE & LIVE BIG WIN TICKER */}
      <div className="relative z-20 border-b border-[#E7DAC0] bg-[#FAF7EE]/95 px-3 sm:px-5 py-1.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <button
            onClick={() => setModal('notices')}
            className="flex items-center gap-1.5 text-xs font-bold text-[#9A6816] hover:text-[#784E0B] cursor-pointer shrink-0"
          >
            <Megaphone className="w-3.5 h-3.5 text-[#B8821D]" />
            <span>{t('notice')}</span>
          </button>

          <div className="flex-1 overflow-hidden text-xs font-medium text-[#2B231A]">
            <div className="animate-marquee">
              {settings.marqueeText || 'Welcome to WORLDWIN — Aviator, Dragon vs Tiger & 11 Live Auto Games!'}
            </div>
          </div>

          {latestBigWinner && (
            <button
              onClick={() => setModal('rank')}
              className="hidden sm:flex items-center gap-2 rounded-xl border border-[#DFC78E] bg-white px-3 py-1 text-xs cursor-pointer shrink-0 hover:border-[#C58E29] shadow-xs"
            >
              <Crown className="w-3.5 h-3.5 text-[#B8821D]" />
              <span className="font-bold text-[#1D1710] truncate max-w-[100px]">{latestBigWinner.displayName}</span>
              <span className="text-[#0F7641] font-extrabold">{t('bigWin')}</span>
              <span className="font-mono-num font-extrabold text-[#9A6816]">
                {formatChips(latestBigWinner.lastWinAmount || latestBigWinner.biggestWin || latestBigWinner.totalWon)}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN LOBBY OR ACTIVE GAME TABLE */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 pb-24">
        {lastCheckInReward && (
          <div className="mb-4 rounded-2xl border border-emerald-400/60 bg-white px-4 py-3 shadow-[0_8px_24px_rgba(16,120,65,0.12)] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F5DA8D] to-[#D8A444] text-[#231706] flex items-center justify-center shrink-0 shadow">
                <Gift className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-extrabold text-[#0F7641]">
                  {t('dailyCheckIn')} · +{formatChips(lastCheckInReward.amount)} Free Coins!
                </div>
                <div className="text-[11px] text-[#5E5242] font-medium">
                  Day {lastCheckInReward.streak} {t('checkInStreak')} · {t('nextCheckIn')}{' '}
                  <CheckInCountdown unlockAtMs={dailyCheckInUnlockAtMs} fallback="24:00:00" />
                </div>
              </div>
            </div>
            <button
              onClick={dismissCheckInReward}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#2C8B4F] to-[#134E29] text-white text-xs font-extrabold cursor-pointer hover:brightness-110"
            >
              OK
            </button>
          </div>
        )}
        {activeGame === null ? (
          <div className="space-y-4">
            {/* Featured Live Aviator Auto Radar Display */}
            <AviatorHeroDisplay liveState={liveState} onPlayAviator={() => openGame('aviator')} />

            {/* Daily Fortune Wheel Main Lobby White Card */}
            <div className="rounded-2xl border border-[#E4D6B5] bg-white px-4 py-3.5 shadow-[0_10px_28px_rgba(165,120,34,0.1)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 48 48" className="w-12 h-12 drop-shadow-[0_3px_10px_rgba(176,120,27,0.28)]" aria-hidden="true">
                    <circle cx="24" cy="24" r="22" fill="#451A03" stroke="#D8A444" strokeWidth="2.5" />
                    <path d="M24 24 L24 4 A20 20 0 0 1 38.1 9.9 Z" fill="#DC2626" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L38.1 9.9 A20 20 0 0 1 44 24 Z" fill="#D97706" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L44 24 A20 20 0 0 1 38.1 38.1 Z" fill="#0284C7" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L38.1 38.1 A20 20 0 0 1 24 44 Z" fill="#059669" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L24 44 A20 20 0 0 1 9.9 38.1 Z" fill="#DC2626" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L9.9 38.1 A20 20 0 0 1 4 24 Z" fill="#F59E0B" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L4 24 A20 20 0 0 1 9.9 9.9 Z" fill="#7C3AED" stroke="#FDE68A" strokeWidth="1" />
                    <path d="M24 24 L9.9 9.9 A20 20 0 0 1 24 4 Z" fill="#FBBF24" stroke="#FDE68A" strokeWidth="1" />
                    <circle cx="24" cy="24" r="6" fill="#FFF7D4" stroke="#78350F" strokeWidth="1.5" />
                  </svg>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-sm sm:text-base font-extrabold text-[#9A6816] tracking-wide">
                      {t('fortuneWheel')}
                    </h2>
                    <span className="text-[#C8B894]">·</span>
                    <span className={`text-xs font-extrabold ${fortuneWheelEligible ? 'text-[#0F7641]' : 'text-[#8A5A10]'}`}>
                      {fortuneWheelEligible ? (
                        t('spinReadyNow')
                      ) : (
                        <>
                          {t('nextSpinIn')}{' '}
                          <span className="font-mono-num text-[#9A6816]">
                            <CheckInCountdown unlockAtMs={fortuneWheelUnlockAtMs} fallback={t('spinReadyNow')} />
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-[#3A3024] font-medium truncate">
                    Win 50 – 2,500 Free Coins every 24 hours
                    {fortuneWheelLastReward > 0 && (
                      <>
                        {' · '}
                        {t('wheelLastWin')}:{' '}
                        <span className="font-mono-num font-bold text-[#0F7641]">
                          +{formatChips(fortuneWheelLastReward)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  casinoSound.playChip();
                  setModal('fortune_wheel');
                }}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl font-display text-xs sm:text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 transition cursor-pointer shrink-0 ${
                  fortuneWheelEligible
                    ? 'bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] shadow-[0_6px_16px_rgba(176,120,27,0.28)] hover:brightness-105 active:scale-[0.98]'
                    : 'border border-[#DFC78E] bg-[#FAF8F2] text-[#2A2218] hover:border-[#C58E29]'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{fortuneWheelEligible ? t('spinWheel') : 'Open Wheel'}</span>
              </button>
            </div>

            {/* WORLDWIN Quick Hub: Top Winners Leaderboard + Rewards + Live Support (White Cards) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Top Winners Showcase */}
              <div className="lg:col-span-7 rounded-2xl border border-[#E4D6B5] bg-white p-3.5 sm:p-4 shadow-[0_10px_28px_rgba(165,120,34,0.09)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#B8821D]" />
                    <h2 className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-[#9A6816] uppercase">
                      {t('topWinners')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      casinoSound.playChip();
                      setModal('rank');
                    }}
                    className="text-xs font-extrabold text-[#1D1710] hover:text-[#9A6816] cursor-pointer"
                  >
                    Full Leaderboard →
                  </button>
                </div>

                {leaderboard.length === 0 ? (
                  <div className="text-xs text-[#6E604C] py-2">Play any table to claim the #1 Top Winner spot.</div>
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
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E6DAC0] bg-[#FAF8F2] px-3 py-2 text-left hover:border-[#C58E29] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full font-mono-num text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-gradient-to-b from-[#F5DA8D] to-[#D8A444] text-[#231706] border border-[#B0781B]/50'
                                : idx === 1
                                  ? 'bg-slate-200 text-slate-900 border border-slate-300'
                                  : 'bg-amber-800 text-white'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#1D1710] truncate">{entry.displayName}</div>
                            <div className="text-[10px] font-mono-num text-[#6E604C]">ID:{entry.numericId}</div>
                          </div>
                        </div>
                        <div className="font-mono-num text-xs font-extrabold text-[#0F7641] shrink-0">
                          {formatChips(entry.totalWon || entry.biggestWin || entry.balance)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Feature Shortcuts: Daily Bonus · Refer & Earn · Live Support · Wallet & QR */}
              <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => claimDailyBonus(false)}
                  disabled={!dailyCheckInEligible}
                  className={`min-h-[48px] rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition shadow-xs ${
                    dailyCheckInEligible
                      ? 'border-emerald-500/60 bg-emerald-50 hover:border-emerald-600 cursor-pointer'
                      : 'border-[#E4D6B5] bg-white cursor-default'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#1D1710] truncate">Daily Bonus</div>
                    <div className="font-mono-num text-[10px] text-[#0F7641] font-bold">
                      {dailyCheckInEligible ? (
                        'Claim Free Coins'
                      ) : (
                        <CheckInCountdown unlockAtMs={dailyCheckInUnlockAtMs} fallback="Ready" />
                      )}
                    </div>
                  </div>
                  <Gift className="w-4 h-4 text-[#B8821D] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('refer');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#E4D6B5] bg-white hover:border-[#C58E29] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#1D1710] truncate">{t('referEarn')}</div>
                    <div className="font-mono-num text-[10px] text-[#9A6816] font-extrabold">
                      +{formatChips(settings.referralBonusAmount)}
                    </div>
                  </div>
                  <Users className="w-4 h-4 text-[#9A6816] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('support');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#E4D6B5] bg-white hover:border-[#C58E29] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#1D1710] truncate">{t('liveSupport')}</div>
                    <div className="text-[10px] text-[#0F7641] font-bold">24/7 Desk</div>
                  </div>
                  <Headphones className="w-4 h-4 text-[#0F7641] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    casinoSound.playChip();
                    setModal('shop');
                  }}
                  className="min-h-[48px] rounded-xl border border-[#DFC78E] bg-white hover:border-[#B8821D] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#1D1710] truncate">Wallet &amp; QR</div>
                    <div className="text-[10px] text-[#9A6816] font-bold">Deposit / Withdraw</div>
                  </div>
                  <Wallet className="w-4 h-4 text-[#B8821D] shrink-0" />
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
                  className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] shadow-xs ${
                    displayMode === 'auto_wall'
                      ? 'border-emerald-600 bg-gradient-to-b from-[#2C8B4F] to-[#134E29] text-white shadow-md'
                      : 'border-emerald-600/45 bg-white text-[#0F7641] hover:border-emerald-600'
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
                      className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] shadow-xs ${
                        active
                          ? 'border-[#9C6812]/80 bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] text-[#231706] shadow-md'
                          : 'border-[#E4D6B5] bg-white text-[#2A2218] hover:border-[#C58E29]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}

                {/* Mobile 24h Check-In Bonus shortcut */}
                <button
                  onClick={() => claimDailyBonus(false)}
                  disabled={!dailyCheckInEligible}
                  className="md:hidden flex items-center gap-1.5 px-3.5 py-3 rounded-xl border border-emerald-500/50 bg-white text-xs font-bold text-[#0F7641] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] shadow-xs"
                >
                  <Gift className="w-4 h-4 text-[#0F7641]" />
                  <span className="font-mono-num">
                    {dailyCheckInEligible ? (
                      t('claim')
                    ) : (
                      <CheckInCountdown unlockAtMs={dailyCheckInUnlockAtMs} fallback={t('claimed')} />
                    )}
                  </span>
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
                          className={`group relative rounded-2xl border-[1.5px] border-[#E4D6B5] bg-white overflow-hidden shadow-[0_10px_26px_rgba(165,120,34,0.11)] hover:border-[#C58E29] hover:-translate-y-1 transition-all duration-200 text-left cursor-pointer ${
                            isDisabled ? 'opacity-50' : ''
                          }`}
                        >
                          {game.hot && (
                            <span className="absolute top-2 right-2 z-10 rounded-md bg-gradient-to-r from-rose-600 to-fuchsia-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white shadow-md">
                              {t('hot')}
                            </span>
                          )}
                          <div className="relative aspect-square w-full overflow-hidden bg-[#140706]">
                            <GameArtwork gameId={game.id} title={game.fallbackTitle} />
                            {/* Live Auto Play Readout Scrim */}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2.5 pt-5 pb-2 flex items-center justify-between gap-1.5">
                              <span
                                className={`font-mono-num text-[11px] font-extrabold truncate ${
                                  liveReadout.isHighlight ? 'text-emerald-300' : 'text-amber-200'
                                }`}
                              >
                                {liveReadout.statusText}
                              </span>
                              <span className="font-mono-num text-[10px] text-amber-100/80 shrink-0">
                                {liveReadout.detailText}
                              </span>
                            </div>
                          </div>
                          <div className="px-3 py-2.5 bg-white border-t border-[#EFE5CE] flex items-center justify-between gap-2">
                            <span className="font-display text-xs sm:text-sm font-extrabold text-[#1D1710] truncate">
                              {game.fallbackTitle}
                            </span>
                            <span className="text-[11px] font-extrabold text-[#9A6816] group-hover:translate-x-0.5 transition-transform shrink-0">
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
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E4D6B5] bg-white px-4 py-3 shadow-sm">
              <button
                onClick={() => {
                  casinoSound.playChip();
                  setActiveGame(null);
                }}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] text-xs font-bold text-[#1D1710] hover:border-[#B8821D] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[#9A6816]" />
                <span>{t('backToLobby')}</span>
              </button>

              <h1 className="font-display text-base sm:text-xl font-extrabold text-[#9A6816] tracking-wide truncate">
                {activeGameMeta?.fallbackTitle}
              </h1>

              <div className="flex items-center gap-2">
                <span className="font-mono-num text-sm font-extrabold text-[#1D1710]">{formatChips(activeBalance)}</span>
                <button
                  onClick={() => setModal('shop')}
                  className="w-8 h-8 rounded-lg bg-gradient-to-b from-[#F5DA8D] to-[#D8A444] border border-[#9C6812]/70 text-[#231706] flex items-center justify-center font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Game Component (rich dark casino table wrapper) */}
            <div className="rounded-3xl bg-[#120605] text-amber-50 p-2 sm:p-4 border border-[#DFC78E]/70 shadow-xl">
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

        {/* WORLDWIN Branded White Footer */}
        <footer className="mt-8 rounded-2xl border border-[#E4D6B5] bg-white px-4 py-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <WorldWinLogo size="xs" theme="light" subtitle="Best game in the World" />
          <div className="flex items-center gap-3 flex-wrap justify-center text-[#2B231A] font-bold">
            <button onClick={() => setModal('support')} className="hover:text-[#9A6816] cursor-pointer">
              {t('liveSupport')}
            </button>
            <span className="text-[#C8B894]">·</span>
            <button onClick={() => setModal('rank')} className="hover:text-[#9A6816] cursor-pointer">
              {t('topWinners')}
            </button>
            <span className="text-[#C8B894]">·</span>
            <button onClick={() => setModal('refer')} className="hover:text-[#9A6816] cursor-pointer">
              {t('referEarn')}
            </button>
            <span className="text-[#C8B894]">·</span>
            <button onClick={() => setModal('shop')} className="hover:text-[#9A6816] cursor-pointer">
              {t('deposit')}
            </button>
          </div>
          <div className="text-[11px] text-[#5E5242] font-medium text-center sm:text-right flex items-center gap-1.5 flex-wrap justify-center">
            <a
              href={PRIMARY_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num font-bold text-[#9A6816] hover:underline"
            >
              worldwin447.com
            </a>
            <span className="text-[#C8B894]">·</span>
            <a
              href={PK_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num font-bold text-[#9A6816] hover:underline"
            >
              worldwin447.pk
            </a>
            <span className="text-[#C8B894]">·</span>
            <a
              href={VERCEL_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num font-bold text-[#9A6816] hover:underline"
            >
              worldwin447.vercel.app
            </a>
            <span className="text-[#C8B894]">·</span>
            <span>© {new Date().getFullYear()} WORLDWIN</span>
          </div>
        </footer>
      </main>

      {/* BOTTOM WHITE & GOLD DOCK BAR */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E4D6B5] bg-white/95 backdrop-blur-md pb-safe shadow-[0_-6px_24px_rgba(165,120,34,0.1)]">
        <div className="max-w-7xl mx-auto px-2 sm:px-5 h-16 flex items-center justify-between gap-1 sm:gap-3 overflow-x-auto">
          {[
            { id: 'refer' as ActiveModal, label: t('referEarn'), icon: Users, accent: 'text-[#8A5A10]' },
            { id: 'notices' as ActiveModal, label: t('notice'), icon: Bell, accent: 'text-[#9A6816]' },
            { id: null, label: t('share'), icon: Share2, accent: 'text-sky-700', onClick: handleShareApp },
            { id: 'rank' as ActiveModal, label: t('rank'), icon: Trophy, accent: 'text-[#B8821D]' },
            { id: 'safe' as ActiveModal, label: t('safe'), icon: Vault, accent: 'text-[#0F7641]' },
            { id: 'withdraw' as ActiveModal, label: t('withdraw'), icon: Wallet, accent: 'text-rose-700' },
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
                className="flex flex-col items-center justify-center min-w-[54px] sm:min-w-[78px] min-h-[44px] px-2 py-1 rounded-xl hover:bg-[#FAF5E8] transition cursor-pointer shrink-0"
              >
                <Icon className={`w-5 h-5 ${item.accent}`} />
                <span className="text-[10px] sm:text-xs font-bold text-[#1D1710] mt-0.5 whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          {/* Gold Shop CTA */}
          <button
            onClick={() => {
              casinoSound.playChip();
              setModal('shop');
            }}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 px-4 sm:px-6 h-11 text-[#231706] font-display font-extrabold text-xs sm:text-sm shadow-[0_4px_14px_rgba(176,120,27,0.3)] hover:brightness-105 active:scale-95 transition cursor-pointer shrink-0"
          >
            <ShoppingCart className="w-4 h-4" />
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
      {modal === 'fortune_wheel' && <FortuneWheelModal onClose={() => setModal(null)} />}

      <OfflineIndicator />
    </div>
  );
};
