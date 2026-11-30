import React from 'react';
import { casinoSound } from '../../utils/sound';

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export interface CardObj {
  rank: number; // 1 (Ace) to 13 (King)
  suit: Suit;
}

export const RANK_LABELS: Record<number, string> = {
  1: 'A',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
};

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function drawRandomCard(): CardObj {
  const rank = Math.floor(Math.random() * 13) + 1;
  const suit = SUITS[Math.floor(Math.random() * 4)];
  return { rank, suit };
}

export const PlayingCard: React.FC<{
  card: CardObj | null;
  faceDown?: boolean;
  highlight?: 'gold' | 'red' | 'blue' | 'green';
  size?: 'sm' | 'md' | 'lg';
}> = ({ card, faceDown = false, highlight, size = 'lg' }) => {
  const dims =
    size === 'sm'
      ? 'w-11 h-16 text-xs rounded-lg'
      : size === 'md'
        ? 'w-16 h-24 text-sm rounded-xl'
        : 'w-24 h-34 sm:w-28 sm:h-40 text-lg rounded-2xl';

  const ringClass =
    highlight === 'gold'
      ? 'ring-3 ring-amber-400 shadow-[0_0_25px_rgba(251,191,36,0.55)]'
      : highlight === 'red'
        ? 'ring-3 ring-red-500 shadow-[0_0_25px_rgba(239,68,68,0.55)]'
        : highlight === 'blue'
          ? 'ring-3 ring-sky-400 shadow-[0_0_25px_rgba(56,189,248,0.55)]'
          : highlight === 'green'
            ? 'ring-3 ring-emerald-400 shadow-[0_0_25px_rgba(52,211,153,0.55)]'
            : 'border border-amber-500/40 shadow-xl';

  if (faceDown || !card) {
    return (
      <div
        className={`${dims} ${ringClass} bg-gradient-to-br from-[#4C0D12] via-[#260609] to-[#120305] flex items-center justify-center relative overflow-hidden select-none`}
      >
        <div className="w-[82%] h-[84%] rounded-lg border border-amber-400/60 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.22),transparent)] flex flex-col items-center justify-center gap-0.5">
          <svg viewBox="0 0 36 22" className={size === 'sm' ? 'w-4 h-2.5' : 'w-6 h-4'} aria-hidden="true">
            <path d="M4 18 L7 6 L14 11 L18 3 L22 11 L29 6 L32 18 Z" fill="#FBBF24" />
            <rect x="4" y="19" width="28" height="2.5" rx="1" fill="#FDE68A" />
          </svg>
          <span className={`font-display font-extrabold text-amber-300 leading-none ${size === 'sm' ? 'text-xs' : 'text-lg'}`}>
            W
          </span>
        </div>
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const label = RANK_LABELS[card.rank];
  const sym = SUIT_SYMBOLS[card.suit];

  return (
    <div
      className={`${dims} ${ringClass} bg-gradient-to-b from-amber-50 to-stone-100 p-1.5 sm:p-2 flex flex-col justify-between select-none transition-transform duration-200`}
    >
      <div className={`flex items-center justify-between font-bold leading-none ${isRed ? 'text-red-600' : 'text-stone-900'}`}>
        <span>{label}</span>
        <span>{sym}</span>
      </div>
      <div className={`text-center leading-none ${size === 'sm' ? 'text-xl' : size === 'md' ? 'text-3xl' : 'text-4xl sm:text-5xl'} ${isRed ? 'text-red-600' : 'text-stone-900'}`}>
        {sym}
      </div>
      <div className={`flex items-center justify-between font-bold leading-none rotate-180 ${isRed ? 'text-red-600' : 'text-stone-900'}`}>
        <span>{label}</span>
        <span>{sym}</span>
      </div>
    </div>
  );
};

export const CHIP_VALUES = [10, 50, 100, 500, 1000, 5000];

const CHIP_STYLES: Record<number, string> = {
  10: 'from-sky-500 to-blue-700 border-sky-200 text-white',
  50: 'from-emerald-500 to-green-700 border-emerald-200 text-white',
  100: 'from-red-500 to-rose-800 border-red-200 text-white',
  500: 'from-purple-500 to-indigo-800 border-purple-200 text-white',
  1000: 'from-amber-400 to-amber-600 border-amber-100 text-stone-950',
  5000: 'from-stone-700 to-stone-950 border-amber-400 text-amber-300',
  10000: 'from-fuchsia-600 to-purple-950 border-amber-300 text-amber-200',
  25000: 'from-amber-300 via-yellow-500 to-amber-700 border-white text-stone-950',
  50000: 'from-rose-600 via-red-700 to-stone-950 border-amber-300 text-amber-200',
};

export const ChipSelector: React.FC<{
  selected: number;
  onSelect: (val: number) => void;
  disabled?: boolean;
  values?: number[];
}> = ({ selected, onSelect, disabled, values }) => {
  const list = values && values.length > 0 ? values : CHIP_VALUES;
  return (
    <div className="flex items-center justify-center gap-2 flex-wrap">
      {list.map((val) => {
        const isSelected = selected === val;
        const label = val >= 1000 ? `${val / 1000}K` : String(val);
        const styleClass = CHIP_STYLES[val] || CHIP_STYLES[5000];
        return (
          <button
            key={val}
            disabled={disabled}
            onClick={() => {
              casinoSound.playChip();
              onSelect(val);
            }}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b ${styleClass} border-2 border-dashed font-mono-num text-xs font-bold shadow-lg flex items-center justify-center transition-transform cursor-pointer disabled:opacity-50 ${
              isSelected ? 'scale-115 ring-3 ring-amber-300 shadow-amber-400/40' : 'hover:scale-105 opacity-90'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};
