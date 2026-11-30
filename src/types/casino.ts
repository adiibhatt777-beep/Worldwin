export type LanguageCode = 'en' | 'ur' | 'hi';

export type GameId =
  | 'tiger_dragon'
  | 'andar_bahar'
  | 'aviator'
  | 'seven_up_down'
  | 'mines'
  | 'roulette'
  | 'fruit_line'
  | 'rps'
  | 'one_of_three'
  | 'car_roulette'
  | 'zoo_roulette';

export type GameCategory = 'all' | 'players' | 'skill' | 'slots';

export interface GameMeta {
  id: GameId;
  titleKey: string;
  fallbackTitle: string;
  category: Exclude<GameCategory, 'all'>;
  hot?: boolean;
  image?: string;
  accentFrom: string;
  accentTo: string;
}

// Synchronized validation constants matching firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 60,
  SUBJECT_MAX: 120,
  MESSAGE_MAX: 800,
  ACCOUNT_DETAILS_MAX: 160,
  REFERENCE_MAX: 120,
  NOTICE_TITLE_MAX: 100,
  NOTICE_BODY_MAX: 500,
  MARQUEE_MAX: 300,
};

export const MAX_DAILY_WITHDRAWAL = 100000;
export const DAILY_CHECKIN_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const FORTUNE_WHEEL_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface FortuneWheelSegment {
  index: number;
  amount: number;
  label: string;
  weight: number;
  fillFrom: string;
  fillTo: string;
  textColor: string;
}

export const FORTUNE_WHEEL_SEGMENTS: FortuneWheelSegment[] = [
  { index: 0, amount: 100, label: '100', weight: 26, fillFrom: '#991B1B', fillTo: '#450A0A', textColor: '#FEF3C7' },
  { index: 1, amount: 250, label: '250', weight: 22, fillFrom: '#D97706', fillTo: '#78350F', textColor: '#1C1917' },
  { index: 2, amount: 50, label: '50', weight: 20, fillFrom: '#1E293B', fillTo: '#0F172A', textColor: '#FDE68A' },
  { index: 3, amount: 500, label: '500', weight: 14, fillFrom: '#047857', fillTo: '#022C22', textColor: '#ECFDF5' },
  { index: 4, amount: 150, label: '150', weight: 10, fillFrom: '#991B1B', fillTo: '#450A0A', textColor: '#FEF3C7' },
  { index: 5, amount: 1000, label: '1,000', weight: 4, fillFrom: '#F59E0B', fillTo: '#B45309', textColor: '#1C1917' },
  { index: 6, amount: 750, label: '750', weight: 3, fillFrom: '#6D28D9', fillTo: '#2E1065', textColor: '#F5F3FF' },
  { index: 7, amount: 2500, label: '2,500', weight: 1, fillFrom: '#FBBF24', fillTo: '#92400E', textColor: '#1C1917' },
];

export function pickFortuneWheelSegment(): FortuneWheelSegment {
  const totalWeight = FORTUNE_WHEEL_SEGMENTS.reduce((sum, seg) => sum + seg.weight, 0);
  let rand = 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    rand = (arr[0] / 4294967296) * totalWeight;
  } else {
    rand = Math.random() * totalWeight;
  }
  let acc = 0;
  for (const seg of FORTUNE_WHEEL_SEGMENTS) {
    acc += seg.weight;
    if (rand < acc) return seg;
  }
  return FORTUNE_WHEEL_SEGMENTS[0];
}

export interface UserProfile {
  uid: string;
  numericId: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  avatarUrl?: string;
  role: 'player' | 'admin';
  vipLevel: number;
  balance: number;
  bonusBalance: number;
  vaultBalance: number;
  todayBonus?: number;
  tomorrowBonus?: number;
  lastDailyClaimDate?: string;
  lastDailyCheckInAt?: unknown;
  dailyCheckInStreak?: number;
  lastFortuneWheelAt?: unknown;
  lastFortuneWheelReward?: number;
  totalWagered: number;
  totalWon: number;
  biggestWin: number;
  referralCode: string;
  referredBy?: string;
  referralCount: number;
  referralEarnings: number;
  pinHash?: string;
  savedPaymentAccount?: string;
  savedPaymentMethod?: string;
  language?: LanguageCode;
  isBanned: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  numericId: string;
  displayName: string;
  avatarUrl?: string;
  vipLevel: number;
  balance: number;
  totalWon: number;
  biggestWin: number;
  lastWinGame?: string;
  lastWinAmount?: number;
  updatedAt?: unknown;
}

export interface GameRound {
  roundId: string;
  uid: string;
  displayName: string;
  gameId: GameId;
  betAmount: number;
  payoutAmount: number;
  netProfit: number;
  outcome: 'win' | 'loss' | 'tie';
  status?: 'live' | 'active' | 'completed';
  summary: string;
  createdAt?: unknown;
}

export type TransactionType =
  | 'deposit'
  | 'withdrawal'
  | 'vault_in'
  | 'vault_out'
  | 'daily_bonus'
  | 'fortune_wheel'
  | 'referral_bonus'
  | 'admin_adjust';

export interface WalletTransaction {
  txId: string;
  uid: string;
  displayName: string;
  type: TransactionType;
  amount: number;
  status: 'pending' | 'completed' | 'rejected';
  gatewayId?: string;
  gatewayName?: string;
  accountDetails?: string;
  referenceCode?: string;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GatewayChannel = 'easypaisa' | 'jazzcash' | 'upi' | 'bank' | 'card' | 'usdt' | 'qr';

export interface PaymentGateway {
  gatewayId: string;
  name: string;
  channel: GatewayChannel;
  accountTitle: string;
  accountNumber: string;
  qrCodeData?: string;
  qrImageUrl?: string;
  instructions?: string;
  minAmount: number;
  maxAmount: number;
  bonusPercent: number;
  supportsDeposit: boolean;
  supportsWithdrawal: boolean;
  enabled: boolean;
  updatedAt?: unknown;
}

export interface NoticeMessage {
  noticeId: string;
  title: string;
  body: string;
  category: 'promo' | 'system' | 'payout' | 'event';
  active: boolean;
  createdAt?: unknown;
}

export interface SupportTicket {
  ticketId: string;
  uid: string;
  displayName: string;
  subject: string;
  message: string;
  category: 'deposit' | 'withdrawal' | 'game' | 'account' | 'other';
  status: 'open' | 'resolved';
  adminReply?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CasinoSettings {
  settingId: string;
  houseEdgePercent: number;
  referralBonusAmount: number;
  dailyBonusBase: number;
  minWithdrawal: number;
  maintenanceMode: boolean;
  disabledGames?: string;
  marqueeText?: string;
  updatedAt?: unknown;
}

export interface ReferralRecord {
  referralId: string;
  referrerUid: string;
  referrerCode: string;
  referredUid: string;
  referredName: string;
  bonusAmount: number;
  claimed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}
