import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Cake,
  ChevronDown,
  Coins,
  FileText,
  Flag,
  Gamepad2,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLeague } from '../context/LeagueContext';
import {
  computeDriverStats,
  findDriverNumberConflict,
  findNextFreeDriverNumber,
  formatCurrency,
  formatDateDE,
  getCountryNameByCode,
  getDriverBirthdayInfo,
  getDriverDisplayTeam,
  getTeamDivisionDrivers,
  MAX_DRIVERS_PER_TEAM_PER_DIVISION,
  NATIONALITY_OPTIONS,
  resolvePublicUrl,
} from '../lib/calculations';
import {
  CAREER_PHASES,
  computeDriverCareerPhase,
  computeDriverDna,
  DRIVER_DNAS,
  getWeatherMeta,
} from '../lib/driverProfileMeta';
import { compressImageFile } from '../lib/imageUtils';
import { HELMET_PRESETS } from '../lib/seedData';
import { Driver, DriverContract, DriverSeasonRole, DriverStatus, FinanceCategory } from '../lib/types';
import { ContractModal } from './ContractModal';
import {
  CountryFlag,
  DriverCarVisual,
  getDriverPortraitUrl,
  HelmetImage,
  ModalShell,
  TeamColorBar,
} from './SharedUI';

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

const StatRow: React.FC<{
  label: string;
  value: string | number;
  valueClass?: string;
}> = ({ label, value, valueClass = 'text-white' }) => (
  <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
    <span className="text-slate-400">{label}</span>
    <span className={`font-mono font-semibold tabular-nums ${valueClass}`}>{value}</span>
  </div>
);

