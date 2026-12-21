import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Car,
  Check,
  Cpu,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wallet,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { resolvePublicUrl } from '../lib/calculations';
import {
  DEFAULT_BUDGET_CAP,
  ENGINE_SUPPLIERS,
  TEAM_SPONSORS,
  TeamBolideRecurring,
  TeamDivisionSeasonSheet,
  TeamSeasonSheet,
  cloneSheet,
  computeDivisionTotals,
  computePlannedOperatingCosts,
  computeTeamSheetTotals,
  createNewSingleLeagueSheet,
  didBolideRace,
  getEngineUnitCost,
  getFairDriveBonusForDivisions,
  getGearboxUnitCost,
  getTeamSponsorByName,
  isSheetDrivenSeason,
  setBolideRaceActive,
  sumArr,
  syncTeamSheetFromRaces,
} from '../lib/teamFinancesRules';
import { Team } from '../lib/types';
import { CountryFlag, TeamColorBar } from './SharedUI';

interface TeamFinanceDetailViewProps {
  team: Team;
  sheet: TeamSeasonSheet;
  originalSheet?: TeamSeasonSheet;
  onChangeSheet: (next: TeamSeasonSheet) => void;
  onSyncToTeamAccount: (budgetRemaining: number, currentBalance: number) => Promise<void>;
  onBack: () => void;
}

function formatEuro(value: number): string {
  const formatted = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  return `${value < 0 ? '-' : ''}${formatted} €`;
}

