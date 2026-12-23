import React, { useEffect, useMemo, useState } from 'react';
import { Clock, CloudUpload, Eye, Lock, Plus, RefreshCw, RotateCcw, ShieldCheck, Trash2, Upload, Users, Wallet } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { formatCurrency, formatDateDE, resolvePublicUrl } from '../lib/calculations';
import { compressImageFile } from '../lib/imageUtils';
import { DEFAULT_LEAGUE_LOGO_URL } from '../lib/seedData';
import { FinanceCategory, Season, SeasonStatus, UserRole } from '../lib/types';
import { ModalShell, SectionHeader, TeamColorBar } from './SharedUI';

const ROLE_LABELS_DE: Record<UserRole, string> = {
  visitor: 'Besucher',
  driver: 'Fahrer',
  team_principal: 'Teamchef',
  league_director: 'Ligaleiter',
  admin: 'Admin',
};

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatLastSeenDE(iso?: string): string {
  if (!iso) return 'Noch nicht erfasst';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);
  const dtKey = toLocalDateKey(dt);
  const timeStr = dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (dtKey === todayKey) return `Heute, ${timeStr}`;
  if (dtKey === yesterdayKey) return `Gestern, ${timeStr}`;
  return `${formatDateDE(dtKey)}, ${timeStr}`;
}

