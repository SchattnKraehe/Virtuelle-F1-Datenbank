import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Info,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { computeDriverStats, formatDateDE, isDriverActiveInSeason } from '../lib/calculations';
import { Driver, FinanceCategory } from '../lib/types';
import {
  CollapsibleDriverSection,
  CountryFlag,
  DivisionSelector,
  ModalShell,
  SectionHeader,
  TeamColorBar,
} from './SharedUI';

type SortKey =
  | 'name'
  | 'licensed'
  | 'points'
  | 'balance'
  | 'balanceBeforeSeason'
  | 'income'
  | 'expenses'
  | 'turnover'
  | 'likelyLicense'
  | 'races';

interface DriverFinanceRow {
  driver: Driver;
  teamName: string;
  teamColor: string;
  hasLicense: boolean;
  points: number;
  balance: number;
  balanceBeforeSeason: number;
  income: number;
  expenses: number;
  turnover: number;
  licenseCost: number;
  likelyLicense: boolean;
  races: number;
}

const FINANCE_CATEGORIES: FinanceCategory[] = [
  'Startguthaben',
  'Gutschrift',
  'Gehalt',
  'Sponsor',
  'Punkte-Prämie',
  'Lizenzkosten',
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
  if (abs >= 1_000_000) {
    return `${value < 0 ? '-' : ''}${(abs / 1_000_000).toFixed(2).replace('.', ',')} Mio. €`;
  }
  return formatEuroFull(value);
}

