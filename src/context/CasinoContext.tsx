import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, ROOT_ADMIN_EMAIL, signInWithGoogle, signOutUser, updateProfile } from '../firebase';
import {
  CasinoSettings,
  FIELD_LIMITS,
  GameId,
  GameMeta,
  GameRound,
  LanguageCode,
  LeaderboardEntry,
  MAX_DAILY_WITHDRAWAL,
  NoticeMessage,
  PaymentGateway,
  ReferralRecord,
  SupportTicket,
  UserProfile,
  WalletTransaction,
} from '../types/casino';
import {
  AdminLivePreview,
  AutoTableId,
  ControlMode,
  LiveServerMessage,
  PublicLiveSnapshot,
  RoomVoiceMember,
  TigerDragonTableId,
  TigerDragonWinner,
  VoiceAudioIncomingMessage,
  VoiceRoomId,
} from '../types/live';
import { getApiUrl, getFallbackBackendApiUrl, getLiveWsUrl, isOfficialPublicHost } from '../utils/appUrls';
import { sanitizeAvatarUrl } from '../utils/avatar';
import { makeSafeId, sha256Hex } from '../utils/crypto';
import { computeDeterministicLiveSnapshot } from '../utils/deterministicLiveEngine';
import { sanitizeQrCodeData, sanitizeQrImageUrl } from '../utils/qr';
import { casinoSound } from '../utils/sound';

function downsampleTo16k(
  samples: Float32Array,
  inSampleRate: number
): { data: Float32Array; sampleRate: number } {
  if (!inSampleRate || inSampleRate <= 24000) {
    return { data: samples, sampleRate: inSampleRate || 16000 };
  }
  const targetRate = 16000;
  const ratio = inSampleRate / targetRate;
  const newLen = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
      count += 1;
    }
    out[i] = count > 0 ? sum / count : samples[Math.min(start, samples.length - 1)];
  }
  return { data: out, sampleRate: targetRate };
}

function floatToInt16Base64(samples: Float32Array): string {
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return window.btoa(bin);
}

