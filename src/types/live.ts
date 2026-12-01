export type ControlMode = 'auto' | 'manual';

export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export interface LiveCard {
  rank: number;
  suit: CardSuit;
}

export type TigerDragonWinner = 'tiger' | 'dragon' | 'tie';
export type TigerDragonPhase = 'betting' | 'bet_closed' | 'reveal';
export type TigerDragonTableId = 'table_1' | 'table_2';
export type VoiceRoomId = 'global' | TigerDragonTableId;

export interface RoomVoiceMember {
  memberId: string;
  displayName: string;
  micOn: boolean;
  isSpeaking: boolean;
  joinedAt: number;
}

export interface PublicTigerDragonState {
  roundId: string;
  roundNumber: number;
  elapsed: number; // 0..30
  duration: number; // 30
  betCloseAt: number; // 20
  revealAt: number; // 25
  phase: TigerDragonPhase;
  mode: ControlMode;
  tigerCard: LiveCard | null; // null until elapsed >= 25
  dragonCard: LiveCard | null; // null until elapsed >= 25
  winner: TigerDragonWinner | null; // null until elapsed >= 25
  history: TigerDragonWinner[];
}

export interface PublicTigerDragonTableState extends PublicTigerDragonState {
  tableId: TigerDragonTableId;
  label: string;
  minBet: number;
  maxBet: number;
  maxPlayers: number;
  activePlayers: number;
  members: RoomVoiceMember[];
}

export interface AdminTigerDragonPreview {
  tableId?: TigerDragonTableId;
  label?: string;
  roundId: string;
  elapsed: number;
  earlyRevealReady: boolean; // true when elapsed >= 8
  mode: ControlMode;
  manualWinner: TigerDragonWinner | null;
  tigerCard: LiveCard | null; // shown to Admin at elapsed >= 8
  dragonCard: LiveCard | null; // shown to Admin at elapsed >= 8
  winner: TigerDragonWinner | null; // shown to Admin at elapsed >= 8
}

export type AviatorPhase = 'betting' | 'flying' | 'crashed';

export interface PublicAviatorState {
  roundId: string;
  roundNumber: number;
  phase: AviatorPhase;
  countdown: number; // seconds left in betting or crashed phase
  multiplier: number; // live multiplier (>= 1.00)
  crashedAt: number | null; // only populated when phase === 'crashed'
  mode: ControlMode;
  history: number[];
}

export interface AdminAviatorPreview {
  roundId: string;
  phase: AviatorPhase;
  mode: ControlMode;
  targetCrashAt: number;
  manualCrashAt: number | null;
}

export type AutoTableId =
  | 'andar_bahar'
  | 'seven_up_down'
  | 'roulette'
  | 'car_roulette'
  | 'zoo_roulette'
  | 'fruit_line'
  | 'one_of_three'
  | 'rps'
  | 'mines';

export interface PublicAutoTableState {
  gameId: AutoTableId;
  roundId: string;
  roundNumber: number;
  phase: 'betting' | 'reveal';
  elapsed: number;
  betDuration: number;
  totalDuration: number;
  mode: ControlMode;
  // Result payload populated only when phase === 'reveal'
  result: Record<string, unknown> | null;
  history: string[];
}

export interface AdminAutoTablePreview {
  gameId: AutoTableId;
  roundId: string;
  phase: 'betting' | 'reveal';
  elapsed: number;
  mode: ControlMode;
  manualOverride: string | null;
  upcomingOutcomeLabel: string;
}

export interface PublicLiveSnapshot {
  serverTime: number;
  connectedPlayers: number;
  globalVoiceMembers?: RoomVoiceMember[];
  tigerDragon: PublicTigerDragonState;
  tigerDragonTables: Record<TigerDragonTableId, PublicTigerDragonTableState>;
  aviator: PublicAviatorState;
  tables: Record<AutoTableId, PublicAutoTableState>;
}

export interface AdminLivePreview {
  tigerDragon: AdminTigerDragonPreview;
  tigerDragonTables: Record<TigerDragonTableId, AdminTigerDragonPreview>;
  aviator: AdminAviatorPreview;
  tables: Record<AutoTableId, AdminAutoTablePreview>;
}

export interface VoiceAudioIncomingMessage {
  type: 'voice_audio';
  tableId: VoiceRoomId;
  fromMemberId: string;
  displayName: string;
  sampleRate: number;
  pcm16B64: string;
}

export interface TdJoinResultMessage {
  type: 'td_join_result';
  ok: boolean;
  tableId: TigerDragonTableId;
  memberId?: string;
  error?: string;
}

export interface VoiceJoinResultMessage {
  type: 'voice_join_result';
  ok: boolean;
  roomId: VoiceRoomId;
  memberId: string;
}

export type LiveServerMessage =
  | {
      type: 'state';
      publicState: PublicLiveSnapshot;
      adminPreview?: AdminLivePreview | null;
    }
  | VoiceAudioIncomingMessage
  | TdJoinResultMessage
  | VoiceJoinResultMessage;
