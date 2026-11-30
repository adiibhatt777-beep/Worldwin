import React, { useState } from 'react';
import { GameId } from '../types/casino';

const GENERATED_GAME_ART: Partial<Record<GameId, string>> = {
  tiger_dragon: '/src/assets/images/game_tiger_dragon_hd_1796036657419.jpg',
  aviator: '/src/assets/images/game_aviator_hd_1796036657640.jpg',
  andar_bahar: '/src/assets/images/game_andar_bahar_hd_1796036659743.jpg',
  seven_up_down: '/src/assets/images/game_seven_up_down_hd_1796036659393.jpg',
  fruit_line: '/src/assets/images/game_fruit_line_hd_1796036659594.jpg',
  car_roulette: '/src/assets/images/game_car_roulette_hd_1796036659058.jpg',
  roulette: '/src/assets/images/game_roulette_1795894784962.jpg',
  mines: '/src/assets/images/game_mines_1795894785820.jpg',
};

export const GameArtwork: React.FC<{ gameId: GameId; title: string }> = ({ gameId, title }) => {
  const [imgError, setImgError] = useState(false);
  const imgSrc = GENERATED_GAME_ART[gameId];

  if (imgSrc && !imgError) {
    return (
      <img
        src={imgSrc}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
    );
  }

  switch (gameId) {
    case 'rps':
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#2B120C] via-[#170908] to-[#0B0404] flex items-center justify-center p-2.5">
          <svg viewBox="0 0 160 160" className="w-full h-full drop-shadow-[0_10px_16px_rgba(0,0,0,0.65)]">
            <defs>
              <linearGradient id="rpsRing" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFF5C0" />
                <stop offset="45%" stopColor="#E4AE42" />
                <stop offset="100%" stopColor="#8C590B" />
              </linearGradient>
              <radialGradient id="rpsGoldOrb" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#FFF7D4" />
                <stop offset="55%" stopColor="#E3AC3E" />
                <stop offset="100%" stopColor="#7C4E08" />
              </radialGradient>
              <radialGradient id="rpsRubyOrb" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#FECACA" />
                <stop offset="55%" stopColor="#DC2626" />
                <stop offset="100%" stopColor="#7F1D1D" />
              </radialGradient>
              <radialGradient id="rpsSapphireOrb" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="55%" stopColor="#0284C7" />
                <stop offset="100%" stopColor="#0C4A6E" />
              </radialGradient>
            </defs>
            <circle cx="80" cy="80" r="70" fill="#170909" stroke="url(#rpsRing)" strokeWidth="6" />
            <circle cx="80" cy="80" r="61" fill="none" stroke="#FDE68A" strokeOpacity="0.3" strokeWidth="1.2" />
            <circle cx="52" cy="60" r="24" fill="url(#rpsGoldOrb)" stroke="#FFF3C4" strokeWidth="2" />
            <circle cx="108" cy="60" r="24" fill="url(#rpsRubyOrb)" stroke="#FDE68A" strokeWidth="2" />
            <circle cx="80" cy="105" r="24" fill="url(#rpsSapphireOrb)" stroke="#FDE68A" strokeWidth="2" />
            <text x="52" y="67" textAnchor="middle" fontSize="20" fontWeight="900" fill="#3B2004">R</text>
            <text x="108" y="67" textAnchor="middle" fontSize="20" fontWeight="900" fill="#FFF7D6">P</text>
            <text x="80" y="112" textAnchor="middle" fontSize="20" fontWeight="900" fill="#FFF7D6">S</text>
          </svg>
        </div>
      );
    case 'one_of_three':
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#2B1508] via-[#190B05] to-[#0B0502] flex items-center justify-center p-2.5">
          <svg viewBox="0 0 160 160" className="w-full h-full drop-shadow-[0_10px_16px_rgba(0,0,0,0.65)]">
            <defs>
              <linearGradient id="cupGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFF7D4" />
                <stop offset="45%" stopColor="#E6B245" />
                <stop offset="100%" stopColor="#855309" />
              </linearGradient>
              <linearGradient id="cupBell" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFF2B8" />
                <stop offset="50%" stopColor="#DF9E2C" />
                <stop offset="100%" stopColor="#7C4B06" />
              </linearGradient>
              <linearGradient id="gemBlue" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="50%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0369A1" />
              </linearGradient>
            </defs>
            <circle cx="80" cy="80" r="70" fill="#180B06" stroke="url(#cupGold)" strokeWidth="6" />
            <circle cx="80" cy="80" r="61" fill="none" stroke="#FDE68A" strokeOpacity="0.3" strokeWidth="1.2" />
            <polygon points="44,34 58,48 44,62 30,48" fill="url(#gemBlue)" stroke="#F0F9FF" strokeWidth="1.8" />
            <circle cx="80" cy="64" r="7" fill="url(#cupGold)" stroke="#6B4005" strokeWidth="1.2" />
            <path d="M36 108 C36 62, 124 62, 124 108 Z" fill="url(#cupBell)" stroke="#FFF5C4" strokeWidth="2" />
            <rect x="28" y="108" width="104" height="12" rx="6" fill="url(#cupGold)" stroke="#6B4005" strokeWidth="1.5" />
            <text x="114" y="56" textAnchor="middle" fill="#F87171" fontSize="28" fontWeight="900">?</text>
          </svg>
        </div>
      );
    case 'zoo_roulette':
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#073B28] via-[#052318] to-[#03130D] flex items-center justify-center p-2.5">
          <svg viewBox="0 0 160 160" className="w-full h-full drop-shadow-[0_10px_16px_rgba(0,0,0,0.65)]">
            <defs>
              <linearGradient id="zooGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFF7D4" />
                <stop offset="50%" stopColor="#E4AE42" />
                <stop offset="100%" stopColor="#855309" />
              </linearGradient>
              <radialGradient id="lionMane" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="70%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#451A03" />
              </radialGradient>
            </defs>
            <circle cx="80" cy="80" r="70" fill="#06281B" stroke="url(#zooGold)" strokeWidth="6" />
            <circle cx="80" cy="80" r="61" fill="none" stroke="#6EE7B7" strokeOpacity="0.3" strokeWidth="1.2" />
            <circle cx="80" cy="80" r="44" fill="url(#lionMane)" stroke="#FDE68A" strokeWidth="2.5" />
            <circle cx="80" cy="84" r="29" fill="url(#zooGold)" stroke="#78350F" strokeWidth="1.8" />
            <circle cx="69" cy="76" r="4" fill="#1C1917" />
            <circle cx="91" cy="76" r="4" fill="#1C1917" />
            <polygon points="73,88 87,88 80,96" fill="#451A03" />
            <path d="M72 99 Q80 105 88 99" fill="none" stroke="#451A03" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </div>
      );
    default:
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#2B120C] to-[#120605] flex items-center justify-center p-3">
          <span className="font-display text-sm font-bold text-amber-200 text-center">{title}</span>
        </div>
      );
  }
};
