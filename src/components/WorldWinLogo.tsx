import React, { useId } from 'react';

interface WorldWinLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  align?: 'left' | 'center';
  variant?: 'crest' | 'crown3d';
  theme?: 'dark' | 'light';
}

export const GoldenCrown3D: React.FC<{ className?: string }> = ({ className = 'w-28 h-24' }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gGoldLight = `c3d-gl-${uid}`;
  const gGoldMain = `c3d-gm-${uid}`;
  const gGoldDeep = `c3d-gd-${uid}`;
  const gGoldRim = `c3d-gr-${uid}`;
  const gVelvet = `c3d-vel-${uid}`;
  const gShadow = `c3d-sh-${uid}`;

  return (
    <svg
      viewBox="0 0 180 142"
      className={className}
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 10px 14px rgba(145, 98, 22, 0.28))' }}
    >
      <defs>
        <linearGradient id={gGoldLight} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF7D6" />
          <stop offset="30%" stopColor="#F5D57A" />
          <stop offset="68%" stopColor="#C88E28" />
          <stop offset="100%" stopColor="#86570D" />
        </linearGradient>
        <linearGradient id={gGoldMain} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FCE9A6" />
          <stop offset="28%" stopColor="#E7B952" />
          <stop offset="72%" stopColor="#BA7F1F" />
          <stop offset="100%" stopColor="#7C4E08" />
        </linearGradient>
        <linearGradient id={gGoldDeep} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7A4C08" />
          <stop offset="22%" stopColor="#CFA03D" />
          <stop offset="50%" stopColor="#FCE79C" />
          <stop offset="78%" stopColor="#C88E28" />
          <stop offset="100%" stopColor="#6D4306" />
        </linearGradient>
        <linearGradient id={gGoldRim} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFCEE" />
          <stop offset="55%" stopColor="#E6BA56" />
          <stop offset="100%" stopColor="#8C5D10" />
        </linearGradient>
        <radialGradient id={gVelvet} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#9A661A" />
          <stop offset="65%" stopColor="#5C3608" />
          <stop offset="100%" stopColor="#2E1902" />
        </radialGradient>
        <radialGradient id={gShadow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#6E470A" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#6E470A" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft ambient ground shadow */}
      <ellipse cx="90" cy="131" rx="64" ry="8" fill={`url(#${gShadow})`} />

      {/* Top Cross + Monde Orb */}
      <rect x="86.5" y="4" width="7" height="19" rx="2" fill={`url(#${gGoldLight})`} stroke="#754807" strokeWidth="1.2" />
      <rect x="80.5" y="9" width="19" height="6.5" rx="2" fill={`url(#${gGoldLight})`} stroke="#754807" strokeWidth="1.2" />
      <circle cx="90" cy="27" r="9.5" fill={`url(#${gGoldLight})`} stroke="#754807" strokeWidth="1.3" />
      <path d="M81 27 Q90 31 99 27" fill="none" stroke="#FFF9DF" strokeWidth="1.5" />
      <ellipse cx="86.5" cy="23.5" rx="3" ry="1.8" fill="#FFFDF2" opacity="0.85" />

      {/* Inner Velvet Dome */}
      <path
        d="M36 92 C35 55, 58 34, 90 34 C122 34, 145 55, 144 92 Z"
        fill={`url(#${gVelvet})`}
      />

      {/* Crown Imperial Arches */}
      <path
        d="M90 35 C62 35, 42 56, 38 92"
        fill="none"
        stroke={`url(#${gGoldMain})`}
        strokeWidth="9.5"
        strokeLinecap="round"
      />
      <path
        d="M90 35 C118 35, 138 56, 142 92"
        fill="none"
        stroke={`url(#${gGoldMain})`}
        strokeWidth="9.5"
        strokeLinecap="round"
      />
      <path
        d="M90 35 C74 44, 65 65, 64 93"
        fill="none"
        stroke={`url(#${gGoldMain})`}
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d="M90 35 C106 44, 115 65, 116 93"
        fill="none"
        stroke={`url(#${gGoldMain})`}
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d="M90 35 L90 93"
        fill="none"
        stroke={`url(#${gGoldRim})`}
        strokeWidth="8.5"
        strokeLinecap="round"
      />

      {/* Pearls along arches */}
      {[
        [52, 54],
        [44, 68],
        [40, 81],
        [128, 54],
        [136, 68],
        [140, 81],
        [72, 55],
        [67, 70],
        [108, 55],
        [113, 70],
        [90, 48],
        [90, 62],
        [90, 76],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy} r="3.4" fill="#FFF7D4" stroke="#8C5D10" strokeWidth="1" />
          <circle cx={cx - 1} cy={cy - 1} r="1.1" fill="#FFFFFF" />
        </g>
      ))}

      {/* Sculpted Royal Fleur-de-lis & Side Crests */}
      <path
        d="M27 89 L22 57 L45 73 L63 45 L78 73 L90 48 L102 73 L117 45 L135 73 L158 57 L153 89 Z"
        fill={`url(#${gGoldLight})`}
        stroke="#784907"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Filigree Inner Highlights on Peaks */}
      <path
        d="M63 53 L71 71 L55 71 Z M117 53 L125 71 L109 71 Z M90 55 L97 72 L83 72 Z"
        fill="#FFF3C1"
        opacity="0.45"
      />

      {/* Peak Jewels / Pearls */}
      <circle cx="21" cy="54" r="4.8" fill={`url(#${gGoldRim})`} stroke="#784907" strokeWidth="1.1" />
      <circle cx="63" cy="43" r="5" fill={`url(#${gGoldRim})`} stroke="#784907" strokeWidth="1.1" />
      <circle cx="90" cy="44" r="5.5" fill={`url(#${gGoldRim})`} stroke="#784907" strokeWidth="1.1" />
      <circle cx="117" cy="43" r="5" fill={`url(#${gGoldRim})`} stroke="#784907" strokeWidth="1.1" />
      <circle cx="159" cy="54" r="4.8" fill={`url(#${gGoldRim})`} stroke="#784907" strokeWidth="1.1" />

      {/* Ornate Crown Base Band (Curved 3D Cylinder) */}
      <path
        d="M28 89 Q90 99 152 89 L147 118 Q90 129 33 118 Z"
        fill={`url(#${gGoldDeep})`}
        stroke="#6B4005"
        strokeWidth="1.8"
      />
      {/* Top & Bottom Beaded Trim */}
      <path d="M29 90 Q90 100 151 90" fill="none" stroke="#FFF6CF" strokeWidth="2.8" />
      <path d="M34 117 Q90 128 146 117" fill="none" stroke="#F8D87C" strokeWidth="2.5" />

      {/* Small Diamond Gems on Band Sides */}
      <polygon points="48,101 52,106 48,111 44,106" fill="#FFFDF0" stroke="#7A4B08" strokeWidth="1" />
      <polygon points="65,103 68.5,107.5 65,112 61.5,107.5" fill="#FFFDF0" stroke="#7A4B08" strokeWidth="1" />
      <polygon points="115,103 118.5,107.5 115,112 111.5,107.5" fill="#FFFDF0" stroke="#7A4B08" strokeWidth="1" />
      <polygon points="132,101 136,106 132,111 128,106" fill="#FFFDF0" stroke="#7A4B08" strokeWidth="1" />

      {/* Center Engraved "W" Crest Emblem */}
      <rect
        x="73"
        y="97"
        width="34"
        height="21"
        rx="6"
        fill={`url(#${gGoldMain})`}
        stroke="#FFF7D6"
        strokeWidth="1.2"
      />
      <path
        d="M80 101 L84 101 L87.2 111.5 L90 103 L92.8 111.5 L96 101 L100 101 L94.8 115 L91.8 115 L90 109.2 L88.2 115 L85.2 115 Z"
        fill="#4D2C03"
        stroke="#FFF3C4"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const WorldWinLogo: React.FC<WorldWinLogoProps> = ({
  size = 'md',
  showWordmark = true,
  subtitle,
  align = 'left',
  variant = 'crest',
  theme = 'dark',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradBg = `ww-bg-${uid}`;
  const gradGold = `ww-gold-${uid}`;
  const gradGoldBright = `ww-bright-${uid}`;

  const iconDims =
    size === 'xs'
      ? 'w-8 h-8'
      : size === 'sm'
        ? 'w-10 h-10'
        : size === 'lg'
          ? 'w-16 h-16 sm:w-[72px] sm:h-[72px]'
          : 'w-12 h-12';

  const titleClass =
    size === 'xs'
      ? 'text-sm'
      : size === 'sm'
        ? 'text-base sm:text-lg'
        : size === 'lg'
          ? 'text-3xl sm:text-4xl'
          : 'text-lg sm:text-xl';

  const wordmarkStyle =
    theme === 'light'
      ? {
          backgroundImage: 'linear-gradient(180deg, #F5DF98 0%, #C7922E 48%, #8F6012 100%)',
          WebkitBackgroundClip: 'text',
          color: 'transparent',
          filter: 'drop-shadow(0 2px 3px rgba(120, 80, 12, 0.25))',
        }
      : undefined;

  return (
    <div
      className={`inline-flex items-center gap-2.5 ${
        align === 'center' ? 'flex-col text-center gap-1.5' : 'flex-row text-left'
      }`}
    >
      {variant === 'crown3d' ? (
        <GoldenCrown3D
          className={
            size === 'lg'
              ? 'w-28 h-24 sm:w-32 sm:h-28'
              : size === 'md'
                ? 'w-20 h-16'
                : 'w-12 h-10'
          }
        />
      ) : (
        <div
          className={`${iconDims} shrink-0 rounded-2xl border border-amber-400/65 bg-gradient-to-b from-[#3A0C12] via-[#1C0608] to-[#0C0304] p-1 shadow-[0_6px_22px_rgba(245,158,11,0.28)] flex items-center justify-center`}
        >
          <svg viewBox="0 0 128 128" className="w-full h-full" aria-hidden="true">
            <defs>
              <radialGradient id={gradBg} cx="50%" cy="35%" r="72%">
                <stop offset="0%" stopColor="#420E14" />
                <stop offset="100%" stopColor="#120406" />
              </radialGradient>
              <linearGradient id={gradGold} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FEF3C7" />
                <stop offset="40%" stopColor="#FBBF24" />
                <stop offset="80%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#92400E" />
              </linearGradient>
              <linearGradient id={gradGoldBright} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="45%" stopColor="#FCD34D" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <circle cx="64" cy="64" r="59" fill={`url(#${gradBg})`} stroke={`url(#${gradGold})`} strokeWidth="4" />
            <circle cx="64" cy="64" r="53" fill="none" stroke="#F59E0B" strokeOpacity="0.3" strokeWidth="1" />
            <path
              d="M37 49 L43 27 L55 37 L64 21 L73 37 L85 27 L91 49 Z"
              fill={`url(#${gradGoldBright})`}
              stroke="#78350F"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect x="37" y="50" width="54" height="5.5" rx="2.5" fill={`url(#${gradGold})`} />
            <circle cx="43" cy="25" r="2.8" fill="#FEF3C7" />
            <circle cx="64" cy="19.5" r="3.5" fill="#EF4444" stroke="#FEF3C7" strokeWidth="1.2" />
            <circle cx="85" cy="25" r="2.8" fill="#FEF3C7" />
            <polygon points="64,34 68,40 64,46 60,40" fill="#DC2626" />
            <path
              d="M29 61 L41 61 L50 89 L60 64 L68 64 L78 89 L87 61 L99 61 L84 103 L73 103 L64 81 L55 103 L44 103 Z"
              fill={`url(#${gradGoldBright})`}
              stroke="#78350F"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      {showWordmark && (
        <div className="leading-tight min-w-0">
          <div
            style={wordmarkStyle}
            className={`font-display ${titleClass} font-extrabold tracking-[0.14em] ${
              theme === 'light'
                ? ''
                : 'bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-transparent drop-shadow'
            }`}
          >
            WORLDWIN
          </div>
          {subtitle && (
            <div
              className={`text-[11px] sm:text-xs font-semibold tracking-wide ${
                theme === 'light' ? 'text-[#9A6816]' : 'text-amber-200/80'
              }`}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
