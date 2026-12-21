import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Gavel, ShieldAlert } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { formatCurrency } from '../lib/calculations';
import { loadTeamSeasonSheetsForSeason } from '../lib/teamFinancesRules';
import { ModalShell, TeamColorBar } from './SharedUI';

interface TeamAuctionModalProps {
  open: boolean;
  onClose: () => void;
}

export const TeamAuctionModal: React.FC<TeamAuctionModalProps> = ({ open, onClose }) => {
  const { teams, activeSeason, executeTeamAuction } = useLeague();

  const [buyerTeamId, setBuyerTeamId] = useState('');
  const [targetTeamId, setTargetTeamId] = useState('');
  const [auctionPrice, setAuctionPrice] = useState('400000000');
  const [mode, setMode] = useState<'swap' | 'buy_free'>('swap');
  const [swapBalances, setSwapBalances] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setBuyerTeamId(teams[0]?.id ?? '');
    setTargetTeamId(teams[1]?.id ?? '');
    setAuctionPrice('400000000');
    setMode('swap');
    setSwapBalances(true);
    setBusy(false);
    setError('');
  }, [open, teams]);

  const sheets = useMemo(
    () => loadTeamSeasonSheetsForSeason(activeSeason, teams),
    [activeSeason, teams]
  );

  const buyerTeam = teams.find((t) => t.id === buyerTeamId);
  const targetTeam = teams.find((t) => t.id === targetTeamId);
  const priceNum = Math.max(0, Math.round((Number(auctionPrice) || 0) * 100) / 100);

  const buyerStart = buyerTeam
    ? (sheets[buyerTeam.id]?.balanceBeforeSeason ?? buyerTeam.balance ?? buyerTeam.baseBudget)
    : 0;
  const targetStart = targetTeam
    ? (sheets[targetTeam.id]?.balanceBeforeSeason ?? targetTeam.balance ?? targetTeam.baseBudget)
    : 0;

  const buyerAfterAuction = Math.round((buyerStart - priceNum) * 100) / 100;
  const nextTargetStart = swapBalances ? buyerAfterAuction : targetStart;
  const nextBuyerStart = swapBalances ? targetStart : buyerAfterAuction;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyerTeam || !targetTeam) {
      setError('Bitte Käufer-Team und Ziel-Team auswählen.');
      return;
    }
    if (buyerTeam.id === targetTeam.id) {
      setError('Käufer-Team und Ziel-Team müssen unterschiedlich sein.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setError('Bitte einen gültigen Auktionsbetrag eingeben.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const ok = await executeTeamAuction({
        buyerTeamId: buyerTeam.id,
        targetTeamId: targetTeam.id,
        auctionPrice: priceNum,
        mode,
        swapBalances,
      });
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Team-Auktion / Team kaufen"
      subtitle={`${activeSeason.name} · Auktionsbetrag geht nur vom Kontostand runter (nicht ins Budget Cap)`}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 px-3.5 py-2 text-xs text-[#FCA5A5]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Art des Kaufs */}
        <div className="space-y-1.5">
          <div className="text-xs text-slate-300 font-medium">Art der Übernahme</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('swap')}
              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                mode === 'swap'
                  ? 'bg-[#EAB308]/15 border-[#EAB308] text-white'
                  : 'bg-[#090E13] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#FDE047]" />
                <span>Kauf mit TC-Tausch</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Beide Teamchefs tauschen das Team &amp; nehmen ihren Kontostand mit
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode('buy_free')}
              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                mode === 'buy_free'
                  ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-white'
                  : 'bg-[#090E13] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Gavel className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span>Freies Team kaufen</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Käufer-TC übernimmt Ziel-Team; bisheriges Team wird als „Frei“ markiert
              </div>
            </button>
          </div>
        </div>

        {/* Team-Auswahl */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Käufer (aktuelles Team des TC) *
            </label>
            <select
              value={buyerTeamId}
              onChange={(e) => setBuyerTeamId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#090E13] border border-white/12 text-white focus:outline-none focus:border-[#EAB308]"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (TC: {t.principal || 'Frei'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Gekauftes Ziel-Team *
            </label>
            <select
              value={targetTeamId}
              onChange={(e) => setTargetTeamId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#090E13] border border-white/12 text-white focus:outline-none focus:border-[#EAB308]"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (TC: {t.principal || 'Frei'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Auktionsbetrag & Kontostand-Mitnahme */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Auktionspreis (€) *
            </label>
            <input
              type="number"
              min={0}
              step={1}
              required
              value={auctionPrice}
              onChange={(e) => setAuctionPrice(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#090E13] border border-white/12 text-white focus:outline-none focus:border-[#EAB308]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-200 rounded-lg bg-[#090E13] border border-white/[0.08] px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={swapBalances}
              onChange={(e) => setSwapBalances(e.target.checked)}
              className="accent-[#EAB308]"
            />
            <span>Kontostände beim TC-Wechsel mitnehmen (Standard)</span>
          </label>
        </div>

        {/* Live-Vorschau Vorher -> Nachher */}
        {buyerTeam && targetTeam && buyerTeam.id !== targetTeam.id && (
          <div className="rounded-xl bg-[#090E13] border border-[#EAB308]/30 p-3.5 space-y-3 text-xs tabular-nums">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-[0.1em] text-[#FDE047]">
                Vorschau nach Auktion ({activeSeason.code})
              </span>
              <span className="text-slate-400">Budget Cap beider Teams: unverändert</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Target Team (newly bought) */}
              <div className="rounded-lg bg-[#0D1318] border border-white/[0.08] p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <TeamColorBar color={targetTeam.color} className="w-1 h-5 rounded-full shrink-0" />
                  <span className="font-semibold text-white truncate">{targetTeam.name}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Neuer TC:{' '}
                  <strong className="text-[#22D3EE]">
                    {buyerTeam.principal || 'Frei'}
                  </strong>
                </div>
                <div className="text-[11px] text-slate-400">
                  Start-Kontostand:{' '}
                  <span className="font-mono font-semibold text-white">
                    {formatCurrency(nextTargetStart)}
                  </span>
                </div>
                {swapBalances && (
                  <div className="text-[10px] text-slate-500 font-mono">
                    ({formatCurrency(buyerStart)} − {formatCurrency(priceNum)})
                  </div>
                )}
              </div>

              {/* Buyer's old Team */}
              <div className="rounded-lg bg-[#0D1318] border border-white/[0.08] p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <TeamColorBar color={buyerTeam.color} className="w-1 h-5 rounded-full shrink-0" />
                  <span className="font-semibold text-white truncate">{buyerTeam.name}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Neuer TC:{' '}
                  <strong className="text-slate-200">
                    {mode === 'swap' ? (targetTeam.principal || 'Frei') : 'Frei'}
                  </strong>
                </div>
                <div className="text-[11px] text-slate-400">
                  Start-Kontostand:{' '}
                  <span className="font-mono font-semibold text-white">
                    {formatCurrency(nextBuyerStart)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {swapBalances
                    ? `(unverändert von ${targetTeam.shortName})`
                    : `(${formatCurrency(buyerStart)} − ${formatCurrency(priceNum)})`}
                </div>
              </div>
            </div>

            {buyerAfterAuction < 0 && (
              <div className="text-[11px] text-[#FCA5A5]">
                Hinweis: Der Kontostand nach der Auktion liegt im Minus ({formatCurrency(buyerAfterAuction)}).
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={busy || !buyerTeam || !targetTeam || buyerTeam.id === targetTeam.id}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#090D12] hover:bg-[#FACC15] disabled:opacity-50 cursor-pointer"
          >
            <Gavel className="w-3.5 h-3.5" />
            <span>{busy ? 'Wird verbucht …' : 'Team-Auktion jetzt durchführen'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
