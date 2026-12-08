import React, { useEffect, useRef, useState } from 'react';
import { Bell, Camera, Check, Download, Globe, Loader2, LogIn, LogOut, Music, Pencil, Share2, Shield, Smartphone, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { FIELD_LIMITS, LanguageCode } from '../../types/casino';
import { getApiUrl, getFallbackBackendApiUrl, getPublicAppUrl } from '../../utils/appUrls';
import { compressAvatarImageFile, DEFAULT_AVATAR_URL, PRESET_AVATARS, sanitizeAvatarUrl } from '../../utils/avatar';
import { PWAInstallButton } from '../PWAInstallButton';
import { ModalShell } from './ModalShell';

export const SettingsModal: React.FC<{
  onClose: () => void;
  onOpenAdmin: () => void;
}> = ({ onClose, onOpenAdmin }) => {
  const {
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
    pushEnabled,
    requestPushPermission,
    isAdmin,
    isGuestMode,
    firebaseUser,
    profile,
    loginWithGoogle,
    logout,
    updateUserProfile,
    notifyToast,
  } = useCasino();
  const t = useTranslator(language);
  const [downloadingHtml, setDownloadingHtml] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile?.displayName || '');
  const [draftAvatar, setDraftAvatar] = useState(sanitizeAvatarUrl(profile?.avatarUrl));
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editingProfile && profile) {
      setDraftName(profile.displayName || '');
      setDraftAvatar(sanitizeAvatarUrl(profile.avatarUrl));
    }
  }, [profile, editingProfile]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressAvatarImageFile(file);
      setDraftAvatar(compressed);
      setEditingProfile(true);
      notifyToast('Photo ready! Tap Save Profile to apply.', 'gold');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Could not load image.', 'red');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile || uploadingPhoto) return;
    setSavingProfile(true);
    const ok = await updateUserProfile(draftName, draftAvatar);
    setSavingProfile(false);
    if (ok) {
      setEditingProfile(false);
    }
  };

  const handleDownloadHtml = async () => {
    if (downloadingHtml) return;
    setDownloadingHtml(true);
    try {
      const ts = Date.now();
      const candidates = [
        getApiUrl(`/api/download/html?v=${ts}`),
        getApiUrl(`/download/worldwin-game.html?v=${ts}`),
        getFallbackBackendApiUrl(`/api/download/html?v=${ts}`),
      ];
      let validBlob: Blob | null = null;
      for (const url of Array.from(new Set(candidates))) {
        try {
          const resp = await fetch(url, { cache: 'no-store' });
          if (!resp.ok) continue;
          const buf = await resp.arrayBuffer();
          if (buf.byteLength < 200_000) continue;
          const headText = new TextDecoder().decode(buf.slice(0, 1024));
          if (!/<!doctype html>/i.test(headText)) continue;
          validBlob = new Blob([buf], { type: 'text/html;charset=utf-8' });
          break;
        } catch {
          // Try next endpoint
        }
      }

      if (!validBlob) {
        notifyToast('HTML bundle is being prepared or needs a fresh Republish on live server. Try again in a few seconds.', 'red');
        return;
      }

      const blobUrl = URL.createObjectURL(validBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'worldwin-game.html';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      notifyToast(`Downloaded worldwin-game.html (${(validBlob.size / (1024 * 1024)).toFixed(1)} MB)!`, 'green');
    } catch {
      notifyToast('Download failed. Check internet connection and try again.', 'red');
    } finally {
      setDownloadingHtml(false);
    }
  };

  const shareApp = async () => {
    const url = getPublicAppUrl();
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'WORLDWIN',
          text: 'Play Aviator, Dragon vs Tiger, Andar Bahar, Roulette & Mines on WORLDWIN!',
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    navigator.clipboard?.writeText(url);
    notifyToast(`App URL copied (${url}) for mobile sharing!`, 'green');
  };

  return (
    <ModalShell title={t('setting')} onClose={onClose}>
      <div className="space-y-4">
        {/* Account & Member Profile Editor Card */}
        <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-3">
          {isGuestMode ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-amber-200">{t('guestMode')}</div>
                <div className="text-xs text-amber-200/60">Sign in to customize your profile name, photo &amp; sync wallet</div>
              </div>
              <button
                onClick={loginWithGoogle}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{t('signInGoogle')}</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="relative group shrink-0 cursor-pointer"
                    title="Upload profile picture"
                  >
                    <img
                      src={editingProfile ? draftAvatar : sanitizeAvatarUrl(profile?.avatarUrl)}
                      alt={profile?.displayName || 'Profile'}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border-2 border-amber-400/70 shadow"
                    />
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center shadow border border-stone-950">
                      <Camera className="w-3 h-3" />
                    </span>
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-amber-200 truncate">{profile?.displayName}</div>
                    <div className="text-xs text-amber-200/60 truncate">
                      {profile?.phoneNumber || profile?.email} · ID:{profile?.numericId}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!editingProfile && profile) {
                        setDraftName(profile.displayName || '');
                        setDraftAvatar(sanitizeAvatarUrl(profile.avatarUrl));
                      }
                      setEditingProfile((v) => !v);
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-200 text-xs font-bold cursor-pointer hover:bg-amber-500/25"
                  >
                    {editingProfile ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                    <span>{editingProfile ? 'Close' : 'Edit Profile'}</span>
                  </button>
                  <button
                    onClick={logout}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 bg-red-950/40 text-red-200 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('signOut')}</span>
                  </button>
                </div>
              </div>

              <input
                ref={avatarFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarFileChange}
                className="hidden"
              />

              {editingProfile && (
                <form onSubmit={handleSaveProfile} className="pt-3 border-t border-amber-500/20 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-amber-200/80">Display Name</span>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
                        required
                        placeholder="Enter player name"
                        className="w-full rounded-xl border border-amber-500/35 bg-black/55 px-3 py-2 text-xs text-amber-100 placeholder:text-amber-200/35 focus:outline-none focus:border-amber-400"
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="block text-[11px] font-semibold text-amber-200/80">Profile Picture</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => avatarFileInputRef.current?.click()}
                          disabled={uploadingPhoto}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-950/50 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-900/60 cursor-pointer disabled:opacity-60"
                        >
                          {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{uploadingPhoto ? 'Compressing...' : 'Upload Photo'}</span>
                        </button>
                        {firebaseUser?.photoURL && (
                          <button
                            type="button"
                            onClick={() => setDraftAvatar(sanitizeAvatarUrl(firebaseUser.photoURL))}
                            className="rounded-xl border border-amber-500/35 bg-black/55 px-2.5 py-2 text-[11px] font-semibold text-amber-200 hover:border-amber-400 cursor-pointer"
                          >
                            Google Photo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-amber-200/75">Or Choose VIP Avatar</span>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {PRESET_AVATARS.map((preset) => {
                        const selected = draftAvatar === preset.url;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setDraftAvatar(preset.url)}
                            className={`relative shrink-0 rounded-xl p-0.5 border transition cursor-pointer ${
                              selected ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-amber-500/25 opacity-80 hover:opacity-100'
                            }`}
                            title={preset.label}
                          >
                            <img
                              src={preset.url || DEFAULT_AVATAR_URL}
                              alt={preset.label}
                              className="w-10 h-10 rounded-lg object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (profile) {
                          setDraftName(profile.displayName || '');
                          setDraftAvatar(sanitizeAvatarUrl(profile.avatarUrl));
                        }
                        setEditingProfile(false);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-amber-500/30 bg-black/50 text-xs font-semibold text-amber-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingProfile || uploadingPhoto || !draftName.trim()}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-stone-950 font-extrabold text-xs cursor-pointer hover:brightness-110 disabled:opacity-60"
                    >
                      {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Multilingual Support */}
        <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <Globe className="w-4 h-4 text-amber-400" />
            <span>{t('languageLabel')}</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { code: 'en' as LanguageCode, label: 'English' },
              { code: 'ur' as LanguageCode, label: 'اردو (Urdu)' },
              { code: 'hi' as LanguageCode, label: 'हिन्दी (Hindi)' },
            ].map((item) => (
              <button
                key={item.code}
                onClick={() => setLanguage(item.code)}
                className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  language === item.code
                    ? 'bg-amber-500 text-stone-950 border-amber-300'
                    : 'bg-black/45 text-amber-100 border-amber-500/25 hover:border-amber-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Turkish Anatolia Background Music & Full High Volume Control */}
        <div className="rounded-xl border border-rose-500/35 bg-gradient-to-br from-rose-950/40 via-black/50 to-amber-950/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              {!bgMusicMuted && bgMusicVolume > 0 ? (
                <Music className="w-4 h-4 text-rose-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-red-400" />
              )}
              <span className="text-xs font-bold text-amber-100">{t('sadMusic')}</span>
              <span className="px-2 py-0.5 rounded bg-black/55 border border-rose-400/30 font-mono-num text-[11px] font-extrabold text-amber-300">
                {bgMusicMuted || bgMusicVolume === 0
                  ? 'MUTED (0%)'
                  : bgMusicVolume >= 95
                    ? `${bgMusicVolume}% · ${t('fullHigh').toUpperCase()}`
                    : `${bgMusicVolume}%`}
              </span>
            </div>
            <button
              onClick={toggleBgMusic}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition border ${
                !bgMusicMuted && bgMusicVolume > 0
                  ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-300'
                  : 'border-red-400/50 bg-red-950/60 text-red-200'
              }`}
            >
              {!bgMusicMuted && bgMusicVolume > 0 ? 'PLAYING' : 'MUTED'}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-amber-200/75">
              <span>{t('musicVolume')}</span>
              <button
                onClick={() => setBgMusicVolume(100)}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition ${
                  !bgMusicMuted && bgMusicVolume === 100
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-400/30 hover:bg-amber-500/30'
                }`}
              >
                {t('fullHigh')} (100%)
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={bgMusicMuted ? 0 : bgMusicVolume}
              onChange={(e) => setBgMusicVolume(Number(e.target.value))}
              aria-label={t('musicVolume')}
              className="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-amber-400 bg-black/70 border border-amber-500/30"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'Mute', val: 0 },
                { label: '35%', val: 35 },
                { label: '70%', val: 70 },
                { label: '100% High', val: 100 },
              ].map((preset) => {
                const active = (bgMusicMuted ? 0 : bgMusicVolume) === preset.val;
                return (
                  <button
                    key={preset.val}
                    onClick={() => setBgMusicVolume(preset.val)}
                    className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                      active
                        ? 'bg-amber-500 text-stone-950 border-amber-300'
                        : 'bg-black/45 text-amber-100/85 border-amber-500/25 hover:border-amber-400'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sound Effects, Vibration & Push Notifications */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={toggleSound}
            className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-black/40 p-4 text-xs font-semibold text-amber-100 cursor-pointer hover:border-amber-400"
          >
            <span className="flex items-center gap-2">
              {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-red-400" />}
              {t('soundFx')}
            </span>
            <span className={soundEnabled ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
              {soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            onClick={toggleVibration}
            className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-black/40 p-4 text-xs font-semibold text-amber-100 cursor-pointer hover:border-amber-400"
          >
            <span className="flex items-center gap-2">
              <Smartphone className={`w-4 h-4 ${vibrationEnabled ? 'text-emerald-400' : 'text-red-400'}`} />
              {t('vibrationFx')}
            </span>
            <span className={vibrationEnabled ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
              {vibrationEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            onClick={requestPushPermission}
            className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-black/40 p-4 text-xs font-semibold text-amber-100 cursor-pointer hover:border-amber-400"
          >
            <span className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              {t('pushAlerts')}
            </span>
            <span className={pushEnabled ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
              {pushEnabled ? 'ACTIVE' : 'ENABLE'}
            </span>
          </button>
        </div>

        {/* Mobile App Install, APK-Ready HTML Download & Share */}
        <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs font-semibold text-amber-100/90">Mobile App, Standalone HTML (APK) &amp; Share</div>
            <div className="text-[11px] text-amber-200/60">Download full single-file HTML to convert directly into an Android APK</div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleDownloadHtml}
              disabled={downloadingHtml}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 text-stone-950 px-3 py-1.5 text-xs font-extrabold hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {downloadingHtml ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{downloadingHtml ? 'Preparing HTML...' : 'Download HTML (APK)'}</span>
            </button>
            <PWAInstallButton label={t('installApp')} compact alwaysShow />
            <button
              onClick={shareApp}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-black/50 px-3 py-1.5 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share')}</span>
            </button>
          </div>
        </div>

        {/* Admin Panel Launcher (Only visible to verified Admins) */}
        {isAdmin && (
          <button
            onClick={() => {
              onClose();
              onOpenAdmin();
            }}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-700 via-amber-600 to-red-700 text-white font-display font-extrabold text-sm tracking-wider shadow-xl flex items-center justify-center gap-2 cursor-pointer hover:brightness-110"
          >
            <Shield className="w-4 h-4" />
            <span>OPEN ADMIN CONTROL CENTER</span>
          </button>
        )}
      </div>
    </ModalShell>
  );
};