export const DriverFinancesView: React.FC = () => {
  const {
    drivers,
    teams,
    races,
    penalties,
    finances,
    licenses,
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    openDriverProfile,
    isAdminMode,
    upsertDriver,
    addTransaction,
    deleteTransaction,
  } = useLeague();

  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [licenseFilter, setLicenseFilter] = useState<'all' | 'ok' | 'risk'>('all');
  const [otherOpen, setOtherOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('balance');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);

  // Admin quick-edit / booking modal
  const [editDriver, setEditDriver] = useState<Driver | null>(null);
  const [editBalance, setEditBalance] = useState('');
  const [editBeforeSeason, setEditBeforeSeason] = useState('');
  const [txDriverId, setTxDriverId] = useState<string | null>(null);
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txCategory, setTxCategory] = useState<FinanceCategory>('Startguthaben');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));

  const rows = useMemo<DriverFinanceRow[]>(() => {
    return drivers
      .filter((d) => !hasMultipleDivisions || selectedDivision === 'all' || d.division === selectedDivision)
      .filter((d) => {
        if (teamFilter === 'all') return true;
        if (teamFilter === 'FREE_AGENT') return d.status === 'Free Agent';
        if (teamFilter === 'NOT_AVAILABLE') {
          return d.status === 'Nicht verfügbar' || d.seasonRole === 'Nicht verfügbar' || Boolean(d.archived);
        }
        return d.teamId === teamFilter;
      })
      .filter((d) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        const tm = teams.find((t) => t.id === d.teamId);
        return (
          d.name.toLowerCase().includes(q) ||
          (tm?.name.toLowerCase().includes(q) ?? false) ||
          (tm?.shortName.toLowerCase().includes(q) ?? false)
        );
      })
      .map((d) => {
        const tm = teams.find((t) => t.id === d.teamId);
        const stats = computeDriverStats(d, races, penalties, activeSeason.id);
        const licRecord = licenses.find((l) => l.driverId === d.id && l.seasonId === activeSeason.id);
        const hasLicense =
          d.licensed !== false && licRecord?.status !== 'Entzogen' && !licRecord?.onlyTeamPoints;

        const driverTxs = finances.filter(
          (tx) => tx.seasonId === activeSeason.id && tx.entityType !== 'team' && tx.driverId === d.id
        );
        const income = driverTxs
          .filter((tx) => tx.amount > 0)
          .reduce((sum, tx) => sum + tx.amount, 0);
        const expenses = driverTxs
          .filter((tx) => tx.amount < 0)
          .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
        const turnover = income - expenses;

        const divKey = String(activeSeason.divisionCount === 1 ? 1 : d.division);
        const licenseCost =
          activeSeason.licenseCostByDivision?.[divKey] ?? (d.division === 1 ? 5_000_000 : 2_500_000);
        const likelyLicense = d.balance >= licenseCost;

        return {
          driver: d,
          teamName:
            d.status === 'Free Agent'
              ? 'Free Agent'
              : d.status === 'Nicht verfügbar'
                ? 'Nicht verfügbar'
                : tm?.name ?? 'Free Agent',
          teamColor:
            d.status === 'Nicht verfügbar'
              ? '#EF4444'
              : d.status === 'Free Agent'
                ? '#22D3EE'
                : tm?.color ?? '#64748B',
          hasLicense,
          points: stats.totalPoints,
          balance: d.balance,
          balanceBeforeSeason: d.balanceBeforeSeason ?? d.balance,
          income,
          expenses,
          turnover,
          licenseCost,
          likelyLicense,
          races: stats.races,
        };
      })
      .filter((row) => {
        if (licenseFilter === 'ok') return row.likelyLicense;
        if (licenseFilter === 'risk') return !row.likelyLicense;
        return true;
      });
  }, [
    drivers,
    teams,
    races,
    penalties,
    finances,
    licenses,
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    teamFilter,
    licenseFilter,
    search,
  ]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.driver.name.localeCompare(b.driver.name, 'de');
          break;
        case 'licensed':
          cmp = Number(a.hasLicense) - Number(b.hasLicense);
          break;
        case 'points':
          cmp = a.points - b.points;
          break;
        case 'balance':
          cmp = a.balance - b.balance;
          break;
        case 'balanceBeforeSeason':
          cmp = a.balanceBeforeSeason - b.balanceBeforeSeason;
          break;
        case 'income':
          cmp = a.income - b.income;
          break;
        case 'expenses':
          cmp = a.expenses - b.expenses;
          break;
        case 'turnover':
          cmp = a.turnover - b.turnover;
          break;
        case 'likelyLicense':
          cmp = Number(a.likelyLicense) - Number(b.likelyLicense);
          break;
        case 'races':
          cmp = a.races - b.races;
          break;
      }
      if (cmp === 0) cmp = a.driver.name.localeCompare(b.driver.name, 'de');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  const activeRows = useMemo(
    () => sortedRows.filter((r) => isDriverActiveInSeason(r.driver)),
    [sortedRows]
  );

  const otherRows = useMemo(
    () => sortedRows.filter((r) => !isDriverActiveInSeason(r.driver)),
    [sortedRows]
  );

  const kpis = useMemo(() => {
    const totalBalance = activeRows.reduce((s, r) => s + r.balance, 0);
    const totalIncome = activeRows.reduce((s, r) => s + r.income, 0);
    const totalExpenses = activeRows.reduce((s, r) => s + r.expenses, 0);
    const atRisk = activeRows.filter((r) => !r.likelyLicense).length;
    return { totalBalance, totalIncome, totalExpenses, atRisk };
  }, [activeRows]);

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

  const openEditBalances = (row: DriverFinanceRow, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditDriver(row.driver);
    setEditBalance(String(Math.round(row.balance)));
    setEditBeforeSeason(String(Math.round(row.balanceBeforeSeason)));
  };

  const handleSaveBalances = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDriver) return;
    const nextBalance = Number(editBalance.replace(/[^\d-]/g, ''));
    const nextBefore = Number(editBeforeSeason.replace(/[^\d-]/g, ''));
    await upsertDriver({
      ...editDriver,
      balance: Number.isFinite(nextBalance) ? nextBalance : editDriver.balance,
      balanceBeforeSeason: Number.isFinite(nextBefore) ? nextBefore : editDriver.balanceBeforeSeason,
    });
    setEditDriver(null);
  };

  const openTxModal = (driverId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setTxDriverId(driverId);
    setTxType('income');
    setTxCategory('Startguthaben');
    setTxAmount('');
    setTxDesc('');
    setTxDate(new Date().toISOString().slice(0, 10));
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txDriverId) return;
    const raw = Math.abs(Math.round(Number(txAmount.replace(/[^\d.]/g, '')) || 0));
    if (raw <= 0) return;
    await addTransaction({
      driverId: txDriverId,
      entityType: 'driver',
      seasonId: activeSeason.id,
      category: txCategory,
      amount: txType === 'income' ? raw : -raw,
      description: txDesc.trim() || `${txCategory} (${txType === 'income' ? 'Einnahme' : 'Ausgabe'})`,
      date: txDate,
    });
    setTxDriverId(null);
  };

  const txTargetDriver = useMemo(
    () => (txDriverId ? drivers.find((d) => d.id === txDriverId) ?? null : null),
    [txDriverId, drivers]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Finanzen Fahrer"
        subtitle={`Kontostände, Einnahmen, Ausgaben & Lizenz-Vorschau · ${activeSeason.name}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && (activeRows.length > 0 || otherRows.length > 0) && (
              <button
                type="button"
                onClick={() => openTxModal((activeRows[0] ?? otherRows[0]).driver.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Buchung erfassen
              </button>
            )}
            <DivisionSelector />
          </div>
        }
      />

      {/* Info banner about unbooked next-season license */}
      <div className="rounded-xl bg-[#0D1318] border border-[#EAB308]/35 px-4 py-3 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#EAB308] shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
          <span className="font-semibold text-[#FDE047]">Hinweis:</span> Die Lizenzgebühr für die
          nächste Saison wurde noch nicht abgebucht — die Spalte{' '}
          <span className="font-semibold text-white">„vsl. Lizenzerhalt“</span> zeigt eine Vorschau
          anhand des aktuellen Kontostands.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Gesamt-Kontostand</span>
            <Wallet className="w-4 h-4 text-[#22D3EE]" />
          </div>
          <div className="font-mono text-xl font-semibold text-white mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalBalance)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{activeRows.length} aktuelle Fahrer</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Gesamt-Einnahmen</div>
          <div className="font-mono text-xl font-semibold text-[#4ADE80] mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalIncome)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Erfasste Buchungen {activeSeason.code}</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Gesamt-Ausgaben</div>
          <div className="font-mono text-xl font-semibold text-[#F87171] mt-2 tabular-nums">
            {formatEuroCompact(kpis.totalExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Erfasste Buchungen {activeSeason.code}</div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Lizenz gefährdet</div>
          <div
            className={`font-mono text-xl font-semibold mt-2 tabular-nums ${
              kpis.atRisk > 0 ? 'text-[#F87171]' : 'text-[#4ADE80]'
            }`}
          >
            {kpis.atRisk}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Kontostand unter Lizenzkosten
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Fahrer oder Team suchen..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#0D1318] border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#06B6D4]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Team filtern"
            className="px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#0D1318] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4] cursor-pointer"
          >
            <option value="all">Alle Teams &amp; Status</option>
            <option value="FREE_AGENT">Free Agent</option>
            <option value="NOT_AVAILABLE">Nicht verfügbar</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={licenseFilter}
            onChange={(e) => setLicenseFilter(e.target.value as 'all' | 'ok' | 'risk')}
            aria-label="Lizenzerhalt filtern"
            className="px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#0D1318] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4] cursor-pointer"
          >
            <option value="all">Vsl. Lizenzerhalt: Alle</option>
            <option value="ok">Ja (ausreichend)</option>
            <option value="risk">Nein (gefährdet)</option>
          </select>
        </div>
      </div>

      {/* Exact 10-column Tables split into Aktuelle Fahrer (open) and Sonstige Fahrer (collapsed) */}
      {(() => {
        const renderFinanceTable = (tableRows: DriverFinanceRow[], muted = false) => (
          <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-[#0E1218] text-[11px] sm:text-xs text-slate-300 border-b border-white/10">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('name')}
                        className="inline-flex items-center gap-1.5 hover:text-white cursor-pointer"
                      >
                        <span>Fahrer</span>
                        <SortIcon col="name" />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('licensed')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Lizenz</span>
                        <SortIcon col="licensed" />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('points')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Punkte</span>
                        <SortIcon col="points" />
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
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('balanceBeforeSeason')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Kontostand vor Season</span>
                        <SortIcon col="balanceBeforeSeason" />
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
                        onClick={() => handleSort('turnover')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Umsatz</span>
                        <SortIcon col="turnover" />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('likelyLicense')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>vsl. Lizenzerhalt</span>
                        <SortIcon col="likelyLicense" />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('races')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Anzahl Rennen</span>
                        <SortIcon col="races" />
                      </button>
                    </th>
                    {isAdminMode && (
                      <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">Aktion</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6 tabular-nums">
                  {tableRows.map((row) => (
                    <tr
                      key={row.driver.id}
                      onClick={() => openDriverProfile(row.driver.id)}
                      className={`hover:bg-white/[0.035] cursor-pointer transition-colors ${
                        muted ? 'opacity-75 hover:opacity-100' : ''
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <TeamColorBar color={row.teamColor} className="w-1 h-4 rounded-full" />
                          <CountryFlag
                            code={row.driver.countryCode}
                            alt={row.driver.countryName}
                            className="w-6 h-4"
                          />
                          <span className="font-medium text-white">{row.driver.name}</span>
                          {row.driver.archived ? (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EAB308]/15 text-[#FDE047] border border-[#EAB308]/35">
                              Archiv
                            </span>
                          ) : row.driver.status === 'Nicht verfügbar' || row.driver.seasonRole === 'Nicht verfügbar' ? (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/8 text-slate-400 border border-white/12">
                              Nicht verf.
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded text-xs font-semibold ${
                            row.hasLicense
                              ? 'bg-[#22C55E]/15 text-[#4ADE80] border border-[#22C55E]/35'
                              : 'bg-[#EF4444]/15 text-[#F87171] border border-[#EF4444]/35'
                          }`}
                        >
                          {row.hasLicense ? 'vorhanden' : 'ohne'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-200 whitespace-nowrap">
                        {row.points}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                          row.balance < 0
                            ? 'text-[#FCA5A5] bg-[#EF4444]/12'
                            : 'text-white'
                        }`}
                      >
                        {formatEuroFull(row.balance)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300 whitespace-nowrap">
                        {formatEuroFull(row.balanceBeforeSeason)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[#4ADE80] whitespace-nowrap">
                        {formatEuroFull(row.income)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[#FCA5A5] whitespace-nowrap">
                        {formatEuroFull(row.expenses)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-medium whitespace-nowrap ${
                          row.turnover < 0 ? 'text-[#F87171]' : row.turnover > 0 ? 'text-[#22D3EE]' : 'text-slate-400'
                        }`}
                      >
                        {formatEuroFull(row.turnover)}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          title={`Aktuell ${formatEuroFull(row.balance)} · vsl. Lizenzgebühr ${formatEuroFull(row.licenseCost)}`}
                          className={`inline-block min-w-[44px] px-2.5 py-0.5 rounded text-xs font-semibold ${
                            row.likelyLicense
                              ? 'bg-[#22C55E]/15 text-[#4ADE80] border border-[#22C55E]/35'
                              : 'bg-[#EF4444]/15 text-[#F87171] border border-[#EF4444]/35'
                          }`}
                        >
                          {row.likelyLicense ? 'Ja' : 'Nein'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-200 whitespace-nowrap">
                        {row.races}
                      </td>
                      {isAdminMode && (
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => openEditBalances(row, e)}
                              title="Kontostände bearbeiten"
                              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => openTxModal(row.driver.id, e)}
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
                  {tableRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={isAdminMode ? 11 : 10}
                        className="px-4 py-10 text-center text-sm text-slate-400"
                      >
                        Keine Fahrer für die aktuellen Filter gefunden.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );

        return (
          <div className="space-y-5">
            {teamFilter !== 'NOT_AVAILABLE' && (
              <CollapsibleDriverSection
                title="Aktuelle Fahrer"
                subtitle={activeSeason.name}
                count={activeRows.length}
                defaultOpen={true}
              >
                {renderFinanceTable(activeRows, false)}
              </CollapsibleDriverSection>
            )}

            {otherRows.length > 0 && (
              <CollapsibleDriverSection
                title="Sonstige Fahrer"
                subtitle="Nicht verfügbar oder archiviert"
                count={otherRows.length}
                open={otherOpen || teamFilter === 'NOT_AVAILABLE' || (search.trim().length > 0 && otherRows.length > 0)}
                onToggle={() => setOtherOpen((v) => !v)}
                tone="muted"
              >
                {renderFinanceTable(otherRows, true)}
              </CollapsibleDriverSection>
            )}
          </div>
        );
      })()}

      {/* Erfasste Fahrer-Buchungen der Saison (mit Admin-Storno) */}
      {(() => {
        const seasonDriverTxs = finances
          .filter((tx) => tx.seasonId === activeSeason.id && tx.entityType !== 'team')
          .sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date));
        if (seasonDriverTxs.length === 0) return null;
        return (
          <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0E1218] border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Fahrer-Buchungen ({activeSeason.name})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Alle erfassten Einnahmen &amp; Ausgaben dieser Saison{isAdminMode ? ' — fehlerhafte Buchungen kannst du direkt stornieren' : ''}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {seasonDriverTxs.length} {seasonDriverTxs.length === 1 ? 'Buchung' : 'Buchungen'}
              </span>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-[#0A0D12] text-[11px] text-slate-400 border-b border-white/8 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Datum</th>
                    <th className="px-3 py-2.5 font-semibold">Fahrer</th>
                    <th className="px-3 py-2.5 font-semibold">Kategorie</th>
                    <th className="px-3 py-2.5 font-semibold">Beschreibung</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Betrag</th>
                    {isAdminMode && (
                      <th className="px-3 py-2.5 font-semibold text-right">Storno</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {seasonDriverTxs.map((tx) => {
                    const drv = drivers.find((d) => d.id === tx.driverId);
                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.025]">
                        <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                          {formatDateDE(tx.date)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {drv ? (
                            <button
                              type="button"
                              onClick={() => openDriverProfile(drv.id)}
                              className="font-medium text-white hover:text-[#22D3EE] cursor-pointer"
                            >
                              {drv.name}
                            </button>
                          ) : (
                            <span className="text-slate-400">{tx.driverId}</span>
                          )}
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
                                title="Buchung stornieren & Kontostand korrigieren"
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

      {/* Admin Edit Balances Modal */}
      <ModalShell
        open={Boolean(editDriver)}
        onClose={() => setEditDriver(null)}
        title="Kontostände bearbeiten"
        subtitle={editDriver?.name}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveBalances} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Aktueller Kontostand (€)</label>
            <input
              type="number"
              step="1"
              value={editBalance}
              onChange={(e) => setEditBalance(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Kontostand vor Season (€)</label>
            <input
              type="number"
              step="1"
              value={editBeforeSeason}
              onChange={(e) => setEditBeforeSeason(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditDriver(null)}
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

      {/* Admin Add Transaction Modal */}
      <ModalShell
        open={Boolean(txDriverId)}
        onClose={() => setTxDriverId(null)}
        title="Fahrer-Buchung erfassen"
        subtitle={txTargetDriver ? `${txTargetDriver.name} · ${activeSeason.name}` : activeSeason.name}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Fahrer</label>
            <select
              value={txDriverId ?? ''}
              onChange={(e) => setTxDriverId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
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
                {FINANCE_CATEGORIES.map((c) => (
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
              placeholder="z. B. 3500000"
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
              placeholder="z. B. Sponsorenzahlung Saison 02/26"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTxDriverId(null)}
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
    </div>
  );
};