function int16Base64ToFloat32(b64: string): Float32Array {
  const bin = window.atob(b64);
  const len = Math.floor(bin.length / 2);
  const out = new Float32Array(len);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

async function fetchVoiceApi<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<T | null> {
  const urls = [getApiUrl(path)];
  const fallback = getFallbackBackendApiUrl(path);
  if (fallback && !urls.includes(fallback)) {
    urls.push(fallback);
  }
  for (const url of urls) {
    try {
      const resp = await fetch(url, init);
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        return (await resp.json()) as T;
      }
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

export const CASINO_GAMES: GameMeta[] = [
  { id: 'tiger_dragon', titleKey: 'Tiger Dragon', fallbackTitle: 'Tiger Dragon', category: 'players', hot: true, accentFrom: '#DC2626', accentTo: '#991B1B' },
  { id: 'aviator', titleKey: 'Aviator', fallbackTitle: 'Aviator', category: 'players', hot: true, accentFrom: '#E11D48', accentTo: '#881337' },
  { id: 'andar_bahar', titleKey: 'Andar Bahar', fallbackTitle: 'Andar Bahar', category: 'players', hot: true, accentFrom: '#D97706', accentTo: '#78350F' },
  { id: 'one_of_three', titleKey: 'One of Three', fallbackTitle: 'One of Three', category: 'skill', hot: true, accentFrom: '#B45309', accentTo: '#451A03' },
  { id: 'roulette', titleKey: 'Roulette', fallbackTitle: 'Roulette', category: 'players', accentFrom: '#059669', accentTo: '#064E3B' },
  { id: 'car_roulette', titleKey: 'Car Roulette', fallbackTitle: 'Car Roulette', category: 'slots', accentFrom: '#B91C1C', accentTo: '#450A0A' },
  { id: 'mines', titleKey: 'Mines', fallbackTitle: 'Mines', category: 'skill', hot: true, accentFrom: '#2563EB', accentTo: '#1E3A8A' },
  { id: 'rps', titleKey: 'Rock! Paper! Scissors!', fallbackTitle: 'Rock! Paper! Scissors!', category: 'skill', hot: true, accentFrom: '#9333EA', accentTo: '#581C87' },
  { id: 'zoo_roulette', titleKey: 'Zoo Roulette', fallbackTitle: 'Zoo Roulette', category: 'slots', accentFrom: '#15803D', accentTo: '#052E16' },
  { id: 'fruit_line', titleKey: 'Fruit Line', fallbackTitle: 'Fruit Line', category: 'slots', accentFrom: '#BE123C', accentTo: '#4C0519' },
  { id: 'seven_up_down', titleKey: '7 Up Down', fallbackTitle: '7 Up Down', category: 'players', accentFrom: '#EA580C', accentTo: '#7C2D12' },
];

const DEFAULT_SETTINGS: CasinoSettings = {
  settingId: 'global',
  houseEdgePercent: 3.5,
  referralBonusAmount: 0,
  dailyBonusBase: 0,
  minWithdrawal: 200,
  maintenanceMode: false,
  disabledGames: '',
  marqueeText: 'Welcome to WORLDWIN — Real-Money Coin Wallet (1:1) · Instant Aviator, Dragon vs Tiger & Live Payouts!',
};

const DEFAULT_GATEWAYS: PaymentGateway[] = [
  {
    gatewayId: 'easypaisa',
    name: 'Easypaisa Mobile + QR',
    channel: 'easypaisa',
    accountTitle: 'WORLDWIN Merchant',
    accountNumber: '0345-0000000',
    qrCodeData: 'EASYPAISA-QR|WORLDWIN Merchant|0345-0000000',
    instructions: 'Scan Easypaisa QR or send exact real-money amount to Easypaisa account and submit TID (1:1 Coins).',
    minAmount: 100,
    maxAmount: 100000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: true,
    enabled: true,
  },
  {
    gatewayId: 'easypaisa_qr',
    name: 'Easypaisa QR Code',
    channel: 'easypaisa',
    accountTitle: 'WORLDWIN Easypaisa QR',
    accountNumber: '0345-0000000',
    qrCodeData: 'EASYPAISA-QR|WORLDWIN Easypaisa QR|0345-0000000',
    instructions: 'Scan this QR directly in Easypaisa App, pay exact amount, and submit TID for 1:1 Coins.',
    minAmount: 100,
    maxAmount: 100000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: false,
    enabled: true,
  },
  {
    gatewayId: 'jazzcash',
    name: 'JazzCash Wallet + QR',
    channel: 'jazzcash',
    accountTitle: 'WORLDWIN Merchant',
    accountNumber: '0300-0000000',
    qrCodeData: 'JAZZCASH-QR|WORLDWIN Merchant|0300-0000000',
    instructions: 'Scan JazzCash QR or transfer via JazzCash App and enter TID reference for 1:1 Coins.',
    minAmount: 100,
    maxAmount: 100000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: true,
    enabled: true,
  },
  {
    gatewayId: 'jazzcash_qr',
    name: 'JazzCash QR Code',
    channel: 'jazzcash',
    accountTitle: 'WORLDWIN JazzCash QR',
    accountNumber: '0300-0000000',
    qrCodeData: 'JAZZCASH-QR|WORLDWIN JazzCash QR|0300-0000000',
    instructions: 'Scan this QR directly in JazzCash App, pay exact amount, and submit TID for 1:1 Coins.',
    minAmount: 100,
    maxAmount: 100000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: false,
    enabled: true,
  },
  {
    gatewayId: 'upi_instant',
    name: 'UPI Instant Pay',
    channel: 'upi',
    accountTitle: 'WORLDWIN UPI',
    accountNumber: 'worldwin@upi',
    instructions: 'Pay via any UPI app and submit 12-digit UTR number for 1:1 Coin credit.',
    minAmount: 100,
    maxAmount: 200000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: true,
    enabled: true,
  },
  {
    gatewayId: 'bank_transfer',
    name: 'Direct Bank Transfer',
    channel: 'bank',
    accountTitle: 'WORLDWIN Holdings',
    accountNumber: 'IBAN-PK00WWN0000123456789',
    instructions: 'Transfer via IBFT / NEFT / IMPS and enter bank reference for 1:1 Coin credit.',
    minAmount: 500,
    maxAmount: 500000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: true,
    enabled: true,
  },
  {
    gatewayId: 'card_gateway',
    name: 'Visa / Mastercard Checkout',
    channel: 'card',
    accountTitle: 'WORLDWIN Card Gateway',
    accountNumber: 'MERCHANT-WW-8841',
    instructions: 'Complete card transfer and submit your bank authorization reference.',
    minAmount: 200,
    maxAmount: 250000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: false,
    enabled: true,
  },
  {
    gatewayId: 'universal_qr',
    name: 'Universal Bank / Wallet QR',
    channel: 'qr',
    accountTitle: 'WORLDWIN Universal QR',
    accountNumber: 'QR-PAY-WORLDWIN',
    qrCodeData: 'WORLDWIN-UNIVERSAL-QR|PAY-VIA-ANY-BANK-OR-WALLET',
    instructions: 'Scan this QR code from any Bank App, Raast, Easypaisa, JazzCash, or Wallet and submit your Transaction Ref / TID.',
    minAmount: 100,
    maxAmount: 200000,
    bonusPercent: 0,
    supportsDeposit: true,
    supportsWithdrawal: false,
    enabled: true,
  },
];

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'gold' | 'green' | 'red';
}

interface CasinoContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isRootAdmin: boolean;
  isAdmin: boolean;
  isGuestMode: boolean;
  activeBalance: number;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  vibrationEnabled: boolean;
  toggleVibration: () => void;
  bgMusicMuted: boolean;
  toggleBgMusic: () => void;
  bgMusicVolume: number;
  setBgMusicVolume: (volume: number) => void;
  globalMuted: boolean;
  toggleGlobalAudio: () => void;
  pushEnabled: boolean;
  requestPushPermission: () => Promise<boolean>;
  settings: CasinoSettings;
  gateways: PaymentGateway[];
  notices: NoticeMessage[];
  leaderboard: LeaderboardEntry[];
  myTransactions: WalletTransaction[];
  withdrawnToday: number;
  remainingDailyWithdrawal: number;
  myTickets: SupportTicket[];
  myReferrals: ReferralRecord[];
  myRounds: GameRound[];
  toasts: ToastMessage[];
  notifyToast: (text: string, tone?: 'gold' | 'green' | 'red') => void;
  awaitingEmailVerification: boolean;
  refreshEmailVerification: (silent?: boolean) => Promise<boolean>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  playRoundMutation: (params: {
    gameId: GameId;
    betAmount: number;
    payoutAmount: number;
    outcome: 'win' | 'loss' | 'tie';
    summary: string;
  }) => Promise<boolean>;
  transferVault: (direction: 'in' | 'out', amount: number, pin?: string) => Promise<boolean>;
  setSecurityPin: (pin: string) => Promise<boolean>;
  requestDeposit: (gateway: PaymentGateway, amount: number, referenceCode: string) => Promise<boolean>;
  requestWithdrawal: (gateway: PaymentGateway, amount: number, accountDetails: string, pin?: string) => Promise<boolean>;
  applyReferralCode: (code: string) => Promise<boolean>;
  claimReferralReward: (referral: ReferralRecord) => Promise<boolean>;
  createSupportTicket: (subject: string, message: string, category: SupportTicket['category']) => Promise<boolean>;
  updateUserProfile: (displayName: string, avatarUrl: string) => Promise<boolean>;
  // Admin methods
  adminUsers: UserProfile[];
  adminTransactions: WalletTransaction[];
  adminTickets: SupportTicket[];
  adminRounds: GameRound[];
  adminLoading: boolean;
  refreshAdminData: () => Promise<void>;
  adminProcessTransaction: (tx: WalletTransaction, action: 'completed' | 'rejected', note?: string) => Promise<boolean>;
  adminUpdateUser: (targetUid: string, updates: Partial<Pick<UserProfile, 'balance' | 'vipLevel' | 'isBanned' | 'role'>>, grantAdminEmail?: string) => Promise<boolean>;
  adminSaveGateway: (gw: PaymentGateway) => Promise<boolean>;
  adminBroadcastNotice: (title: string, body: string, category: NoticeMessage['category']) => Promise<boolean>;
  adminReplyTicket: (ticketId: string, reply: string, resolve: boolean) => Promise<boolean>;
  adminUpdateSettings: (next: Partial<CasinoSettings>) => Promise<boolean>;
  // Real-time synchronized server state, global voice chat & Dragon vs Tiger voice rooms
  liveState: PublicLiveSnapshot | null;
  adminPreview: AdminLivePreview | null;
  tdJoinedTableId: TigerDragonTableId | null;
  tdRoomMemberId: string | null;
  tdRoomError: string | null;
  joinTigerDragonTable: (tableId: TigerDragonTableId) => void;
  leaveTigerDragonTable: () => void;
  sendVoiceState: (micOn: boolean, isSpeaking?: boolean, roomId?: VoiceRoomId) => void;
  sendVoiceAudio: (sampleRate: number, pcm16B64: string, roomId?: VoiceRoomId) => void;
  subscribeVoiceAudio: (handler: (packet: VoiceAudioIncomingMessage) => void) => () => void;
  globalVoiceMembers: RoomVoiceMember[];
  globalVoiceMemberId: string | null;
  voiceMicOn: boolean;
  voiceIsSpeaking: boolean;
  voiceMicLevel: number;
  voiceSpeakerMuted: boolean;
  mutedVoiceMemberIds: string[];
  toggleVoiceMic: () => Promise<void>;
  stopVoiceMic: () => void;
  toggleVoiceSpeakerMute: () => void;
  toggleMuteVoiceMember: (memberId: string) => void;
  sendAdminLiveControl: (payload: {
    target: 'tiger_dragon' | 'aviator' | AutoTableId;
    tableId?: TigerDragonTableId;
    mode?: ControlMode;
    manualWinner?: TigerDragonWinner | null;
    manualCrashAt?: number | null;
    crashNow?: boolean;
    manualOverride?: string | null;
  }) => Promise<boolean>;
}

const CasinoContext = createContext<CasinoContextValue | null>(null);

export const CasinoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [awaitingEmailVerification, setAwaitingEmailVerification] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);

  const [language, setLanguageState] = useState<LanguageCode>('en');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('taj_sound_enabled') !== '0';
  });
  const [vibrationEnabled, setVibrationEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('worldwin_vibration_enabled') !== '0';
  });
  const [bgMusicMuted, setBgMusicMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('taj_sad_bgm_muted') === '1';
  });
  const [bgMusicVolume, setBgMusicVolumeState] = useState<number>(() => {
    if (typeof window === 'undefined') return 100;
    const saved = Number(window.localStorage.getItem('taj_bgm_volume'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? Math.round(saved) : 100;
  });
  const [pushEnabled, setPushEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [settings, setSettings] = useState<CasinoSettings>(DEFAULT_SETTINGS);
  const [gateways, setGateways] = useState<PaymentGateway[]>(DEFAULT_GATEWAYS);
  const [notices, setNotices] = useState<NoticeMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myTransactions, setMyTransactions] = useState<WalletTransaction[]>([]);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [myReferrals, setMyReferrals] = useState<ReferralRecord[]>([]);
  const [myRounds, setMyRounds] = useState<GameRound[]>([]);

  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminTransactions, setAdminTransactions] = useState<WalletTransaction[]>([]);
  const [adminTickets, setAdminTickets] = useState<SupportTicket[]>([]);
  const [adminRounds, setAdminRounds] = useState<GameRound[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  const [liveState, setLiveState] = useState<PublicLiveSnapshot | null>(() =>
    computeDeterministicLiveSnapshot(Date.now())
  );
  const [adminPreview, setAdminPreview] = useState<AdminLivePreview | null>(null);
  const [tdJoinedTableId, setTdJoinedTableId] = useState<TigerDragonTableId | null>(null);
  const [tdRoomMemberId, setTdRoomMemberId] = useState<string | null>(null);
  const [tdRoomError, setTdRoomError] = useState<string | null>(null);
  const desiredTdTableRef = useRef<TigerDragonTableId | null>(null);
  const displayNameRef = useRef<string>('RoyalPlayer');
  const voiceAudioListenersRef = useRef<Set<(packet: VoiceAudioIncomingMessage) => void>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const lastWsStateAtRef = useRef<number>(0);

  // Global Voice Chat state & audio refs
  const [globalVoiceMemberId, setGlobalVoiceMemberId] = useState<string | null>(null);
  const [httpVoiceMembers, setHttpVoiceMembers] = useState<RoomVoiceMember[]>([]);
  const [voiceMicOn, setVoiceMicOn] = useState(false);
  const [voiceIsSpeaking, setVoiceIsSpeaking] = useState(false);
  const [voiceMicLevel, setVoiceMicLevel] = useState(0);
  const [voiceSpeakerMuted, setVoiceSpeakerMuted] = useState(false);
  const [mutedVoiceMemberIds, setMutedVoiceMemberIds] = useState<string[]>([]);
  const voiceSpeakerMutedRef = useRef(voiceSpeakerMuted);
  voiceSpeakerMutedRef.current = voiceSpeakerMuted;
  const mutedVoiceMemberSetRef = useRef<Set<string>>(new Set());
  mutedVoiceMemberSetRef.current = new Set(mutedVoiceMemberIds);
  const voiceMediaStreamRef = useRef<MediaStream | null>(null);
  const voiceMediaSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const voiceSilentGainRef = useRef<GainNode | null>(null);
  const voiceCaptureCtxRef = useRef<AudioContext | null>(null);
  const voiceProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const voicePlaybackCtxRef = useRef<AudioContext | null>(null);
  const voiceNextPlayTimeRef = useRef<number>(0);
  const voiceLastSpeakSentRef = useRef<boolean>(false);
  const voiceLastLevelAtRef = useRef<number>(0);
  const httpVoiceMemberIdRef = useRef<string | null>(null);
  const httpVoiceJoinPromiseRef = useRef<Promise<string | null> | null>(null);
  const httpVoiceSeqRef = useRef<number>(0);
  const httpVoiceLastAudioAtRef = useRef<number>(0);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const knownNoticeIds = useRef<Set<string>>(new Set());
  const seededRef = useRef(false);

  const notifyToast = useCallback((text: string, tone: 'gold' | 'green' | 'red' = 'gold') => {
    const id = makeSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const isRootAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return firebaseUser.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL;
  }, [firebaseUser]);

  const isAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    return isRootAdmin || isAdminDoc || profile?.role === 'admin';
  }, [firebaseUser, isRootAdmin, isAdminDoc, profile]);

  const activeBalance = profile ? profile.balance : 0;
  const isGuestMode = !firebaseUser;

  // Capture referral code from URL (?ref=...)
  const pendingRefCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('ref') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      let requiresEmailVerify = false;
      if (user && !user.emailVerified && user.providerData?.some((p) => p.providerId === 'password')) {
        try {
          const pendingEmail = (window.sessionStorage.getItem('worldwin_require_email_verify') || '').trim().toLowerCase();
          if (pendingEmail && pendingEmail === (user.email || '').trim().toLowerCase()) {
            requiresEmailVerify = true;
          }
        } catch {
          // Ignore storage error
        }
      } else if (user?.emailVerified) {
        try {
          window.sessionStorage.removeItem('worldwin_require_email_verify');
        } catch {
          // Ignore storage error
        }
      }

      setAwaitingEmailVerification(requiresEmailVerify);
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setAwaitingEmailVerification(false);
        setProfile(null);
        setIsAdminDoc(false);
        setMyTransactions([]);
        setMyTickets([]);
        setMyReferrals([]);
        setMyRounds([]);
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap User Document on first sign-in & check Admin status
  useEffect(() => {
    if (!authReady || !firebaseUser || awaitingEmailVerification) return;
    let cancelled = false;

    async function ensureUserBootstrap() {
      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const userRef = doc(db, 'users', uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const numericId = String(100000 + (Math.abs(uid.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 0)) % 899999));
          const phoneDigits = (firebaseUser.phoneNumber || '').slice(-4);
          const fallbackName = phoneDigits ? `Player${phoneDigits}` : 'WorldWinPlayer';
          let pendingDisplayName = '';
          if (typeof window !== 'undefined') {
            try {
              pendingDisplayName = (window.sessionStorage.getItem('worldwin_pending_display_name') || '').trim();
              if (pendingDisplayName) {
                window.sessionStorage.removeItem('worldwin_pending_display_name');
              }
            } catch {
              // Ignore storage restrictions
            }
          }
          const displayName = (
            pendingDisplayName ||
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            fallbackName
          ).slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
          const referralCode = `TAJ${numericId}`;

          const batch = writeBatch(db);
          batch.set(userRef, {
            uid,
            numericId,
            displayName,
            email: (firebaseUser.email || '').slice(0, 120),
            ...(firebaseUser.phoneNumber ? { phoneNumber: firebaseUser.phoneNumber.slice(0, 24) } : {}),
            avatarUrl: sanitizeAvatarUrl(firebaseUser.photoURL),
            role: 'player',
            vipLevel: 1,
            balance: 0,
            bonusBalance: 0,
            vaultBalance: 0,
            todayBonus: 0,
            tomorrowBonus: 0,
            totalWagered: 0,
            totalWon: 0,
            biggestWin: 0,
            referralCode,
            referralCount: 0,
            referralEarnings: 0,
            language: 'en',
            isBanned: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'leaderboard', uid), {
            uid,
            numericId,
            displayName,
            avatarUrl: sanitizeAvatarUrl(firebaseUser.photoURL),
            vipLevel: 1,
            balance: 0,
            totalWon: 0,
            biggestWin: 0,
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'referral_codes', referralCode), {
            code: referralCode,
            ownerUid: uid,
            ownerName: displayName,
            createdAt: serverTimestamp(),
          });

          await batch.commit();
          notifyToast('Game ID created! Deposit from your Wallet in Shop to add Coins & play.', 'green');
        }

        // Check admins/{uid}
        const adminSnap = await getDoc(doc(db, 'admins', uid));
        if (!cancelled) {
          setIsAdminDoc(adminSnap.exists());
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`, true);
      }
    }

    ensureUserBootstrap();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, awaitingEmailVerification]);

  // Seed default gateways, settings, and welcome notice when Admin logs in and collections are empty
  useEffect(() => {
    if (!authReady || !firebaseUser || awaitingEmailVerification || !isAdmin || seededRef.current) return;
    seededRef.current = true;

    async function seedDefaultsIfEmpty() {
      try {
        const settingsRef = doc(db, 'settings', 'global');
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists()) {
          await setDoc(settingsRef, {
            ...DEFAULT_SETTINGS,
            updatedAt: serverTimestamp(),
          });
        }

        const gwSnap = await getDocs(collection(db, 'gateways'));
        if (gwSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_GATEWAYS.forEach((gw) => {
            batch.set(doc(db, 'gateways', gw.gatewayId), {
              ...gw,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        } else {
          const existingMap = new Map(gwSnap.docs.map((d) => [d.id, d.data() as PaymentGateway]));
          const batch = writeBatch(db);
          let hasAdditions = false;
          ['universal_qr', 'easypaisa_qr', 'jazzcash_qr'].forEach((qrId) => {
            if (!existingMap.has(qrId)) {
              const template = DEFAULT_GATEWAYS.find((g) => g.gatewayId === qrId);
              if (template) {
                const parentGw =
                  qrId === 'easypaisa_qr'
                    ? existingMap.get('easypaisa')
                    : qrId === 'jazzcash_qr'
                      ? existingMap.get('jazzcash')
                      : undefined;
                const mergedTitle = parentGw?.accountTitle || template.accountTitle;
                const mergedNumber = parentGw?.accountNumber || template.accountNumber;
                const prefix = qrId === 'easypaisa_qr' ? 'EASYPAISA-QR' : qrId === 'jazzcash_qr' ? 'JAZZCASH-QR' : 'WORLDWIN-UNIVERSAL-QR';
                batch.set(doc(db, 'gateways', qrId), {
                  ...template,
                  accountTitle: mergedTitle,
                  accountNumber: mergedNumber,
                  qrCodeData: `${prefix}|${mergedTitle}|${mergedNumber}`,
                  updatedAt: serverTimestamp(),
                });
                hasAdditions = true;
              }
            }
          });
          if (hasAdditions) {
            await batch.commit();
          }
        }

        const noticeSnap = await getDocs(collection(db, 'notices'));
        if (noticeSnap.empty) {
          const nId = 'welcome_royal';
          await setDoc(doc(db, 'notices', nId), {
            noticeId: nId,
            title: 'Real-Money Coin Wallet Live',
            body: 'Send payment from your wallet to our listed receiving accounts or QR to receive Coins 1:1 and play real-money tables.',
            category: 'promo',
            active: true,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/global', true);
      }
    }

    seedDefaultsIfEmpty();
  }, [authReady, firebaseUser, awaitingEmailVerification, isAdmin]);

  // Attach real-time Firestore listeners ONLY when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser || awaitingEmailVerification) return;
    const uid = firebaseUser.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.language) setLanguageState(data.language);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`, true)
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as CasinoSettings);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/global', true)
    );

    const unsubGateways = onSnapshot(
      collection(db, 'gateways'),
      (snap) => {
        if (!snap.empty) {
          setGateways(snap.docs.map((d) => d.data() as PaymentGateway));
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'gateways', true)
    );

    const unsubNotices = onSnapshot(
      collection(db, 'notices'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as NoticeMessage)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        // Trigger browser push notification for newly broadcast notices
        if (knownNoticeIds.current.size > 0) {
          list.forEach((n) => {
            if (!knownNoticeIds.current.has(n.noticeId) && n.active) {
              notifyToast(`${n.title}: ${n.body}`, 'gold');
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                  new Notification(n.title, { body: n.body, icon: '/pwa-192x192.png' });
                } catch {
                  // Ignore if blocked by browser context
                }
              }
            }
          });
        }
        list.forEach((n) => knownNoticeIds.current.add(n.noticeId));
        setNotices(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notices', true)
    );

    const unsubLeaderboard = onSnapshot(
      query(collection(db, 'leaderboard'), orderBy('totalWon', 'desc'), limit(25)),
      (snap) => {
        setLeaderboard(snap.docs.map((d) => d.data() as LeaderboardEntry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leaderboard', true)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('uid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as WalletTransaction)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setMyTransactions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions', true)
    );

    const unsubTickets = onSnapshot(
      query(collection(db, 'tickets'), where('uid', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SupportTicket)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setMyTickets(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tickets', true)
    );

    const unsubReferrals = onSnapshot(
      query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ReferralRecord)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setMyReferrals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'referrals', true)
    );

    const unsubRounds = onSnapshot(
      query(collection(db, 'game_rounds'), where('uid', '==', uid), limit(40)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as GameRound)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setMyRounds(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'game_rounds', true)
    );

    return () => {
      unsubProfile();
      unsubSettings();
      unsubGateways();
      unsubNotices();
      unsubLeaderboard();
      unsubTx();
      unsubTickets();
      unsubReferrals();
      unsubRounds();
    };
  }, [authReady, firebaseUser, awaitingEmailVerification, notifyToast]);

  // Apply URL referral code automatically once profile loads if not yet referred
  useEffect(() => {
    if (!profile || !pendingRefCode || profile.referredBy || pendingRefCode === profile.referralCode) return;
    (async () => {
      try {
        const codeSnap = await getDoc(doc(db, 'referral_codes', pendingRefCode));
        if (!codeSnap.exists()) return;
        const { ownerUid } = codeSnap.data() as { ownerUid: string };
        if (ownerUid === profile.uid) return;
        const refDoc = doc(db, 'referrals', profile.uid);
        const existingRef = await getDoc(refDoc);
        if (existingRef.exists()) return;

        const batch = writeBatch(db);
        batch.set(refDoc, {
          referralId: profile.uid,
          referrerUid: ownerUid,
          referrerCode: pendingRefCode,
          referredUid: profile.uid,
          referredName: profile.displayName,
          bonusAmount: 0,
          claimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', profile.uid), {
          referredBy: pendingRefCode,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notifyToast('Invite code linked to your profile.', 'green');
      } catch {
        // Silent if invalid or already applied
      }
    })();
  }, [profile, pendingRefCode, notifyToast]);

  const setLanguage = useCallback(
    async (lang: LanguageCode) => {
      setLanguageState(lang);
      if (firebaseUser && profile) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            language: lang,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`, true);
        }
      }
    },
    [firebaseUser, profile]
  );

  useEffect(() => {
    casinoSound.enabled = soundEnabled;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('taj_sound_enabled', soundEnabled ? '1' : '0');
    }
  }, [soundEnabled]);

  useEffect(() => {
    casinoSound.vibrateEnabled = vibrationEnabled;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('worldwin_vibration_enabled', vibrationEnabled ? '1' : '0');
    }
  }, [vibrationEnabled]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      casinoSound.enabled = next;
      return next;
    });
  }, []);

  const toggleVibration = useCallback(() => {
    setVibrationEnabled((prev) => {
      const next = !prev;
      casinoSound.vibrateEnabled = next;
      if (next) casinoSound.vibrate(15);
      return next;
    });
  }, []);

  // Sync Turkish Anatolia Background Music volume & mute preference + auto-unlock on first gesture
  useEffect(() => {
    casinoSound.bgMusicVolume = bgMusicVolume;
    casinoSound.setBgMusicMuted(bgMusicMuted);
    if (typeof window === 'undefined') return;
    window.localStorage.setItem('taj_sad_bgm_muted', bgMusicMuted ? '1' : '0');
    window.localStorage.setItem('taj_bgm_volume', String(bgMusicVolume));
    if (bgMusicMuted || bgMusicVolume <= 0) return;

    const unlock = () => {
      casinoSound.startBgMusic();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
    window.addEventListener('click', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('click', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [bgMusicMuted, bgMusicVolume]);

  const toggleBgMusic = useCallback(() => {
    setBgMusicMuted((prev) => {
      const next = !prev;
      if (!next && bgMusicVolume <= 0) {
        setBgMusicVolumeState(100);
        casinoSound.setBgMusicVolume(100);
      } else {
        casinoSound.setBgMusicMuted(next);
      }
      return next;
    });
  }, [bgMusicVolume]);

  const setBgMusicVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    setBgMusicVolumeState(clamped);
    setBgMusicMuted(clamped === 0);
    casinoSound.setBgMusicVolume(clamped);
  }, []);

  const globalMuted = !soundEnabled && (bgMusicMuted || bgMusicVolume === 0);

  const toggleGlobalAudio = useCallback(() => {
    const anyAudioActive = soundEnabled || (!bgMusicMuted && bgMusicVolume > 0);
    if (anyAudioActive) {
      setSoundEnabled(false);
      casinoSound.enabled = false;
      setBgMusicMuted(true);
      casinoSound.setBgMusicMuted(true);
    } else {
      setSoundEnabled(true);
      casinoSound.enabled = true;
      setBgMusicMuted(false);
      if (bgMusicVolume <= 0) {
        setBgMusicVolumeState(100);
        casinoSound.setBgMusicVolume(100);
      } else {
        casinoSound.setBgMusicMuted(false);
      }
      casinoSound.startBgMusic();
    }
  }, [soundEnabled, bgMusicMuted, bgMusicVolume]);

  useEffect(() => {
    if (profile?.displayName) {
      displayNameRef.current = profile.displayName;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'voice_join', displayName: profile.displayName }));
      }
    }
  }, [profile?.displayName]);

  // Compute cumulative withdrawals used today against MAX_DAILY_WITHDRAWAL (100,000)
  const withdrawnToday = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    return myTransactions
      .filter((tx) => {
        if (tx.type !== 'withdrawal' || tx.status === 'rejected') return false;
        const ms = toMillis(tx.createdAt);
        if (!ms) return true; // Newly created optimistic/pending serverTimestamp
        return new Date(ms).toISOString().slice(0, 10) === todayPrefix;
      })
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [myTransactions]);

  const remainingDailyWithdrawal = Math.max(0, Number((MAX_DAILY_WITHDRAWAL - withdrawnToday).toFixed(2)));

  const requestPushPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      notifyToast('Push notifications are not supported on this browser.', 'red');
      return false;
    }
    const perm = await Notification.requestPermission();
    const granted = perm === 'granted';
    setPushEnabled(granted);
    notifyToast(granted ? 'Push alerts enabled!' : 'Push alert permission denied.', granted ? 'green' : 'red');
    return granted;
  }, [notifyToast]);

  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithGoogle();
      notifyToast('Signed in to WORLDWIN!', 'green');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'worldwin447.com';
        notifyToast(
          `Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains.`,
          'red'
        );
      } else {
        notifyToast(err instanceof Error ? err.message : 'Google Sign-In failed.', 'red');
      }
    }
  }, [notifyToast]);

  const refreshEmailVerification = useCallback(
    async (silent = false) => {
      const current = auth.currentUser;
      if (!current) return false;
      try {
        await current.reload();
        if (current.emailVerified) {
          await current.getIdToken(true);
          try {
            window.sessionStorage.removeItem('worldwin_require_email_verify');
          } catch {
            // Ignore storage error
          }
          setAwaitingEmailVerification(false);
          setFirebaseUser(auth.currentUser);
          if (!silent) {
            notifyToast('Email verified! Creating your Game ID & Coin Wallet...', 'green');
          }
          return true;
        }
        if (!silent) {
          notifyToast('Email not verified yet. Open your inbox & click the verification link first.', 'red');
        }
        return false;
      } catch {
        if (!silent) {
          notifyToast('Could not check verification status. Please try again.', 'red');
        }
        return false;
      }
    },
    [notifyToast]
  );

  const logout = useCallback(async () => {
    try {
      window.sessionStorage.removeItem('worldwin_require_email_verify');
    } catch {
      // Ignore storage error
    }
    setAwaitingEmailVerification(false);
    await signOutUser();
    notifyToast('Signed out.', 'gold');
  }, [notifyToast]);

  const playRoundMutation = useCallback(
    async ({
      gameId,
      betAmount,
      payoutAmount,
      outcome,
      summary,
    }: {
      gameId: GameId;
      betAmount: number;
      payoutAmount: number;
      outcome: 'win' | 'loss' | 'tie';
      summary: string;
    }) => {
      if (betAmount <= 0) return false;

      if (!firebaseUser || !profile) {
        notifyToast('Please sign in and deposit from your Wallet to play.', 'red');
        return false;
      }

      if (profile.isBanned) {
        notifyToast('Your account is suspended. Contact Support.', 'red');
        return false;
      }
      if (profile.balance < betAmount) {
        notifyToast('Insufficient Coin balance. Deposit from your Wallet in Shop to play.', 'red');
        return false;
      }

      const nextBalance = Math.max(0, Number((profile.balance - betAmount + payoutAmount).toFixed(2)));
      const nextWagered = Number((profile.totalWagered + betAmount).toFixed(2));
      const nextTotalWon = Number((profile.totalWon + payoutAmount).toFixed(2));
      const nextBiggest = Math.max(profile.biggestWin, payoutAmount);
      const nextVip = Math.min(10, Math.max(profile.vipLevel, 1 + Math.floor(nextWagered / 10000)));
      const roundId = makeSafeId('rnd');
      const netProfit = Number((payoutAmount - betAmount).toFixed(2));

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', profile.uid), {
          balance: nextBalance,
          totalWagered: nextWagered,
          totalWon: nextTotalWon,
          biggestWin: nextBiggest,
          vipLevel: nextVip,
          updatedAt: serverTimestamp(),
        });

        batch.set(
          doc(db, 'leaderboard', profile.uid),
          {
            uid: profile.uid,
            numericId: profile.numericId,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl || '',
            vipLevel: nextVip,
            balance: nextBalance,
            totalWon: nextTotalWon,
            biggestWin: nextBiggest,
            ...(payoutAmount > betAmount ? { lastWinGame: gameId, lastWinAmount: payoutAmount } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        batch.set(doc(db, 'game_rounds', roundId), {
          roundId,
          uid: profile.uid,
          displayName: profile.displayName,
          gameId,
          betAmount,
          payoutAmount,
          netProfit,
          outcome,
          summary: summary.slice(0, 200),
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `game_rounds/${roundId}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const setSecurityPin = useCallback(
    async (pin: string) => {
      if (!firebaseUser || !profile) return false;
      if (!/^\d{4,6}$/.test(pin)) {
        notifyToast('PIN must be 4 to 6 digits.', 'red');
        return false;
      }
      const pinHash = await sha256Hex(`${profile.uid}:${pin}`);
      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          pinHash,
          updatedAt: serverTimestamp(),
        });
        notifyToast('Security PIN updated!', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const transferVault = useCallback(
    async (direction: 'in' | 'out', amount: number, pin?: string) => {
      if (!firebaseUser || !profile) {
        notifyToast('Sign in with Google to use the Secure Vault.', 'red');
        return false;
      }
      if (amount <= 0) return false;
      if (direction === 'out' && profile.pinHash) {
        const check = await sha256Hex(`${profile.uid}:${pin || ''}`);
        if (check !== profile.pinHash) {
          notifyToast('Incorrect Security PIN.', 'red');
          return false;
        }
      }
      if (direction === 'in' && profile.balance < amount) {
        notifyToast('Insufficient wallet balance.', 'red');
        return false;
      }
      if (direction === 'out' && profile.vaultBalance < amount) {
        notifyToast('Insufficient vault balance.', 'red');
        return false;
      }

      const nextBal = direction === 'in' ? profile.balance - amount : profile.balance + amount;
      const nextVault = direction === 'in' ? profile.vaultBalance + amount : profile.vaultBalance - amount;
      const txId = makeSafeId('vault');

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', profile.uid), {
          balance: Number(nextBal.toFixed(2)),
          vaultBalance: Number(nextVault.toFixed(2)),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'transactions', txId), {
          txId,
          uid: profile.uid,
          displayName: profile.displayName,
          type: direction === 'in' ? 'vault_in' : 'vault_out',
          amount,
          status: 'completed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        casinoSound.playChip();
        notifyToast(direction === 'in' ? `Secured ${amount} in Vault.` : `Moved ${amount} to Wallet.`, 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `transactions/${txId}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const requestDeposit = useCallback(
    async (gateway: PaymentGateway, amount: number, referenceCode: string) => {
      if (!firebaseUser || !profile) {
        notifyToast('Please sign in with Google to submit a deposit.', 'red');
        return false;
      }
      if (amount < gateway.minAmount || amount > gateway.maxAmount) {
        notifyToast(`Amount must be between ${gateway.minAmount} and ${gateway.maxAmount}.`, 'red');
        return false;
      }
      const cleanRef = referenceCode.trim().slice(0, FIELD_LIMITS.REFERENCE_MAX);
      if (cleanRef.length < 3) {
        notifyToast('Enter a valid Transaction / UTR reference code.', 'red');
        return false;
      }
      const txId = makeSafeId('dep');
      try {
        await setDoc(doc(db, 'transactions', txId), {
          txId,
          uid: profile.uid,
          displayName: profile.displayName,
          type: 'deposit',
          amount,
          status: 'pending',
          gatewayId: gateway.gatewayId,
          gatewayName: gateway.name,
          accountDetails: gateway.accountNumber.slice(0, FIELD_LIMITS.ACCOUNT_DETAILS_MAX),
          referenceCode: cleanRef,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        casinoSound.playWin();
        notifyToast('Deposit submitted! Pending Admin verification.', 'gold');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `transactions/${txId}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const requestWithdrawal = useCallback(
    async (gateway: PaymentGateway, amount: number, accountDetails: string, pin?: string) => {
      if (!firebaseUser || !profile) {
        notifyToast('Please sign in to request a withdrawal.', 'red');
        return false;
      }
      if (profile.pinHash) {
        const check = await sha256Hex(`${profile.uid}:${pin || ''}`);
        if (check !== profile.pinHash) {
          notifyToast('Invalid Security PIN.', 'red');
          return false;
        }
      }
      const minW = Math.max(settings.minWithdrawal, gateway.minAmount);
      const maxAllowedSingle = Math.min(gateway.maxAmount, MAX_DAILY_WITHDRAWAL);
      if (amount < minW || amount > maxAllowedSingle) {
        notifyToast(`Withdrawal must be between ${minW} and ${maxAllowedSingle}.`, 'red');
        return false;
      }
      if (withdrawnToday + amount > MAX_DAILY_WITHDRAWAL) {
        notifyToast(
          `Daily withdrawal limit is ${MAX_DAILY_WITHDRAWAL.toLocaleString()} coins. Remaining today: ${remainingDailyWithdrawal.toLocaleString()}.`,
          'red'
        );
        return false;
      }
      if (profile.balance < amount) {
        notifyToast('Insufficient playable balance.', 'red');
        return false;
      }
      const cleanAccount = accountDetails.trim().slice(0, FIELD_LIMITS.ACCOUNT_DETAILS_MAX);
      if (cleanAccount.length < 5) {
        notifyToast('Enter valid payout account details.', 'red');
        return false;
      }

      const txId = makeSafeId('wdr');
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', profile.uid), {
          balance: Number((profile.balance - amount).toFixed(2)),
          savedPaymentAccount: cleanAccount,
          savedPaymentMethod: gateway.name.slice(0, 40),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'transactions', txId), {
          txId,
          uid: profile.uid,
          displayName: profile.displayName,
          type: 'withdrawal',
          amount,
          status: 'pending',
          gatewayId: gateway.gatewayId,
          gatewayName: gateway.name,
          accountDetails: cleanAccount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        casinoSound.playChip();
        notifyToast('Withdrawal request submitted! Amount held until Admin payout.', 'gold');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `transactions/${txId}`);
        return false;
      }
    },
    [firebaseUser, profile, settings.minWithdrawal, withdrawnToday, remainingDailyWithdrawal, notifyToast]
  );

  const applyReferralCode = useCallback(
    async (rawCode: string) => {
      if (!firebaseUser || !profile) return false;
      const code = rawCode.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
      if (!code || code === profile.referralCode) {
        notifyToast('Invalid referral code.', 'red');
        return false;
      }
      if (profile.referredBy) {
        notifyToast('You have already used a referral code.', 'red');
        return false;
      }
      try {
        const codeSnap = await getDoc(doc(db, 'referral_codes', code));
        if (!codeSnap.exists()) {
          notifyToast('Referral code not found.', 'red');
          return false;
        }
        const { ownerUid } = codeSnap.data() as { ownerUid: string };
        if (ownerUid === profile.uid) {
          notifyToast('Cannot use your own referral code.', 'red');
          return false;
        }

        const batch = writeBatch(db);
        batch.set(doc(db, 'referrals', profile.uid), {
          referralId: profile.uid,
          referrerUid: ownerUid,
          referrerCode: code,
          referredUid: profile.uid,
          referredName: profile.displayName,
          bonusAmount: 0,
          claimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', profile.uid), {
          referredBy: code,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        casinoSound.playWin();
        notifyToast('Referral code linked to your profile!', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `referrals/${profile.uid}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const claimReferralReward = useCallback(
    async (_referral: ReferralRecord) => {
      notifyToast('Free referral coins are disabled in Real-Money mode.', 'gold');
      return false;
    },
    [notifyToast]
  );

  const createSupportTicket = useCallback(
    async (subject: string, message: string, category: SupportTicket['category']) => {
      if (!firebaseUser || !profile) {
        notifyToast('Sign in with Google to submit a support ticket.', 'red');
        return false;
      }
      const cleanSubject = subject.trim().slice(0, FIELD_LIMITS.SUBJECT_MAX);
      const cleanMessage = message.trim().slice(0, FIELD_LIMITS.MESSAGE_MAX);
      if (cleanSubject.length < 3 || cleanMessage.length < 5) {
        notifyToast('Please provide a subject and detailed message.', 'red');
        return false;
      }
      const ticketId = makeSafeId('tkt');
      try {
        await setDoc(doc(db, 'tickets', ticketId), {
          ticketId,
          uid: profile.uid,
          displayName: profile.displayName,
          subject: cleanSubject,
          message: cleanMessage,
          category,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notifyToast('Support ticket sent! Team will reply shortly.', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tickets/${ticketId}`);
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  const updateUserProfile = useCallback(
    async (displayNameInput: string, avatarUrlInput: string) => {
      if (!firebaseUser || !profile) {
        notifyToast('Sign in first to customize your profile.', 'red');
        return false;
      }
      const cleanName = displayNameInput.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
      if (!cleanName) {
        notifyToast('Please enter a valid profile name.', 'red');
        return false;
      }
      const safeAvatar = sanitizeAvatarUrl(avatarUrlInput);

      try {
        const uid = firebaseUser.uid;
        const userRef = doc(db, 'users', uid);
        const lbRef = doc(db, 'leaderboard', uid);
        const lbSnap = await getDoc(lbRef);

        const batch = writeBatch(db);
        batch.update(userRef, {
          displayName: cleanName,
          avatarUrl: safeAvatar,
          updatedAt: serverTimestamp(),
        });

        if (lbSnap.exists()) {
          batch.update(lbRef, {
            displayName: cleanName,
            avatarUrl: safeAvatar,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(lbRef, {
            uid,
            numericId: profile.numericId,
            displayName: cleanName,
            avatarUrl: safeAvatar,
            vipLevel: profile.vipLevel,
            balance: profile.balance,
            totalWon: profile.totalWon,
            biggestWin: profile.biggestWin,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();

        try {
          await updateProfile(firebaseUser, {
            displayName: cleanName,
            ...(safeAvatar.startsWith('https://') ? { photoURL: safeAvatar } : {}),
          });
        } catch {
          // Ignore Firebase Auth metadata limit if using compressed local photo
        }

        notifyToast('Profile name & picture updated!', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`, true);
        notifyToast('Could not update profile. Please try a smaller photo.', 'red');
        return false;
      }
    },
    [firebaseUser, profile, notifyToast]
  );

  // --- ADMIN OPERATIONS ---
  const refreshAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    try {
      const [uSnap, txSnap, tktSnap, rndSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'transactions'), limit(120))),
        getDocs(query(collection(db, 'tickets'), limit(80))),
        getDocs(query(collection(db, 'game_rounds'), limit(120))),
      ]);
      setAdminUsers(uSnap.docs.map((d) => d.data() as UserProfile));
      setAdminTransactions(
        txSnap.docs.map((d) => d.data() as WalletTransaction).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      );
      setAdminTickets(
        tktSnap.docs.map((d) => d.data() as SupportTicket).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      );
      setAdminRounds(
        rndSnap.docs.map((d) => d.data() as GameRound).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_dashboard', true);
    } finally {
      setAdminLoading(false);
    }
  }, [isAdmin]);

  const adminProcessTransaction = useCallback(
    async (tx: WalletTransaction, action: 'completed' | 'rejected', note?: string) => {
      if (!isAdmin) return false;
      try {
        await runTransaction(db, async (trx) => {
          const txRef = doc(db, 'transactions', tx.txId);
          const userRef = doc(db, 'users', tx.uid);
          const lbRef = doc(db, 'leaderboard', tx.uid);

          const txSnap = await trx.get(txRef);
          if (!txSnap.exists()) {
            throw new Error('Transaction record not found.');
          }
          const latestTx = txSnap.data() as WalletTransaction;
          if (latestTx.status !== 'pending') {
            throw new Error(`Transaction already ${latestTx.status}.`);
          }

          const userSnap = await trx.get(userRef);
          const lbSnap = await trx.get(lbRef);
          const targetUser = userSnap.exists() ? (userSnap.data() as UserProfile) : null;

          trx.update(txRef, {
            status: action,
            adminNote: (note || (action === 'completed' ? 'Approved by Admin (1:1 Coins)' : 'Rejected by Admin')).slice(0, 200),
            updatedAt: serverTimestamp(),
          });

          if (targetUser) {
            let nextBalance: number | null = null;
            if (latestTx.type === 'deposit' && action === 'completed') {
              // Exact 1:1 real-money deposit converted to playable Coins
              nextBalance = Number((targetUser.balance + latestTx.amount).toFixed(2));
            } else if (latestTx.type === 'withdrawal' && action === 'rejected') {
              // Refund held real-money Coins
              nextBalance = Number((targetUser.balance + latestTx.amount).toFixed(2));
            }

            if (nextBalance !== null) {
              trx.update(userRef, {
                balance: nextBalance,
                updatedAt: serverTimestamp(),
              });
              if (lbSnap.exists()) {
                trx.update(lbRef, {
                  balance: nextBalance,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        });

        notifyToast(`Transaction ${action}!`, action === 'completed' ? 'green' : 'gold');
        await refreshAdminData();
        return true;
      } catch (err) {
        if (err instanceof Error && err.message.includes('already')) {
          notifyToast(err.message, 'gold');
          await refreshAdminData();
          return false;
        }
        handleFirestoreError(err, OperationType.WRITE, `transactions/${tx.txId}`);
        return false;
      }
    },
    [isAdmin, notifyToast, refreshAdminData]
  );

  const adminUpdateUser = useCallback(
    async (
      targetUid: string,
      updates: Partial<Pick<UserProfile, 'balance' | 'vipLevel' | 'isBanned' | 'role'>>,
      grantAdminEmail?: string
    ) => {
      if (!isAdmin) return false;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', targetUid), {
          ...updates,
          updatedAt: serverTimestamp(),
        });
        if (typeof updates.balance === 'number') {
          const lbSnap = await getDoc(doc(db, 'leaderboard', targetUid));
          if (lbSnap.exists()) {
            batch.update(doc(db, 'leaderboard', targetUid), {
              balance: updates.balance,
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (updates.role === 'admin' && grantAdminEmail) {
          batch.set(doc(db, 'admins', targetUid), {
            uid: targetUid,
            email: grantAdminEmail,
            grantedBy: firebaseUser?.uid || 'admin',
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
        notifyToast('User account updated.', 'green');
        await refreshAdminData();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
        return false;
      }
    },
    [isAdmin, firebaseUser, notifyToast, refreshAdminData]
  );

  const adminSaveGateway = useCallback(
    async (gw: PaymentGateway) => {
      if (!isAdmin) return false;
      try {
        const cleanQrData = sanitizeQrCodeData(gw.qrCodeData);
        const cleanQrUrl = sanitizeQrImageUrl(gw.qrImageUrl);
        const payload: Record<string, unknown> = {
          gatewayId: gw.gatewayId,
          name: gw.name.trim().slice(0, 64),
          channel: gw.channel,
          accountTitle: gw.accountTitle.trim().slice(0, 80),
          accountNumber: gw.accountNumber.trim().slice(0, 120),
          instructions: (gw.instructions || '').trim().slice(0, 300),
          minAmount: Math.max(1, Number(gw.minAmount) || 1),
          maxAmount: Math.max(Math.max(1, Number(gw.minAmount) || 1), Number(gw.maxAmount) || 1),
          bonusPercent: Math.max(0, Math.min(200, Number(gw.bonusPercent) || 0)),
          supportsDeposit: Boolean(gw.supportsDeposit),
          supportsWithdrawal: Boolean(gw.supportsWithdrawal),
          enabled: Boolean(gw.enabled),
          updatedAt: serverTimestamp(),
        };
        if (cleanQrData) payload.qrCodeData = cleanQrData;
        if (cleanQrUrl) payload.qrImageUrl = cleanQrUrl;

        await setDoc(doc(db, 'gateways', gw.gatewayId), payload);
        notifyToast(`Gateway ${gw.name} saved!`, 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `gateways/${gw.gatewayId}`);
        return false;
      }
    },
    [isAdmin, notifyToast]
  );

  const adminBroadcastNotice = useCallback(
    async (title: string, body: string, category: NoticeMessage['category']) => {
      if (!isAdmin) return false;
      const noticeId = makeSafeId('ntc');
      try {
        await setDoc(doc(db, 'notices', noticeId), {
          noticeId,
          title: title.trim().slice(0, FIELD_LIMITS.NOTICE_TITLE_MAX),
          body: body.trim().slice(0, FIELD_LIMITS.NOTICE_BODY_MAX),
          category,
          active: true,
          createdAt: serverTimestamp(),
        });
        notifyToast('Broadcast notice sent to all players!', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `notices/${noticeId}`);
        return false;
      }
    },
    [isAdmin, notifyToast]
  );

  const adminReplyTicket = useCallback(
    async (ticketId: string, reply: string, resolve: boolean) => {
      if (!isAdmin) return false;
      try {
        await updateDoc(doc(db, 'tickets', ticketId), {
          adminReply: reply.trim().slice(0, FIELD_LIMITS.MESSAGE_MAX),
          status: resolve ? 'resolved' : 'open',
          updatedAt: serverTimestamp(),
        });
        notifyToast('Ticket updated.', 'green');
        await refreshAdminData();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticketId}`);
        return false;
      }
    },
    [isAdmin, notifyToast, refreshAdminData]
  );

  const adminUpdateSettings = useCallback(
    async (next: Partial<CasinoSettings>) => {
      if (!isAdmin) return false;
      try {
        await setDoc(
          doc(db, 'settings', 'global'),
          {
            ...settings,
            ...next,
            settingId: 'global',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        notifyToast('Casino settings updated!', 'green');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/global');
        return false;
      }
    },
    [isAdmin, settings, notifyToast]
  );

  // Connect to live authoritative WebSocket server + deterministic wall-clock fallback when WS is unavailable
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let closed = false;
    let reconnectTimer: number | null = null;
    let retryDelayMs = 1500;

    // 100ms fast local wall-clock auto-play loop whenever WebSocket stream is offline
    const fallbackTickTimer = window.setInterval(() => {
      if (closed) return;
      if (Date.now() - lastWsStateAtRef.current > 1500) {
        setLiveState(computeDeterministicLiveSnapshot(Date.now()));
      }
    }, 100);

    const hasExplicitRemoteLiveServer = Boolean(
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WS_URL?.trim()) ||
        (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL?.trim())
    );
    const onStaticPublicHostWithoutDedicatedWs = isOfficialPublicHost() && !hasExplicitRemoteLiveServer;

    const sendWsAuth = async (ws: WebSocket) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          ws.send(JSON.stringify({ type: 'auth', token }));
        } catch {
          // Ignore token read failures
        }
      } else {
        ws.send(JSON.stringify({ type: 'signout' }));
      }
    };

    const connect = () => {
      if (closed || onStaticPublicHostWithoutDedicatedWs) return;
      const wsUrl = getLiveWsUrl();
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        retryDelayMs = 1500;
        sendWsAuth(ws);
        ws.send(
          JSON.stringify({
            type: 'voice_join',
            displayName: displayNameRef.current,
          })
        );
        if (desiredTdTableRef.current) {
          ws.send(
            JSON.stringify({
              type: 'td_join',
              tableId: desiredTdTableRef.current,
              displayName: displayNameRef.current,
            })
          );
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as LiveServerMessage;
          if (msg.type === 'state') {
            lastWsStateAtRef.current = Date.now();
            setLiveState(msg.publicState);
            setAdminPreview(msg.adminPreview ?? null);
          } else if (msg.type === 'td_join_result') {
            if (msg.ok) {
              setTdJoinedTableId(msg.tableId);
              setTdRoomMemberId(msg.memberId || null);
              setTdRoomError(null);
            } else {
              setTdRoomError(msg.error || 'Could not join table.');
              notifyToast(msg.error || 'Table is currently full.', 'red');
            }
          } else if (msg.type === 'voice_join_result') {
            if (msg.ok && msg.roomId === 'global') {
              setGlobalVoiceMemberId(msg.memberId || null);
            }
          } else if (msg.type === 'voice_audio') {
            voiceAudioListenersRef.current.forEach((cb) => cb(msg));
            playGlobalVoicePacketRef.current(msg);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (!closed && !onStaticPublicHostWithoutDedicatedWs) {
          reconnectTimer = window.setTimeout(connect, retryDelayMs);
          retryDelayMs = Math.min(30000, Math.round(retryDelayMs * 1.8));
        }
      };
    };

    if (!onStaticPublicHostWithoutDedicatedWs) {
      connect();
      fetch(getApiUrl('/api/live/state'))
        .then((r) => {
          const ct = r.headers.get('content-type') || '';
          return r.ok && ct.includes('application/json') ? r.json() : null;
        })
        .then((data) => {
          if (data?.publicState) {
            lastWsStateAtRef.current = Date.now();
            setLiveState(data.publicState);
          }
        })
        .catch(() => {});
    }

    return () => {
      closed = true;
      window.clearInterval(fallbackTickTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [notifyToast]);

  // Re-authenticate WS whenever firebaseUser changes so Admin receives early previews
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (firebaseUser) {
      firebaseUser
        .getIdToken()
        .then((token) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'auth', token }));
          }
        })
        .catch(() => {});
    } else {
      ws.send(JSON.stringify({ type: 'signout' }));
      setAdminPreview(null);
      setTdJoinedTableId(null);
      setTdRoomMemberId(null);
    }
  }, [firebaseUser]);

  const joinTigerDragonTable = useCallback((tableId: TigerDragonTableId) => {
    desiredTdTableRef.current = tableId;
    setTdRoomError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'td_join',
          tableId,
          displayName: displayNameRef.current,
        })
      );
    }
  }, []);

  const leaveTigerDragonTable = useCallback(() => {
    desiredTdTableRef.current = null;
    setTdJoinedTableId(null);
    setTdRoomMemberId(null);
    setTdRoomError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'td_leave' }));
    }
  }, []);

  const playGlobalVoicePacket = useCallback((msg: VoiceAudioIncomingMessage) => {
    if (
      msg.tableId !== 'global' ||
      voiceSpeakerMutedRef.current ||
      mutedVoiceMemberSetRef.current.has(msg.fromMemberId)
    ) {
      return;
    }
    try {
      if (!voicePlaybackCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          voicePlaybackCtxRef.current = new AudioCtx();
        }
      }
      const ctx = voicePlaybackCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const floatData = int16Base64ToFloat32(msg.pcm16B64);
      if (floatData.length === 0) return;

      const audioBuf = ctx.createBuffer(1, floatData.length, msg.sampleRate || 16000);
      audioBuf.getChannelData(0).set(floatData);
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);
      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, voiceNextPlayTimeRef.current);
      src.start(startAt);
      voiceNextPlayTimeRef.current = startAt + audioBuf.duration;
    } catch {
      // Ignore audio decode errors
    }
  }, []);

  const playGlobalVoicePacketRef = useRef(playGlobalVoicePacket);
  playGlobalVoicePacketRef.current = playGlobalVoicePacket;

  const ensureHttpVoiceJoined = useCallback(async (): Promise<string | null> => {
    if (httpVoiceMemberIdRef.current) return httpVoiceMemberIdRef.current;
    if (httpVoiceJoinPromiseRef.current) return httpVoiceJoinPromiseRef.current;

    httpVoiceJoinPromiseRef.current = (async () => {
      const res = await fetchVoiceApi<{
        ok?: boolean;
        memberId?: string;
        members?: RoomVoiceMember[];
        latestSeq?: number;
      }>('/api/voice/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: httpVoiceMemberIdRef.current,
          displayName: displayNameRef.current,
        }),
      });
      if (res?.ok && res.memberId) {
        httpVoiceMemberIdRef.current = res.memberId;
        setGlobalVoiceMemberId((prev) => prev || res.memberId || null);
        if (Array.isArray(res.members)) setHttpVoiceMembers(res.members);
        if (typeof res.latestSeq === 'number') httpVoiceSeqRef.current = res.latestSeq;
        return res.memberId;
      }
      return null;
    })().finally(() => {
      httpVoiceJoinPromiseRef.current = null;
    });

    return httpVoiceJoinPromiseRef.current;
  }, []);

  const sendVoiceState = useCallback(
    (micOn: boolean, isSpeaking = false, roomId?: VoiceRoomId) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify(
            roomId
              ? { type: 'voice_state', roomId, micOn, isSpeaking }
              : { type: 'voice_state', micOn, isSpeaking }
          )
        );
        return;
      }
      if (roomId === 'global' || !roomId) {
        const sendHttpState = (memberId: string) => {
          void fetchVoiceApi<{ ok?: boolean; members?: RoomVoiceMember[] }>('/api/voice/state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              memberId,
              displayName: displayNameRef.current,
              micOn,
              isSpeaking,
            }),
          }).then((res) => {
            if (res?.ok && Array.isArray(res.members)) {
              setHttpVoiceMembers(res.members);
            }
          });
        };
        if (httpVoiceMemberIdRef.current) {
          sendHttpState(httpVoiceMemberIdRef.current);
        } else {
          void ensureHttpVoiceJoined().then((id) => {
            if (id) sendHttpState(id);
          });
        }
      }
    },
    [ensureHttpVoiceJoined]
  );

  const sendVoiceAudio = useCallback(
    (sampleRate: number, pcm16B64: string, roomId?: VoiceRoomId) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify(
            roomId
              ? { type: 'voice_audio', roomId, sampleRate, pcm16B64 }
              : { type: 'voice_audio', sampleRate, pcm16B64 }
          )
        );
        return;
      }
      if ((roomId === 'global' || !roomId) && httpVoiceMemberIdRef.current) {
        const now = Date.now();
        if (now - httpVoiceLastAudioAtRef.current < 110) return;
        httpVoiceLastAudioAtRef.current = now;
        void fetchVoiceApi('/api/voice/audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId: httpVoiceMemberIdRef.current,
            displayName: displayNameRef.current,
            sampleRate,
            pcm16B64,
          }),
        });
      }
    },
    []
  );

  const subscribeVoiceAudio = useCallback((handler: (packet: VoiceAudioIncomingMessage) => void) => {
    voiceAudioListenersRef.current.add(handler);
    return () => {
      voiceAudioListenersRef.current.delete(handler);
    };
  }, []);

  const stopVoiceMic = useCallback(() => {
    try {
      voiceProcessorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    voiceProcessorRef.current = null;
    try {
      voiceMediaSourceRef.current?.disconnect();
    } catch {
      // Ignore
    }
    voiceMediaSourceRef.current = null;
    try {
      voiceSilentGainRef.current?.disconnect();
    } catch {
      // Ignore
    }
    voiceSilentGainRef.current = null;
    try {
      voiceCaptureCtxRef.current?.close();
    } catch {
      // Ignore
    }
    voiceCaptureCtxRef.current = null;
    if (voiceMediaStreamRef.current) {
      voiceMediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      voiceMediaStreamRef.current = null;
    }
    setVoiceMicOn(false);
    setVoiceIsSpeaking(false);
    setVoiceMicLevel(0);
    voiceLastSpeakSentRef.current = false;
    sendVoiceState(false, false, 'global');
  }, [sendVoiceState]);

  useEffect(() => {
    if (!firebaseUser) {
      stopVoiceMic();
      if (httpVoiceMemberIdRef.current) {
        const id = httpVoiceMemberIdRef.current;
        httpVoiceMemberIdRef.current = null;
        void fetchVoiceApi('/api/voice/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: id }),
        });
      }
      setHttpVoiceMembers([]);
      setGlobalVoiceMemberId(null);
    }
  }, [firebaseUser, stopVoiceMic]);

  // HTTP Voice Poll fallback whenever WebSocket is offline/connecting
  useEffect(() => {
    if (typeof window === 'undefined' || !firebaseUser) return;
    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(runPoll, delayMs);
    };

    const runPoll = async () => {
      if (cancelled) return;
      const wsOpen = wsRef.current?.readyState === WebSocket.OPEN;
      if (wsOpen) {
        scheduleNext(1500);
        return;
      }
      if (!httpVoiceMemberIdRef.current) {
        await ensureHttpVoiceJoined();
      }
      const memberId = httpVoiceMemberIdRef.current;
      if (memberId) {
        const res = await fetchVoiceApi<{
          ok?: boolean;
          members?: RoomVoiceMember[];
          packets?: VoiceAudioIncomingMessage[];
          latestSeq?: number;
        }>(`/api/voice/poll?memberId=${encodeURIComponent(memberId)}&sinceSeq=${httpVoiceSeqRef.current}`);
        if (!cancelled && res?.ok) {
          if (Array.isArray(res.members)) setHttpVoiceMembers(res.members);
          if (typeof res.latestSeq === 'number') httpVoiceSeqRef.current = res.latestSeq;
          if (Array.isArray(res.packets)) {
            res.packets.forEach((pkt) => playGlobalVoicePacketRef.current(pkt));
          }
          const activeTalker = Boolean(voiceMicOn || res.members?.some((m) => m.micOn));
          scheduleNext(activeTalker ? 260 : 1200);
          return;
        }
      }
      scheduleNext(1500);
    };

    scheduleNext(400);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [firebaseUser, voiceMicOn, ensureHttpVoiceJoined]);

  useEffect(() => {
    return () => {
      stopVoiceMic();
      try {
        voicePlaybackCtxRef.current?.close();
      } catch {
        // Ignore
      }
      voicePlaybackCtxRef.current = null;
    };
  }, [stopVoiceMic]);

  const toggleVoiceMic = useCallback(async () => {
    if (voiceMicOn) {
      stopVoiceMic();
      notifyToast('Mic OFF (Muted).', 'gold');
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      notifyToast('Microphone requires a secure HTTPS link.', 'red');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notifyToast('Microphone is not supported on this browser.', 'red');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      voiceMediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        stopVoiceMic();
        notifyToast('Web Audio is not supported on this browser.', 'red');
        return;
      }

      // Unlock playback context inside user tap gesture on mobile Safari/Android
      if (!voicePlaybackCtxRef.current) {
        try {
          voicePlaybackCtxRef.current = new AudioCtx();
        } catch {
          // Ignore playback unlock failure
        }
      }
      if (voicePlaybackCtxRef.current?.state === 'suspended') {
        voicePlaybackCtxRef.current.resume().catch(() => {});
      }

      let ctx: AudioContext;
      try {
        ctx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      voiceCaptureCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      voiceMediaSourceRef.current = source;
      voiceProcessorRef.current = processor;
      voiceSilentGainRef.current = silentGain;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      setVoiceMicOn(true);

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'voice_join', displayName: displayNameRef.current }));
        sendVoiceState(true, false, 'global');
        notifyToast('Mic ON — members in the game can hear you!', 'green');
      } else {
        const joinedId = await ensureHttpVoiceJoined();
        sendVoiceState(true, false, 'global');
        notifyToast(
          joinedId
            ? 'Mic ON — members in the game can hear you!'
            : 'Mic ON — waiting for voice relay server...',
          joinedId ? 'green' : 'gold'
        );
      }

      processor.onaudioprocess = (ev) => {
        const rawInput = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < rawInput.length; i++) {
          sumSq += rawInput[i] * rawInput[i];
        }
        const rms = Math.sqrt(sumSq / rawInput.length);
        const speakingNow = rms > 0.012;
        const now = Date.now();
        if (now - voiceLastLevelAtRef.current > 120) {
          voiceLastLevelAtRef.current = now;
          setVoiceMicLevel(Math.min(100, Math.round(rms * 450)));
        }

        if (speakingNow !== voiceLastSpeakSentRef.current) {
          voiceLastSpeakSentRef.current = speakingNow;
          setVoiceIsSpeaking(speakingNow);
          sendVoiceState(true, speakingNow, 'global');
        }

        if (rms > 0.007) {
          const { data, sampleRate } = downsampleTo16k(rawInput, ctx.sampleRate || 16000);
          const b64 = floatToInt16Base64(data);
          sendVoiceAudio(sampleRate, b64, 'global');
        }
      };
    } catch (err) {
      stopVoiceMic();
      const errName = err instanceof Error ? err.name : '';
      const msg =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
          ? 'Microphone permission denied. Please allow Mic access in browser settings.'
          : err instanceof Error
            ? err.message
            : 'Could not start microphone. Please allow mic access.';
      notifyToast(msg, 'red');
    }
  }, [voiceMicOn, stopVoiceMic, sendVoiceState, sendVoiceAudio, ensureHttpVoiceJoined, notifyToast]);

  const toggleVoiceSpeakerMute = useCallback(() => {
    setVoiceSpeakerMuted((prev) => {
      const next = !prev;
      if (!next) {
        if (!voicePlaybackCtxRef.current) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            try {
              voicePlaybackCtxRef.current = new AudioCtx();
            } catch {
              // Ignore
            }
          }
        }
        if (voicePlaybackCtxRef.current?.state === 'suspended') {
          voicePlaybackCtxRef.current.resume().catch(() => {});
        }
      }
      notifyToast(
        next ? 'Speaker Muted — member voices silenced.' : 'Speaker ON — hearing live member voices.',
        next ? 'gold' : 'green'
      );
      return next;
    });
  }, [notifyToast]);

  const toggleMuteVoiceMember = useCallback((memberId: string) => {
    setMutedVoiceMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }, []);

  const globalVoiceMembers = useMemo(() => {
    const wsMembers = liveState?.globalVoiceMembers;
    if (wsMembers && wsMembers.length > 0) return wsMembers;
    return httpVoiceMembers;
  }, [liveState?.globalVoiceMembers, httpVoiceMembers]);

  const sendAdminLiveControl = useCallback(
    async (payload: {
      target: 'tiger_dragon' | 'aviator' | AutoTableId;
      tableId?: TigerDragonTableId;
      mode?: ControlMode;
      manualWinner?: TigerDragonWinner | null;
      manualCrashAt?: number | null;
      crashNow?: boolean;
      manualOverride?: string | null;
    }) => {
      if (!isAdmin || !auth.currentUser) return false;
      try {
        const token = await auth.currentUser.getIdToken();
        const requestInit: RequestInit = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        };
        let resp = await fetch(getApiUrl('/api/live/admin-control'), requestInit);
        if (resp.status === 404) {
          resp = await fetch(getFallbackBackendApiUrl('/api/live/admin-control'), requestInit);
        }
        if (!resp.ok) {
          notifyToast('Failed to update live game control.', 'red');
          return false;
        }
        const data = await resp.json();
        if (data?.publicState) setLiveState(data.publicState);
        if (data?.adminPreview) setAdminPreview(data.adminPreview);
        notifyToast('Live game control updated!', 'green');
        return true;
      } catch {
        notifyToast('Network error updating live game control.', 'red');
        return false;
      }
    },
    [isAdmin, notifyToast]
  );

  const value: CasinoContextValue = useMemo(
    () => ({
      authReady,
      firebaseUser,
      profile,
      isRootAdmin,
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
      pushEnabled,
      requestPushPermission,
      settings,
      gateways,
      notices,
      leaderboard,
      myTransactions,
      withdrawnToday,
      remainingDailyWithdrawal,
      myTickets,
      myReferrals,
      myRounds,
      toasts,
      notifyToast,
      awaitingEmailVerification,
      refreshEmailVerification,
      loginWithGoogle,
      logout,
      playRoundMutation,
      transferVault,
      setSecurityPin,
      requestDeposit,
      requestWithdrawal,
      applyReferralCode,
      claimReferralReward,
      createSupportTicket,
      updateUserProfile,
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
      liveState,
      adminPreview,
      tdJoinedTableId,
      tdRoomMemberId,
      tdRoomError,
      joinTigerDragonTable,
      leaveTigerDragonTable,
      sendVoiceState,
      sendVoiceAudio,
      subscribeVoiceAudio,
      globalVoiceMembers,
      globalVoiceMemberId,
      voiceMicOn,
      voiceIsSpeaking,
      voiceMicLevel,
      voiceSpeakerMuted,
      mutedVoiceMemberIds,
      toggleVoiceMic,
      stopVoiceMic,
      toggleVoiceSpeakerMute,
      toggleMuteVoiceMember,
      sendAdminLiveControl,
    }),
    [
      authReady,
      firebaseUser,
      profile,
      isRootAdmin,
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
      pushEnabled,
      requestPushPermission,
      settings,
      gateways,
      notices,
      leaderboard,
      myTransactions,
      withdrawnToday,
      remainingDailyWithdrawal,
      myTickets,
      myReferrals,
      myRounds,
      toasts,
      notifyToast,
      awaitingEmailVerification,
      refreshEmailVerification,
      loginWithGoogle,
      logout,
      playRoundMutation,
      transferVault,
      setSecurityPin,
      requestDeposit,
      requestWithdrawal,
      applyReferralCode,
      claimReferralReward,
      createSupportTicket,
      updateUserProfile,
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
      liveState,
      adminPreview,
      tdJoinedTableId,
      tdRoomMemberId,
      tdRoomError,
      joinTigerDragonTable,
      leaveTigerDragonTable,
      sendVoiceState,
      sendVoiceAudio,
      subscribeVoiceAudio,
      globalVoiceMembers,
      globalVoiceMemberId,
      voiceMicOn,
      voiceIsSpeaking,
      voiceMicLevel,
      voiceSpeakerMuted,
      mutedVoiceMemberIds,
      toggleVoiceMic,
      stopVoiceMic,
      toggleVoiceSpeakerMute,
      toggleMuteVoiceMember,
      sendAdminLiveControl,
    ]
  );

  return <CasinoContext.Provider value={value}>{children}</CasinoContext.Provider>;
};

export function useCasino() {
  const ctx = useContext(CasinoContext);
  if (!ctx) throw new Error('useCasino must be used inside CasinoProvider');
  return ctx;
}