export const DriverProfileView: React.FC<{
  driver: Driver;
  onBack: () => void;
  embedded?: boolean;
}> = ({ driver, onBack, embedded = false }) => {
  const {
    activeSeason,
    seasons,
    hasMultipleDivisions,
    drivers,
    teams,
    races,
    penalties,
    finances,
    licenses,
    loans,
    canEditDriver,
    isAdminMode,
    driverProfileAutoEdit,
    clearDriverProfileAutoEdit,
    upsertDriver,
    saveDriverContract,
    terminateDriverContract,
    executeReleaseClause,
    deleteDriver,
    addTransaction,
    deleteTransaction,
    hasPaidLicenseForSeason,
    chargeSingleDriverLicense,
    pushToast,
  } = useLeague();

  const [editOpen, setEditOpen] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState<Driver>(driver);
  const [bookLicenseOnSave, setBookLicenseOnSave] = useState(false);

  useEffect(() => {
    setDraft(driver);
  }, [driver.id]);

  const paidLicenseThisSeason = hasPaidLicenseForSeason(driver.id, activeSeason.id);
  const licenseFee =
    activeSeason.licenseCostByDivision?.[String(driver.division)] ??
    (driver.division === 1 ? 5000000 : 2500000);
  const needsLateLicense =
    Boolean(activeSeason.licenseSettled) &&
    driver.status !== 'Nicht verfügbar' &&
    !driver.archived &&
    !paidLicenseThisSeason;

  // Transaction state
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txCat, setTxCat] = useState<FinanceCategory>('Startguthaben');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);

  const {
    team: displayTeam,
    isNonDrivingPrincipal,
    isPrincipal,
  } = getDriverDisplayTeam(driver, teams);
  const team = displayTeam;
  const teamColor =
    driver.status === 'Nicht verfügbar' && !isNonDrivingPrincipal
      ? '#EF4444'
      : displayTeam?.color ?? '#06B6D4';

  const [statsScope, setStatsScope] = useState<string>('career');

  const sortedSeasons = useMemo(() => {
    const parseCodeOrder = (code: string): number => {
      const m = code.match(/^(\d{1,2})\/(\d{2})$/);
      if (!m) return 0;
      return Number(m[2]) * 100 + Number(m[1]);
    };
    return [...seasons].sort((a, b) => {
      const diff = parseCodeOrder(b.code) - parseCodeOrder(a.code);
      return diff !== 0 ? diff : b.code.localeCompare(a.code);
    });
  }, [seasons]);

  const selectedScopeSeason =
    statsScope === 'career' ? undefined : seasons.find((s) => s.id === statsScope);
  const scopedSeasonId = selectedScopeSeason?.id;

  // Always full career (Race 1 across all seasons up to today) for the Driver Card hero banner
  const careerStats = useMemo(
    () => computeDriverStats(driver, races, penalties),
    [driver, races, penalties]
  );

  // Scoped stats for the detail cards & race history below (career or chosen season)
  const stats = useMemo(
    () =>
      scopedSeasonId
        ? computeDriverStats(driver, races, penalties, scopedSeasonId)
        : careerStats,
    [driver, races, penalties, scopedSeasonId, careerStats]
  );

  const careerMeta = useMemo(
    () => computeDriverCareerPhase(driver, seasons, races, drivers, teams, licenses, penalties),
    [driver, seasons, races, drivers, teams, licenses, penalties]
  );

  const dnaMeta = useMemo(
    () => computeDriverDna(driver, seasons, races, drivers, teams, licenses, penalties, activeSeason.id),
    [driver, seasons, races, drivers, teams, licenses, penalties, activeSeason.id]
  );

  const raceHistory = useMemo(() => {
    return races
      .filter((r) => r.status === 'completed' && (!scopedSeasonId || r.seasonId === scopedSeasonId))
      .map((race) => {
        const res = race.results.find((item) => item.driverId === driver.id);
        return res ? { race, res } : null;
      })
      .filter(
        (
          item
        ): item is {
          race: (typeof races)[number];
          res: (typeof races)[number]['results'][number];
        } => item !== null
      )
      .sort((a, b) => a.race.date.localeCompare(b.race.date) || a.race.round - b.race.round);
  }, [races, scopedSeasonId, driver.id]);

  const showHistoryDivisionCol = useMemo(
    () =>
      hasMultipleDivisions ||
      raceHistory.some(({ race }) => {
        const s = seasons.find((item) => item.id === race.seasonId);
        return (s?.divisionCount ?? 1) > 1;
      }),
    [hasMultipleDivisions, raceHistory, seasons]
  );

  const RECENT_RACES_LIMIT = 6;

  const recentRaceHistory = useMemo(
    () => [...raceHistory].reverse().slice(0, RECENT_RACES_LIMIT),
    [raceHistory]
  );

  // Vehicles driven counts — ordered by most recently driven team first
  const drivenCars = useMemo(() => {
    const map = new Map<string, { count: number; lastIndex: number }>();
    raceHistory.forEach(({ res }, idx) => {
      const key = res.teamId || 'free-agent';
      const existing = map.get(key);
      map.set(key, {
        count: (existing?.count ?? 0) + 1,
        lastIndex: idx,
      });
    });
    if (map.size === 0 && driver.teamId) {
      map.set(driver.teamId, { count: 0, lastIndex: 0 });
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].lastIndex - a[1].lastIndex)
      .map(([tid, meta]) => ({
        team: teams.find((t) => t.id === tid),
        count: meta.count,
      }));
  }, [raceHistory, teams, driver.teamId]);

  const driverTransactions = useMemo(
    () =>
      finances
        .filter((tx) => tx.driverId === driver.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [finances, driver.id]
  );

  const driverLicense =
    licenses.find((l) => l.driverId === driver.id && l.seasonId === activeSeason.id) ??
    licenses.find((l) => l.driverId === driver.id);
  const activeLoan = loans.find(
    (l) => l.driverId === driver.id && l.seasonId === activeSeason.id && l.status !== 'Abgeschlossen'
  );

  const editable = canEditDriver(driver);

  useEffect(() => {
    if (driverProfileAutoEdit && editable) {
      setDraft({ ...driver });
      setBookLicenseOnSave(false);
      setEditOpen(true);
      clearDriverProfileAutoEdit();
    }
  }, [driverProfileAutoEdit, editable, driver, clearDriverProfileAutoEdit]);

  const draftIsActive =
    !draft.archived &&
    draft.status !== 'Nicht verfügbar' &&
    draft.seasonRole !== 'Nicht verfügbar';

  const numberConflict = useMemo(() => {
    if (!editOpen || !draftIsActive) return undefined;
    return findDriverNumberConflict(drivers, draft.number, {
      excludeDriverId: driver.id,
      division: draft.division,
      hasMultipleDivisions,
    });
  }, [editOpen, draftIsActive, drivers, draft.number, driver.id, draft.division, hasMultipleDivisions]);

  const suggestedFreeNumber = useMemo(
    () =>
      findNextFreeDriverNumber(drivers, {
        excludeDriverId: driver.id,
        division: draft.division,
        hasMultipleDivisions,
      }),
    [drivers, driver.id, draft.division, hasMultipleDivisions]
  );

  const birthdayInfo = useMemo(
    () => getDriverBirthdayInfo(driver.birthDate),
    [driver.birthDate]
  );

  const visibleGamertags = useMemo(() => {
    if (!driver.showGamertagsOnProfile) return [];
    const items: Array<{ label: string; value: string; accent: string }> = [];
    if (driver.eaName?.trim()) items.push({ label: 'EA', value: driver.eaName.trim(), accent: 'text-slate-200' });
    if (driver.psnName?.trim()) items.push({ label: 'PSN', value: driver.psnName.trim(), accent: 'text-[#93C5FD]' });
    if (driver.discordName?.trim()) items.push({ label: 'Discord', value: driver.discordName.trim(), accent: 'text-[#22D3EE]' });
    return items;
  }, [driver.showGamertagsOnProfile, driver.eaName, driver.psnName, driver.discordName]);

  const showPublicBirthday = Boolean(driver.showBirthdayOnProfile && birthdayInfo);
  const f1SinceText = driver.f1Since?.trim() || '';

  const handleOpenEdit = () => {
    setDraft({ ...driver });
    setBookLicenseOnSave(false);
    setEditOpen(true);
  };

  const handleHelmetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 420, 0.84);
      setDraft((prev) => ({ ...prev, helmetUrl: compressed }));
    } catch {
      // ignore invalid image
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 420, 0.84);
      setDraft((prev) => ({
        ...prev,
        avatarUrl: compressed,
        displayImageMode: 'avatar',
      }));
    } catch {
      // ignore invalid image
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveRole: DriverSeasonRole =
      draft.seasonRole === 'Nicht verfügbar' || draft.status === 'Nicht verfügbar'
        ? 'Nicht verfügbar'
        : draft.seasonRole === 'Stammfahrer' || draft.seasonRole === 'Ersatzfahrer'
        ? draft.seasonRole
        : draft.teamId
        ? 'Stammfahrer'
        : 'Ersatzfahrer';

    const normalizedTeamId = effectiveRole === 'Nicht verfügbar' ? '' : draft.teamId;
    const normalizedStatus: DriverStatus =
      effectiveRole === 'Nicht verfügbar'
        ? 'Nicht verfügbar'
        : normalizedTeamId
        ? 'Teamfahrer'
        : 'Free Agent';

    const teamOrDivisionChanged =
      normalizedTeamId !== driver.teamId ||
      draft.division !== driver.division ||
      normalizedStatus !== driver.status;
    if (isAdminMode && teamOrDivisionChanged && normalizedStatus === 'Teamfahrer' && normalizedTeamId) {
      const taken = getTeamDivisionDrivers(drivers, normalizedTeamId, draft.division, driver.id).length;
      if (taken >= MAX_DRIVERS_PER_TEAM_PER_DIVISION) {
        return;
      }
    }
    const nextOvr = Math.round(
      draft.pace * 0.34 + draft.racecraft * 0.32 + draft.consistency * 0.22 + draft.experience * 0.12
    );
    const derivedSeasonRole: DriverSeasonRole = effectiveRole;

    const activatingWithoutPaidLicense =
      Boolean(activeSeason.licenseSettled) &&
      normalizedStatus !== 'Nicht verfügbar' &&
      !paidLicenseThisSeason;

    if (numberConflict) {
      pushToast(
        `Startnummer #${draft.number} ist in dieser Liga bereits an ${numberConflict.name} vergeben.`,
        'red'
      );
      return;
    }

    const saved = await upsertDriver({
      ...draft,
      teamId: normalizedTeamId,
      status: normalizedStatus,
      seasonRole: derivedSeasonRole,
      baseOvr: nextOvr,
      careerPhase: draft.careerPhaseManual || careerMeta.phase.label,
      dna: draft.dnaManual || dnaMeta.dna.label,
      isBlankProfile: isAdminMode ? draft.isBlankProfile : false,
    });
    if (!saved) return;

    if (isAdminMode && activatingWithoutPaidLicense) {
      if (bookLicenseOnSave) {
        await chargeSingleDriverLicense(
          driver.id,
          activeSeason.id,
          derivedSeasonRole === 'Stammfahrer' ? 'Stammfahrer' : 'Ersatzfahrer'
        );
      } else {
        pushToast(
          `Hinweis: ${draft.name} wurde als ${derivedSeasonRole} eingetragen, hat aber für ${activeSeason.name} noch keine Lizenz. Bitte vor dem ersten Rennen nachbuchen!`,
          'gold'
        );
      }
    }

    setBookLicenseOnSave(false);
    setEditOpen(false);
  };

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = Math.abs(Math.round(Number(txAmount) || 0));
    if (raw <= 0) return;
    const signedAmount = txType === 'expense' ? -raw : raw;
    await addTransaction({
      driverId: driver.id,
      seasonId: activeSeason.id,
      category: txCat,
      amount: signedAmount,
      description: txDesc.trim() || `${txCat} (${activeSeason.name})`,
      date: txDate,
    });
    setTxAmount('');
    setTxDesc('');
  };

  const totalIncome = driverTransactions
    .filter((t) => t.amount > 0)
    .reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = driverTransactions
    .filter((t) => t.amount < 0)
    .reduce((acc, t) => acc + Math.abs(t.amount), 0);

  // Additional derived stats matching reference screenshot
  const posGained = raceHistory.reduce((acc, { res }) => {
    const diff = res.gridPos - res.finishPos;
    return diff > 0 && !res.dnf && !res.dsq ? acc + diff : acc;
  }, 0);
  const posLost = raceHistory.reduce((acc, { res }) => {
    const diff = res.finishPos - res.gridPos;
    return diff > 0 && !res.dnf && !res.dsq ? acc + diff : acc;
  }, 0);
  const startFinishSame = raceHistory.filter(
    ({ res }) => !res.dnf && !res.dsq && res.gridPos === res.finishPos
  ).length;
  const p11to15 = raceHistory.filter(
    ({ res }) => !res.dnf && !res.dsq && res.finishPos >= 11 && res.finishPos <= 15
  ).length;
  const trackLimitsCount = penalties.filter(
    (p) =>
      p.driverId === driver.id &&
      p.status !== 'Aufgehoben' &&
      (!scopedSeasonId || p.seasonId === scopedSeasonId) &&
      p.reason.toLowerCase().includes('track')
  ).length;

  const firstMarketLabel = driver.marketHistory[0]?.roundLabel ?? 'Start';
  const lastMarketLabel =
    driver.marketHistory[driver.marketHistory.length - 1]?.roundLabel ?? 'Aktuell';

  return (
    <div className="space-y-5">
      {!embedded && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Zurück zur Fahrerübersicht</span>
        </button>
      )}

      {/* === 1. SIGNATURE FAHRERKARTE === */}
      <section className="rounded-2xl bg-[#0D1318] border border-white/[0.11] p-4 sm:p-6 space-y-5 shadow-2xl">
        {/* Top Row: Driver Name + #Number + Action Buttons */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="text-[11px] font-medium tracking-[0.12em] text-slate-400 uppercase">
              Fahrerakte · Aktueller Stand
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-none">
                {driver.name}
              </h2>
              <CountryFlag
                code={driver.countryCode}
                alt={driver.countryName}
                className="w-9 h-6"
              />
              <span className="font-mono text-sm font-semibold px-2.5 py-0.5 rounded-md bg-[#060A0E] border border-white/15 text-white tabular-nums">
                #{driver.number}
              </span>
              {driver.licensed === false || driverLicense?.onlyTeamPoints ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-md bg-[#EF4444]/15 border border-[#EF4444]/35 text-[#FCA5A5]">
                  <ShieldOff className="w-3.5 h-3.5" />
                  <span>Ohne Lizenz · Nur Team-Punkte</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-md bg-[#06B6D4]/15 border border-[#06B6D4]/35 text-[#22D3EE]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Lizenz aktiv</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span>{driver.countryName}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">
                {displayTeam
                  ? isNonDrivingPrincipal
                    ? `${displayTeam.name} · Teamchef`
                    : displayTeam.name
                  : driver.status === 'Nicht verfügbar' || driver.seasonRole === 'Nicht verfügbar'
                    ? 'Kein Team'
                    : 'Free Agent'}
              </span>
              {isPrincipal && !isNonDrivingPrincipal && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FDE047] font-medium">Teamchef (TC)</span>
                </>
              )}
              {hasMultipleDivisions && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#22D3EE]">
                    {activeSeason.divisionNames[driver.division - 1] || `Div ${driver.division}`}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              {isNonDrivingPrincipal ? (
                <span>Teamchef (fährt nicht)</span>
              ) : driver.status === 'Nicht verfügbar' || driver.seasonRole === 'Nicht verfügbar' ? (
                <span className="text-[#FCA5A5]">Nicht verfügbar</span>
              ) : (
                <span
                  className={
                    (driver.seasonRole ?? (driver.status === 'Teamfahrer' ? 'Stammfahrer' : 'Ersatzfahrer')) ===
                    'Stammfahrer'
                      ? 'text-[#22D3EE]'
                      : 'text-[#FACC15]'
                  }
                >
                  {driver.seasonRole ?? (driver.status === 'Teamfahrer' ? 'Stammfahrer' : 'Ersatzfahrer')}
                </span>
              )}
              {driver.isBlankProfile && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#EAB308]">Blanko-Profil</span>
                </>
              )}
            </div>
            {(f1SinceText || visibleGamertags.length > 0 || showPublicBirthday) && (
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {f1SinceText && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/10 text-slate-200">
                    <Flag className="w-3 h-3 text-[#22D3EE] shrink-0" />
                    <span>F1 seit {f1SinceText}</span>
                  </span>
                )}
                {showPublicBirthday && birthdayInfo && (
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                      birthdayInfo.isToday
                        ? 'bg-[#EAB308]/20 border-[#EAB308]/55 text-[#FDE047]'
                        : 'bg-white/[0.04] border-white/10 text-slate-200'
                    }`}
                  >
                    <Cake className="w-3 h-3 text-[#FACC15] shrink-0" />
                    <span>
                      {birthdayInfo.isToday
                        ? `Heute Geburtstag! (${birthdayInfo.formattedShort}${birthdayInfo.turningAge ? ` · ${birthdayInfo.turningAge} J.` : ''})`
                        : `Geburtstag: ${birthdayInfo.formattedFull}`}
                    </span>
                  </span>
                )}
                {visibleGamertags.map((tag) => (
                  <span
                    key={tag.label}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-md bg-[#060A0E] border border-white/10 text-slate-300"
                  >
                    <Gamepad2 className="w-3 h-3 text-slate-500 shrink-0" />
                    <span className="text-slate-500 font-sans">{tag.label}:</span>
                    <span className={tag.accent}>{tag.value}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setFinanceOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#EAB308]/12 border border-[#EAB308]/45 text-[#FACC15] hover:bg-[#EAB308]/22 transition-colors cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Finanzen</span>
            </button>
            <button
              type="button"
              onClick={() => setContractOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#131B22] border border-white/12 text-slate-200 hover:border-white/25 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Vertrag</span>
            </button>
            {editable && (
              <button
                type="button"
                onClick={handleOpenEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/50 text-[#22D3EE] hover:bg-[#06B6D4]/25 transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{isAdminMode ? 'Bearbeiten' : 'Mein Profil bearbeiten'}</span>
              </button>
            )}
            {isAdminMode && (
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                title="Fahrer dauerhaft löschen"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#EF4444]/12 border border-[#EF4444]/40 text-[#FCA5A5] hover:bg-[#EF4444]/22 hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Löschen</span>
              </button>
            )}
          </div>
        </div>

        {/* Late Activation License Notice (before Driver's 1st race) */}
        {needsLateLicense && (
          <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
              <div className="text-xs text-slate-200">
                <strong className="text-[#FBBF24]">Lizenz-Hinweis (Späte Aktivierung):</strong>{' '}
                {driver.name} hat für {activeSeason.name} noch keine Lizenz gebucht. Die Lizenzbuchung ({formatCurrency(licenseFee)}) muss{' '}
                <strong>vor dem ersten gefahrenen Rennen</strong> erfolgen!
              </div>
            </div>
            {isAdminMode && (
              <button
                type="button"
                onClick={() =>
                  chargeSingleDriverLicense(
                    driver.id,
                    activeSeason.id,
                    driver.seasonRole === 'Stammfahrer' ? 'Stammfahrer' : 'Ersatzfahrer'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Lizenz jetzt nachbuchen (-{formatCurrency(licenseFee)})</span>
              </button>
            )}
          </div>
        )}

        {/* Centerpiece Studio Car Banner with Team-Color Glow, Portrait & Red-Framed OVR Boxes */}
        <div
          className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#06090C] min-h-[240px] sm:min-h-[290px] flex flex-col justify-between p-4 sm:p-6"
          style={{
            backgroundImage: `radial-gradient(ellipse 65% 75% at 58% 48%, ${teamColor}33 0%, ${teamColor}12 40%, #06090C 78%)`,
          }}
        >
          {/* Team Car Render or Free Agent / Nicht verfügbar Wordmark */}
          <div className="absolute inset-0 flex items-center justify-center z-[1] pointer-events-none select-none px-4 sm:px-10">
            <DriverCarVisual
              team={displayTeam}
              status={driver.status}
              forceShowCar={isNonDrivingPrincipal}
              variant="banner"
            />
          </div>
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#06090C]/90 via-transparent to-[#06090C]/35 pointer-events-none z-[2]"
            aria-hidden="true"
          />

          {/* Top Bar inside Car Banner: Driver Portrait / Helmet */}
          <div className="relative z-10 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <HelmetImage
                  src={getDriverPortraitUrl(driver)}
                  alt={
                    driver.displayImageMode === 'avatar' && driver.avatarUrl
                      ? `Profilbild ${driver.name}`
                      : `Helm ${driver.name}`
                  }
                  teamColor={teamColor}
                  className="w-16 h-16 sm:w-20 sm:h-20 shadow-xl"
                />
                {driver.avatarUrl && (
                  <img
                    src={resolvePublicUrl(driver.displayImageMode === 'avatar' ? driver.helmetUrl : driver.avatarUrl)}
                    alt="Sekundärbild"
                    referrerPolicy="no-referrer"
                    className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-md object-cover border-2 border-[#06090C] bg-[#0D1318]"
                  />
                )}
              </div>
              <div className="hidden sm:block">
                <div className="text-[11px] font-medium text-[#EAB308]">
                  {careerMeta.phase.label}
                </div>
                <div className="text-xs font-semibold text-white mt-0.5">
                  {dnaMeta.dna.label}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {dnaMeta.reason}
                </div>
              </div>
            </div>

            {/* OVR GESAMT Framed Box */}
            <div className="rounded-lg bg-[#0A0D12]/90 border border-[#EF4444]/65 px-4 py-2 text-center shadow-lg backdrop-blur-xs">
              <div className="text-[10px] font-medium tracking-[0.14em] text-slate-300 uppercase leading-tight">
                OVR · Gesamt
              </div>
              <div className="font-display text-4xl sm:text-5xl font-bold leading-none text-white tabular-nums mt-0.5">
                {careerStats.computedOvr}
              </div>
            </div>
          </div>

          {/* Bottom Bar inside Car Banner: Team Name + 5 Sub-Rating Tiles */}
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mt-14 sm:mt-20">
            <div>
              <div className="text-[10px] font-medium tracking-[0.18em] text-slate-300 uppercase mb-1">
                Fahrerkarte · Aktiv
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <TeamColorBar color={teamColor} className="w-1 h-6 rounded-full" />
                <span className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {displayTeam
                    ? displayTeam.name
                    : driver.status === 'Nicht verfügbar'
                      ? 'Nicht verfügbar'
                      : 'Free Agent'}
                </span>
                {isNonDrivingPrincipal && (
                  <span className="text-[11px] font-semibold uppercase tracking-[0.1em] px-2 py-0.5 rounded bg-[#EAB308]/20 border border-[#EAB308]/45 text-[#FDE047]">
                    Teamchef
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[
                { label: 'REN', value: driver.racecraft },
                { label: 'TEM', value: driver.pace },
                { label: 'KON', value: driver.consistency },
                { label: 'RTG', value: Math.round(careerStats.avgRating) },
                { label: 'ERF', value: driver.experience },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="rounded-lg bg-[#0A0D12]/90 border border-[#EF4444]/55 px-2.5 py-1.5 text-center min-w-[46px] sm:min-w-[54px] backdrop-blur-xs"
                >
                  <div className="text-[10px] text-slate-400 font-medium leading-none">
                    {tile.label}
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums leading-tight mt-0.5">
                    {tile.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* === 2. COMPACT STAT GRID (FORTLAUFEND / SAISON) === */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] font-medium tracking-[0.12em] text-slate-400 uppercase">
            {!selectedScopeSeason
              ? 'Karriere-Statistiken · Fortlaufend ab Rennen 1 bis aktuell'
              : `Saison-Statistiken · ${selectedScopeSeason.name}`}
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#060A0E] border border-white/10">
            <button
              type="button"
              onClick={() => setStatsScope('career')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                !selectedScopeSeason
                  ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Gesamt (Fortlaufend)
            </button>
            <div className="relative flex items-center">
              <select
                aria-label="Saison für Statistiken auswählen"
                value={selectedScopeSeason ? selectedScopeSeason.id : 'career'}
                onChange={(e) => setStatsScope(e.target.value)}
                className={`appearance-none pl-2.5 pr-7 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer focus:outline-none ${
                  selectedScopeSeason
                    ? 'bg-[#EAB308]/20 text-[#FACC15] border border-[#EAB308]/40'
                    : 'bg-transparent text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                <option value="career" className="bg-[#0B1015] text-slate-300">
                  Saison wählen…
                </option>
                {sortedSeasons.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0B1015] text-white">
                    {s.name}{s.status === 'active' ? ' (Aktiv)' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown
                className={`w-3.5 h-3.5 pointer-events-none absolute right-2 ${
                  selectedScopeSeason ? 'text-[#FACC15]' : 'text-slate-400'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Row 1: Rekorde · Erfolge · Rennleistung */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="flex items-center gap-2 pb-2.5 mb-2 border-b border-white/[0.07]">
              <Trophy className="w-4 h-4 text-[#EAB308]" />
              <h3 className="font-display text-lg font-semibold text-white">Rekorde</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <StatRow label="Grand Slam" value={`${stats.grandSlams}x`} valueClass="text-[#EAB308]" />
              <StatRow label="Größter Positionsgewinn" value={`+${stats.biggestGain} Plätze`} valueClass="text-[#22D3EE]" />
              <StatRow label="Längste Siegesserie" value={`${stats.longestWinStreak} Rennen`} />
              <StatRow label="Fahrer des Tages" value={`${stats.dotdCount}x`} />
            </div>
          </div>

          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Erfolge</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <StatRow label="Siege" value={stats.wins} valueClass="text-[#EAB308]" />
              <StatRow label="Podien" value={stats.podiums} />
              <StatRow label="P4–P6" value={stats.p4to6} />
              <StatRow label="P7–P10" value={stats.p7to10} />
              <StatRow label="P11–P15" value={p11to15} />
            </div>
          </div>

          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Rennleistung</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <StatRow label="Positionsgewinne" value={posGained} valueClass="text-[#22D3EE]" />
              <StatRow label="Positionsverluste" value={posLost} valueClass={posLost > posGained ? 'text-[#EF4444]' : 'text-slate-200'} />
              <StatRow label="Start / Ziel gleich" value={startFinishSame} />
              <StatRow label="Schnellste Runden" value={stats.fastestLaps} />
              <StatRow label="Ø Platzierung" value={stats.avgFinish > 0 ? stats.avgFinish.toFixed(1) : '—'} />
            </div>
          </div>
        </div>

        {/* Row 2: Zuverlässigkeit · Aktueller Marktwert */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Zuverlässigkeit</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <StatRow label="Rennen" value={stats.races} />
              <StatRow label="DNF" value={stats.dnfs} valueClass={stats.dnfs > 0 ? 'text-[#EF4444]' : 'text-white'} />
              <StatRow label="DSQ" value={stats.dsqs} valueClass={stats.dsqs > 0 ? 'text-[#EF4444]' : 'text-white'} />
              <StatRow label="Track Limits" value={trackLimitsCount} />
              <StatRow label="Strafen" value={stats.penaltiesCount} />
              {stats.wmDeduction && stats.wmDeduction > 0 ? (
                <StatRow label="WM-Abzug" value={`−${stats.wmDeduction} Pkt.`} valueClass="text-[#EF4444]" />
              ) : null}
              <StatRow label="Zielankunftsquote" value={`${stats.finishRate},00%`} valueClass="text-[#22D3EE]" />
            </div>
          </div>

          <div className="md:col-span-2 rounded-xl bg-[#090E13] border border-white/[0.08] p-4 flex flex-col">
            <div className="text-xs text-slate-400">Aktueller Marktwert</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-[#EAB308] tabular-nums mt-1 pb-3 border-b border-white/[0.07]">
              {formatCurrency(driver.marketValue)}
            </div>
            <div className="mt-2.5 space-y-1 max-h-36 overflow-y-auto pr-2 font-mono text-xs tabular-nums">
              {driver.marketHistory.map((pt, idx) => (
                <div key={`${pt.roundLabel}-${idx}`} className="flex items-center justify-between text-slate-300">
                  <span className="text-slate-400">
                    {pt.roundLabel}
                  </span>
                  <div className="flex items-center gap-3">
                    <span>{formatCurrency(pt.value)}</span>
                    {idx > 0 && (
                      <span className={pt.delta >= 0 ? 'text-[#22D3EE]' : 'text-[#EF4444]'}>
                        {pt.delta >= 0 ? '+' : ''}
                        {formatCurrency(pt.delta)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 3: Qualifying · Fahrerprofil · Gefahrene Fahrzeuge */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Qualifying</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <StatRow label="Poles" value={`${stats.poles}x`} valueClass="text-[#22D3EE]" />
              <StatRow label="Top 3 Quali" value={`${stats.top3Starts}x`} />
              <StatRow label="Ø Startposition" value={stats.avgStart > 0 ? stats.avgStart.toFixed(1) : '—'} />
            </div>
          </div>

          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Fahrerprofil</h3>
            </div>
            <div className="divide-y divide-white/[0.04]">
              <div className="py-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-400">Karrierephase</span>
                  <span className={`font-semibold ${careerMeta.phase.accentClass}`}>
                    {careerMeta.phase.label}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 text-right mt-0.5 tabular-nums">
                  {careerMeta.reason}
                </div>
              </div>
              <div className="py-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-400">Fahrer-DNA</span>
                  <span className="font-semibold text-[#22D3EE]">{dnaMeta.dna.label}</span>
                </div>
                <div className="text-[11px] text-slate-500 text-right mt-0.5 tabular-nums">
                  {dnaMeta.reason}
                </div>
              </div>
              <StatRow label="Stärke" value={driver.strength} valueClass="text-[#EAB308]" />
            </div>
          </div>

          <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
            <div className="pb-2.5 mb-2 border-b border-white/[0.07]">
              <h3 className="font-display text-lg font-semibold text-white">Gefahrene Fahrzeuge</h3>
            </div>
            <div className="space-y-2 mt-2">
              {drivenCars.map(({ team: t, count }) => (
                <div
                  key={t?.id ?? 'free'}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0D1318] border border-white/[0.07]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-16 h-8 rounded overflow-hidden bg-[#06090C] flex items-center justify-center shrink-0 px-1"
                      style={{
                        backgroundImage: `radial-gradient(circle at 50% 60%, ${(t?.color ?? '#64748B')}33, transparent 75%)`,
                      }}
                    >
                      {t?.carImageUrl ? (
                        <img
                          src={resolvePublicUrl(t.carImageUrl)}
                          alt={t.name}
                          className="h-7 max-w-[58px] object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
                        />
                      ) : (
                        <span className="font-display italic text-[9px] font-black uppercase text-[#22D3EE] leading-none">
                          FA
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-medium text-white truncate">
                      {t?.name ?? 'Free Agent'}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#EAB308] shrink-0">
                    {count}x
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* === 3. FULL-WIDTH RENNHISTORIE & STRECKEN === */}
      <section className="rounded-2xl bg-[#0D1318] border border-white/[0.1] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <h3 className="font-display text-xl font-bold text-white">
            Rennhistorie &amp; Strecken
          </h3>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {raceHistory.length > RECENT_RACES_LIMIT
              ? `Letzte ${RECENT_RACES_LIMIT} von ${raceHistory.length} Einsätzen`
              : `${raceHistory.length} Einsätze`}{' '}
            · {!selectedScopeSeason ? 'Alle Saisons (Fortlaufend)' : selectedScopeSeason.name}
          </span>
        </div>

        {raceHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            {!selectedScopeSeason
              ? 'Noch keine absolvierten Rennen.'
              : `Keine absolvierten Rennen in ${selectedScopeSeason.name}.`}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#080C10] text-[11px] uppercase tracking-wider text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="px-5 py-3 font-medium">Datum</th>
                  {!selectedScopeSeason && <th className="px-4 py-3 font-medium">Saison</th>}
                  <th className="px-4 py-3 font-medium">Runde</th>
                  <th className="px-4 py-3 font-medium">Strecke</th>
                  <th className="px-4 py-3 font-medium">Wetter</th>
                  {showHistoryDivisionCol && <th className="px-4 py-3 font-medium">Div.</th>}
                  <th className="px-4 py-3 font-medium text-right">Pos.</th>
                  <th className="px-4 py-3 font-medium text-right">Grid</th>
                  <th className="px-4 py-3 font-medium text-right">Pkt.</th>
                  <th className="px-5 py-3 font-medium text-right">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] tabular-nums">
                {recentRaceHistory.map(({ race, res }) => {
                  const weatherMeta = getWeatherMeta(race.weather);
                  const raceSeason = seasons.find((s) => s.id === race.seasonId);
                  return (
                    <tr key={race.id} className="hover:bg-white/[0.025] transition-colors">
                      <td className="px-5 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {formatDateDE(race.date)}
                      </td>
                      {!selectedScopeSeason && (
                        <td className="px-4 py-3 font-mono text-xs text-[#22D3EE] whitespace-nowrap">
                          {raceSeason?.code ?? race.seasonId}
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">R{race.round}</td>
                      <td className="px-4 py-3 font-medium text-white whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <CountryFlag code={race.countryCode} alt={race.name} className="w-4 h-3" />
                          <span>{race.name}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                        <span>{weatherMeta.emoji} {weatherMeta.shortLabel}</span>
                      </td>
                      {showHistoryDivisionCol && (
                        <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                          {(raceSeason?.divisionCount ?? 1) > 1 ? `Div ${race.division}` : 'Gesamt'}
                        </td>
                      )}
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold ${
                          res.dnf || res.dsq
                            ? 'text-[#EF4444]'
                            : res.finishPos === 1
                              ? 'text-[#EAB308]'
                              : 'text-white'
                        }`}
                      >
                        {res.dnf ? 'DNF' : res.dsq ? 'DSQ' : res.finishPos}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400">
                        {res.gridPos}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white">
                        {res.points}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs whitespace-nowrap">
                        <span className="text-[#22D3EE] font-semibold">
                          {res.performanceScore.toFixed(1)}
                        </span>
                        {race.settingsSnapshot && (
                          <span className="text-slate-500 ml-1.5">
                            v{race.settingsSnapshot.version}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* === 4. FULL-WIDTH MARKTWERT-ENTWICKLUNG CHART === */}
      <section className="rounded-2xl bg-[#0D1318] border border-white/[0.1] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="font-display text-xl font-bold text-white">
              Marktwert-Entwicklung
            </h3>
          </div>
          <span className="font-mono text-xs text-[#EAB308] tabular-nums">
            {formatCurrency(driver.marketValue)}
          </span>
        </div>

        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={driver.marketHistory} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="roundLabel" stroke="#64748B" fontSize={11} hide />
              <YAxis stroke="#64748B" fontSize={11} hide domain={['dataMin - 200000', 'dataMax + 200000']} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#080C10',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#F1F5F9',
                }}
                formatter={(value: unknown) => [formatCurrency(Number(value)), 'Marktwert']}
              />
              <Line
                type="linear"
                dataKey="value"
                stroke="#06B6D4"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#EAB308', stroke: '#060A0E', strokeWidth: 1.5 }}
                activeDot={{ r: 6, fill: '#22D3EE', stroke: '#060A0E', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
          <span>{firstMarketLabel}</span>
          <span>{lastMarketLabel}</span>
        </div>
      </section>

      {/* === MODAL: FINANZEN === */}
      <ModalShell
        open={financeOpen}
        onClose={() => setFinanceOpen(false)}
        title={`Finanzen · ${driver.name}`}
        subtitle="Kontostand, Gehalt, Sponsoren, Prämien, Lizenzkosten & Leihverträge"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-4">
              <div className="text-xs text-slate-400">Kontostand</div>
              <div className={`font-mono text-xl font-bold mt-1 tabular-nums ${driver.balance >= 0 ? 'text-white' : 'text-[#EF4444]'}`}>
                {formatCurrency(driver.balance)}
              </div>
            </div>
            <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-4">
              <div className="text-xs text-slate-400">Einnahmen</div>
              <div className="font-mono text-xl font-bold text-[#22D3EE] mt-1 tabular-nums">
                +{formatCurrency(totalIncome)}
              </div>
            </div>
            <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-4">
              <div className="text-xs text-slate-400">Ausgaben / Gebühren</div>
              <div className="font-mono text-xl font-bold text-[#EF4444] mt-1 tabular-nums">
                -{formatCurrency(totalExpenses)}
              </div>
            </div>
          </div>

          {isAdminMode && (
            <form
              onSubmit={handleSaveTransaction}
              className="space-y-3 p-4 rounded-lg bg-[#090E13] border border-white/[0.08]"
            >
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTxType('income')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                    txType === 'income'
                      ? 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#4ADE80]'
                      : 'bg-[#0D1318] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  + Einnahme / Gutschrift
                </button>
                <button
                  type="button"
                  onClick={() => setTxType('expense')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                    txType === 'expense'
                      ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                      : 'bg-[#0D1318] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  − Ausgabe / Abzug
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <select
                  value={txCat}
                  onChange={(e) => {
                    const nextCat = e.target.value as FinanceCategory;
                    setTxCat(nextCat);
                    setTxType(EXPENSE_DEFAULT_CATEGORIES.includes(nextCat) ? 'expense' : 'income');
                  }}
                  className="px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/10 text-white"
                >
                  {FINANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Betrag € (z. B. 10000000)"
                  className="px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/10 text-white font-mono"
                />
                <input
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="Beschreibung"
                  className="px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/10 text-white"
                />
                <button
                  type="submit"
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                    txType === 'income'
                      ? 'bg-[#22C55E] text-[#04120B] hover:bg-[#4ADE80]'
                      : 'bg-[#EF4444] text-white hover:bg-[#F87171]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{txType === 'income' ? 'Gutbuchen (+)' : 'Abbuchen (−)'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
            {driverTransactions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Keine Transaktionen vorhanden.
              </div>
            ) : (
              driverTransactions.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="text-white font-medium truncate">{tx.description}</div>
                    <div className="text-slate-400 font-mono mt-0.5">
                      {formatDateDE(tx.date)} · {tx.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        tx.amount >= 0 ? 'text-[#22D3EE]' : 'text-[#EF4444]'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}
                      {formatCurrency(tx.amount)}
                    </span>
                    {isAdminMode && (
                      confirmDeleteTxId === tx.id ? (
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
                          title="Buchung stornieren & Kontostand zurücksetzen"
                          onClick={() => setConfirmDeleteTxId(tx.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-[#F87171] hover:bg-[#EF4444]/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </ModalShell>

      {/* === MODAL: VERTRAG === */}
      <ContractModal
        open={contractOpen}
        onClose={() => setContractOpen(false)}
        driver={driver}
        drivers={drivers}
        team={displayTeam}
        teams={teams}
        driverLicense={driverLicense}
        activeLoan={activeLoan}
        activeSeasonId={activeSeason.id}
        activeSeasonCode={activeSeason.code}
        activeSeasonName={activeSeason.name}
        isAdminMode={isAdminMode}
        onSaveContract={async (contract: DriverContract) => {
          return saveDriverContract(driver.id, contract);
        }}
        onTerminateContract={async (params) => {
          await terminateDriverContract({
            driverId: driver.id,
            ...params,
          });
        }}
        onExecuteReleaseClause={async (params) => {
          await executeReleaseClause({
            driverId: driver.id,
            ...params,
          });
        }}
      />

      {/* === MODAL: PROFIL BEARBEITEN (HELM + EIGENES PROFILBILD) === */}
      <ModalShell
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Fahrerprofil bearbeiten"
        subtitle={
          isAdminMode
            ? 'Admin-Modus: Alle Attribute, Nationalität, Helm, Profilbild, Team & Ratings bearbeitbar'
            : 'Fahrer-Modus: Name, Nummer, Nationalität, Geburtstag, Gaming-IDs, Helm & Profilbild anpassen'
        }
      >
        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Fahrername</label>
              <input
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Startnummer (#)</label>
              <input
                type="number"
                min={0}
                max={999}
                value={draft.number}
                onChange={(e) => setDraft({ ...draft, number: Number(e.target.value) })}
                className={`w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border text-white font-mono focus:outline-none ${
                  numberConflict
                    ? 'border-[#EF4444] focus:border-[#EF4444]'
                    : 'border-white/10 focus:border-[#06B6D4]'
                }`}
              />
              {numberConflict && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#FCA5A5]">
                  <span>Bereits vergeben an {numberConflict.name}.</span>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, number: suggestedFreeNumber })}
                    className="text-[#22D3EE] hover:underline font-medium cursor-pointer"
                  >
                    Freie Nr. #{suggestedFreeNumber} wählen
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Nationalität</label>
              <div className="flex items-center gap-2">
                <div className="w-10 h-9 rounded-lg bg-[#060A0E] border border-white/10 flex items-center justify-center shrink-0">
                  <CountryFlag
                    code={draft.countryCode}
                    alt={draft.countryName}
                    className="w-6 h-4"
                  />
                </div>
                <select
                  value={(draft.countryCode || 'DE').toUpperCase() === 'UK' ? 'GB' : (draft.countryCode || 'DE').toUpperCase()}
                  onChange={(e) => {
                    const code = e.target.value;
                    setDraft({
                      ...draft,
                      countryCode: code,
                      countryName: getCountryNameByCode(code, draft.countryName),
                    });
                  }}
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                >
                  {!NATIONALITY_OPTIONS.some(
                    (opt) => opt.code === ((draft.countryCode || 'DE').toUpperCase() === 'UK' ? 'GB' : (draft.countryCode || 'DE').toUpperCase())
                  ) && draft.countryCode && (
                    <option value={draft.countryCode.toUpperCase()}>
                      {draft.countryName || draft.countryCode.toUpperCase()} ({draft.countryCode.toUpperCase()})
                    </option>
                  )}
                  {NATIONALITY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.name} ({opt.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Stärke</label>
              <input
                value={draft.strength}
                onChange={(e) => setDraft({ ...draft, strength: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
              />
            </div>
            {isAdminMode && (
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Fahrer-DNA</label>
                <select
                  value={draft.dnaManual ?? ''}
                  onChange={(e) => setDraft({ ...draft, dnaManual: e.target.value || undefined })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
                >
                  <option value="">Automatisch ({dnaMeta.dna.label})</option>
                  {DRIVER_DNAS.map((d) => (
                    <option key={d.id} value={d.label}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Optional Personal Info & Gaming IDs */}
          <div className="pt-4 border-t border-white/[0.08] space-y-4">
            <div>
              <div className="text-xs font-semibold text-white">
                Persönliche Angaben &amp; Gaming-IDs (freiwillig)
              </div>
              <div className="text-[11px] text-slate-400">
                Alle Angaben in diesem Bereich sind optional. Gaming-IDs und Geburtstag erscheinen nur öffentlich, wenn du den jeweiligen Haken setzt.
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">EA-Name (optional)</label>
                <input
                  maxLength={64}
                  value={draft.eaName ?? ''}
                  onChange={(e) => setDraft({ ...draft, eaName: e.target.value })}
                  placeholder="z. B. EA_Spieler"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">PSN-Name (optional)</label>
                <input
                  maxLength={64}
                  value={draft.psnName ?? ''}
                  onChange={(e) => setDraft({ ...draft, psnName: e.target.value })}
                  placeholder="z. B. PSN_ID"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Discord-Name (optional)</label>
                <input
                  maxLength={64}
                  value={draft.discordName ?? ''}
                  onChange={(e) => setDraft({ ...draft, discordName: e.target.value })}
                  placeholder="z. B. spielername"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none rounded-lg bg-[#060A0E] border border-white/[0.07] px-3 py-2.5">
              <input
                type="checkbox"
                checked={Boolean(draft.showGamertagsOnProfile)}
                onChange={(e) =>
                  setDraft({ ...draft, showGamertagsOnProfile: e.target.checked })
                }
                className="accent-[#06B6D4] mt-0.5 shrink-0"
              />
              <span>
                <strong className="text-white">EA-, PSN- &amp; Discord-Namen öffentlich im Profil anzeigen</strong>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Ohne Haken bleiben diese Namen für andere Besucher ausgeblendet.
                </span>
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Fährt F1 seit (optional)
                </label>
                <input
                  maxLength={32}
                  value={draft.f1Since ?? ''}
                  onChange={(e) => setDraft({ ...draft, f1Since: e.target.value })}
                  placeholder="z. B. 2019 oder F1 2020"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400">
                    Geburtsdatum (freiwillig)
                  </label>
                  {draft.birthDate && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, birthDate: '', showBirthdayOnProfile: false })
                      }
                      className="text-[11px] text-slate-400 hover:text-[#FCA5A5] cursor-pointer"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={draft.birthDate ?? ''}
                  onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white font-mono [color-scheme:dark] focus:outline-none focus:border-[#06B6D4]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none rounded-lg bg-[#060A0E] border border-white/[0.07] px-3 py-2.5">
              <input
                type="checkbox"
                checked={Boolean(draft.showBirthdayOnProfile)}
                onChange={(e) =>
                  setDraft({ ...draft, showBirthdayOnProfile: e.target.checked })
                }
                className="accent-[#EAB308] mt-0.5 shrink-0"
              />
              <span>
                <strong className="text-white">
                  Geburtstag öffentlich anzeigen &amp; automatisch auf dem Dashboard gratulieren
                </strong>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Freiwillig — nur mit Haken erinnert die Seite an deinen Geburtstag und zeigt am Tag selbst einen Glückwunsch-Banner.
                </span>
              </span>
            </label>
          </div>

          {/* Display Mode & Uploads */}
          <div className="pt-4 border-t border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-white">Hauptbild auf Profil &amp; Karten</div>
                <div className="text-[11px] text-slate-400">
                  Wähle zwischen Helm-Design und deinem eigenen Profilbild.
                </div>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-[#060A0E] border border-white/10 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, displayImageMode: 'helmet' })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    (draft.displayImageMode ?? 'helmet') === 'helmet'
                      ? 'bg-[#06B6D4]/20 text-[#22D3EE]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Helm-Design
                </button>
                <button
                  type="button"
                  disabled={!draft.avatarUrl}
                  onClick={() => setDraft({ ...draft, displayImageMode: 'avatar' })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                    draft.displayImageMode === 'avatar' && draft.avatarUrl
                      ? 'bg-[#06B6D4]/20 text-[#22D3EE]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Profilbild
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#060A0E] border border-white/[0.08]">
              <div className="flex items-center gap-3">
                {draft.avatarUrl ? (
                  <img
                    src={resolvePublicUrl(draft.avatarUrl)}
                    alt="Vorschau Profilbild"
                    className="w-12 h-12 rounded-lg object-cover border border-white/10"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#0D1318] border border-dashed border-white/15 flex items-center justify-center text-[10px] text-slate-500">
                    Kein Bild
                  </div>
                )}
                <div>
                  <div className="text-xs font-medium text-white">Eigenes Profilbild</div>
                  <div className="text-[11px] text-slate-400">JPG, PNG oder WebP (automatisch optimiert)</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {draft.avatarUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        avatarUrl: '',
                        displayImageMode: 'helmet',
                      })
                    }
                    className="px-3 py-1.5 text-xs text-slate-400 hover:text-[#EF4444] cursor-pointer"
                  >
                    Entfernen
                  </button>
                )}
                <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Profilbild wählen</span>
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-2">
                Helm-Design wählen oder eigenes hochladen
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {HELMET_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDraft({ ...draft, helmetUrl: preset.url })}
                    className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                      draft.helmetUrl === preset.url ? 'border-[#06B6D4]' : 'border-white/10 hover:border-white/30'
                    }`}
                    title={preset.label}
                  >
                    <img
                      src={resolvePublicUrl(preset.url)}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded object-cover"
                    />
                  </button>
                ))}
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:bg-white/5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Eigenen Helm hochladen</span>
                  <input type="file" accept="image/*" onChange={handleHelmetUpload} className="hidden" />
                </label>
              </div>
            </div>
          </div>

          {isAdminMode && (
            <>
              <div className="pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Rolle</label>
                  <select
                    value={
                      draft.seasonRole ??
                      (draft.status === 'Nicht verfügbar'
                        ? 'Nicht verfügbar'
                        : draft.status === 'Teamfahrer'
                        ? 'Stammfahrer'
                        : 'Ersatzfahrer')
                    }
                    onChange={(e) => {
                      const nextRole = e.target.value as DriverSeasonRole;
                      setDraft({
                        ...draft,
                        seasonRole: nextRole,
                        teamId: nextRole === 'Nicht verfügbar' ? '' : draft.teamId,
                        status:
                          nextRole === 'Nicht verfügbar'
                            ? 'Nicht verfügbar'
                            : draft.teamId
                            ? 'Teamfahrer'
                            : 'Free Agent',
                      });
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
                  >
                    <option value="Stammfahrer">Stammfahrer</option>
                    <option value="Ersatzfahrer">Ersatzfahrer (EF)</option>
                    <option value="Nicht verfügbar">Nicht verfügbar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Team (max. {MAX_DRIVERS_PER_TEAM_PER_DIVISION} pro Division)
                  </label>
                  <select
                    value={
                      (draft.seasonRole === 'Nicht verfügbar' || draft.status === 'Nicht verfügbar')
                        ? ''
                        : draft.teamId
                    }
                    disabled={draft.seasonRole === 'Nicht verfügbar' || draft.status === 'Nicht verfügbar'}
                    onChange={(e) => {
                      const nextTeamId = e.target.value;
                      setDraft({
                        ...draft,
                        teamId: nextTeamId,
                        status: nextTeamId ? 'Teamfahrer' : 'Free Agent',
                        seasonRole:
                          nextTeamId && draft.seasonRole === 'Nicht verfügbar'
                            ? 'Stammfahrer'
                            : draft.seasonRole ?? (nextTeamId ? 'Stammfahrer' : 'Ersatzfahrer'),
                      });
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white disabled:opacity-50"
                  >
                    <option value="">Free Agent</option>
                    {teams.map((t) => {
                      const taken = getTeamDivisionDrivers(drivers, t.id, draft.division, driver.id).length;
                      const full = taken >= MAX_DRIVERS_PER_TEAM_PER_DIVISION;
                      return (
                        <option key={t.id} value={t.id} disabled={full}>
                          {t.name} ({taken}/{MAX_DRIVERS_PER_TEAM_PER_DIVISION}){full ? ' · Voll' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Marktwert (€)</label>
                  <input
                    type="number"
                    value={draft.marketValue}
                    onChange={(e) => setDraft({ ...draft, marketValue: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white font-mono"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] p-3.5">
                <label className="block text-xs text-slate-300 font-medium mb-1">
                  Teamchef von (optional · Fahrzeug-Symbol ohne Cockpit-Platz)
                </label>
                <select
                  value={draft.principalTeamId ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, principalTeamId: e.target.value || undefined })
                  }
                  className="w-full sm:max-w-sm px-3 py-2 text-sm rounded-lg bg-[#0D1318] border border-white/10 text-white"
                >
                  <option value="">Automatisch (über Team-Eintrag) / Kein Teamchef</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (Teamchef)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Zeigt das Fahrzeug des Rennstalls im Fahrer-Bereich statt „Free Agent“, auch wenn der Teamchef selbst nicht mitfährt.
                </p>
              </div>

              {Boolean(activeSeason.licenseSettled) &&
                draft.status !== 'Nicht verfügbar' &&
                !paidLicenseThisSeason && (
                  <div className="rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5 text-xs text-slate-200">
                      <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-[#FBBF24]">
                          Hinweis (Aktivierung als Stamm-/Ersatzfahrer):
                        </strong>{' '}
                        Für {activeSeason.name} ist die Lizenz-Buchung bereits abgeschlossen, aber{' '}
                        <strong>{draft.name}</strong> hat noch keine Lizenz bezahlt. Die Lizenzbuchung (
                        {formatCurrency(licenseFee)}) muss spätestens{' '}
                        <strong>vor dem ersten gefahrenen Rennen</strong> erfolgen!
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[#FACC15] font-medium cursor-pointer select-none pl-6">
                      <input
                        type="checkbox"
                        checked={bookLicenseOnSave}
                        onChange={(e) => setBookLicenseOnSave(e.target.checked)}
                        className="accent-[#EAB308]"
                      />
                      <span>
                        Lizenz beim Speichern direkt nachbuchen (-{formatCurrency(licenseFee)})
                      </span>
                    </label>
                  </div>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Karrierephase</label>
                  <select
                    value={draft.careerPhaseManual ?? ''}
                    onChange={(e) => setDraft({ ...draft, careerPhaseManual: e.target.value || undefined })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
                  >
                    <option value="">Automatisch ({careerMeta.phase.label})</option>
                    {CAREER_PHASES.map((p) => (
                      <option key={p.id} value={p.label}>
                        {p.label} ({p.criteria})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Vorherige Rennen (vor Archiv)</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={draft.careerRacesOffset ?? 0}
                    onChange={(e) => setDraft({ ...draft, careerRacesOffset: Math.max(0, Number(e.target.value)) })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Zusätzliche FWM-Titel</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft.extraTitles ?? 0}
                    onChange={(e) => setDraft({ ...draft, extraTitles: Math.max(0, Number(e.target.value)) })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['pace', 'consistency', 'racecraft', 'experience'] as const).map((key) => (
                  <div key={key}>
                    <label className="block text-xs text-slate-400 mb-1">
                      {key === 'pace' ? 'Tempo' : key === 'consistency' ? 'Konstanz' : key === 'racecraft' ? 'Rennkunst' : 'Erfahrung'}
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={100}
                      value={draft[key]}
                      onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white font-mono"
                    />
                  </div>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.isBlankProfile}
                  onChange={(e) => setDraft({ ...draft, isBlankProfile: e.target.checked })}
                  className="accent-[#EAB308]"
                />
                <span>Blanko-Profil-Status beibehalten</span>
              </label>
            </>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={Boolean(numberConflict)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Speichern
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Admin Delete Driver Confirmation Modal */}
      <ModalShell
        open={deleteConfirmOpen}
        onClose={() => !deleting && setDeleteConfirmOpen(false)}
        title="Fahrer dauerhaft löschen?"
        subtitle={`#${driver.number} · ${driver.name}`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/35 p-3.5 flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-[#FCA5A5] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#FCA5A5]">{driver.name}</strong> sowie zugehörige
              Lizenz-, Finanz-, Leih-, Straf- und Rennanmelde-Einträge werden dauerhaft
              gelöscht und erscheinen nicht erneut.
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Tipp: Wenn der Fahrer nur pausiert und seine Historie erhalten bleiben soll,
            setze ihn stattdessen über <strong>Bearbeiten</strong> auf{' '}
            <strong>Nicht verfügbar</strong> — dann wandert er sauber in den zugeklappten
            Reiter „Sonstige Fahrer“.
          </p>
          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  const ok = await deleteDriver(driver.id);
                  if (ok) {
                    setDeleteConfirmOpen(false);
                    if (!embedded) onBack();
                  }
                } finally {
                  setDeleting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EF4444] text-white hover:bg-[#DC2626] cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Wird gelöscht …' : 'Dauerhaft löschen'}</span>
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