export const SettingsAndSeasonsView: React.FC = () => {
  const {
    settings,
    settingsHistory,
    teams,
    seasons,
    races,
    drivers,
    activeSeason,
    isAdminMode,
    isCloudAdmin,
    cloudSynced,
    updateLeagueIdentity,
    updateRealisticSettings,
    upsertSeason,
    deleteSeason,
    setActiveSeasonId,
    openDriverProfile,
    addTransaction,
    seedCloudDatabase,
    resetDemoData,
    toggleAdminMode,
    user,
    userAccounts,
    pendingUsersCount,
    refreshUserAccounts,
    assignUserRole,
    deleteUserAccount,
    visitDays,
    visitStatsLoading,
    refreshVisitStats,
    setLoginModalOpen,
    setRoute,
    hasPaidLicenseForSeason,
    chargeSingleDriverLicense,
    applySeasonCarryover,
    reactivateDriver,
    adjustDiv2MarketValuesTo60Pct,
  } = useLeague();

  const visitSummary = useMemo(() => {
    const byDate = new Map(visitDays.map((v) => [v.date, v]));
    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const todayEntry = byDate.get(todayKey);

    const last14: Array<{ date: string; shortLabel: string; visits: number; signedInVisits: number; isToday: boolean }> = [];
    let last7Visits = 0;
    let last30Visits = 0;

    for (let offset = 29; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(d.getDate() - offset);
      const key = toLocalDateKey(d);
      const entry = byDate.get(key);
      const visits = entry?.visits ?? 0;
      last30Visits += visits;
      if (offset < 7) last7Visits += visits;
      if (offset < 14) {
        const [, mm, dd] = key.split('-');
        last14.push({
          date: key,
          shortLabel: `${dd}.${mm}`,
          visits,
          signedInVisits: entry?.signedInVisits ?? 0,
          isToday: offset === 0,
        });
      }
    }

    const totalVisits = visitDays.reduce((acc, v) => acc + (v.visits || 0), 0);
    const max14 = Math.max(1, ...last14.map((d) => d.visits));

    const recentAccounts = [...userAccounts]
      .filter((acc) => Boolean(acc.lastSeenAt))
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''))
      .slice(0, 10);

    return {
      todayVisits: todayEntry?.visits ?? 0,
      todaySignedIn: todayEntry?.signedInVisits ?? 0,
      last7Visits,
      last30Visits,
      totalVisits,
      last14,
      max14,
      recentAccounts,
    };
  }, [visitDays, userAccounts]);

  const [leagueNameDraft, setLeagueNameDraft] = useState(settings.leagueName || 'RACEHUB');
  const [leagueLogoDraft, setLeagueLogoDraft] = useState(
    settings.logoUrl === undefined ? DEFAULT_LEAGUE_LOGO_URL : settings.logoUrl
  );
  const [realisticDraft, setRealisticDraft] = useState(settings.realisticPerformance);
  const [factorsDraft, setFactorsDraft] = useState<Record<string, number>>({ ...settings.teamFactors });
  const [changeNote, setChangeNote] = useState('');

  // Admin-only Season Carryover & Archive state
  const [carryoverIds, setCarryoverIds] = useState<Set<string>>(
    () => new Set(drivers.filter((d) => !d.archived).map((d) => d.id))
  );
  const [archiveSearch, setArchiveSearch] = useState('');

  useEffect(() => {
    setCarryoverIds(new Set(drivers.filter((d) => !d.archived).map((d) => d.id)));
  }, [drivers]);

  useEffect(() => {
    setLeagueNameDraft(settings.leagueName || 'RACEHUB');
    setLeagueLogoDraft(settings.logoUrl === undefined ? DEFAULT_LEAGUE_LOGO_URL : settings.logoUrl);
    setRealisticDraft(settings.realisticPerformance);
    setFactorsDraft({ ...settings.teamFactors });
  }, [settings.settingsVersion, settings.realisticPerformance, settings.updatedAt, settings.leagueName, settings.logoUrl]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 256, 0.9);
      setLeagueLogoDraft(dataUrl);
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateLeagueIdentity(leagueNameDraft, leagueLogoDraft);
  };

  // Role editor draft keyed by uid
  const [roleDrafts, setRoleDrafts] = useState<
    Record<string, { role: UserRole; linkedDriverId: string; linkedTeamId: string }>
  >({});

  useEffect(() => {
    setRoleDrafts((prev) => {
      const next = { ...prev };
      userAccounts.forEach((acc) => {
        if (!next[acc.uid]) {
          next[acc.uid] = {
            role: acc.role,
            linkedDriverId: acc.linkedDriverId || '',
            linkedTeamId: acc.linkedTeamId || '',
          };
        }
      });
      return next;
    });
  }, [userAccounts]);

  // Season Creator Modal
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);
  const [sName, setSName] = useState('');
  const [sCode, setSCode] = useState('');
  const [sStatus, setSStatus] = useState<SeasonStatus>('active');
  const [sDivCount, setSDivCount] = useState(1);
  const [sDivNames, setSDivNames] = useState<string[]>(['Gesamtwertung', 'Division 2', 'Division 3', 'Division 4']);
  const [sDivPointValues, setSDivPointValues] = useState<string[]>(['200000', '100000', '50000', '25000']);
  const [sDivLicenseCosts, setSDivLicenseCosts] = useState<string[]>(['5000000', '2500000', '1500000', '1000000']);
  const [sStart, setSStart] = useState('2027-04-18');
  const [sEnd, setSEnd] = useState('2027-07-11');
  const [sDesc, setSDesc] = useState('');

  // Active season point cost & license cost quick editor
  const [pointCostDrafts, setPointCostDrafts] = useState<Record<string, string>>({});
  const [licenseCostDrafts, setLicenseCostDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextPoint: Record<string, string> = {};
    const nextLicense: Record<string, string> = {};
    for (let i = 1; i <= activeSeason.divisionCount; i += 1) {
      const key = String(i);
      const val = activeSeason.pointValueByDivision?.[key] ?? 0;
      const lic = activeSeason.licenseCostByDivision?.[key] ?? (i === 1 ? 5000000 : i === 2 ? 2500000 : 1500000);
      nextPoint[key] = String(val);
      nextLicense[key] = String(lic);
    }
    setPointCostDrafts(nextPoint);
    setLicenseCostDrafts(nextLicense);
  }, [activeSeason.id, activeSeason.divisionCount, activeSeason.pointValueByDivision, activeSeason.licenseCostByDivision]);

  const handleSaveDivisionPointCosts = async (e: React.FormEvent) => {
    e.preventDefault();
    const pointMap: Record<string, number> = {};
    const licenseMap: Record<string, number> = {};
    for (let i = 1; i <= activeSeason.divisionCount; i += 1) {
      const key = String(i);
      pointMap[key] = Math.max(0, Math.round(Number(pointCostDrafts[key]) || 0));
      licenseMap[key] = Math.max(0, Math.round(Number(licenseCostDrafts[key]) || 0));
    }
    await upsertSeason({
      ...activeSeason,
      pointValueByDivision: pointMap,
      licenseCostByDivision: licenseMap,
    });
  };

  // Quick Finance Booking
  const [finDriverId, setFinDriverId] = useState(drivers[0]?.id ?? '');
  const [finType, setFinType] = useState<'income' | 'expense'>('income');
  const [finCat, setFinCat] = useState<FinanceCategory>('Startguthaben');
  const [finAmount, setFinAmount] = useState('');
  const [finDesc, setFinDesc] = useState('');

  const handleQuickFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = Math.abs(Math.round(Number(finAmount) || 0));
    if (raw <= 0) return;
    await addTransaction({
      driverId: finDriverId || drivers[0]?.id,
      seasonId: activeSeason.id,
      category: finCat,
      amount: finType === 'expense' ? -raw : raw,
      description: finDesc.trim() || `${finCat} (${activeSeason.name})`,
      date: new Date().toISOString().slice(0, 10),
    });
    setFinAmount('');
    setFinDesc('');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateRealisticSettings(realisticDraft, factorsDraft, changeNote);
    setChangeNote('');
  };

  const openNewSeason = () => {
    setEditingSeasonId(null);
    setSName('Saison 04/26');
    setSCode('04/26');
    setSStatus('preview');
    setSDivCount(3);
    setSDivNames(['Pro Division', 'Challenger Division', 'Rookie Division', 'Division 4']);
    setSDivPointValues(['200000', '100000', '50000', '25000']);
    setSDivLicenseCosts(['5000000', '2500000', '1500000', '1000000']);
    setSStart('2027-04-18');
    setSEnd('2027-07-11');
    setSDesc('');
    setSeasonModalOpen(true);
  };

  const openEditSeason = (season: Season) => {
    setEditingSeasonId(season.id);
    setSName(season.name);
    setSCode(season.code);
    setSStatus(season.status);
    setSDivCount(season.divisionCount);
    setSDivNames([
      season.divisionNames[0] || 'Division 1',
      season.divisionNames[1] || 'Division 2',
      season.divisionNames[2] || 'Division 3',
      season.divisionNames[3] || 'Division 4',
    ]);
    setSDivPointValues([
      String(season.pointValueByDivision?.['1'] ?? 200000),
      String(season.pointValueByDivision?.['2'] ?? 100000),
      String(season.pointValueByDivision?.['3'] ?? 50000),
      String(season.pointValueByDivision?.['4'] ?? 25000),
    ]);
    setSDivLicenseCosts([
      String(season.licenseCostByDivision?.['1'] ?? 5000000),
      String(season.licenseCostByDivision?.['2'] ?? 2500000),
      String(season.licenseCostByDivision?.['3'] ?? 1500000),
      String(season.licenseCostByDivision?.['4'] ?? 1000000),
    ]);
    setSStart(season.startDate);
    setSEnd(season.endDate);
    setSDesc(season.description || '');
    setSeasonModalOpen(true);
  };

  const handleSaveSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = editingSeasonId || `s-${sCode.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || Date.now().toString(36)}`;
    const pointValueByDivision: Record<string, number> = {};
    const licenseCostByDivision: Record<string, number> = {};
    for (let i = 1; i <= sDivCount; i += 1) {
      pointValueByDivision[String(i)] = Math.max(0, Math.round(Number(sDivPointValues[i - 1]) || 0));
      licenseCostByDivision[String(i)] = Math.max(0, Math.round(Number(sDivLicenseCosts[i - 1]) || 0));
    }
    await upsertSeason({
      id,
      code: sCode.trim() || '04/26',
      name: sName.trim() || 'Neue Saison',
      status: sStatus,
      divisionCount: sDivCount,
      divisionNames: sDivNames.slice(0, sDivCount),
      pointValueByDivision,
      licenseCostByDivision,
      startDate: sStart,
      endDate: sEnd,
      description: sDesc,
    });
    if (!editingSeasonId) setActiveSeasonId(id);
    setSeasonModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Liga-Einstellungen & Saisons"
        subtitle="Snapshot-basierte Leistungsbewertung (ohne Rückwirkung) und flexible Divisions-Struktur"
        right={
          isCloudAdmin && !isAdminMode ? (
            <button
              type="button"
              onClick={toggleAdminMode}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Admin-Modus aktivieren</span>
            </button>
          ) : undefined
        }
      />

      {/* 0a. LIGA-IDENTITÄT & LOGO (ADMIN) */}
      {isAdminMode && (
        <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-4">
          <div className="pb-3 border-b border-white/8">
            <h2 className="font-display text-2xl font-bold text-white">Liga-Identität &amp; Logo</h2>
            <p className="text-xs text-slate-400 mt-1">
              Ersetze das Symbol links neben <strong className="text-white">RACEHUB</strong> durch euer eigenes Liga-Logo und passe bei Bedarf den Liganamen an.
            </p>
          </div>
          <form onSubmit={handleSaveIdentity} className="flex flex-col md:flex-row md:items-end gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-[#0D1318] border border-[#06B6D4]/45 flex items-center justify-center overflow-hidden shrink-0">
                {leagueLogoDraft ? (
                  <img
                    src={resolvePublicUrl(leagueLogoDraft)}
                    alt="Liga-Logo Vorschau"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <span className="font-display text-3xl font-bold text-[#22D3EE] leading-none">R</span>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Logo hochladen</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                {leagueLogoDraft !== DEFAULT_LEAGUE_LOGO_URL && (
                  <button
                    type="button"
                    onClick={() => setLeagueLogoDraft(DEFAULT_LEAGUE_LOGO_URL)}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-[#22D3EE] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Standard-Logo wiederherstellen</span>
                  </button>
                )}
                {leagueLogoDraft && (
                  <button
                    type="button"
                    onClick={() => setLeagueLogoDraft('')}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#FCA5A5] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Symbol „R“ verwenden</span>
                  </button>
                )}
              </div>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs text-slate-400 mb-1">Liganame</label>
              <input
                value={leagueNameDraft}
                onChange={(e) => setLeagueNameDraft(e.target.value)}
                placeholder="RACEHUB"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] whitespace-nowrap cursor-pointer shrink-0"
            >
              Identität speichern
            </button>
          </form>
        </section>
      )}

      {/* 0b. BESUCHER & AKTIVITÄT (STRENG NUR ADMIN) */}
      {isAdminMode && isCloudAdmin && (
        <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/8">
            <div>
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
                <Eye className="w-5 h-5 text-[#22D3EE]" />
                <span>Besucher &amp; Aktivität</span>
                <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded bg-[#0A0D12] border border-white/10 text-slate-400">
                  Nur Admin
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Anonyme Tagesbesuche (max. 1× pro Gerät &amp; Tag; eigene angemeldete Admin-Besuche werden nicht mitgezählt) sowie zuletzt aktive Konten.
              </p>
            </div>
            <button
              type="button"
              disabled={visitStatsLoading}
              onClick={() => {
                void refreshVisitStats();
                void refreshUserAccounts();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:text-white hover:border-[#06B6D4]/50 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${visitStatsLoading ? 'animate-spin' : ''}`} />
              <span>Aktualisieren</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Heute</div>
              <div className="font-mono text-2xl font-bold text-[#EAB308] mt-1">
                {visitSummary.todayVisits}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {visitSummary.todaySignedIn > 0
                  ? `davon ${visitSummary.todaySignedIn} angemeldet`
                  : 'Besuche heute'}
              </div>
            </div>

            <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Letzte 7 Tage</div>
              <div className="font-mono text-2xl font-bold text-[#22D3EE] mt-1">
                {visitSummary.last7Visits}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Tagesbesuche gesamt</div>
            </div>

            <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Letzte 30 Tage</div>
              <div className="font-mono text-2xl font-bold text-white mt-1">
                {visitSummary.last30Visits}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Tagesbesuche gesamt</div>
            </div>

            <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Gesamt (90 Tage)</div>
              <div className="font-mono text-2xl font-bold text-slate-200 mt-1">
                {visitSummary.totalVisits}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {visitDays.length} {visitDays.length === 1 ? 'Tag' : 'Tage'} erfasst
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-300">Verlauf der letzten 14 Tage</span>
              <span className="text-[11px] font-mono text-slate-500">
                Gelb = Heute · Cyan = Vortage
              </span>
            </div>
            <div className="grid grid-cols-14 gap-1.5 items-end h-28 pt-5">
              {visitSummary.last14.map((day) => {
                const heightPct = day.visits > 0 ? Math.max(12, Math.round((day.visits / visitSummary.max14) * 100)) : 4;
                return (
                  <div
                    key={day.date}
                    title={`${formatDateDE(day.date)}: ${day.visits} ${day.visits === 1 ? 'Besuch' : 'Besuche'}${day.signedInVisits > 0 ? ` (${day.signedInVisits} angemeldet)` : ''}`}
                    className="flex flex-col items-center justify-end h-full gap-1 min-w-0"
                  >
                    <span className="font-mono text-[10px] text-slate-400 leading-none h-3">
                      {day.visits > 0 ? day.visits : ''}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t transition-all ${
                          day.visits === 0
                            ? 'bg-white/6'
                            : day.isToday
                            ? 'bg-[#EAB308]'
                            : 'bg-[#06B6D4]/80 hover:bg-[#22D3EE]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9px] text-slate-500 leading-none truncate w-full text-center">
                      {day.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg bg-[#0A0D12] border border-white/8 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
              <span>Zuletzt online (angemeldete Benutzer)</span>
            </div>
            {visitSummary.recentAccounts.length === 0 ? (
              <p className="text-xs text-slate-500">
                Noch keine Aktivität aufgezeichnet – sobald sich registrierte Nutzer das nächste Mal einloggen oder die Seite öffnen, erscheinen sie hier mit Zeitstempel.
              </p>
            ) : (
              <div className="divide-y divide-white/6">
                {visitSummary.recentAccounts.map((acc) => (
                  <div key={acc.uid} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-white truncate">{acc.displayName}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 shrink-0">
                        {ROLE_LABELS_DE[acc.role]}
                      </span>
                      {user?.uid === acc.uid && (
                        <span className="text-[11px] text-slate-500">(Du)</span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-300 shrink-0">
                      {formatLastSeenDE(acc.lastSeenAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 0. BENUTZER & ROLLENVERWALTUNG (ADMIN) */}
      <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/8">
          <div>
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#22D3EE]" />
              <span>Benutzer &amp; Rollenverwaltung</span>
              {isAdminMode && pendingUsersCount > 0 && (
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[#EAB308] text-[#0A0D12]">
                  {pendingUsersCount} neu
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Neue Registrierungen starten sicher als <strong className="text-white">Besucher (Ausstehend)</strong>. Nur du als Admin vergibst oder änderst die Rolle und verknüpfst Fahrer oder Teams.
            </p>
          </div>
          {isAdminMode && isCloudAdmin && (
            <button
              type="button"
              onClick={() => refreshUserAccounts()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:text-white hover:border-[#06B6D4]/50 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Aktualisieren</span>
            </button>
          )}
        </div>

        {!isAdminMode ? (
          <div className="text-xs text-slate-400 bg-[#0A0D12] border border-white/8 rounded-lg p-4">
            Diese Übersicht (inkl. E-Mail-Adressen und Rollenvergabe) ist nur im Admin-Modus einsehbar.
          </div>
        ) : !isCloudAdmin ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0A0D12] border border-[#EAB308]/30 rounded-lg p-4">
            <div className="text-xs text-slate-300">
              Melde dich mit deinem verifizierten Admin-Google-Konto an, um alle registrierten Benutzer live aus Firestore zu laden und Rollen dauerhaft zu vergeben.
            </div>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] whitespace-nowrap cursor-pointer shrink-0"
            >
              Als Admin anmelden
            </button>
          </div>
        ) : userAccounts.length === 0 ? (
          <div className="text-xs text-slate-400 bg-[#0A0D12] border border-white/8 rounded-lg p-5">
            Noch keine registrierten Benutzerkonten vorhanden. Sobald sich jemand per Google anmeldet, erscheint er hier sofort zur Rollenvergabe.
          </div>
        ) : (
          <div className="divide-y divide-white/6">
            {userAccounts.map((acc) => {
              const draft = roleDrafts[acc.uid] ?? {
                role: acc.role,
                linkedDriverId: acc.linkedDriverId || '',
                linkedTeamId: acc.linkedTeamId || '',
              };
              const isSelf = user?.uid === acc.uid;
              return (
                <div
                  key={acc.uid}
                  className="py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {acc.displayName}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-medium px-2 py-0.5 rounded ${
                          acc.status === 'pending'
                            ? 'bg-[#EAB308]/15 text-[#FDE047] border border-[#EAB308]/35'
                            : 'bg-[#06B6D4]/12 text-[#22D3EE] border border-[#06B6D4]/30'
                        }`}
                      >
                        {acc.status === 'pending' ? 'Ausstehend' : 'Aktiv'}
                      </span>
                      {isSelf && (
                        <span className="text-[11px] text-slate-400">(Du)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {acc.email} · Registriert am {formatDateDE(acc.createdAt.slice(0, 10))}
                      {acc.lastSeenAt && ` · Zuletzt online: ${formatLastSeenDE(acc.lastSeenAt)}`}
                    </div>
                    {(acc.eaName || acc.psnName || acc.discordName) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 font-mono text-[11px]">
                        {acc.eaName && (
                          <span className="px-2 py-0.5 rounded bg-[#0A0D12] border border-white/10 text-slate-200">
                            <span className="text-slate-500">EA:</span> {acc.eaName}
                          </span>
                        )}
                        {acc.psnName && (
                          <span className="px-2 py-0.5 rounded bg-[#0A0D12] border border-white/10 text-slate-200">
                            <span className="text-slate-500">PSN:</span> {acc.psnName}
                          </span>
                        )}
                        {acc.discordName && (
                          <span className="px-2 py-0.5 rounded bg-[#0A0D12] border border-[#06B6D4]/30 text-[#67E8F9]">
                            <span className="text-[#22D3EE]/70">DC:</span> {acc.discordName}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                    <select
                      aria-label={`Rolle für ${acc.displayName}`}
                      value={draft.role}
                      disabled={isSelf}
                      onChange={(e) => {
                        const nextRole = e.target.value as UserRole;
                        setRoleDrafts((prev) => ({
                          ...prev,
                          [acc.uid]: {
                            role: nextRole,
                            linkedDriverId: nextRole === 'driver' ? draft.linkedDriverId : '',
                            linkedTeamId: nextRole === 'team_principal' ? draft.linkedTeamId : '',
                          },
                        }));
                      }}
                      className="px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4] disabled:opacity-50"
                    >
                      <option value="visitor">Besucher</option>
                      <option value="driver">Fahrer</option>
                      <option value="team_principal">Teamchef</option>
                      <option value="league_director">Ligaleiter</option>
                      <option value="admin">Admin</option>
                    </select>

                    {draft.role === 'driver' && (
                      <select
                        aria-label={`Fahrerprofil für ${acc.displayName}`}
                        value={draft.linkedDriverId}
                        onChange={(e) =>
                          setRoleDrafts((prev) => ({
                            ...prev,
                            [acc.uid]: { ...draft, linkedDriverId: e.target.value },
                          }))
                        }
                        className="px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4] max-w-[200px]"
                      >
                        <option value="">Kein Fahrer verknüpft</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            #{d.number} {d.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {draft.role === 'team_principal' && (
                      <select
                        aria-label={`Team für ${acc.displayName}`}
                        value={draft.linkedTeamId}
                        onChange={(e) =>
                          setRoleDrafts((prev) => ({
                            ...prev,
                            [acc.uid]: { ...draft, linkedTeamId: e.target.value },
                          }))
                        }
                        className="px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white focus:outline-none focus:border-[#22C55E] max-w-[200px]"
                      >
                        <option value="">Kein Team verknüpft</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() =>
                        assignUserRole({
                          uid: acc.uid,
                          role: draft.role,
                          linkedDriverId: draft.linkedDriverId,
                          linkedTeamId: draft.linkedTeamId,
                        })
                      }
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                    >
                      Speichern
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => deleteUserAccount(acc.uid)}
                        className="p-2 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                        title="Benutzer entfernen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 1. REALISTIC PERFORMANCE & TEAM FACTORS (ADMIN ONLY, VERSIONED, NON-RETROACTIVE) */}
      {isAdminMode && (
      <section className="rounded-xl bg-[#12161E] border border-[#EAB308]/25 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-white/8">
          <div className="max-w-2xl">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDE047] mb-1">
              Nur für Admin sichtbar
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Realistische Leistung &amp; Team-Faktoren
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Ist dieser Schalter auf <strong className="text-white">JA</strong> gesetzt, fließt der Team-Leistungsfaktor (0.85–1.15) in die Rennbewertung ein.
              <strong className="text-[#EAB308]"> Änderungen gelten ausschließlich für zukünftige Rennen ab Speicherzeitpunkt</strong> — bereits beendete Rennen behalten dauerhaft ihren Snapshot.
            </p>
          </div>

          <div className="text-right font-mono text-xs shrink-0">
            <div className="text-slate-400">Aktuelle Version</div>
            <div className="text-lg font-semibold text-[#22D3EE]">Snapshot v{settings.settingsVersion}</div>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* JA / NEIN Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-[#0A0D12] border border-white/8">
            <div>
              <div className="text-sm font-semibold text-white">
                Realistische Leistung: {realisticDraft ? 'JA' : 'NEIN'}
              </div>
              <div className="text-xs text-slate-400">
                {realisticDraft
                  ? 'Fahrer in schwächeren Autos (<1.00) erhalten bei guten Platzierungen eine höhere Leistungsbewertung.'
                  : 'Equal-Cars-Wertung: Alle Fahrzeuge werden neutral mit Faktor 1.00 berechnet.'}
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#12161E] border border-white/10 rounded-lg">
              <button
                type="button"
                disabled={!isAdminMode}
                onClick={() => setRealisticDraft(true)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                  realisticDraft
                    ? 'bg-[#EAB308] text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                JA
              </button>
              <button
                type="button"
                disabled={!isAdminMode}
                onClick={() => setRealisticDraft(false)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                  !realisticDraft
                    ? 'bg-[#06B6D4] text-[#041218]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                NEIN
              </button>
            </div>
          </div>

          {/* Team Factors Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {teams.map((team) => {
              const val = factorsDraft[team.id] ?? team.performanceFactor;
              return (
                <div key={team.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-slate-200 font-medium">
                      <TeamColorBar color={team.color} className="w-1 h-4 rounded-full" />
                      {team.name}
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        !realisticDraft
                          ? 'text-slate-500'
                          : val > 1.02
                            ? 'text-[#22D3EE]'
                            : val < 0.96
                              ? 'text-[#EAB308]'
                              : 'text-white'
                      }`}
                    >
                      {val.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.01}
                    disabled={!isAdminMode || !realisticDraft}
                    value={val}
                    onChange={(e) =>
                      setFactorsDraft((prev) => ({
                        ...prev,
                        [team.id]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#06B6D4] disabled:opacity-40 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>

          {isAdminMode && (
            <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-white/8">
              <input
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Notiz für das Versionsprotokoll (z. B. Auto-Balance ab Runde 6)"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              />
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] whitespace-nowrap cursor-pointer"
              >
                Als Snapshot v{settings.settingsVersion + 1} speichern
              </button>
            </div>
          )}
        </form>

        {/* Immutable Settings History */}
        <div className="pt-5 border-t border-white/8">
          <h3 className="font-display text-lg font-semibold text-white mb-3">
            Unveränderliches Versions-Log (Keine Rückwirkung)
          </h3>
          <div className="divide-y divide-white/6">
            {settingsHistory.map((h) => (
              <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-[#22D3EE] font-semibold shrink-0">v{h.version}</span>
                  <span className={h.realisticPerformance ? 'text-[#EAB308] font-medium shrink-0' : 'text-slate-400 shrink-0'}>
                    Realistisch: {h.realisticPerformance ? 'JA' : 'NEIN'}
                  </span>
                  <span className="text-slate-300 truncate">{h.note}</span>
                </div>
                <span className="font-mono text-slate-500 shrink-0">
                  {formatDateDE(h.changedAt.slice(0, 10))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* 2. FLEXIBLE SAISONS & DIVISIONEN */}
      <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Saison- &amp; Divisions-Verwaltung
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Lege pro Saison frei fest, ob es 1, 2, 3 oder mehr Divisionen gibt. Die gesamte App passt sich dynamisch an.
            </p>
          </div>
          {isAdminMode && (
            <button
              type="button"
              onClick={openNewSeason}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Neue Saison anlegen</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-white/6">
          {seasons.map((s) => (
            <div
              key={s.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                  <span>{s.name}</span>
                  <span className="text-xs font-mono text-[#22D3EE]">
                    {s.divisionCount === 1 ? '1 Division' : `${s.divisionCount} Divisionen`}
                  </span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                      s.status === 'active'
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                        : s.status === 'preview'
                        ? 'bg-[#EAB308]/12 border-[#EAB308]/35 text-[#FACC15]'
                        : 'bg-white/5 border-white/12 text-slate-400'
                    }`}
                  >
                    {s.status === 'active'
                      ? 'Aktiv'
                      : s.status === 'preview'
                      ? 'Vorschau'
                      : 'Abgeschlossen / Archiv'}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {s.divisionNames
                    .map((name, idx) => {
                      const pv = s.pointValueByDivision?.[String(idx + 1)] ?? 0;
                      const lc = s.licenseCostByDivision?.[String(idx + 1)] ?? 0;
                      const details: string[] = [];
                      if (pv > 0) details.push(`−${formatCurrency(pv)}/Pkt.`);
                      if (lc > 0) details.push(`Lizenz ${formatCurrency(lc)}`);
                      return details.length > 0 ? `${name} (${details.join(' · ')})` : name;
                    })
                    .join(' · ')}{' '}
                  · {formatDateDE(s.startDate)} – {formatDateDE(s.endDate)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSeasonId(s.id)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  Auswählen
                </button>
                {isAdminMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditSeason(s)}
                      className="px-3 py-1.5 text-xs rounded-lg border border-[#06B6D4]/40 text-[#22D3EE] hover:bg-[#06B6D4]/10 cursor-pointer"
                    >
                      Bearbeiten
                    </button>
                    {seasons.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteSeason(s.id)}
                        className="p-1.5 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                        title="Löschen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2b. Admin-only: Saisonende Fahrer-Übernahme & Archiv */}
      {isAdminMode && (() => {
        const archivedDrivers = drivers
          .filter((d) => d.archived)
          .filter((d) => !archiveSearch.trim() || d.name.toLowerCase().includes(archiveSearch.toLowerCase()));
        const activeCount = drivers.filter((d) => carryoverIds.has(d.id)).length;
        const archiveCount = drivers.length - activeCount;

        return (
          <section className="rounded-xl bg-[#12161E] border border-[#EAB308]/35 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-white/8">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDE047] mb-1">
                  Nur für Admin sichtbar
                </div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Saisonende: Fahrer-Übernahme &amp; Archiv
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                  Wähle aus, welche Fahrer mit in die nächste Saison genommen werden. Alle nicht markierten Fahrer werden archiviert und erscheinen nicht mehr in den Suchlisten der Teamchefs — können aber jederzeit wieder reaktiviert werden.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => adjustDiv2MarketValuesTo60Pct()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/15 whitespace-nowrap cursor-pointer"
                >
                  Div-2-MW auf 60% anpassen
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setCarryoverIds(new Set(drivers.map((d) => d.id)))}
                  className="px-2.5 py-1 rounded-md border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                >
                  Alle
                </button>
                <button
                  type="button"
                  onClick={() => setCarryoverIds(new Set())}
                  className="px-2.5 py-1 rounded-md border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                >
                  Keine
                </button>
                <button
                  type="button"
                  onClick={() => setCarryoverIds(new Set(drivers.filter((d) => d.status === 'Teamfahrer').map((d) => d.id)))}
                  className="px-2.5 py-1 rounded-md border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                >
                  Nur Teamfahrer
                </button>
                <button
                  type="button"
                  onClick={() => setCarryoverIds(new Set(drivers.filter((d) => d.licensed !== false).map((d) => d.id)))}
                  className="px-2.5 py-1 rounded-md border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                >
                  Nur Lizenzierte
                </button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-slate-300 tabular-nums">
                  <strong className="text-[#4ADE80]">{activeCount}</strong> übernehmen ·{' '}
                  <strong className="text-[#FCA5A5]">{archiveCount}</strong> archivieren
                </span>
                <button
                  type="button"
                  onClick={() => applySeasonCarryover(Array.from(carryoverIds), activeSeason.id)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] whitespace-nowrap cursor-pointer"
                >
                  Übernahme anwenden
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
              {[...drivers]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((d) => {
                  const tm = teams.find((t) => t.id === d.teamId);
                  const checked = carryoverIds.has(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40 text-white'
                          : 'bg-[#0A0D12] border-white/8 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setCarryoverIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(d.id)) next.delete(d.id);
                              else next.add(d.id);
                              return next;
                            });
                          }}
                          className="accent-[#06B6D4] shrink-0"
                        />
                        <span className="truncate font-medium">{d.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {tm?.shortName ?? d.status}
                        {d.archived ? ' · Archiv' : ''}
                      </span>
                    </label>
                  );
                })}
            </div>

            {drivers.some((d) => d.archived) && (
              <div className="pt-4 border-t border-white/8 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    Archivierte Fahrer ({drivers.filter((d) => d.archived).length}) — jederzeit reaktivierbar
                  </h3>
                  <input
                    type="text"
                    value={archiveSearch}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                    placeholder="Im Archiv suchen …"
                    className="px-3 py-1.5 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white placeholder:text-slate-500 sm:w-56"
                  />
                </div>
                <div className="divide-y divide-white/6 max-h-56 overflow-y-auto rounded-lg bg-[#0A0D12] border border-white/8">
                  {archivedDrivers.map((d) => {
                    const tm = teams.find((t) => t.id === d.teamId);
                    const needsLateLic =
                      Boolean(activeSeason.licenseSettled) &&
                      !hasPaidLicenseForSeason(d.id, activeSeason.id);
                    const fee =
                      activeSeason.licenseCostByDivision?.[String(d.division)] ??
                      (d.division === 1 ? 5000000 : 2500000);
                    return (
                      <div key={d.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-white">{d.name}</span>
                          <span className="text-slate-400 ml-2">
                            {tm?.shortName ?? d.status} · MW {formatCurrency(d.marketValue)}
                          </span>
                          {needsLateLic && (
                            <span className="ml-2 text-[11px] text-[#FACC15]">
                              · Hinweis: Lizenz vor 1. Rennen nötig ({formatCurrency(fee)})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => reactivateDriver(d.id)}
                            className="px-3 py-1 text-xs font-semibold rounded-md bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#4ADE80] hover:bg-[#22C55E]/25 whitespace-nowrap cursor-pointer"
                          >
                            Reaktivieren
                          </button>
                          {needsLateLic && (
                            <button
                              type="button"
                              onClick={async () => {
                                await reactivateDriver(d.id);
                                await chargeSingleDriverLicense(d.id, activeSeason.id, 'Ersatzfahrer');
                              }}
                              className="px-3 py-1 text-xs font-semibold rounded-md bg-[#EAB308]/15 border border-[#EAB308]/45 text-[#FACC15] hover:bg-[#EAB308]/25 whitespace-nowrap cursor-pointer"
                            >
                              Reaktivieren + Lizenz buchen
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {/* 3. Admin Finanzen-Übersicht */}
      <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#22D3EE]" />
              <span>Finanzen-Übersicht (Admin)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Kontostände aller Fahrer sowie Verwaltung von Gehalt, Sponsoren, Prämien, Lizenzkosten &amp; Leihverträgen.
            </p>
          </div>
        </div>

        {/* Punkte-Kosten (Abzug Fahrerkonto) & Lizenzkosten pro Division */}
        <form
          onSubmit={handleSaveDivisionPointCosts}
          className="rounded-lg bg-[#0A0D12] border border-white/8 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-white">
                Punkte-Kosten (Abzug Fahrerkonto) &amp; Lizenzkosten pro Division ({activeSeason.name})
              </div>
              <div className="text-xs text-slate-400">
                Kosten pro WM-Punkt werden bei Rennabschluss automatisch vom Fahrerkonto abgezogen. Am Saisonende wird die Lizenzgebühr geprüft und abgebucht.
              </div>
            </div>
            {isAdminMode && (
              <div className="flex flex-wrap items-center gap-2">
                {activeSeason.licenseSettled ? (
                  <button
                    type="button"
                    onClick={() => setRoute('licenses')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#161B24] border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lizenzen abgeschlossen (Details öffnen)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRoute('licenses')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Zu Fahrerlizenzen (Haken &amp; Buchung)</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
                >
                  Preise speichern
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Array.from({ length: activeSeason.divisionCount }, (_, idx) => {
              const divNum = idx + 1;
              const divKey = String(divNum);
              const divName = activeSeason.divisionNames[idx] || `Division ${divNum}`;
              const divPoints = races
                .filter(
                  (r) =>
                    r.seasonId === activeSeason.id &&
                    r.status === 'completed' &&
                    (activeSeason.divisionCount === 1 || r.division === divNum)
                )
                .reduce(
                  (sum, r) => sum + r.results.reduce((s, res) => s + (res.points || 0), 0),
                  0
                );
              const draftVal = Math.max(0, Math.round(Number(pointCostDrafts[divKey]) || 0));
              const totalCost = divPoints * draftVal;

              return (
                <div
                  key={divKey}
                  className="rounded-lg bg-[#12161E] border border-white/8 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-white">{divName}</span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {divPoints} Pkt. vergeben
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs text-slate-400 whitespace-nowrap">
                      Abzug pro Punkt (€)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      disabled={!isAdminMode}
                      value={pointCostDrafts[divKey] ?? ''}
                      onChange={(e) =>
                        setPointCostDrafts((prev) => ({
                          ...prev,
                          [divKey]: e.target.value,
                        }))
                      }
                      className="w-36 px-3 py-1.5 text-right text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/12 text-[#22D3EE] disabled:opacity-60"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs text-slate-400 whitespace-nowrap">
                      Lizenzkosten Saisonende (€)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      disabled={!isAdminMode}
                      value={licenseCostDrafts[divKey] ?? ''}
                      onChange={(e) =>
                        setLicenseCostDrafts((prev) => ({
                          ...prev,
                          [divKey]: e.target.value,
                        }))
                      }
                      className="w-36 px-3 py-1.5 text-right text-sm font-mono rounded-lg bg-[#0A0D12] border border-white/12 text-[#EAB308] disabled:opacity-60"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-white/6 tabular-nums">
                    <span className="text-slate-400">Gesamtabzug vergebene Punkte</span>
                    <span className="font-mono font-semibold text-[#EF4444]">
                      −{formatCurrency(totalCost)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </form>

        {isAdminMode && (
          <form onSubmit={handleQuickFinance} className="space-y-3 p-4 rounded-lg bg-[#0A0D12] border border-white/8">
            <div className="grid grid-cols-2 gap-2 max-w-sm">
              <button
                type="button"
                onClick={() => setFinType('income')}
                className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                  finType === 'income'
                    ? 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#4ADE80]'
                    : 'bg-[#12161E] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                + Einnahme / Gutschrift
              </button>
              <button
                type="button"
                onClick={() => setFinType('expense')}
                className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                  finType === 'expense'
                    ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                    : 'bg-[#12161E] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                − Ausgabe / Abzug
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <select
                value={finDriverId}
                onChange={(e) => setFinDriverId(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#12161E] border border-white/10 text-white"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <select
                value={finCat}
                onChange={(e) => {
                  const nextCat = e.target.value as FinanceCategory;
                  setFinCat(nextCat);
                  setFinType(
                    nextCat === 'Lizenzkosten' || nextCat === 'Strafe' || nextCat === 'Gebühr'
                      ? 'expense'
                      : 'income'
                  );
                }}
                className="px-3 py-2 text-xs rounded-lg bg-[#12161E] border border-white/10 text-white"
              >
                {(['Startguthaben', 'Gutschrift', 'Gehalt', 'Sponsor', 'Punkte-Prämie', 'Lizenzkosten', 'Leihvertrag', 'Strafe', 'Gebühr'] as FinanceCategory[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={finAmount}
                onChange={(e) => setFinAmount(e.target.value)}
                placeholder="Betrag € (z. B. 10000000)"
                className="px-3 py-2 text-xs rounded-lg bg-[#12161E] border border-white/10 text-white font-mono"
              />
              <input
                value={finDesc}
                onChange={(e) => setFinDesc(e.target.value)}
                placeholder="Beschreibung"
                className="px-3 py-2 text-xs rounded-lg bg-[#12161E] border border-white/10 text-white"
              />
              <button
                type="submit"
                className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  finType === 'income'
                    ? 'bg-[#22C55E] text-[#04120B] hover:bg-[#4ADE80]'
                    : 'bg-[#EF4444] text-white hover:bg-[#F87171]'
                }`}
              >
                {finType === 'income' ? 'Gutbuchen (+)' : 'Abbuchen (−)'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
              <tr>
                <th className="px-4 py-2.5 font-medium">Fahrer</th>
                <th className="px-4 py-2.5 font-medium">Team</th>
                <th className="px-4 py-2.5 font-medium text-right">Kontostand</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 tabular-nums">
              {[...drivers]
                .sort((a, b) => b.balance - a.balance)
                .slice(0, 8)
                .map((d) => {
                  const tm = teams.find((t) => t.id === d.teamId);
                  return (
                    <tr
                      key={d.id}
                      onClick={() => openDriverProfile(d.id)}
                      className="hover:bg-white/[0.03] cursor-pointer"
                    >
                      <td className="px-4 py-2.5 text-white">{d.name}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-400">{tm?.name ?? 'Free Agent'}</td>
                      <td className={`px-4 py-2.5 text-right font-mono font-semibold ${d.balance >= 0 ? 'text-[#22D3EE]' : 'text-[#EF4444]'}`}>
                        {formatCurrency(d.balance)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Cloud Sync & Reset */}
      <section className="rounded-xl bg-[#12161E] border border-white/8 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-xl font-semibold text-white">
            Datenbank &amp; Beispieldaten
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {cloudSynced
              ? 'Mit Firebase Firestore verbunden und synchronisiert.'
              : isCloudAdmin
                ? 'Angemeldet als Admin — klicke rechts, um alle Daten in Firestore zu speichern.'
                : 'Lokaler Prototyp aktiv. Als verifizierter Admin kannst du alles dauerhaft in Firestore speichern.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isCloudAdmin && (
            <button
              type="button"
              onClick={seedCloudDatabase}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              <span>In Firestore speichern</span>
            </button>
          )}
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Beispieldaten zurücksetzen</span>
          </button>
        </div>
      </section>

      {/* Season Modal */}
      <ModalShell
        open={seasonModalOpen}
        onClose={() => setSeasonModalOpen(false)}
        title={editingSeasonId ? 'Saison bearbeiten' : 'Neue Saison anlegen'}
        subtitle="Anzahl der Divisionen pro Saison frei wählbar"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveSeason} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Saisonname</label>
              <input required value={sName} onChange={(e) => setSName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Kurzcode</label>
              <input required value={sCode} onChange={(e) => setSCode(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <select value={sStatus} onChange={(e) => setSStatus(e.target.value as SeasonStatus)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white">
                <option value="active">Aktiv</option>
                <option value="preview">Vorschau</option>
                <option value="archived">Archiviert</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Anzahl Divisionen</label>
              <select
                value={sDivCount}
                onChange={(e) => setSDivCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Division (Gesamtwertung)' : 'Divisionen'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-slate-400">
              Divisionen · Abzug pro Punkt (€) · Lizenzkosten (€)
            </label>
            <div className="space-y-2">
              {Array.from({ length: sDivCount }, (_, i) => (
                <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_120px_135px] gap-2">
                  <input
                    value={sDivNames[i] ?? ''}
                    onChange={(e) => {
                      const copy = [...sDivNames];
                      copy[i] = e.target.value;
                      setSDivNames(copy);
                    }}
                    placeholder={sDivCount === 1 ? 'Gesamtwertung' : `Division ${i + 1}`}
                    className="px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/10 text-white"
                  />
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={sDivPointValues[i] ?? '0'}
                      onChange={(e) => {
                        const copy = [...sDivPointValues];
                        copy[i] = e.target.value;
                        setSDivPointValues(copy);
                      }}
                      placeholder="€/Pkt."
                      title="Abzug pro Punkt vom Fahrerkonto in €"
                      className="w-full px-2.5 pr-11 py-2 text-xs font-mono text-right rounded-lg bg-[#0A0D12] border border-white/10 text-[#22D3EE]"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 pointer-events-none">
                      €/Pkt
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      value={sDivLicenseCosts[i] ?? '0'}
                      onChange={(e) => {
                        const copy = [...sDivLicenseCosts];
                        copy[i] = e.target.value;
                        setSDivLicenseCosts(copy);
                      }}
                      placeholder="Lizenz"
                      title="Lizenzkosten am Saisonende in €"
                      className="w-full px-2.5 pr-11 py-2 text-xs font-mono text-right rounded-lg bg-[#0A0D12] border border-white/10 text-[#EAB308]"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 pointer-events-none">
                      Liz. €
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Startdatum</label>
              <input type="date" value={sStart} onChange={(e) => setSStart(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Enddatum</label>
              <input type="date" value={sEnd} onChange={(e) => setSEnd(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono" />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Beschreibung</label>
            <input value={sDesc} onChange={(e) => setSDesc(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white" />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setSeasonModalOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 cursor-pointer">Abbrechen</button>
            <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer">Speichern</button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