function formatEuroCompact(value: number): string {
  if (value === 0) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const str = Number.isInteger(m)
      ? String(m)
      : m.toFixed(2).replace(/0+$/, '').replace('.', ',');
    return `${sign}${str}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const str = Number.isInteger(k)
      ? String(k)
      : k.toFixed(1).replace(/0+$/, '').replace('.', ',');
    return `${sign}${str}k`;
  }
  return `${sign}${abs} €`;
}

const RACE_COLS = Array.from({ length: 12 }, (_, i) => `R${i + 1}`);

type EditableNumberCellProps = {
  value: number;
  editable: boolean;
  onCommit: (next: number) => void;
  compact?: boolean;
  className?: string;
};

const EditableNumberCell: React.FC<EditableNumberCellProps> = ({
  value,
  editable,
  onCommit,
  compact = false,
  className = '',
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const startEdit = () => {
    if (!editable) return;
    setDraft(String(value));
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    const cleaned = draft.replace(/[^\d.,-]/g, '').replace(',', '.');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      const rounded = Math.round(parsed * 100) / 100;
      if (rounded !== value) onCommit(rounded);
    }
  };

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
        className="w-24 px-1.5 py-0.5 text-right font-mono text-[11px] rounded bg-[#05080B] border border-[#22D3EE] text-white focus:outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      disabled={!editable}
      title={editable ? 'Klicken zum Bearbeiten' : undefined}
      className={`${className} ${
        editable ? 'hover:bg-white/10 hover:ring-1 hover:ring-[#22D3EE]/50 rounded px-1 -mx-1 cursor-pointer' : 'cursor-default'
      }`}
    >
      {compact ? formatEuroCompact(value) : formatEuro(value)}
    </button>
  );
};

interface RaceMatrixRow {
  label: string;
  values: number[];
  note?: string;
  onEditCell?: (raceIdx: number, next: number) => void;
}

const RaceMatrixTable: React.FC<{
  title: string;
  rows: RaceMatrixRow[];
  subtitle?: string;
  editable: boolean;
  headerRight?: React.ReactNode;
}> = ({ title, rows, subtitle, editable, headerRight }) => (
  <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
    <div className="px-4 py-2.5 bg-[#0E1218] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-display text-base font-semibold text-white">{title}</h4>
        {subtitle && <span className="text-[11px] text-slate-400">{subtitle}</span>}
      </div>
      {headerRight}
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-[11px] sm:text-xs text-left tabular-nums">
        <thead className="bg-[#0A0D12] text-slate-400 border-b border-white/8">
          <tr>
            <th className="px-3 py-2 font-semibold sticky left-0 bg-[#0A0D12] z-10 min-w-[160px]">
              Posten
            </th>
            {RACE_COLS.map((c) => (
              <th key={c} className="px-2 py-2 font-medium text-right whitespace-nowrap">
                {c}
              </th>
            ))}
            <th className="px-3 py-2 font-semibold text-right whitespace-nowrap text-white bg-[#0E1218]">
              Gesamt
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/6">
          {rows.map((r) => {
            const total = sumArr(r.values);
            const totalClass =
              total > 0 ? 'text-[#4ADE80]' : total < 0 ? 'text-[#F87171]' : 'text-slate-500';
            return (
              <tr key={r.label} className="hover:bg-white/[0.03]">
                <td className="px-3 py-2 font-medium text-slate-200 sticky left-0 bg-[#12161E] z-10 whitespace-nowrap">
                  <span>{r.label}</span>
                  {r.note && (
                    <span className="ml-1.5 text-[10px] text-amber-400/90 font-normal">
                      {r.note}
                    </span>
                  )}
                </td>
                {r.values.map((v, idx) => (
                  <td key={idx} className="px-2 py-2 text-right font-mono whitespace-nowrap">
                    <EditableNumberCell
                      value={v}
                      compact
                      editable={editable && Boolean(r.onEditCell)}
                      onCommit={(next) => r.onEditCell?.(idx, next)}
                      className={
                        v > 0
                          ? 'text-[#4ADE80]'
                          : v < 0
                          ? 'text-[#F87171]/90'
                          : 'text-slate-600'
                      }
                    />
                  </td>
                ))}
                <td
                  className={`px-3 py-2 text-right font-mono font-semibold whitespace-nowrap bg-[#0E1218]/60 ${totalClass}`}
                >
                  {formatEuro(total)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

type ArrayFieldKey =
  | 'driver1Salary'
  | 'driver2Salary'
  | 'fairDriveDeductions'
  | 'penaltyFines'
  | 'dnfCosts'
  | 'loanExpenses'
  | 'transferExpenses'
  | 'sponsorRaceGoals'
  | 'damageIncome'
  | 'transferIncome'
  | 'loanIncome'
  | 'otherIncome';

type BolideFieldKey = keyof TeamBolideRecurring;

export const TeamFinanceDetailView: React.FC<TeamFinanceDetailViewProps> = ({
  team,
  sheet,
  originalSheet,
  onChangeSheet,
  onSyncToTeamAccount,
  onBack,
}) => {
  const { isAdminMode, races, penalties, drivers, finances, activeSeason, setTeamSponsor } = useLeague();
  const [selectedDiv, setSelectedDiv] = useState<1 | 2>(1);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const sheetDriven = isSheetDrivenSeason(activeSeason);

  const seasonTeamTxs = useMemo(
    () =>
      finances
        .filter(
          (tx) =>
            tx.seasonId === activeSeason.id &&
            tx.entityType === 'team' &&
            (tx.teamId === team.id || tx.driverId === `team-${team.id}`)
        )
        .sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date)),
    [finances, activeSeason.id, team.id]
  );

  const contractSalaryTxs = useMemo(
    () => seasonTeamTxs.filter((tx) => tx.id.startsWith('tx-ctsal-') || tx.category === 'Gehalt'),
    [seasonTeamTxs]
  );

  const txIncome = useMemo(
    () => seasonTeamTxs.filter((tx) => tx.amount > 0).reduce((sum, tx) => sum + tx.amount, 0),
    [seasonTeamTxs]
  );
  const txExpenses = useMemo(
    () =>
      seasonTeamTxs
        .filter((tx) => tx.amount < 0)
        .reduce((sum, tx) => sum + Math.abs(tx.amount), 0),
    [seasonTeamTxs]
  );

  const rawTotals = useMemo(() => computeTeamSheetTotals(sheet), [sheet]);

  const totals = useMemo(() => {
    if (!sheetDriven) return rawTotals;
    const totalIncome = rawTotals.totalIncome + txIncome;
    const totalExpensesAccount = rawTotals.totalExpensesAccount - txExpenses;
    const budgetCapUsed = rawTotals.budgetCapUsed - txExpenses;
    const budgetCapRemaining = rawTotals.budgetCapRemaining - txExpenses;
    const turnover = totalIncome + totalExpensesAccount;
    const currentBalance = Math.round((sheet.balanceBeforeSeason + turnover) * 100) / 100;
    return {
      ...rawTotals,
      totalIncome,
      totalExpensesAccount,
      budgetCapUsed,
      budgetCapRemaining,
      turnover,
      currentBalance,
    };
  }, [rawTotals, sheetDriven, txIncome, txExpenses, sheet.balanceBeforeSeason]);

  const planned = useMemo(
    () =>
      computePlannedOperatingCosts({
        teamId: team.id,
        activeSeason,
        races,
        currentBudgetRemaining: totals.budgetCapRemaining,
        currentBalance: totals.currentBalance,
        sheet,
        preferSheetDivisions: true,
      }),
    [team.id, activeSeason, races, totals.budgetCapRemaining, totals.currentBalance, sheet]
  );

  const activeDivision: TeamDivisionSeasonSheet = useMemo(
    () => sheet.divisions.find((d) => d.division === selectedDiv) ?? sheet.divisions[0],
    [sheet.divisions, selectedDiv]
  );

  const divTotals = useMemo(() => computeDivisionTotals(activeDivision), [activeDivision]);
  const capUsedAbs = Math.abs(totals.budgetCapUsed);
  const capPct =
    sheet.budgetCap > 0 ? Math.min(100, Math.round((capUsedAbs / sheet.budgetCap) * 1000) / 10) : 0;
  const plannedCapAbs = Math.abs(planned.remainingPlannedExpenses);
  const plannedCapPct =
    sheet.budgetCap > 0
      ? Math.min(Math.max(0, 100 - capPct), Math.round((plannedCapAbs / sheet.budgetCap) * 1000) / 10)
      : 0;

  const showFeedback = (msg: string) => {
    setSyncMsg(msg);
    setTimeout(() => setSyncMsg(null), 3200);
  };

  const updateSheet = (mutator: (draft: TeamSeasonSheet) => void) => {
    const draft = cloneSheet(sheet);
    mutator(draft);
    onChangeSheet(draft);
  };

  const updateDivArray = (field: ArrayFieldKey, raceIdx: number, val: number) => {
    updateSheet((draft) => {
      const div = draft.divisions.find((d) => d.division === activeDivision.division);
      if (!div) return;
      div[field][raceIdx] = val;
    });
  };

  const updateBolideCell = (
    bKey: 'bolide1' | 'bolide2',
    field: BolideFieldKey,
    raceIdx: number,
    val: number
  ) => {
    updateSheet((draft) => {
      const div = draft.divisions.find((d) => d.division === activeDivision.division);
      if (!div) return;
      div[bKey][field][raceIdx] = val;
    });
  };

  const toggleBolideRace = (bKey: 'bolide1' | 'bolide2', raceIdx: number) => {
    updateSheet((draft) => {
      const div = draft.divisions.find((d) => d.division === activeDivision.division);
      if (!div) return;
      const active = didBolideRace(div[bKey], raceIdx);
      div[bKey] = setBolideRaceActive(div[bKey], div.division, raceIdx, !active);
    });
  };

  const autoDetectBolidesFromRaces = () => {
    const { sheet: synced, summary } = syncTeamSheetFromRaces(
      sheet,
      team.id,
      activeSeason.id,
      races,
      penalties,
      drivers
    );
    if (summary.racesProcessed === 0) {
      showFeedback(`Noch keine gefahrenen Rennergebnisse für ${activeSeason.name} gefunden.`);
      return;
    }
    onChangeSheet(synced);
    showFeedback(
      `Ausgewertet (${summary.racesProcessed} Renn-Slots): ${summary.dnfCount} DNF/DSQ · ${summary.penaltiesCount} Fair-Drive-Strafen · ${summary.sponsorGoalsHit} Sponsor-Ziele.`
    );
  };

  const handleSyncAccount = async () => {
    await onSyncToTeamAccount(Math.round(totals.budgetCapRemaining), totals.currentBalance);
    showFeedback('Budget & Kontostand ins Teamkonto übernommen.');
  };

  const b1Active = RACE_COLS.map((_, idx) => didBolideRace(activeDivision.bolide1, idx));
  const b2Active = RACE_COLS.map((_, idx) => didBolideRace(activeDivision.bolide2, idx));
  const b1Count = b1Active.filter(Boolean).length;
  const b2Count = b2Active.filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#12161E] border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Zurück zu Finanzen Teams
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {syncMsg && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#4ADE80]">
              <Check className="w-3.5 h-3.5" />
              {syncMsg}
            </span>
          )}
          {isAdminMode && (
            <>
              <button
                type="button"
                onClick={handleSyncAccount}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                Werte ins Teamkonto übernehmen
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSheet(createNewSingleLeagueSheet(sheet));
                  setSelectedDiv(1);
                  showFeedback(
                    `Neue Saison-Vorlage (1 Liga · Budget Cap ${(DEFAULT_BUDGET_CAP / 1_000_000).toFixed(0)} Mio. €) erstellt.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#12161E] border border-[#06B6D4]/40 text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Neue Saison (270M Cap)
              </button>
              {originalSheet && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSheet(cloneSheet(originalSheet));
                    setSelectedDiv(1);
                    showFeedback(
                      isSheetDrivenSeason(activeSeason)
                        ? `Pre-Season-Standard für ${activeSeason.name} wiederhergestellt.`
                        : 'Original-PDF-Stand (Saison 02/26) wiederhergestellt.'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#12161E] border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isSheetDrivenSeason(activeSeason) ? 'Pre-Season Reset' : 'Original-PDF'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {isAdminMode && (
        <div className="rounded-lg bg-[#06B6D4]/10 border border-[#06B6D4]/30 px-4 py-2 text-xs text-[#A5F3FC]">
          Admin-Bearbeitung aktiv: Klicke direkt auf einen beliebigen Betrag oder auf die{' '}
          <strong>Gefahren-Schalter (R1–R12)</strong>, um Daten jederzeit anzupassen. Alle Änderungen
          werden sofort lokal gespeichert und live neu berechnet.
        </div>
      )}

      {/* Team Hero Summary */}
      <div
        className="rounded-xl border border-white/10 overflow-hidden"
        style={{ background: `linear-gradient(125deg, ${team.color}28, #0D1318 65%)` }}
      >
        <div className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <TeamColorBar color={team.color} className="w-1.5 h-12 rounded-full" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <CountryFlag code={team.countryCode} alt={team.countryCode} className="w-5 h-3.5" />
                <span className="font-mono">{sheet.seasonLabel}</span>
                <span className="text-slate-600">·</span>
                <span>TC: {team.principal || 'Frei'}</span>
                <span className="text-slate-600">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#22D3EE]" />
                  Motor:
                  {isAdminMode ? (
                    <select
                      value={sheet.engineSupplier}
                      onChange={(e) => {
                        const nextSupplier = e.target.value;
                        const unitCost = getEngineUnitCost(nextSupplier);
                        updateSheet((d) => {
                          d.engineSupplier = nextSupplier;
                          d.preSeasonExpenses.forEach((p) => {
                            const divFactor = p.division === 2 ? 0.5 : 1;
                            p.enginesCost = Math.round(unitCost * p.enginesCount * divFactor);
                          });
                        });
                      }}
                      className="bg-[#0A0D12] border border-white/15 rounded px-1.5 py-0.5 text-white text-xs"
                    >
                      {ENGINE_SUPPLIERS.map((eng) => (
                        <option key={eng.id} value={eng.name}>
                          {eng.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong className="text-white">{sheet.engineSupplier}</strong>
                  )}
                  / Getriebe:
                  {isAdminMode ? (
                    <select
                      value={sheet.gearboxSupplier}
                      onChange={(e) => {
                        const nextSupplier = e.target.value;
                        const unitCost = getGearboxUnitCost(nextSupplier);
                        updateSheet((d) => {
                          d.gearboxSupplier = nextSupplier;
                          d.preSeasonExpenses.forEach((p) => {
                            const divFactor = p.division === 2 ? 0.5 : 1;
                            p.gearboxesCost = Math.round(unitCost * p.gearboxesCount * divFactor);
                          });
                        });
                      }}
                      className="bg-[#0A0D12] border border-white/15 rounded px-1.5 py-0.5 text-white text-xs"
                    >
                      {ENGINE_SUPPLIERS.map((eng) => (
                        <option key={eng.id} value={eng.name}>
                          {eng.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong className="text-white">{sheet.gearboxSupplier}</strong>
                  )}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight mt-0.5 truncate">
                {sheet.teamName}
              </h2>
            </div>
          </div>
          {team.carSideImageUrl && (
            <img
              src={resolvePublicUrl(team.carSideImageUrl)}
              alt={team.name}
              className="h-14 sm:h-16 object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.75)] pointer-events-none select-none shrink-0"
            />
          )}
        </div>

        {/* 5 Account KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-white/8 bg-[#0B1016]/80 tabular-nums">
          <div className="p-4">
            <div className="text-[11px] text-slate-400">Kontostand vor Season</div>
            <div className="font-mono text-sm sm:text-base font-semibold text-slate-100 mt-1">
              <EditableNumberCell
                value={sheet.balanceBeforeSeason}
                editable={isAdminMode}
                onCommit={(v) =>
                  updateSheet((d) => {
                    d.balanceBeforeSeason = v;
                  })
                }
              />
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-slate-400">Einnahmen gesamt</div>
            <div className="font-mono text-sm sm:text-base font-semibold text-[#4ADE80] mt-1">
              {formatEuro(totals.totalIncome)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-slate-400">Ausgaben (Konto)</div>
            <div className="font-mono text-sm sm:text-base font-semibold text-[#F87171] mt-1">
              {formatEuro(totals.totalExpensesAccount)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-slate-400">Umsatz</div>
            <div
              className={`font-mono text-sm sm:text-base font-semibold mt-1 ${
                totals.turnover >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
              }`}
            >
              {formatEuro(totals.turnover)}
            </div>
          </div>
          <div className="p-4 col-span-2 lg:col-span-1 bg-[#12161E]">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <Wallet className="w-3.5 h-3.5 text-[#22D3EE]" />
              Aktueller Kontostand
            </div>
            <div className="font-mono text-base sm:text-lg font-bold text-[#22D3EE] mt-1">
              {formatEuro(totals.currentBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* Budget Cap Bar + Rules Clarification */}
      <div className="rounded-xl bg-[#12161E] border border-white/10 p-5 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">Budget Cap Auslastung</div>
            <div className="flex flex-wrap items-baseline gap-2.5 mt-1 tabular-nums">
              <span className="font-mono text-lg font-bold text-white">
                {formatEuro(capUsedAbs)}
              </span>
              <span className="text-xs text-slate-400">
                von{' '}
                <EditableNumberCell
                  value={sheet.budgetCap}
                  editable={isAdminMode}
                  onCommit={(v) =>
                    updateSheet((d) => {
                      d.budgetCap = Math.max(0, v);
                    })
                  }
                  className="font-mono text-slate-200"
                />{' '}
                ({capPct.toFixed(1).replace('.', ',')} %)
              </span>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <div className="text-xs text-slate-400">noch übrig (Budget)</div>
            <div
              className={`font-mono text-lg font-bold mt-0.5 ${
                totals.budgetCapRemaining >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
              }`}
            >
              {formatEuro(totals.budgetCapRemaining)}
            </div>
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#0A0D12] overflow-hidden border border-white/5 flex">
          <div
            className={`h-full transition-all ${
              capUsedAbs > sheet.budgetCap
                ? 'bg-[#EF4444]'
                : capPct > 85
                ? 'bg-[#F59E0B]'
                : 'bg-[#06B6D4]'
            }`}
            style={{ width: `${capPct}%` }}
            title={`Bisher verbraucht: ${formatEuro(capUsedAbs)}`}
          />
          {plannedCapPct > 0 && (
            <div
              className={`h-full transition-all ${
                capUsedAbs + plannedCapAbs > sheet.budgetCap
                  ? 'bg-[#EF4444]/60'
                  : 'bg-[#F59E0B]/65'
              }`}
              style={{ width: `${plannedCapPct}%` }}
              title={`Geplante Ausgaben (2 Autos, offene Rennen): ${formatEuro(planned.remainingPlannedExpenses)}`}
            />
          )}
        </div>

        {/* Planned 2-Car Operating Expenses Breakdown for Team Principal */}
        <div className="rounded-lg bg-[#0A0E14] border border-[#F59E0B]/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <CalendarClock className="w-4 h-4 text-[#F59E0B]" />
              <span>Geplante Ausgaben (Logistik, Bremsen, Reifen &amp; Benzin · 2 Autos)</span>
            </div>
            <span className="text-[11px] text-slate-400">
              {planned.remainingRaces > 0
                ? `${planned.remainingRaces} von ${planned.totalPlannedRaces} Rennen noch offen`
                : `Alle ${planned.totalPlannedRaces} Rennen abgeschlossen`}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-lg bg-[#0E131B] border border-white/8 p-3">
              <div className="text-[11px] text-slate-400">Geplante Ausgaben (offen)</div>
              <div className="font-mono text-sm sm:text-base font-bold text-[#FBBF24] mt-1">
                {formatEuro(planned.remainingPlannedExpenses)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {planned.remainingRaces > 0
                  ? `${planned.remainingRaces} Rd. × 2 Autos`
                  : 'Keine offenen Rennen mehr'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E131B] border border-white/8 p-3">
              <div className="text-[11px] text-slate-400">Vorauss. noch frei (Budget)</div>
              <div
                className={`font-mono text-sm sm:text-base font-bold mt-1 ${
                  planned.projectedBudgetRemaining >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}
              >
                {formatEuro(planned.projectedBudgetRemaining)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Wenn beide Autos immer fahren
              </div>
            </div>
            <div className="rounded-lg bg-[#0E131B] border border-white/8 p-3">
              <div className="text-[11px] text-slate-400">Voraussichtl. Kontostand</div>
              <div
                className={`font-mono text-sm sm:text-base font-bold mt-1 ${
                  planned.projectedBalance >= 0 ? 'text-[#22D3EE]' : 'text-[#F87171]'
                }`}
              >
                {formatEuro(planned.projectedBalance)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Nach offenen 2-Auto-Rennen
              </div>
            </div>
            <div className="rounded-lg bg-[#0E131B] border border-white/8 p-3">
              <div className="text-[11px] text-slate-400">Gespart (fehlende Autos)</div>
              <div
                className={`font-mono text-sm sm:text-base font-bold mt-1 ${
                  planned.savedByMissingCars > 0 ? 'text-[#4ADE80]' : 'text-slate-400'
                }`}
              >
                {planned.savedByMissingCars > 0
                  ? `+${formatEuro(planned.savedByMissingCars)}`
                  : '0,00 €'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {planned.missedCarStarts > 0
                  ? `${planned.missedCarStarts}× nicht gestartet`
                  : 'Bisher immer mit 2 Autos'}
              </div>
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-400 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-200">Budget Cap Berechnung:</strong> Inkl.{' '}
            <strong className="text-slate-200">Pre-Season</strong>,{' '}
            <strong className="text-slate-200">Gehälter/DNF/Strafen/Leihen</strong>,{' '}
            <strong className="text-slate-200">Logistik</strong> (nur gefahrene Autos) und{' '}
            <strong className="text-amber-300">
              Fair-Drive-Abzügen ({formatEuro(totals.fairDriveDeductionTotal)})
            </strong>
            . <strong className="text-slate-200">Nicht im Budget Cap:</strong> Post-Season Auktion (
            <strong className="text-slate-300">{formatEuro(sheet.postSeasonExpenses.auction)}</strong>
            ). Fair-Drive-Bonus netto: {formatEuro(getFairDriveBonusForDivisions(sheet.divisions.length))} −{' '}
            {formatEuro(Math.abs(totals.fairDriveDeductionTotal))} ={' '}
            <strong className="text-[#4ADE80]">{formatEuro(sheet.fairDriveBonusNet)}</strong>.
          </span>
        </div>
      </div>

      {/* Pre-Season: Ausgaben & Einnahmen */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 bg-[#0E1218] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-white">Pre-Season Ausgaben</h3>
            <span className="font-mono text-sm font-bold text-[#F87171] tabular-nums">
              {formatEuro(totals.preSeasonExpenseTotal)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left tabular-nums">
              <thead className="bg-[#0A0D12] text-xs text-slate-400 border-b border-white/8">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Division</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Gehälter Angestellte</th>
                  <th className="px-3 py-2.5 font-semibold text-right">2× Boliden</th>
                  <th className="px-3 py-2.5 font-semibold text-right">6× Motoren</th>
                  <th className="px-3 py-2.5 font-semibold text-right">4× Getriebe</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Summe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {sheet.preSeasonExpenses.map((p, idx) => {
                  const rowSum = p.staffSalary + p.carsCost + p.enginesCost + p.gearboxesCost;
                  return (
                    <tr key={p.division} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-2.5 font-medium text-white whitespace-nowrap">
                        Division {p.division}
                      </td>
                      {(['staffSalary', 'carsCost', 'enginesCost', 'gearboxesCost'] as const).map(
                        (k) => (
                          <td
                            key={k}
                            className="px-3 py-2.5 text-right font-mono text-[#F87171] whitespace-nowrap"
                          >
                            <EditableNumberCell
                              value={p[k]}
                              editable={isAdminMode}
                              onCommit={(v) =>
                                updateSheet((d) => {
                                  d.preSeasonExpenses[idx][k] = v;
                                })
                              }
                            />
                          </td>
                        )
                      )}
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#F87171] whitespace-nowrap">
                        {formatEuro(rowSum)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#0E1218] border-b border-white/10 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-white">Pre-Season Einnahmen</h3>
            <span className="font-mono text-sm font-bold text-[#4ADE80] tabular-nums">
              {formatEuro(totals.preSeasonIncomeTotal)}
            </span>
          </div>
          <div className="divide-y divide-white/6 text-xs sm:text-sm tabular-nums flex-1">
            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <span className="text-slate-300">Fair Drive Bonuszahlung (netto)</span>
              <span className="font-mono font-semibold text-[#4ADE80]">
                <EditableNumberCell
                  value={sheet.fairDriveBonusNet}
                  editable={isAdminMode}
                  onCommit={(v) =>
                    updateSheet((d) => {
                      d.fairDriveBonusNet = v;
                    })
                  }
                />
              </span>
            </div>
            {sheet.divisions.map((d, dIdx) => (
              <div key={d.division} className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-slate-300 flex items-center gap-1.5 flex-wrap">
                  <span>Sofortz. Div {d.division}</span>
                  {isAdminMode ? (
                    <select
                      value={d.sponsorName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        const sponsorRule = getTeamSponsorByName(nextName);
                        updateSheet((draft) => {
                          draft.divisions[dIdx].sponsorName = nextName;
                          draft.divisions[dIdx].sponsorUpfront = sponsorRule
                            ? sponsorRule.upfrontPayment
                            : 0;
                        });
                        if (d.division === 1 || sheet.divisions.length === 1) {
                          void setTeamSponsor(team.id, nextName === '—' ? '' : nextName, activeSeason.id);
                        }
                      }}
                      className="bg-[#0A0D12] border border-white/15 rounded px-1.5 py-0.5 text-white text-xs"
                    >
                      <option value="—">—</option>
                      {TEAM_SPONSORS.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-slate-400">({d.sponsorName})</span>
                  )}
                </span>
                <span className="font-mono font-semibold text-[#4ADE80]">
                  <EditableNumberCell
                    value={d.sponsorUpfront}
                    editable={isAdminMode}
                    onCommit={(v) =>
                      updateSheet((draft) => {
                        draft.divisions[dIdx].sponsorUpfront = v;
                      })
                    }
                  />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Season Breakdown by Division */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-xl font-bold text-white">
              Season-Verlauf (Race 1–12)
            </h3>
            <span className="text-xs text-slate-400">
              · Sponsor: <strong className="text-white">{activeDivision.sponsorName}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && (
              <button
                type="button"
                onClick={autoDetectBolidesFromRaces}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#12161E] border border-[#06B6D4]/40 text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer"
              >
                <Car className="w-3.5 h-3.5" />
                Komplett aus Rennen auswerten
              </button>
            )}
            {sheet.divisions.length > 1 && (
              <div className="inline-flex items-center p-1 bg-[#12161E] border border-white/10 rounded-lg">
                {sheet.divisions.map((d) => (
                  <button
                    key={d.division}
                    type="button"
                    onClick={() => setSelectedDiv(d.division)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      selectedDiv === d.division
                        ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    Division {d.division}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Division quick summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="rounded-lg bg-[#12161E] border border-white/8 p-3">
            <div className="text-slate-400">Einmalzahlungen (ohne FD)</div>
            <div className="font-mono text-sm font-semibold text-[#F87171] mt-1">
              {formatEuro(divTotals.onceNoFd)}
            </div>
          </div>
          <div className="rounded-lg bg-[#12161E] border border-white/8 p-3">
            <div className="text-slate-400">Fair Drive (Budget Cap)</div>
            <div className="font-mono text-sm font-semibold text-amber-400 mt-1">
              {formatEuro(divTotals.fairDrive)}
            </div>
          </div>
          <div className="rounded-lg bg-[#12161E] border border-white/8 p-3">
            <div className="text-slate-400">
              Wiederkehrend ({b1Count} + {b2Count} Einsätze)
            </div>
            <div className="font-mono text-sm font-semibold text-[#F87171] mt-1">
              {formatEuro(divTotals.recurring)}
            </div>
          </div>
          <div className="rounded-lg bg-[#12161E] border border-white/8 p-3">
            <div className="text-slate-400">Season Einnahmen Div {activeDivision.division}</div>
            <div className="font-mono text-sm font-semibold text-[#4ADE80] mt-1">
              {formatEuro(divTotals.income)}
            </div>
          </div>
        </div>

        {/* Automatisch verbuchte Vertragsgehälter & Team-Buchungen der Saison */}
        {sheetDriven && seasonTeamTxs.length > 0 && (
          <div className="rounded-xl bg-[#12161E] border border-[#06B6D4]/30 overflow-hidden">
            <div className="px-4 py-3 bg-[#0E1218] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-semibold text-white">
                  Verbuchte Vertragsgehälter &amp; Team-Buchungen ({activeSeason.name})
                </h4>
                <p className="text-[11px] text-slate-400">
                  Automatisch aus Verträgen, Leihen &amp; Buchungen erfasst — bereits oben im Budget Cap &amp; Kontostand abgezogen (nicht doppelt bei Gehalt Fahrer 1/2 eintragen).
                </p>
              </div>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  txIncome - txExpenses >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}
              >
                {formatEuro(txIncome - txExpenses)}
              </span>
            </div>
            <div className="divide-y divide-white/6 text-xs tabular-nums">
              {seasonTeamTxs.map((tx) => (
                <div
                  key={tx.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">{tx.date}</span>
                    <span className="text-[11px] font-medium text-[#22D3EE] shrink-0">
                      {tx.category}
                    </span>
                    <span className="text-slate-200 truncate">{tx.description}</span>
                  </div>
                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      tx.amount >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                    }`}
                  >
                    {tx.amount > 0 ? `+${formatEuro(tx.amount)}` : formatEuro(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <RaceMatrixTable
          editable={isAdminMode}
          title={`Division ${activeDivision.division} · Season Ausgaben (Einmalzahlungen)`}
          rows={[
            {
              label: 'Gehalt Fahrer 1',
              note:
                sheetDriven && activeDivision.division === 1 && contractSalaryTxs[0]
                  ? `über Vertrag: ${contractSalaryTxs[0].description.replace(/^Fahrergehalt\s+/i, '')} (${formatEuroCompact(contractSalaryTxs[0].amount)})`
                  : undefined,
              values: activeDivision.driver1Salary,
              onEditCell: (i, v) => updateDivArray('driver1Salary', i, v),
            },
            {
              label: 'Gehalt Fahrer 2',
              note:
                sheetDriven && activeDivision.division === 1 && contractSalaryTxs[1]
                  ? `über Vertrag: ${contractSalaryTxs[1].description.replace(/^Fahrergehalt\s+/i, '')} (${formatEuroCompact(contractSalaryTxs[1].amount)})`
                  : undefined,
              values: activeDivision.driver2Salary,
              onEditCell: (i, v) => updateDivArray('driver2Salary', i, v),
            },
            {
              label: 'Fair Drive',
              values: activeDivision.fairDriveDeductions,
              note: '(Bonus & Cap)',
              onEditCell: (i, v) => updateDivArray('fairDriveDeductions', i, v),
            },
            {
              label: 'Strafzahlungen',
              values: activeDivision.penaltyFines,
              onEditCell: (i, v) => updateDivArray('penaltyFines', i, v),
            },
            {
              label: 'DNF-Kosten',
              values: activeDivision.dnfCosts,
              onEditCell: (i, v) => updateDivArray('dnfCosts', i, v),
            },
            {
              label: 'Leihen',
              values: activeDivision.loanExpenses,
              onEditCell: (i, v) => updateDivArray('loanExpenses', i, v),
            },
            {
              label: 'Transfer',
              values: activeDivision.transferExpenses,
              onEditCell: (i, v) => updateDivArray('transferExpenses', i, v),
            },
          ]}
        />

        {(['bolide1', 'bolide2'] as const).map((bKey, bIdx) => {
          const activeFlags = bKey === 'bolide1' ? b1Active : b2Active;
          const activeCount = bKey === 'bolide1' ? b1Count : b2Count;
          const bolideTotal = bKey === 'bolide1' ? divTotals.b1 : divTotals.b2;
          return (
            <RaceMatrixTable
              key={bKey}
              editable={isAdminMode}
              title={`Division ${activeDivision.division} · Wiederkehrende Zahlungen Bolide ${bIdx + 1}`}
              subtitle={`${activeCount}/12 Rennen gefahren · Summe: ${formatEuro(bolideTotal)}`}
              headerRight={
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-slate-400 mr-1">Gefahren:</span>
                  {RACE_COLS.map((c, idx) => (
                    <button
                      key={c}
                      type="button"
                      disabled={!isAdminMode}
                      onClick={() => toggleBolideRace(bKey, idx)}
                      title={
                        isAdminMode
                          ? `${c}: ${activeFlags[idx] ? 'Aktiv – klicken zum Deaktivieren (0 €)' : 'Nicht gefahren – klicken zum Aktivieren'}`
                          : undefined
                      }
                      className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                        activeFlags[idx]
                          ? 'bg-[#22C55E]/20 border-[#22C55E]/50 text-[#4ADE80]'
                          : 'bg-[#0A0D12] border-white/10 text-slate-500'
                      } ${isAdminMode ? 'cursor-pointer hover:border-[#22D3EE]' : 'cursor-default'}`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              }
              rows={[
                {
                  label: 'Logistik',
                  values: activeDivision[bKey].logistics,
                  onEditCell: (i, v) => updateBolideCell(bKey, 'logistics', i, v),
                },
                {
                  label: 'Bremsen',
                  values: activeDivision[bKey].brakes,
                  onEditCell: (i, v) => updateBolideCell(bKey, 'brakes', i, v),
                },
                {
                  label: 'Reifen',
                  values: activeDivision[bKey].tires,
                  onEditCell: (i, v) => updateBolideCell(bKey, 'tires', i, v),
                },
                {
                  label: 'Benzin',
                  values: activeDivision[bKey].fuel,
                  onEditCell: (i, v) => updateBolideCell(bKey, 'fuel', i, v),
                },
              ]}
            />
          );
        })}

        <RaceMatrixTable
          editable={isAdminMode}
          title={`Division ${activeDivision.division} · Season Einnahmen`}
          rows={[
            {
              label: 'Sponsor – Rennziele',
              values: activeDivision.sponsorRaceGoals,
              onEditCell: (i, v) => updateDivArray('sponsorRaceGoals', i, v),
            },
            {
              label: 'Schadenszahlungen',
              values: activeDivision.damageIncome,
              onEditCell: (i, v) => updateDivArray('damageIncome', i, v),
            },
            {
              label: 'Transfers',
              values: activeDivision.transferIncome,
              onEditCell: (i, v) => updateDivArray('transferIncome', i, v),
            },
            {
              label: 'Leihen',
              values: activeDivision.loanIncome,
              onEditCell: (i, v) => updateDivArray('loanIncome', i, v),
            },
            {
              label: 'Sonstiges',
              values: activeDivision.otherIncome,
              onEditCell: (i, v) => updateDivArray('otherIncome', i, v),
            },
          ]}
        />
      </div>

      {/* Post-Season: Ausgaben & Einnahmen */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#0E1218] border-b border-white/10 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-white">Post-Season Ausgaben</h3>
            <span className="font-mono text-sm font-bold text-[#F87171] tabular-nums">
              {formatEuro(totals.postSeasonExpenseTotal)}
            </span>
          </div>
          <div className="divide-y divide-white/6 text-xs sm:text-sm tabular-nums flex-1">
            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <span className="text-slate-300">Überziehung Budget Cap</span>
              <span className="font-mono text-[#F87171]">
                <EditableNumberCell
                  value={sheet.postSeasonExpenses.budgetCapOverrun}
                  editable={isAdminMode}
                  onCommit={(v) =>
                    updateSheet((d) => {
                      d.postSeasonExpenses.budgetCapOverrun = v;
                    })
                  }
                />
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-slate-300">Auktion</div>
                <div className="text-[10px] text-slate-500">zählt nicht ins Budget Cap</div>
              </div>
              <span className="font-mono text-[#F87171]">
                <EditableNumberCell
                  value={sheet.postSeasonExpenses.auction}
                  editable={isAdminMode}
                  onCommit={(v) =>
                    updateSheet((d) => {
                      d.postSeasonExpenses.auction = v;
                    })
                  }
                />
              </span>
            </div>
          </div>
        </div>

        <div className="xl:col-span-2 rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 bg-[#0E1218] border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#F59E0B]" />
              <h3 className="font-display text-lg font-semibold text-white">
                Post-Season Einnahmen
              </h3>
            </div>
            <span className="font-mono text-sm font-bold text-[#4ADE80] tabular-nums">
              {formatEuro(totals.postSeasonIncomeTotal)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 divide-white/6 text-xs sm:text-sm tabular-nums">
            {(
              [
                ['kwmPrize', 'K-WM', 'sm:border-r sm:border-b'],
                ['fwmPrize', 'F-WM', 'sm:border-b lg:border-r'],
                ['sponsorSeasonGoal', 'Sponsor – Saisonziel', 'sm:border-r lg:border-r-0 sm:border-b'],
                ['fairDriveChampionAward', 'Fair Drive Champion Award', 'lg:border-r'],
                ['driverOfTheDayAward', 'Driver of the Day Award', 'sm:border-r'],
                ['fastestLapAward', 'Fastest Lap Award', ''],
              ] as const
            ).map(([field, label, borderCls]) => {
              const val = sheet.postSeasonIncome[field];
              return (
                <div key={field} className={`p-4 border-white/6 ${borderCls}`}>
                  <div className="text-slate-400 text-xs">{label}</div>
                  <div
                    className={`font-mono font-semibold mt-1 ${
                      val > 0 ? 'text-[#4ADE80]' : 'text-slate-300'
                    }`}
                  >
                    <EditableNumberCell
                      value={val}
                      editable={isAdminMode}
                      onCommit={(v) =>
                        updateSheet((d) => {
                          d.postSeasonIncome[field] = v;
                        })
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
