import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  CalendarClock,
  Cpu,
  FileSpreadsheet,
  Gavel,
  Handshake,
  Landmark,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLeague } from '../context/LeagueContext';
import { resolvePublicUrl } from '../lib/calculations';
import {
  BUDGET_CAP_EXCLUDED_ITEMS,
  BUDGET_CAP_INCLUDED_ITEMS,
  DEFAULT_BUDGET_CAP,
  ENGINE_COST_RULE_TEXT,
  ENGINE_SUPPLIERS,
  FAIR_DRIVE_BONUS,
  FAIR_DRIVE_BONUS_SINGLE_LEAGUE,
  FAIR_DRIVE_PENALTY_FEE,
  FAIR_DRIVE_RULE_TEXT,
  FWM_PRIZE_MONEY,
  FWM_PRIZE_RULE_TEXT,
  GEARBOX_SUPPLIERS,
  KWM_PRIZE_MONEY,
  LEGACY_BUDGET_CAP,
  SPONSOR_DEADLINE_RULE_TEXT,
  TEAM_COST_STANDARDS,
  TEAM_PDF_COST_PROFILES,
  TEAM_SPONSORS,
  TeamPlannedExpensesSummary,
  TeamSeasonSheet,
  cloneSheet,
  computeEffectiveTeamFinanceSummary,
  computePlannedOperatingCosts,
  createDefaultSheetForSeason,
  isSheetDrivenSeason,
  loadTeamSeasonSheetsForSeason,
  saveTeamSeasonSheetsForSeason,
} from '../lib/teamFinancesRules';
import { FinanceCategory, Team } from '../lib/types';
import { CountryFlag, ModalShell, SectionHeader, TeamColorBar } from './SharedUI';
import { TeamFinanceDetailView } from './TeamFinanceDetailView';
import { TeamAuctionModal } from './TeamAuctionModal';

type SortKey =
  | 'name'
  | 'income'
  | 'expenses'
  | 'budget'
  | 'planned'
  | 'projectedBudget'
  | 'turnover'
  | 'balance';

interface TeamFinanceRow {
  team: Team;
  income: number;
  expenses: number;
  budget: number;
  turnover: number;
  balance: number;
  planned: TeamPlannedExpensesSummary;
}

const TEAM_CATEGORIES: FinanceCategory[] = [
  'Startguthaben',
  'Gutschrift',
  'Sponsor',
  'Gehalt',
  'Punkte-Prämie',
  'Leihvertrag',
  'Strafe',
  'Gebühr',
];

const EXPENSE_DEFAULT_CATEGORIES: FinanceCategory[] = ['Lizenzkosten', 'Strafe', 'Gebühr'];

function formatEuroFull(value: number): string {
  const formatted = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  return `${value < 0 ? '-' : ''}${formatted} €`;
}

function formatEuroCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${value < 0 ? '-' : ''}${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} Mrd. €`;
  }
  if (abs >= 1_000_000) {
    return `${value < 0 ? '-' : ''}${(abs / 1_000_000).toFixed(1).replace('.', ',')} Mio. €`;
  }
  return formatEuroFull(value);
}

export const TeamFinancesView: React.FC = () => {
  const { teams, finances, races, activeSeason, isAdminMode, upsertTeam, addTransaction, deleteTransaction } = useLeague();
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'cards' | 'table' | 'rules'>('cards');
  const [selectedDetailTeamId, setSelectedDetailTeamId] = useState<string | null>(null);
  const [auctionOpen, setAuctionOpen] = useState(false);
  const [teamSheets, setTeamSheets] = useState<Record<string, TeamSeasonSheet>>(() =>
    loadTeamSeasonSheetsForSeason(activeSeason, teams)
  );
  const [sortKey, setSortKey] = useState<SortKey>('balance');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setTeamSheets(loadTeamSeasonSheetsForSeason(activeSeason, teams));
  }, [activeSeason, teams]);

  const sheetDrivenSeason = isSheetDrivenSeason(activeSeason);

  const updateTeamSheet = (teamId: string, next: TeamSeasonSheet) => {
    setTeamSheets((prev) => {
      const merged = { ...prev, [teamId]: next };
      saveTeamSeasonSheetsForSeason(activeSeason.id, merged);
      return merged;
    });
  };

  // Admin edit balance / budget modal
  const [editTeam, setEditTeam] = useState<Team | null>(null);
  const [editBudget, setEditBudget] = useState('');
  const [editBalance, setEditBalance] = useState('');

  // Admin transaction modal
  const [txTeamId, setTxTeamId] = useState<string | null>(null);
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txCategory, setTxCategory] = useState<FinanceCategory>('Sponsor');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));

  const rows = useMemo<TeamFinanceRow[]>(() => {
    return teams.map((team) => {
      const sheet = teamSheets[team.id];
      const summary = computeEffectiveTeamFinanceSummary({
        team,
        activeSeason,
        finances,
        sheet,
      });
      const planned = computePlannedOperatingCosts({
        teamId: team.id,
        activeSeason,
        races,
        currentBudgetRemaining: summary.budget,
        currentBalance: summary.balance,
        sheet,
      });
      return {
        team,
        income: summary.income,
        expenses: summary.expenses,
        budget: summary.budget,
        turnover: summary.turnover,
        balance: summary.balance,
        planned,
      };
    });
  }, [teams, finances, races, activeSeason, teamSheets]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.team.name.localeCompare(b.team.name, 'de');
          break;
        case 'income':
          cmp = a.income - b.income;
          break;
        case 'expenses':
          cmp = a.expenses - b.expenses;
          break;
        case 'budget':
          cmp = a.budget - b.budget;
          break;
        case 'planned':
          cmp = Math.abs(a.planned.remainingPlannedExpenses) - Math.abs(b.planned.remainingPlannedExpenses);
          break;
        case 'projectedBudget':
          cmp = a.planned.projectedBudgetRemaining - b.planned.projectedBudgetRemaining;
          break;
        case 'turnover':
          cmp = a.turnover - b.turnover;
          break;
        case 'balance':
          cmp = a.balance - b.balance;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  const kpis = useMemo(() => {
    const samplePlanned = rows[0]?.planned;
    return {
      totalBalance: rows.reduce((s, r) => s + r.balance, 0),
      totalBudget: rows.reduce((s, r) => s + r.budget, 0),
      totalIncome: rows.reduce((s, r) => s + r.income, 0),
      totalExpenses: rows.reduce((s, r) => s + r.expenses, 0),
      totalTurnover: rows.reduce((s, r) => s + r.turnover, 0),
      totalPlannedRemaining: rows.reduce((s, r) => s + r.planned.remainingPlannedExpenses, 0),
      totalProjectedBudget: rows.reduce((s, r) => s + r.planned.projectedBudgetRemaining, 0),
      totalSavedByMissingCars: rows.reduce((s, r) => s + r.planned.savedByMissingCars, 0),
      remainingRacesPerTeam: samplePlanned?.remainingRaces ?? 0,
      plannedPerTeamFull: samplePlanned?.fullSeasonTwoCarCost ?? 0,
    };
  }, [rows]);

  const chartData = useMemo(
    () =>
      [...rows]
        .sort((a, b) => b.balance - a.balance)
        .map((r) => ({
          name: r.team.shortName,
          fullName: r.team.name,
          balanceMio: Math.round((r.balance / 1_000_000) * 10) / 10,
          turnoverMio: Math.round((r.turnover / 1_000_000) * 10) / 10,
          color: r.team.color,
        })),
    [rows]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const SortIcon: React.FC<{ col: SortKey }> = ({ col }) => {
    if (sortKey !== col) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#22D3EE]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#22D3EE]" />
    );
  };

  const openEditModal = (row: TeamFinanceRow) => {
    setEditTeam(row.team);
    const activeSheet = teamSheets[row.team.id];
    if (sheetDrivenSeason && activeSheet) {
      setEditBudget(String(activeSheet.budgetCap));
      setEditBalance(String(activeSheet.balanceBeforeSeason));
    } else {
      setEditBudget(String(row.budget));
      setEditBalance(String(row.balance));
    }
  };

  const handleSaveTeamValues = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTeam) return;
    const nextBudget = Number(editBudget.replace(',', '.'));
    const nextBalance = Number(editBalance.replace(',', '.'));
    const activeSheet = teamSheets[editTeam.id];
    if (sheetDrivenSeason && activeSheet) {
      const draft = cloneSheet(activeSheet);
      if (Number.isFinite(nextBudget) && nextBudget >= 0) {
        draft.budgetCap = Math.round(nextBudget);
      }
      if (Number.isFinite(nextBalance)) {
        draft.balanceBeforeSeason = Math.round(nextBalance * 100) / 100;
      }
      updateTeamSheet(editTeam.id, draft);
    } else {
      await upsertTeam({
        ...editTeam,
        baseBudget: Number.isFinite(nextBudget) && nextBudget >= 0 ? Math.round(nextBudget) : editTeam.baseBudget,
        balance: Number.isFinite(nextBalance) ? Math.round(nextBalance * 100) / 100 : editTeam.balance,
      });
    }
    setEditTeam(null);
  };

  const openTxModal = (teamId: string) => {
    setTxTeamId(teamId);
    setTxType('income');
    setTxCategory('Sponsor');
    setTxAmount('');
    setTxDesc('');
    setTxDate(new Date().toISOString().slice(0, 10));
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txTeamId) return;
    const raw = Math.abs(Math.round(Number(txAmount.replace(/[^\d.]/g, '')) || 0));
    if (raw <= 0) return;
    await addTransaction({
      driverId: `team-${txTeamId}`,
      teamId: txTeamId,
      entityType: 'team',
      seasonId: activeSeason.id,
      category: txCategory,
      amount: txType === 'income' ? raw : -raw,
      description: txDesc.trim() || `${txCategory} (${txType === 'income' ? 'Einnahme' : 'Ausgabe'})`,
      date: txDate,
    });
    setTxTeamId(null);
  };

  const txTargetTeam = useMemo(
    () => (txTeamId ? teams.find((t) => t.id === txTeamId) ?? null : null),
    [txTeamId, teams]
  );

  const selectedDetailTeam = useMemo(
    () => (selectedDetailTeamId ? teams.find((t) => t.id === selectedDetailTeamId) ?? null : null),
    [selectedDetailTeamId, teams]
  );

  if (selectedDetailTeam && teamSheets[selectedDetailTeam.id]) {
    return (
      <TeamFinanceDetailView
        team={selectedDetailTeam}
        sheet={teamSheets[selectedDetailTeam.id]}
        originalSheet={createDefaultSheetForSeason(selectedDetailTeam, activeSeason)}
        onChangeSheet={(next) => updateTeamSheet(selectedDetailTeam.id, next)}
        onSyncToTeamAccount={async (budgetRemaining, currentBalance) => {
          await upsertTeam({
            ...selectedDetailTeam,
            baseBudget: budgetRemaining,
            balance: currentBalance,
          });
        }}
        onBack={() => setSelectedDetailTeamId(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Finanzen Teams"
        subtitle={`Vermögen, Budgets, Einnahmen, Ausgaben & Umsatz aller 11 Teams · ${activeSeason.name}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && teams.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setAuctionOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308]/15 border border-[#EAB308]/45 text-[#FDE047] hover:bg-[#EAB308]/25 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Gavel className="w-3.5 h-3.5" />
                  Team-Auktion / Kauf
                </button>
                <button
                  type="button"
                  onClick={() => openTxModal(teams[0].id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Team-Buchung
                </button>
              </>
            )}
            <div className="inline-flex items-center p-1 bg-[#12161E] border border-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Karten
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Tabelle
              </button>
              <button
                type="button"
                onClick={() => setViewMode('rules')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  viewMode === 'rules'
                    ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Regelwerk
              </button>
            </div>
          </div>
        }
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl bg-[#12161E] border border-[#06B6D4]/30 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Gesamt-Vermögen</span>
            <Landmark className="w-4 h-4 text-[#22D3EE]" />
          </div>
          <div className="font-mono text-lg sm:text-xl font-semibold text-white mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalBalance)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Summe aller Kontostände</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Rest-Budget gesamt</div>
          <div className="font-mono text-lg sm:text-xl font-semibold text-[#4ADE80] mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalBudget)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">11 Teams</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Gesamt-Einnahmen</div>
          <div className="font-mono text-lg sm:text-xl font-semibold text-[#4ADE80] mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalIncome)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Saison {activeSeason.code}</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Gesamt-Ausgaben</div>
          <div className="font-mono text-lg sm:text-xl font-semibold text-[#F87171] mt-2 tabular-nums">
            -{formatEuroCompact(kpis.totalExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Saison {activeSeason.code}</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-[#F59E0B]/30 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Geplante Ausgaben</span>
            <CalendarClock className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="font-mono text-lg sm:text-xl font-semibold text-[#FBBF24] mt-2 tabular-nums">
            {kpis.remainingRacesPerTeam > 0
              ? formatEuroCompact(kpis.totalPlannedRemaining)
              : '0,00 €'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {kpis.remainingRacesPerTeam > 0
              ? `${kpis.remainingRacesPerTeam} offene Rd./Team (2 Autos)`
              : `Saison beendet · gespart: +${formatEuroCompact(kpis.totalSavedByMissingCars)}`}
          </div>
        </div>
      </div>

      {/* Teamchef Info Banner for Planned 2-Car Costs */}
      <div className="rounded-xl bg-[#0D1318] border border-[#F59E0B]/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex items-start sm:items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            <strong className="text-white">Geplante Ausgaben (Logistik, Bremsen, Reifen &amp; Benzin):</strong>{' '}
            Pro Rennen mit 2 Autos fallen{' '}
            <span className="font-mono text-[#FBBF24]">-5.146.000 €</span> an{' '}
            <span className="text-slate-400">(2.573.000 € je Auto{activeSeason.divisionCount > 1 ? ', Div 2: 50 %' : ''})</span>.
            Fährt ein Auto nicht, sinken die Ausgaben automatisch und das freie Budget steigt.
          </span>
        </div>
        {kpis.remainingRacesPerTeam > 0 && (
          <span className="font-mono text-[11px] text-[#4ADE80] shrink-0">
            Vorauss. frei gesamt: {formatEuroCompact(kpis.totalProjectedBudget)}
          </span>
        )}
      </div>

      {/* Cards / Table / Rules View */}
      {viewMode === 'rules' ? (
        <div className="space-y-6">
          {/* Prize Money: K-WM & F-WM */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#22D3EE]" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Endplatzierung K-WM (Preisgelder)
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/8 text-xs sm:text-sm tabular-nums">
                <div className="divide-y divide-white/6">
                  {KWM_PRIZE_MONEY.slice(0, 6).map((tier) => (
                    <div
                      key={tier.position}
                      className="px-4 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-300 font-medium">{tier.position}. Platz</span>
                      <span className="font-mono font-semibold text-[#4ADE80]">
                        {formatEuroFull(tier.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="divide-y divide-white/6">
                  {KWM_PRIZE_MONEY.slice(6).map((tier) => (
                    <div
                      key={tier.position}
                      className="px-4 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-300 font-medium">{tier.position}. Platz</span>
                      <span className="font-mono font-semibold text-[#4ADE80]">
                        {formatEuroFull(tier.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
                <h2 className="font-display text-lg font-semibold text-white">Fair Drive</h2>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-center gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-lg bg-[#0D1318] border border-[#22C55E]/30 p-4">
                    <div className="text-xs text-slate-400">Fair Drive Bonus (1 Liga ab 03/26)</div>
                    <div className="font-mono text-xl font-bold text-[#4ADE80] mt-1 tabular-nums">
                      {formatEuroFull(FAIR_DRIVE_BONUS_SINGLE_LEAGUE)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">
                      2 Ligen (02/26): {formatEuroFull(FAIR_DRIVE_BONUS)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0D1318] border border-[#EF4444]/30 p-4">
                    <div className="text-xs text-slate-400">Abzug pro Strafe</div>
                    <div className="font-mono text-xl font-bold text-[#F87171] mt-1 tabular-nums">
                      {formatEuroFull(-FAIR_DRIVE_PENALTY_FEE)}
                    </div>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {FAIR_DRIVE_RULE_TEXT}
                </p>
              </div>
            </div>
          </div>

          {/* F-WM Prize Money */}
          <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Endplatzierung F-WM (Team-Preisgelder)
                </h2>
              </div>
              <span className="text-xs text-slate-400">P1 – P22</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/8 text-xs sm:text-sm tabular-nums">
              <div className="divide-y divide-white/6">
                {FWM_PRIZE_MONEY.slice(0, 11).map((tier) => (
                  <div
                    key={tier.position}
                    className="px-4 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-300 font-medium">{tier.position}. Platz</span>
                    <span className="font-mono font-semibold text-[#4ADE80]">
                      {formatEuroFull(tier.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="divide-y divide-white/6">
                {FWM_PRIZE_MONEY.slice(11).map((tier) => (
                  <div
                    key={tier.position}
                    className="px-4 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-300 font-medium">{tier.position}. Platz</span>
                    <span className="font-mono font-semibold text-[#4ADE80]">
                      {formatEuroFull(tier.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-4 py-3 bg-[#0E1218] border-t border-white/10 text-xs text-slate-300 leading-relaxed">
              {FWM_PRIZE_RULE_TEXT}
            </div>
          </div>

          {/* Team Sponsors & Engine Suppliers */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <div className="xl:col-span-2 rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Handshake className="w-4 h-4 text-[#22D3EE]" />
                  <h2 className="font-display text-lg font-semibold text-white">Teamsponsoren</h2>
                </div>
                <span className="text-xs text-slate-400">Gesamt bei 12 Rennen</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left tabular-nums">
                  <thead className="bg-[#0A0D12] text-xs text-slate-300 border-b border-white/10">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Sponsor</th>
                      <th className="px-3 py-2.5 font-semibold min-w-[200px]">
                        Saisonziel &amp; Rennziele
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                        Sofortzahlung
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                        Saisonziel
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                        Rennziel
                      </th>
                      <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                        Gesamt
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {TEAM_SPONSORS.map((s) => (
                      <tr key={s.id} className="hover:bg-white/[0.03] align-top">
                        <td className="px-4 py-2.5 font-semibold text-white whitespace-nowrap">
                          {s.name}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] leading-snug text-slate-300">
                          <div className="text-[#FDE047] font-medium">
                            Saison: <span className="text-slate-100">{s.seasonGoal}</span>
                          </div>
                          <div className="text-slate-400 mt-0.5">
                            {s.raceGoals.join(' · ')}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-200 whitespace-nowrap">
                          {formatEuroFull(s.upfrontPayment)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-200 whitespace-nowrap">
                          {formatEuroFull(s.seasonGoalBonus)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-200 whitespace-nowrap">
                          {formatEuroFull(s.raceGoalBonus)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-[#22D3EE] whitespace-nowrap">
                          {formatEuroFull(s.totalMax)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 bg-[#0E1218] border-t border-white/10 text-xs text-slate-300 leading-relaxed">
                <strong className="text-amber-300">Fahrersponsor-Frist:</strong>{' '}
                {SPONSOR_DEADLINE_RULE_TEXT}
              </div>
            </div>

            <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#F87171]" />
                  <h2 className="font-display text-lg font-semibold text-white">Motoren &amp; Getriebe</h2>
                </div>
                <span className="text-xs text-slate-400">Stückpreis Div 1</span>
              </div>
              <div className="divide-y divide-white/6 text-xs sm:text-sm tabular-nums flex-1">
                {ENGINE_SUPPLIERS.map((engine) => {
                  const gb = GEARBOX_SUPPLIERS.find((g) => g.id === engine.id);
                  return (
                    <div
                      key={engine.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03]"
                    >
                      <span className="font-medium text-white">{engine.name}</span>
                      <div className="text-right font-mono">
                        <div className="font-semibold text-[#F87171]">
                          Motor: {formatEuroFull(engine.cost)}
                        </div>
                        {gb && (
                          <div className="text-[11px] text-amber-300/90">
                            Getriebe: {formatEuroFull(gb.cost)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="px-4 py-3 bg-[#0E1218] border-t border-white/10 text-xs text-slate-300 leading-relaxed">
                {ENGINE_COST_RULE_TEXT}
              </div>
            </div>
          </div>

          {/* Fixkosten & Budget Cap Reference */}
          <div className="rounded-xl bg-[#12161E] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#0E1218] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#22D3EE]" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Saison-Fixkosten &amp; Budget Cap
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                <span className="text-[#22D3EE] font-semibold">
                  Neue Saison (1 Liga): {formatEuroFull(DEFAULT_BUDGET_CAP)}
                </span>
                <span className="text-slate-500">
                  Saison 02/26: {formatEuroFull(LEGACY_BUDGET_CAP)}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left tabular-nums">
                <thead className="bg-[#0A0D12] text-xs text-slate-300 border-b border-white/10">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Team (lt. PDF · Div 1)</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">Gehalt Angest.</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">2× Boliden</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">DNF (1× Bolide)</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">6× Motoren</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">4× Getriebe</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">Pre-Season Gesamt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {TEAM_PDF_COST_PROFILES.map((tp) => {
                    const matchedTeam = teams.find((t) => t.id === tp.teamId);
                    return (
                      <tr key={tp.teamId} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-2 font-medium text-white whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {matchedTeam && (
                              <TeamColorBar color={matchedTeam.color} className="w-1 h-3.5 rounded-full" />
                            )}
                            <span>{matchedTeam?.name ?? tp.teamName}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              ({tp.engineSupplier})
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#F87171] whitespace-nowrap">
                          {formatEuroFull(tp.staffSalaryDiv1)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#F87171] whitespace-nowrap">
                          {formatEuroFull(tp.carsCostDiv1)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-amber-300 whitespace-nowrap">
                          {formatEuroFull(tp.bolideUnitCostDiv1)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#F87171] whitespace-nowrap">
                          {formatEuroFull(tp.enginesCostDiv1)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#F87171] whitespace-nowrap">
                          {formatEuroFull(tp.gearboxesCostDiv1)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-[#F87171] whitespace-nowrap">
                          {formatEuroFull(tp.preSeasonTotalDiv1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-white/10 overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left tabular-nums">
                <thead className="bg-[#0A0D12] text-xs text-slate-300 border-b border-white/10">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Wiederkehrende Rennkosten (alle Teams)</th>
                    <th className="px-3 py-2.5 font-semibold">Rhythmus</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Division 1</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Division 2 (50 %)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {[
                    ['Logistik je Bolide', 'je gefahrenem Rennen', TEAM_COST_STANDARDS.div1.logisticsPerRace, TEAM_COST_STANDARDS.div2.logisticsPerRace],
                    ['Bremsen je Bolide', 'je gefahrenem Rennen', TEAM_COST_STANDARDS.div1.brakesPerRace, TEAM_COST_STANDARDS.div2.brakesPerRace],
                    ['Reifen je Bolide', 'je gefahrenem Rennen', TEAM_COST_STANDARDS.div1.tiresPerRace, TEAM_COST_STANDARDS.div2.tiresPerRace],
                    ['Benzin je Bolide', 'je gefahrenem Rennen', TEAM_COST_STANDARDS.div1.fuelPerRace, TEAM_COST_STANDARDS.div2.fuelPerRace],
                  ].map(([label, freq, d1, d2]) => (
                    <tr key={String(label)} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-2 font-medium text-white whitespace-nowrap">{label}</td>
                      <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{freq}</td>
                      <td className="px-3 py-2 text-right font-mono text-[#F87171] whitespace-nowrap">
                        {formatEuroFull(Number(d1))}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-[#F87171]/80 whitespace-nowrap">
                        {formatEuroFull(Number(d2))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/8 bg-[#0E1218] border-t border-white/10 text-xs">
              <div className="p-4 space-y-1.5">
                <div className="font-semibold text-[#4ADE80]">Zählt ins Budget Cap</div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {BUDGET_CAP_INCLUDED_ITEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 space-y-1.5">
                <div className="font-semibold text-[#F87171]">Zählt NICHT ins Budget Cap</div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {BUDGET_CAP_EXCLUDED_ITEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {sortedRows.map((row) => (
            <div
              key={row.team.id}
              className="rounded-xl bg-[#0D1318] border border-white/10 overflow-hidden flex flex-col"
            >
              {/* Colored Team Header */}
              <div
                className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3"
                style={{
                  background: `linear-gradient(120deg, ${row.team.color}30, #12161E 75%)`,
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <TeamColorBar color={row.team.color} className="w-1.5 h-8 rounded-full" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CountryFlag
                        code={row.team.countryCode}
                        alt={row.team.countryCode}
                        className="w-5 h-3.5"
                      />
                      <span className="font-mono text-[10px] text-slate-300">
                        {row.team.shortName} · TC: {row.team.principal || 'Frei'}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-white leading-tight truncate">
                      {row.team.name}
                    </h3>
                  </div>
                </div>
                {isAdminMode && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(row)}
                      title="Budget & Kontostand bearbeiten"
                      className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openTxModal(row.team.id)}
                      title="Buchung erfassen"
                      className="p-1.5 rounded-md text-slate-300 hover:text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Side-profile car preview */}
              {row.team.carSideImageUrl && (
                <div className="px-4 pt-3 pb-1 flex justify-center bg-[#0A0E13]">
                  <img
                    src={resolvePublicUrl(row.team.carSideImageUrl)}
                    alt={row.team.name}
                    className="h-11 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)] pointer-events-none select-none"
                  />
                </div>
              )}

              {/* 5 Exact Financial Rows */}
              <div className="divide-y divide-white/6 text-xs sm:text-sm tabular-nums flex-1">
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Einnahmen</span>
                  <span className="font-mono font-semibold text-[#4ADE80]">
                    {formatEuroFull(row.income)}
                  </span>
                </div>
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Ausgaben</span>
                  <span className="font-mono font-semibold text-[#F87171]">
                    {formatEuroFull(-row.expenses)}
                  </span>
                </div>
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Budget</span>
                  <span className="font-mono font-semibold text-[#4ADE80]">
                    {formatEuroFull(row.budget)}
                  </span>
                </div>
                <div className="px-4 py-2 bg-[#0B1117] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-amber-300/90 font-medium flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                      <span>
                        Geplante Ausgaben
                        {row.planned.remainingRaces > 0
                          ? ` (${row.planned.remainingRaces} Rd.)`
                          : ' (2 Autos)'}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-[#FBBF24]">
                      {row.planned.remainingRaces > 0
                        ? formatEuroFull(row.planned.remainingPlannedExpenses)
                        : '0,00 €'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">
                      Vorauss. frei (bei 2 Autos)
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        row.planned.projectedBudgetRemaining >= 0
                          ? 'text-[#4ADE80]'
                          : 'text-[#F87171]'
                      }`}
                    >
                      {formatEuroFull(row.planned.projectedBudgetRemaining)}
                    </span>
                  </div>
                  {row.planned.savedByMissingCars > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-400/90">
                      <span>
                        Gespart ({row.planned.missedCarStarts}× Auto nicht gefahren)
                      </span>
                      <span className="font-mono">
                        +{formatEuroCompact(row.planned.savedByMissingCars)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Umsatz</span>
                  <span
                    className={`font-mono font-semibold ${
                      row.turnover >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                    }`}
                  >
                    {formatEuroFull(row.turnover)}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-[#12161E]">
                  <span className="text-white font-semibold">Kontostand</span>
                  <span
                    className={`font-mono font-bold ${
                      row.balance >= 0 ? 'text-[#22D3EE]' : 'text-[#F87171]'
                    }`}
                  >
                    {formatEuroFull(row.balance)}
                  </span>
                </div>
                {teamSheets[row.team.id] && (
                  <div className="px-4 py-2 bg-[#0A0D12] border-t border-white/8">
                    <button
                      type="button"
                      onClick={() => setSelectedDetailTeamId(row.team.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold rounded-lg bg-[#06B6D4]/15 text-[#22D3EE] border border-[#06B6D4]/40 hover:bg-[#06B6D4]/25 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Saison-Kostenbogen öffnen
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-[#0E1218] text-xs text-slate-300 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1.5 hover:text-white cursor-pointer"
                    >
                      <span>Team</span>
                      <SortIcon col="name" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('income')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Einnahmen</span>
                      <SortIcon col="income" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('expenses')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Ausgaben</span>
                      <SortIcon col="expenses" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('budget')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Budget</span>
                      <SortIcon col="budget" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('planned')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span className="text-[#FBBF24]">Gepl. Ausgaben</span>
                      <SortIcon col="planned" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('projectedBudget')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Vorauss. frei</span>
                      <SortIcon col="projectedBudget" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('turnover')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Umsatz</span>
                      <SortIcon col="turnover" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('balance')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      <span>Kontostand</span>
                      <SortIcon col="balance" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">
                    Kostenbogen
                  </th>
                  {isAdminMode && (
                    <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">Aktion</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 tabular-nums">
                {sortedRows.map((row) => (
                  <tr key={row.team.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <TeamColorBar color={row.team.color} className="w-1 h-4 rounded-full" />
                        <CountryFlag
                          code={row.team.countryCode}
                          alt={row.team.countryCode}
                          className="w-5 h-3.5"
                        />
                        <span className="font-medium text-white">{row.team.name}</span>
                        <span className="text-[11px] text-slate-400">
                          TC: {row.team.principal || 'Frei'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#4ADE80] whitespace-nowrap">
                      {formatEuroFull(row.income)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#F87171] whitespace-nowrap">
                      {formatEuroFull(-row.expenses)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#4ADE80] whitespace-nowrap">
                      {formatEuroFull(row.budget)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#FBBF24] whitespace-nowrap">
                      <div>
                        {row.planned.remainingRaces > 0
                          ? formatEuroFull(row.planned.remainingPlannedExpenses)
                          : '0,00 €'}
                      </div>
                      {row.planned.savedByMissingCars > 0 && (
                        <div className="text-[10px] text-emerald-400/90">
                          gespart +{formatEuroCompact(row.planned.savedByMissingCars)}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                        row.planned.projectedBudgetRemaining >= 0
                          ? 'text-[#4ADE80]'
                          : 'text-[#F87171]'
                      }`}
                    >
                      {formatEuroFull(row.planned.projectedBudgetRemaining)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono font-medium whitespace-nowrap ${
                        row.turnover >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                      }`}
                    >
                      {formatEuroFull(row.turnover)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-[#22D3EE] whitespace-nowrap">
                      {formatEuroFull(row.balance)}
                    </td>
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      {teamSheets[row.team.id] && (
                        <button
                          type="button"
                          onClick={() => setSelectedDetailTeamId(row.team.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#06B6D4]/15 text-[#22D3EE] border border-[#06B6D4]/35 hover:bg-[#06B6D4]/25 cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3 h-3" />
                          Öffnen
                        </button>
                      )}
                    </td>
                    {isAdminMode && (
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title="Budget & Kontostand bearbeiten"
                            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openTxModal(row.team.id)}
                            title="Buchung erfassen"
                            className="p-1.5 rounded-md text-slate-400 hover:text-[#22D3EE] hover:bg-[#06B6D4]/10 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Aktuelle Team-Buchungen der Saison (inkl. automatischer Vertragsgehälter) */}
      {(() => {
        const seasonTeamTxs = finances
          .filter((tx) => tx.seasonId === activeSeason.id && tx.entityType === 'team')
          .sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date));
        if (seasonTeamTxs.length === 0) return null;
        return (
          <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0E1218] border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Team-Buchungen ({activeSeason.name})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Vertragsgehälter, Leihen, Ausstiegsklauseln &amp; manuelle Team-Buchungen — automatisch in Budget Cap &amp; Kontostand eingerechnet
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {seasonTeamTxs.length} {seasonTeamTxs.length === 1 ? 'Buchung' : 'Buchungen'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-[#0A0D12] text-[11px] text-slate-400 border-b border-white/8">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Datum</th>
                    <th className="px-3 py-2.5 font-semibold">Team</th>
                    <th className="px-3 py-2.5 font-semibold">Kategorie</th>
                    <th className="px-3 py-2.5 font-semibold">Beschreibung</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Betrag</th>
                    {isAdminMode && (
                      <th className="px-3 py-2.5 font-semibold text-right">Storno</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {seasonTeamTxs.map((tx) => {
                    const tm = teams.find(
                      (t) => t.id === tx.teamId || `team-${t.id}` === tx.driverId
                    );
                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.025]">
                        <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {tm && (
                              <TeamColorBar
                                color={tm.color}
                                className="w-1 h-4 rounded-full shrink-0"
                              />
                            )}
                            <span className="font-medium text-white">
                              {tm?.name ?? tx.teamId ?? tx.driverId}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[#22D3EE] whitespace-nowrap">
                          {tx.category}
                        </td>
                        <td className="px-3 py-2.5 text-slate-200">{tx.description}</td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold whitespace-nowrap ${
                            tx.amount >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                          }`}
                        >
                          {tx.amount > 0 ? `+${formatEuroFull(tx.amount)}` : formatEuroFull(tx.amount)}
                        </td>
                        {isAdminMode && (
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            {confirmDeleteTxId === tx.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteTransaction(tx.id);
                                    setConfirmDeleteTxId(null);
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold rounded bg-[#EF4444] text-white hover:bg-[#DC2626] cursor-pointer"
                                >
                                  Stornieren
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTxId(null)}
                                  className="px-2 py-1 text-[11px] rounded border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                                >
                                  Abbrechen
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title="Team-Buchung stornieren & Kontostand korrigieren"
                                onClick={() => setConfirmDeleteTxId(tx.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-[#F87171] hover:bg-[#EF4444]/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Kontostand Chart */}
      <div className="rounded-xl bg-[#12161E] border border-white/8 p-5">
        <h2 className="font-display text-xl font-semibold text-white mb-4">
          Team-Vermögen (Kontostand in Mio. €)
        </h2>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
              <YAxis
                stroke="#64748B"
                fontSize={12}
                tickFormatter={(v) => `${v}M`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0E1218',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#F1F5F9',
                }}
                formatter={(val: unknown) => [`${Number(val).toFixed(1).replace('.', ',')} Mio. €`, 'Kontostand']}
              />
              <Bar dataKey="balanceMio" radius={[6, 6, 0, 0]}>
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Admin Edit Team Balance & Budget Modal */}
      <ModalShell
        open={Boolean(editTeam)}
        onClose={() => setEditTeam(null)}
        title="Team-Budget & Kontostand bearbeiten"
        subtitle={editTeam?.name}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveTeamValues} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              {sheetDrivenSeason ? `Budget Cap ${activeSeason.code} (€)` : 'Aktuelles Budget (€)'}
            </label>
            <input
              type="number"
              step="1"
              value={editBudget}
              onChange={(e) => setEditBudget(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              {sheetDrivenSeason ? `Kontostand vor ${activeSeason.name} (€)` : 'Kontostand / Vermögen (€)'}
            </label>
            <input
              type="number"
              step="0.01"
              value={editBalance}
              onChange={(e) => setEditBalance(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTeam(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
            >
              Speichern
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Admin Add Team Transaction Modal */}
      <ModalShell
        open={Boolean(txTeamId)}
        onClose={() => setTxTeamId(null)}
        title="Team-Buchung erfassen"
        subtitle={txTargetTeam ? `${txTargetTeam.name} · ${activeSeason.name}` : activeSeason.name}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Team</label>
            <select
              value={txTeamId ?? ''}
              onChange={(e) => setTxTeamId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTxType('income')}
              className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                txType === 'income'
                  ? 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#4ADE80]'
                  : 'bg-[#0A0D12] border-white/10 text-slate-400'
              }`}
            >
              + Einnahme
            </button>
            <button
              type="button"
              onClick={() => setTxType('expense')}
              className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                txType === 'expense'
                  ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                  : 'bg-[#0A0D12] border-white/10 text-slate-400'
              }`}
            >
              - Ausgabe
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Kategorie</label>
              <select
                value={txCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as FinanceCategory;
                  setTxCategory(nextCat);
                  setTxType(EXPENSE_DEFAULT_CATEGORIES.includes(nextCat) ? 'expense' : 'income');
                }}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              >
                {TEAM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Datum</label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Betrag (€)</label>
            <input
              type="number"
              min="1"
              step="1"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="z. B. 10000000"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Beschreibung</label>
            <input
              type="text"
              value={txDesc}
              onChange={(e) => setTxDesc(e.target.value)}
              placeholder="z. B. Hauptsponsor / Preisgeld / Gehalt"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTxTeamId(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
            >
              Buchung speichern
            </button>
          </div>
        </form>
      </ModalShell>

      <TeamAuctionModal open={auctionOpen} onClose={() => setAuctionOpen(false)} />
    </div>
  );
};
