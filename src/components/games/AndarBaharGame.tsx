import React, { useEffect, useRef, useState } from 'react';
import { Clock, Crown, RotateCcw } from 'lucide-react';
import { useCasino } from '../../context/CasinoContext';
import { useTranslator } from '../../i18n/translations';
import { CardSuit } from '../../types/live';
import { formatChips } from '../../utils/crypto';
import { casinoSound } from '../../utils/sound';
import { GameLivePanel } from './GameLivePanel';
import { CardObj, ChipSelector, PlayingCard, RANK_LABELS } from './PlayingCard';

type ABSpot = 'andar' | 'bahar';

export const AndarBaharGame: React.FC = () => {
  const { activeBalance, language, liveState, playRoundMutation, notifyToast } = useCasino();
  const t = useTranslator(language);

  const tbl = liveState?.tables?.andar_bahar;
  const roundId = tbl?.roundId ?? 'andar_bahar_1';
  const phase = tbl?.phase ?? 'betting';
  const elapsed = tbl?.elapsed ?? 0;
  const betDuration = tbl?.betDuration ?? 16;
  const history = (tbl?.history ?? ['andar', 'bahar', 'andar']) as ABSpot[];

  const [selectedChip, setSelectedChip] = useState(10);
  const [bets, setBets] = useState<Record<ABSpot, number>>({ andar: 0, bahar: 0 });
  const [settledRoundId, setSettledRoundId] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const betsRef = useRef(bets);
  betsRef.current = bets;

  const totalBet = bets.andar + bets.bahar;
  const bettingOpen = phase === 'betting';
  const secondsLeft = bettingOpen
    ? Math.max(0, Math.ceil(betDuration - elapsed))
    : Math.max(0, Math.ceil((tbl?.totalDuration ?? 22) - elapsed));

  useEffect(() => {
    setBets({ andar: 0, bahar: 0 });
    setResultMsg(null);
  }, [roundId]);

  const revealData = tbl?.result as
    | { jokerCard?: CardObj; andarCards?: CardObj[]; baharCards?: CardObj[]; winner?: ABSpot }
    | null
    | undefined;

  useEffect(() => {
    if (phase !== 'reveal' || !revealData?.winner || settledRoundId === roundId) return;
    setSettledRoundId(roundId);
    casinoSound.playCard();

    const active = betsRef.current;
    const betSum = active.andar + active.bahar;
    const finalWinner = revealData.winner;

    if (betSum <= 0) {
      setResultMsg(`${finalWinner.toUpperCase()} MATCHED`);
      return;
    }

    const payout = Number(
      (finalWinner === 'andar' ? active.andar * 1.9 : active.bahar * 2.0).toFixed(2)
    );
    const outcome: 'win' | 'loss' = payout > betSum ? 'win' : 'loss';
    const jokerRank = revealData.jokerCard ? RANK_LABELS[revealData.jokerCard.rank] : '?';

    playRoundMutation({
      gameId: 'andar_bahar',
      betAmount: betSum,
      payoutAmount: payout,
      outcome,
      summary: `Auto Round ${roundId}: Joker ${jokerRank} matched on ${finalWinner.toUpperCase()}`,
    }).then((ok) => {
      if (!ok) return;
      if (payout > 0) {
        casinoSound.playWin();
        setResultMsg(`${finalWinner.toUpperCase()} MATCHED! +${formatChips(payout)}`);
      } else {
        casinoSound.playLose();
        setResultMsg(`${finalWinner.toUpperCase()} MATCHED`);
      }
    });
  }, [phase, revealData, roundId, settledRoundId, playRoundMutation]);

  const placeChip = (spot: ABSpot) => {
    if (!bettingOpen) {
      notifyToast('Betting closed! Next auto round starts soon.', 'red');
      return;
    }
    if (totalBet + selectedChip > activeBalance) {
      notifyToast('Insufficient balance.', 'red');
      return;
    }
    casinoSound.playChip();
    setBets((prev) => ({ ...prev, [spot]: prev[spot] + selectedChip }));
  };

  const jokerCard: CardObj | null = revealData?.jokerCard
    ? { rank: revealData.jokerCard.rank, suit: revealData.jokerCard.suit as CardSuit }
    : null;
  const andarCards = (revealData?.andarCards || []).map((c) => ({ rank: c.rank, suit: c.suit as CardSuit }));
  const baharCards = (revealData?.baharCards || []).map((c) => ({ rank: c.rank, suit: c.suit as CardSuit }));
  const winner = phase === 'reveal' ? revealData?.winner || null : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Live Auto Timer & Streak Strip */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#1B0908]/90 px-4 py-2.5 overflow-x-auto">
        <div className="flex items-center gap-2.5 shrink-0">
          <Crown className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
            {bettingOpen ? `AUTO BET OPEN (${secondsLeft}s)` : `DEALING (${secondsLeft}s)`}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {history.map((h, i) => (
            <span
              key={i}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                h === 'andar' ? 'bg-amber-500 text-stone-950' : 'bg-rose-600 text-white'
              }`}
            >
              {h === 'andar' ? 'A' : 'B'}
            </span>
          ))}
        </div>
      </div>

      {/* Table Felt */}
      <div className="rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_center,#2B110E_0%,#180706_65%,#0E0404_100%)] p-4 sm:p-6 shadow-2xl">
        <div className="flex flex-col items-center gap-2 mb-5">
          <span className="text-xs font-bold tracking-widest uppercase text-amber-300">{t('jokerCard')}</span>
          <PlayingCard card={jokerCard} faceDown={!jokerCard} highlight="gold" size="md" />
          {resultMsg && (
            <div className="mt-1 px-4 py-1 rounded-lg bg-black/75 border border-amber-400/60 text-amber-300 text-xs sm:text-sm font-bold">
              {resultMsg}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            onClick={() => placeChip('andar')}
            className={`rounded-2xl border-2 p-4 cursor-pointer transition-all ${
              winner === 'andar'
                ? 'border-amber-300 bg-amber-500/20 shadow-[0_0_25px_rgba(251,191,36,0.35)]'
                : 'border-amber-500/40 bg-black/35 hover:border-amber-400'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-amber-300">{t('andar')}</h3>
                <p className="text-xs text-amber-100/70">Pays 0.9 : 1</p>
              </div>
              <div className="px-3 py-1 rounded-full bg-black/60 border border-amber-400/40 font-mono-num text-sm font-bold text-amber-200">
                {formatChips(bets.andar)}
              </div>
            </div>
            <div className="min-h-[72px] flex items-center gap-1.5 flex-wrap">
              {andarCards.length === 0 ? (
                <span className="text-xs text-emerald-200/50">Tap to place chips on Andar</span>
              ) : (
                andarCards.map((c, idx) => (
                  <PlayingCard
                    key={idx}
                    card={c}
                    size="sm"
                    highlight={jokerCard && c.rank === jokerCard.rank ? 'gold' : undefined}
                  />
                ))
              )}
            </div>
          </div>

          <div
            onClick={() => placeChip('bahar')}
            className={`rounded-2xl border-2 p-4 cursor-pointer transition-all ${
              winner === 'bahar'
                ? 'border-rose-300 bg-rose-500/20 shadow-[0_0_25px_rgba(244,63,94,0.35)]'
                : 'border-rose-400/40 bg-black/35 hover:border-rose-400'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-rose-300">{t('bahar')}</h3>
                <p className="text-xs text-rose-100/70">Pays 1 : 1</p>
              </div>
              <div className="px-3 py-1 rounded-full bg-black/60 border border-rose-400/40 font-mono-num text-sm font-bold text-rose-200">
                {formatChips(bets.bahar)}
              </div>
            </div>
            <div className="min-h-[72px] flex items-center gap-1.5 flex-wrap">
              {baharCards.length === 0 ? (
                <span className="text-xs text-emerald-200/50">Tap to place chips on Bahar</span>
              ) : (
                baharCards.map((c, idx) => (
                  <PlayingCard
                    key={idx}
                    card={c}
                    size="sm"
                    highlight={jokerCard && c.rank === jokerCard.rank ? 'gold' : undefined}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#1B0908]/95 p-4 flex flex-col lg:flex-row items-center justify-between gap-4">
        <ChipSelector selected={selectedChip} onSelect={setSelectedChip} disabled={!bettingOpen} />
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setBets({ andar: 0, bahar: 0 })}
            disabled={!bettingOpen || totalBet === 0}
            className="flex items-center gap-1 px-4 py-2.5 rounded-xl border border-amber-500/30 bg-black/40 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('clear')}</span>
          </button>
          <div className="px-5 py-2.5 rounded-xl border border-amber-400/40 bg-black/60 font-mono-num text-xs font-extrabold text-amber-200">
            {bettingOpen ? `BET: ${formatChips(totalBet)} · ${secondsLeft}s` : 'AUTO DEALING...'}
          </div>
        </div>
      </div>

      {/* Live Result · Live History · Live Bets */}
      <GameLivePanel
        gameId="andar_bahar"
        livePhaseLabel={bettingOpen ? `BET ${secondsLeft}s` : `DEAL ${secondsLeft}s`}
        liveResultText={
          winner && jokerCard
            ? `${winner.toUpperCase()} WON · Joker ${RANK_LABELS[jokerCard.rank]}`
            : history[0]
              ? `Last Match: ${history[0].toUpperCase()}`
              : 'Waiting for Deal'
        }
        historyItems={history.map((h) => ({
          label: h === 'andar' ? 'ANDAR' : 'BAHAR',
          tone: h === 'andar' ? 'gold' : 'red',
        }))}
        currentStake={totalBet}
        potentialPayout={
          totalBet > 0 ? Number(Math.max(bets.andar * 1.9, bets.bahar * 2).toFixed(2)) : undefined
        }
      />
    </div>
  );
};
