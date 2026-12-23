import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, ArrowRight, CheckCircle2, Clock, Gavel, Lock, Pencil, Plus, RotateCcw, ShieldCheck, ShieldOff, Trash2, UserCheck } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLeague } from '../context/LeagueContext';
import { CONTRACT_SPONSORS, getSponsorById } from '../lib/sponsors';
import {
  computeDriverStats,
  formatCurrency,
  formatDateDE,
  formatDateTimeDE,
  formatMarketValue,
  isDriverActiveInSeason,
  isPastRegistrationDeadline,
} from '../lib/calculations';
import {
  TEAM_SPONSORS,
  computeEffectiveTeamFinanceSummary,
  computePlannedOperatingCosts,
  loadTeamSeasonSheetsForSeason,
} from '../lib/teamFinancesRules';
import { resolveTeamSponsorName } from '../lib/sponsorEvaluator';
import { Driver, DriverLoan, DriverSeasonRole, License, Penalty, Team } from '../lib/types';
import {
  CollapsibleDriverSection,
  CountryFlag,
  DivisionSelector,
  getDriverPortraitUrl,
  HelmetImage,
  ModalShell,
  SectionHeader,
  TeamColorBar,
} from './SharedUI';
import { TeamAuctionModal } from './TeamAuctionModal';

/* === 1. MARKTWERTE === */
export const MarketValuesView: React.FC = () => {
  const {
    drivers,
    teams,
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    openDriverProfile,
    isAdminMode,
    adjustDiv2MarketValuesTo60Pct,
    rescaleMarketValuesToSpan,
  } = useLeague();

  const activeList = useMemo(() => {
    return drivers
      .filter((d) => isDriverActiveInSeason(d))
      .filter((d) => !hasMultipleDivisions || selectedDivision === 'all' || d.division === selectedDivision)
      .sort((a, b) => b.marketValue - a.marketValue);
  }, [drivers, hasMultipleDivisions, selectedDivision]);

  const otherList = useMemo(() => {
    return drivers
      .filter((d) => !isDriverActiveInSeason(d))
      .filter((d) => !hasMultipleDivisions || selectedDivision === 'all' || d.division === selectedDivision)
      .sort((a, b) => b.marketValue - a.marketValue);
  }, [drivers, hasMultipleDivisions, selectedDivision]);

  const hasDiv2 = useMemo(() => drivers.some((d) => isDriverActiveInSeason(d) && d.division === 2), [drivers]);

  const chartData = activeList.slice(0, 8).map((d) => ({
    name: d.name.split(' ')[1] || d.name,
    value: Math.round(d.marketValue / 1000),
  }));

  const renderMarketTable = (tableList: Driver[], muted = false) => (
    <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
            <tr>
              <th className="px-4 py-3 font-medium w-14">Rang</th>
              <th className="px-4 py-3 font-medium">Fahrer</th>
              <th className="px-4 py-3 font-medium">Team</th>
              <th className="px-4 py-3 font-medium text-right">OVR</th>
              <th className="px-4 py-3 font-medium text-right">Trend (Saison)</th>
              <th className="px-4 py-3 font-medium text-right">Marktwert</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6 tabular-nums">
            {tableList.map((drv, idx) => {
              const tm = teams.find((t) => t.id === drv.teamId);
              const hist = drv.marketHistory.filter((h) => h.seasonId === activeSeason.id);
              const delta =
                hist.length >= 2
                  ? hist[hist.length - 1].value - hist[0].value
                  : drv.marketHistory[drv.marketHistory.length - 1]?.delta ?? 0;
              return (
                <tr
                  key={drv.id}
                  onClick={() => openDriverProfile(drv.id)}
                  className={`hover:bg-white/[0.03] cursor-pointer transition-colors ${
                    muted ? 'opacity-75 hover:opacity-100' : ''
                  }`}
                >
                  <td className="px-4 py-3 font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-4 py-3 text-white font-medium whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag code={drv.countryCode} alt={drv.countryName} className="w-6 h-4" />
                      <span>{drv.name}</span>
                      {drv.archived ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EAB308]/15 text-[#FDE047] border border-[#EAB308]/35">
                          Archiv
                        </span>
                      ) : drv.status === 'Nicht verfügbar' || drv.seasonRole === 'Nicht verfügbar' ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/8 text-slate-400 border border-white/12">
                          Nicht verf.
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <TeamColorBar color={tm?.color ?? '#64748B'} className="w-1 h-3.5 rounded-full" />
                      {tm?.name ?? (drv.status === 'Nicht verfügbar' ? 'Nicht verfügbar' : 'Free Agent')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[#EAB308]">{drv.baseOvr}</td>
                  <td
                    className={`px-4 py-3 text-right font-mono text-xs font-medium whitespace-nowrap ${
                      delta >= 0 ? 'text-[#22D3EE]' : 'text-[#EF4444]'
                    }`}
                  >
                    {delta >= 0 ? '+' : ''}
                    {formatCurrency(delta)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-white whitespace-nowrap">
                    {formatMarketValue(drv.marketValue)}
                  </td>
                </tr>
              );
            })}
            {tableList.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                  Keine Fahrer in dieser Ansicht.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Marktwerte"
        subtitle={`Bewertungsranking · ${activeSeason.name}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && hasDiv2 && (
              <button
                type="button"
                onClick={() => adjustDiv2MarketValuesTo60Pct()}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308]/15 border border-[#EAB308]/45 text-[#FDE047] hover:bg-[#EAB308]/25 whitespace-nowrap cursor-pointer"
              >
                Div-2-MW auf 60% anpassen
              </button>
            )}
            {isAdminMode && (
              <button
                type="button"
                onClick={() => rescaleMarketValuesToSpan()}
                title="Berechnet alle Marktwerte aus OVR (niedrigster Wert = 25 Mio. €, OVR 100 = 120 Mio. €)"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/25 whitespace-nowrap cursor-pointer"
              >
                MW aus OVR (25–120 Mio.)
              </button>
            )}
            <DivisionSelector />
          </div>
        }
      />

      <div className="rounded-xl bg-[#12161E] border border-white/8 p-5">
        <h2 className="font-display text-xl font-semibold text-white mb-4">Top 8 Marktwerte (in Tsd. €)</h2>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
              <YAxis stroke="#64748B" fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(1)}M`} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0E1218',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#F1F5F9',
                }}
                formatter={(val: unknown) => [formatCurrency(Number(val) * 1000), 'Marktwert']}
              />
              <Bar dataKey="value" fill="#06B6D4" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <CollapsibleDriverSection
        title="Aktuelle Fahrer"
        subtitle={activeSeason.name}
        count={activeList.length}
        defaultOpen={true}
      >
        {renderMarketTable(activeList, false)}
      </CollapsibleDriverSection>

      {otherList.length > 0 && (
        <CollapsibleDriverSection
          title="Sonstige Fahrer"
          subtitle="Nicht verfügbar oder archiviert"
          count={otherList.length}
          defaultOpen={false}
          tone="muted"
        >
          {renderMarketTable(otherList, true)}
        </CollapsibleDriverSection>
      )}
    </div>
  );
};

/* === 2. VERGLEICH === */
export const CompareDriversView: React.FC = () => {
  const { drivers, teams, races, penalties, activeSeason } = useLeague();
  const [includeOther, setIncludeOther] = useState(false);
  const activeDrivers = useMemo(() => drivers.filter((d) => isDriverActiveInSeason(d)), [drivers]);
  const otherDrivers = useMemo(() => drivers.filter((d) => !isDriverActiveInSeason(d)), [drivers]);
  const selectableDrivers = useMemo(
    () => (includeOther ? [...activeDrivers, ...otherDrivers] : activeDrivers),
    [includeOther, activeDrivers, otherDrivers]
  );
  const [leftId, setLeftId] = useState(activeDrivers[0]?.id ?? '');
  const [rightId, setRightId] = useState(activeDrivers[1]?.id ?? activeDrivers[0]?.id ?? '');

  const dA = selectableDrivers.find((d) => d.id === leftId) ?? activeDrivers[0] ?? drivers[0];
  const dB = selectableDrivers.find((d) => d.id === rightId) ?? activeDrivers[1] ?? activeDrivers[0] ?? drivers[0];
  const tA = teams.find((t) => t.id === dA?.teamId);
  const tB = teams.find((t) => t.id === dB?.teamId);

  const [compareScope, setCompareScope] = useState<'career' | 'season'>('career');
  const compareSeasonId = compareScope === 'season' ? activeSeason.id : undefined;

  const sA = useMemo(
    () => (dA ? computeDriverStats(dA, races, penalties, compareSeasonId) : null),
    [dA, races, penalties, compareSeasonId]
  );
  const sB = useMemo(
    () => (dB ? computeDriverStats(dB, races, penalties, compareSeasonId) : null),
    [dB, races, penalties, compareSeasonId]
  );

  if (!dA || !dB || !sA || !sB) return null;

  const radarData = [
    { metric: 'Tempo', A: dA.pace, B: dB.pace },
    { metric: 'Konstanz', A: dA.consistency, B: dB.consistency },
    { metric: 'Rennkunst', A: dA.racecraft, B: dB.racecraft },
    { metric: 'Erfahrung', A: dA.experience, B: dB.experience },
    { metric: 'Ø Rating', A: Math.round(sA.avgRating), B: Math.round(sB.avgRating) },
  ];

  const rows: Array<{ label: string; a: string; b: string; aWin?: boolean; bWin?: boolean }> = [
    { label: 'Gesamt OVR', a: String(sA.computedOvr), b: String(sB.computedOvr), aWin: sA.computedOvr > sB.computedOvr, bWin: sB.computedOvr > sA.computedOvr },
    { label: 'Punkte', a: String(sA.totalPoints), b: String(sB.totalPoints), aWin: sA.totalPoints > sB.totalPoints, bWin: sB.totalPoints > sA.totalPoints },
    { label: 'Siege', a: String(sA.wins), b: String(sB.wins), aWin: sA.wins > sB.wins, bWin: sB.wins > sA.wins },
    { label: 'Podien', a: String(sA.podiums), b: String(sB.podiums), aWin: sA.podiums > sB.podiums, bWin: sB.podiums > sA.podiums },
    { label: 'Poles', a: String(sA.poles), b: String(sB.poles), aWin: sA.poles > sB.poles, bWin: sB.poles > sA.poles },
    { label: 'Ø Rating (Snapshot)', a: sA.avgRating.toFixed(1), b: sB.avgRating.toFixed(1), aWin: sA.avgRating > sB.avgRating, bWin: sB.avgRating > sA.avgRating },
    { label: 'Zielankunftsquote', a: `${sA.finishRate}%`, b: `${sB.finishRate}%`, aWin: sA.finishRate > sB.finishRate, bWin: sB.finishRate > sA.finishRate },
    { label: 'Marktwert', a: formatMarketValue(dA.marketValue), b: formatMarketValue(dB.marketValue), aWin: dA.marketValue > dB.marketValue, bWin: dB.marketValue > dA.marketValue },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fahrervergleich"
        subtitle={
          compareScope === 'career'
            ? 'Direkter Leistungsvergleich · Alle Saisons (Fortlaufend)'
            : `Direkter Leistungsvergleich · ${activeSeason.name}`
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            {otherDrivers.length > 0 && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0D1318] border border-white/10 text-xs text-slate-300 hover:border-white/25 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeOther}
                  onChange={(e) => setIncludeOther(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#06B6D4] cursor-pointer"
                />
                <span>Sonstige Fahrer ({otherDrivers.length})</span>
              </label>
            )}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#060A0E] border border-white/10">
              <button
                type="button"
                onClick={() => setCompareScope('career')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareScope === 'career'
                    ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Gesamt (Fortlaufend)
              </button>
              <button
                type="button"
                onClick={() => setCompareScope('season')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareScope === 'season'
                    ? 'bg-[#EAB308]/20 text-[#FACC15] border border-[#EAB308]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Nur {activeSeason.code}
              </button>
            </div>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#12161E] border border-[#06B6D4]/30 p-4 flex items-center gap-3">
          <HelmetImage src={getDriverPortraitUrl(dA)} alt={dA.name} teamColor={tA?.color} className="w-14 h-14" />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-[#22D3EE] mb-1">Fahrer A</div>
            <select
              value={dA.id}
              onChange={(e) => setLeftId(e.target.value)}
              className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
            >
              <optgroup label={`Aktuelle Fahrer (${activeDrivers.length})`}>
                {activeDrivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    #{d.number} {d.name}
                  </option>
                ))}
              </optgroup>
              {includeOther && otherDrivers.length > 0 && (
                <optgroup label={`Sonstige Fahrer (${otherDrivers.length})`}>
                  {otherDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.number} {d.name} ({d.archived ? 'Archiv' : 'Nicht verf.'})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-[#EAB308]/30 p-4 flex items-center gap-3">
          <HelmetImage src={getDriverPortraitUrl(dB)} alt={dB.name} teamColor={tB?.color} className="w-14 h-14" />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-[#EAB308] mb-1">Fahrer B</div>
            <select
              value={dB.id}
              onChange={(e) => setRightId(e.target.value)}
              className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
            >
              <optgroup label={`Aktuelle Fahrer (${activeDrivers.length})`}>
                {activeDrivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    #{d.number} {d.name}
                  </option>
                ))}
              </optgroup>
              {includeOther && otherDrivers.length > 0 && (
                <optgroup label={`Sonstige Fahrer (${otherDrivers.length})`}>
                  {otherDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.number} {d.name} ({d.archived ? 'Archiv' : 'Nicht verf.'})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-5">
          <h3 className="font-display text-xl font-semibold text-white mb-2">Stärken-Radar</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.1)" />
                <PolarAngleAxis dataKey="metric" stroke="#CBD5E1" fontSize={12} />
                <PolarRadiusAxis domain={[50, 100]} stroke="#475569" fontSize={10} />
                <Radar name={dA.name} dataKey="A" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.25} strokeWidth={2} />
                <Radar name={dB.name} dataKey="B" stroke="#EAB308" fill="#EAB308" fillOpacity={0.2} strokeWidth={2} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E1218',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-[#12161E] border border-white/8 p-5 divide-y divide-white/6">
          {rows.map((r) => (
            <div key={r.label} className="py-3 grid grid-cols-3 items-center text-sm tabular-nums">
              <div className={`font-mono font-semibold ${r.aWin ? 'text-[#22D3EE]' : 'text-slate-300'}`}>
                {r.a}
              </div>
              <div className="text-center text-xs text-slate-400">{r.label}</div>
              <div className={`text-right font-mono font-semibold ${r.bWin ? 'text-[#EAB308]' : 'text-slate-300'}`}>
                {r.b}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* === 3. TEAMS & TEAMCHEF-ANMELDUNG === */
export const TeamsView: React.FC = () => {
  const {
    teams,
    drivers,
    races,
    finances,
    raceRegistrations,
    activeSeason,
    hasMultipleDivisions,
    openDriverProfile,
    settings,
    role,
    isAdminMode,
    canManageRacesAndPenalties,
    canManageTeam,
    getEligibleDriversForTeam,
    setRaceRegistration,
    loanAndRegisterDriver,
    updateRaceDeadline,
    upsertTeam,
    setTeamSponsor,
  } = useLeague();

  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [auctionOpen, setAuctionOpen] = useState(false);
  const [principalName, setPrincipalName] = useState('');
  const [principalUid, setPrincipalUid] = useState('');
  const [teamSponsorDraft, setTeamSponsorDraft] = useState('');
  const [regModalTeam, setRegModalTeam] = useState<Team | null>(null);
  const [regTab, setRegTab] = useState<'roster' | 'loan'>('roster');
  const [selectedRaceId, setSelectedRaceId] = useState<string>('');
  const [rosterPayments, setRosterPayments] = useState<Record<string, string>>({});
  const [loanDriverId, setLoanDriverId] = useState<string>('');
  const [loanRacesCount, setLoanRacesCount] = useState<number>(1);
  const [loanPayment, setLoanPayment] = useState<string>('');
  const [regError, setRegError] = useState<string>('');

  const upcomingRaces = useMemo(
    () =>
      races
        .filter((r) => r.seasonId === activeSeason.id && r.status === 'upcoming')
        .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round || a.division - b.division),
    [races, activeSeason.id]
  );

  const seasonTeamSheets = useMemo(
    () => loadTeamSeasonSheetsForSeason(activeSeason, teams),
    [activeSeason, teams]
  );

  // Always pick the earliest upcoming race automatically when opening the modal
  const nextUpcomingRace = upcomingRaces[0] ?? null;

  const openRegModal = (team: Team, initialTab: 'roster' | 'loan' = 'roster') => {
    setRegModalTeam(team);
    setRegTab(initialTab);
    setRegError('');
    setSelectedRaceId(nextUpcomingRace?.id ?? '');
    setRosterPayments({});
    setLoanPayment('');
    setLoanRacesCount(1);

    const eligibleIds = new Set(getEligibleDriversForTeam(team.id, activeSeason.id).map((e) => e.driver.id));
    const loanCandidates = drivers.filter((d) => !eligibleIds.has(d.id) && d.status !== 'Nicht verfügbar');
    setLoanDriverId(loanCandidates[0]?.id ?? '');
  };

  const openEditTeamModal = (team: Team) => {
    setEditingTeam(team);
    setPrincipalName(team.principal ?? '');
    setPrincipalUid(team.principalUid ?? '');
    setTeamSponsorDraft(resolveTeamSponsorName(team, activeSeason.id, seasonTeamSheets[team.id]));
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;
    const prevSponsor = resolveTeamSponsorName(editingTeam, activeSeason.id, seasonTeamSheets[editingTeam.id]);
    const nextSponsor = teamSponsorDraft.trim();
    const updatedSponsorMap =
      nextSponsor !== prevSponsor
        ? { ...(editingTeam.sponsorBySeason ?? {}), [activeSeason.id]: nextSponsor }
        : editingTeam.sponsorBySeason;
    await upsertTeam({
      ...editingTeam,
      principal: principalName.trim(),
      principalUid: principalUid.trim(),
      sponsorBySeason: updatedSponsorMap,
    });
    if (nextSponsor !== prevSponsor) {
      await setTeamSponsor(editingTeam.id, nextSponsor, activeSeason.id);
    }
    setEditingTeam(null);
  };

  const liveModalTeam = regModalTeam
    ? teams.find((t) => t.id === regModalTeam.id) ?? regModalTeam
    : null;
  const activeRegRace = upcomingRaces.find((r) => r.id === selectedRaceId) ?? nextUpcomingRace;

  const loanCandidates = useMemo(() => {
    if (!liveModalTeam) return [];
    const eligibleIds = new Set(
      getEligibleDriversForTeam(liveModalTeam.id, activeSeason.id).map((e) => e.driver.id)
    );
    return drivers.filter((d) => !d.archived && !eligibleIds.has(d.id) && d.status !== 'Nicht verfügbar');
  }, [liveModalTeam, drivers, getEligibleDriversForTeam, activeSeason.id]);

  const handleRosterRegister = async (driverId: string, isLoan: boolean) => {
    if (!liveModalTeam || !activeRegRace) return;
    let amount = 0;
    if (isLoan) {
      const raw = rosterPayments[driverId] ?? '';
      amount = Math.round(Number(raw));
      if (!raw.trim() || !Number.isFinite(amount) || amount <= 0) {
        setRegError('Für Leihfahrer bitte eine Zahlung größer als 0 € eingeben.');
        return;
      }
      if (liveModalTeam.baseBudget < amount) {
        setRegError(`Nicht genug Team-Budget (${formatCurrency(liveModalTeam.baseBudget)} verfügbar).`);
        return;
      }
    }
    setRegError('');
    await setRaceRegistration({
      race: activeRegRace,
      teamId: liveModalTeam.id,
      driverId,
      isLoan,
      status: 'Angemeldet',
      paymentAmount: amount,
    });
    if (isLoan) {
      setRosterPayments((prev) => ({ ...prev, [driverId]: '' }));
    }
  };

  const handleLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveModalTeam || !activeRegRace || !loanDriverId) return;
    const amount = Math.round(Number(loanPayment));
    if (!loanPayment.trim() || !Number.isFinite(amount) || amount <= 0) {
      setRegError('Bitte eine gültige Zahlung (Leihgebühr) größer als 0 € eingeben.');
      return;
    }
    if (liveModalTeam.baseBudget < amount) {
      setRegError(`Nicht genug Team-Budget (${formatCurrency(liveModalTeam.baseBudget)} verfügbar).`);
      return;
    }
    setRegError('');
    await loanAndRegisterDriver({
      race: activeRegRace,
      toTeamId: liveModalTeam.id,
      driverId: loanDriverId,
      racesCount: loanRacesCount,
      paymentAmount: amount,
    });
    setLoanPayment('');
    setRegTab('roster');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Teams & Rennställe"
        subtitle={
          isAdminMode
            ? `Aktuelle Leistungsfaktoren (Realistische Leistung: ${settings.realisticPerformance ? 'JA' : 'NEIN'}) · Teamchefs melden eigene Fahrer & Leihfahrer an`
            : 'Alle Rennställe, Teamchefs, Kader & Rennanmeldungen (eigene Fahrer & Leihfahrer)'
        }
        right={
          isAdminMode ? (
            <button
              type="button"
              onClick={() => setAuctionOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308]/15 border border-[#EAB308]/45 text-[#FDE047] hover:bg-[#EAB308]/25 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5" />
              Team-Auktion / Kauf
            </button>
          ) : undefined
        }
      />

      {role === 'visitor' && (
        <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3 text-xs text-slate-400 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-[#22D3EE] shrink-0" />
          <span>
            Du bist im Besucher-Modus. Wechsle oben rechts auf <strong className="text-white">Teamchef-Modus</strong> oder <strong className="text-white">Admin</strong>, um Fahrer für das nächste Rennen anzumelden.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {teams.map((team) => {
          const teamDrivers = drivers.filter((d) => isDriverActiveInSeason(d) && d.teamId === team.id);
          const eligible = getEligibleDriversForTeam(team.id, activeSeason.id);
          const loanedIn = eligible.filter((e) => e.isLoan);
          const allowed = canManageTeam(team.id);

          const registeredCountForNext = nextUpcomingRace
            ? raceRegistrations.filter(
                (reg) =>
                  reg.status === 'Angemeldet' &&
                  reg.teamId === team.id &&
                  upcomingRaces.some((ur) => ur.id === reg.raceId && ur.round === nextUpcomingRace.round)
              ).length
            : 0;

          return (
            <div
              key={team.id}
              className={`rounded-xl bg-[#0D1318] border p-5 flex flex-col gap-4 transition-colors ${
                allowed ? 'border-[#22C55E]/35' : 'border-white/[0.08]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TeamColorBar color={team.color} className="w-1.5 h-11 rounded-full shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                      <span>{team.shortName}</span>
                      <span aria-hidden="true">·</span>
                      <CountryFlag code={team.countryCode} alt={team.countryCode} className="w-5 h-3.5" />
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white leading-tight truncate">
                      {team.name}
                    </h3>
                    <div className="text-xs text-[#22D3EE] mt-0.5 flex items-center gap-1.5 truncate">
                      <span className="truncate">
                        Teamchef: <span className="font-medium text-slate-200">{team.principal || 'Frei'}</span>
                      </span>
                      {isAdminMode && (
                        <button
                          type="button"
                          onClick={() => openEditTeamModal(team)}
                          className="p-0.5 text-slate-500 hover:text-[#EAB308] cursor-pointer shrink-0"
                          title="Teamchef & Sponsor bearbeiten"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {(() => {
                      const spName = resolveTeamSponsorName(team, activeSeason.id, seasonTeamSheets[team.id]);
                      return (
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                          Team-Sponsor:{' '}
                          <span className={spName ? 'font-medium text-[#FDE047]' : 'text-slate-500'}>
                            {spName || 'Noch keiner'}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
                {isAdminMode && (
                  <div className="text-right font-mono shrink-0">
                    <div className="text-[10px] text-slate-500">Faktor</div>
                    <div
                      className={`text-base font-semibold tabular-nums ${
                        team.performanceFactor > 1.03
                          ? 'text-[#22D3EE]'
                          : team.performanceFactor < 0.95
                            ? 'text-[#EAB308]'
                            : 'text-white'
                      }`}
                    >
                      {team.performanceFactor.toFixed(2)}
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const sheet = seasonTeamSheets[team.id];
                const effective = computeEffectiveTeamFinanceSummary({
                  team,
                  activeSeason,
                  finances,
                  sheet,
                });
                const planned = computePlannedOperatingCosts({
                  teamId: team.id,
                  activeSeason,
                  races,
                  currentBudgetRemaining: effective.budget,
                  currentBalance: effective.balance,
                  sheet,
                });
                return (
                  <div className="pt-3 border-t border-white/[0.06] space-y-1 tabular-nums">
                    <div className="text-xs text-slate-400 flex justify-between">
                      <span>Budget</span>
                      <span className="font-mono text-slate-200">{formatCurrency(effective.budget)}</span>
                    </div>
                    {planned.remainingRaces > 0 && (
                      <>
                        <div className="text-[11px] text-amber-300/90 flex justify-between">
                          <span>Geplante Ausgaben ({planned.remainingRaces} Rd., 2 Autos)</span>
                          <span className="font-mono">{formatCurrency(planned.remainingPlannedExpenses)}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex justify-between">
                          <span>Vorauss. frei (Budget)</span>
                          <span
                            className={`font-mono font-semibold ${
                              planned.projectedBudgetRemaining >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                            }`}
                          >
                            {formatCurrency(planned.projectedBudgetRemaining)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}

              <div className="space-y-1.5 pt-2 border-t border-white/[0.06] flex-1">
                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>Fahrerkader</span>
                  {nextUpcomingRace && (
                    <span className="font-mono text-[#4ADE80]">
                      {registeredCountForNext} gemeldet (R{nextUpcomingRace.round})
                    </span>
                  )}
                </div>
                {teamDrivers.length === 0 ? (
                  <div className="text-xs text-slate-500">Keine Stammfahrer zugewiesen</div>
                ) : (
                  teamDrivers.map((d) => {
                    const reg = raceRegistrations.find(
                      (r) =>
                        r.driverId === d.id &&
                        r.teamId === team.id &&
                        r.status === 'Angemeldet' &&
                        upcomingRaces.some((ur) => ur.id === r.raceId && ur.round === nextUpcomingRace?.round)
                    );
                    const regRace = reg ? upcomingRaces.find((ur) => ur.id === reg.raceId) : undefined;
                    const isLate = Boolean(
                      reg && (reg.isLate || isPastRegistrationDeadline(regRace?.registrationDeadline, reg.updatedAt))
                    );
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => openDriverProfile(d.id)}
                        className="w-full flex items-center justify-between text-xs py-1 text-slate-200 hover:text-[#22D3EE] transition-colors cursor-pointer"
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <span>#{d.number} {d.name}</span>
                          {reg && <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />}
                          {isLate && (
                            <span
                              title="Nach An-/Abmeldeschluss angemeldet"
                              className="inline-flex items-center gap-0.5 text-[10px] font-mono text-[#F59E0B] shrink-0"
                            >
                              <Clock className="w-3 h-3" />
                              <span>Spät</span>
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-slate-400 shrink-0">
                          {hasMultipleDivisions ? `Div ${d.division}` : 'Aktiv'}
                        </span>
                      </button>
                    );
                  })
                )}

                {loanedIn.length > 0 && (
                  <div className="pt-2 space-y-1">
                    <div className="text-[10px] font-medium text-[#EAB308]">
                      Aktive / geplante Leihfahrer
                    </div>
                    {loanedIn.map(({ driver: ld, fromTeamName }) => {
                      const reg = raceRegistrations.find(
                        (r) =>
                          r.driverId === ld.id &&
                          r.teamId === team.id &&
                          r.status === 'Angemeldet' &&
                          upcomingRaces.some((ur) => ur.id === r.raceId && ur.round === nextUpcomingRace?.round)
                      );
                      const regRace = reg ? upcomingRaces.find((ur) => ur.id === reg.raceId) : undefined;
                      const isLate = Boolean(
                        reg && (reg.isLate || isPastRegistrationDeadline(regRace?.registrationDeadline, reg.updatedAt))
                      );
                      return (
                        <button
                          key={ld.id}
                          type="button"
                          onClick={() => openDriverProfile(ld.id)}
                          className="w-full flex items-center justify-between text-xs py-1 text-[#FDE047] hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="truncate flex items-center gap-1.5">
                            <span>#{ld.number} {ld.name}</span>
                            {reg && <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />}
                            {isLate && (
                              <span
                                title="Nach An-/Abmeldeschluss angemeldet"
                                className="inline-flex items-center gap-0.5 text-[10px] font-mono text-[#F59E0B] shrink-0"
                              >
                                <Clock className="w-3 h-3" />
                                <span>Spät</span>
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            Leihe ({fromTeamName})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {upcomingRaces.length > 0 && (
                <div className="pt-3 border-t border-white/[0.06]">
                  {allowed ? (
                    <button
                      type="button"
                      onClick={() => openRegModal(team, 'roster')}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#22C55E]/15 border border-[#22C55E]/45 text-[#4ADE80] hover:bg-[#22C55E]/25 transition-colors cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Fahrer anmelden</span>
                    </button>
                  ) : (
                    <div className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] bg-[#090D12] border border-white/[0.06] text-slate-500">
                      <Lock className="w-3 h-3" />
                      <span>Nur für Teamchef ({team.principal || team.shortName})</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Teamchef Race Registration Modal with Tabs: Kader anmelden & Fahrer leihen */}
      <ModalShell
        open={Boolean(liveModalTeam)}
        onClose={() => setRegModalTeam(null)}
        title={liveModalTeam ? `Fahrer anmelden · ${liveModalTeam.name}` : 'Fahrer anmelden'}
        subtitle={
          liveModalTeam
            ? `Teamchef: ${liveModalTeam.principal || 'Nicht festgelegt'} · Budget: ${formatCurrency(liveModalTeam.baseBudget)}`
            : undefined
        }
        maxWidth="max-w-xl"
      >
        {liveModalTeam && (
          <div className="space-y-4">
            {/* Automatic Next Race Banner + Registration Deadline */}
            {activeRegRace && (() => {
              const deadlinePassed = isPastRegistrationDeadline(activeRegRace.registrationDeadline);
              return (
                <div className="rounded-lg bg-[#060A0E] border border-[#06B6D4]/30 px-3.5 py-2.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-medium text-[#22D3EE]">
                        Automatisch vorausgewählt: Nächstes Rennen
                      </div>
                      <div className="text-sm font-semibold text-white">
                        R{activeRegRace.round} · {activeRegRace.name}
                        {hasMultipleDivisions
                          ? ` (${activeSeason.divisionNames[activeRegRace.division - 1] || `Div ${activeRegRace.division}`})`
                          : ''}
                      </div>
                    </div>
                    {upcomingRaces.length > 1 && (
                      <select
                        value={activeRegRace.id}
                        onChange={(e) => setSelectedRaceId(e.target.value)}
                        aria-label="Rennen wechseln"
                        className="px-2.5 py-1 text-[11px] rounded-lg bg-[#0D1318] border border-white/12 text-slate-200 focus:outline-none focus:border-[#06B6D4]"
                      >
                        {upcomingRaces.map((r) => (
                          <option key={r.id} value={r.id}>
                            R{r.round} · {r.name}
                            {hasMultipleDivisions ? ` (Div ${r.division})` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                    <div
                      className={`flex items-center gap-1.5 ${
                        deadlinePassed ? 'text-[#F59E0B]' : 'text-slate-300'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        An-/Abmeldeschluss:{' '}
                        <strong className="font-mono">
                          {activeRegRace.registrationDeadline
                            ? formatDateTimeDE(activeRegRace.registrationDeadline)
                            : 'Nicht festgelegt'}
                        </strong>
                        {deadlinePassed ? ' · Abgelaufen (Spät-Symbol aktiv)' : ''}
                      </span>
                    </div>
                    {canManageRacesAndPenalties && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {(['12:00', '15:00', '18:00', '19:00'] as const).map((t) => {
                          const targetVal = `${activeRegRace.date}T${t}`;
                          const isActive = activeRegRace.registrationDeadline === targetVal;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => updateRaceDeadline(activeRegRace.id, targetVal)}
                              title={`Renntag ${t} Uhr setzen`}
                              className={`px-2 py-1 text-[10px] font-mono rounded border transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#06B6D4]/20 border-[#06B6D4]/55 text-[#22D3EE]'
                                  : 'bg-[#0D1318] border-white/12 text-slate-300 hover:text-white'
                              }`}
                            >
                              {t}
                            </button>
                          );
                        })}
                        <input
                          type="datetime-local"
                          value={activeRegRace.registrationDeadline ?? ''}
                          onChange={(e) => updateRaceDeadline(activeRegRace.id, e.target.value)}
                          aria-label="An-/Abmeldeschluss festlegen"
                          className="px-2 py-1 text-[11px] font-mono rounded bg-[#0D1318] border border-white/15 text-slate-200 focus:outline-none focus:border-[#06B6D4]"
                        />
                        {activeRegRace.registrationDeadline && (
                          <button
                            type="button"
                            onClick={() => updateRaceDeadline(activeRegRace.id, '')}
                            className="px-2 py-1 text-[10px] rounded border border-white/10 text-slate-400 hover:text-white cursor-pointer"
                            title="Frist entfernen"
                          >
                            Leeren
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Tabs: Kader anmelden | Fahrer leihen */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#060A0E] border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setRegTab('roster');
                  setRegError('');
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  regTab === 'roster'
                    ? 'bg-[#22C55E]/20 text-[#4ADE80] border border-[#22C55E]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Kader anmelden
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegTab('loan');
                  setRegError('');
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  regTab === 'loan'
                    ? 'bg-[#EAB308]/20 text-[#FDE047] border border-[#EAB308]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Fahrer leihen
              </button>
            </div>

            {regError && (
              <div className="rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 px-3 py-2 text-xs text-[#FCA5A5]">
                {regError}
              </div>
            )}

            {/* TAB 1: Own & already-loaned roster */}
            {regTab === 'roster' && activeRegRace && (
              <div className="space-y-2.5">
                <div className="text-[11px] text-slate-400">
                  <strong className="text-white">Stammfahrer</strong> haben einen Vertrag und werden direkt ohne Zahlung angemeldet. Nur bei <strong className="text-[#FDE047]">Leihfahrern</strong> ist eine Zahlung Pflicht (Fahrerkonto + / Team-Budget −).
                </div>
                {getEligibleDriversForTeam(liveModalTeam.id, activeSeason.id).map(
                  ({ driver: d, isLoan, fromTeamName }) => {
                    const existing = raceRegistrations.find(
                      (reg) => reg.raceId === activeRegRace.id && reg.driverId === d.id
                    );
                    const isRegistered = existing?.status === 'Angemeldet';
                    const isLate = Boolean(
                      existing &&
                        (existing.isLate ||
                          isPastRegistrationDeadline(activeRegRace.registrationDeadline, existing.updatedAt))
                    );
                    const divisionMismatch =
                      hasMultipleDivisions && d.division !== activeRegRace.division;

                    return (
                      <div
                        key={d.id}
                        className="rounded-lg bg-[#060A0E] border border-white/[0.08] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5">
                                <span>#{d.number}</span>
                                <CountryFlag code={d.countryCode} alt={d.countryName} className="w-5 h-3.5" />
                                <span>{d.name}</span>
                              </span>
                              {isLoan ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EAB308]/15 text-[#FDE047] border border-[#EAB308]/35">
                                  Leihfahrer · {fromTeamName}
                                </span>
                              ) : (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#06B6D4]/12 text-[#22D3EE] border border-[#06B6D4]/30">
                                  Stammfahrer
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>
                                {hasMultipleDivisions ? `Division ${d.division}` : 'Gesamtwertung'}
                                {divisionMismatch ? ' (andere Division)' : ''}
                                {isLoan ? (
                                  <>
                                    {' · Fahrerkonto: '}
                                    <span className="font-mono text-slate-200">{formatCurrency(d.balance)}</span>
                                  </>
                                ) : (
                                  ' · Vertrag aktiv (keine Zahlung nötig)'
                                )}
                              </span>
                              {!isRegistered && existing?.status === 'Abgemeldet' && isLate && (
                                <span
                                  title="Nach An-/Abmeldeschluss abgemeldet"
                                  className="inline-flex items-center gap-1 font-mono text-[#F59E0B]"
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>Spät abgemeldet</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {isRegistered ? (
                            <div className="flex flex-col items-end gap-0.5 shrink-0">
                              <span className="text-[11px] font-mono text-[#4ADE80]">
                                ✓ Gemeldet
                                {isLoan && existing?.paymentAmount
                                  ? ` (${formatCurrency(existing.paymentAmount)})`
                                  : ''}
                              </span>
                              {isLate && (
                                <span
                                  title="Nach An-/Abmeldeschluss angemeldet"
                                  className="inline-flex items-center gap-1 text-[10px] font-mono text-[#F59E0B]"
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>Spät angemeldet</span>
                                </span>
                              )}
                            </div>
                          ) : !isLoan ? (
                            <button
                              type="button"
                              onClick={() => handleRosterRegister(d.id, false)}
                              className="px-4 py-1.5 text-xs font-semibold rounded-lg border bg-[#22C55E]/15 border-[#22C55E]/45 text-[#4ADE80] hover:bg-[#22C55E]/25 whitespace-nowrap cursor-pointer shrink-0"
                            >
                              Anmelden
                            </button>
                          ) : null}
                        </div>

                        {isRegistered ? (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setRaceRegistration({
                                  race: activeRegRace,
                                  teamId: liveModalTeam.id,
                                  driverId: d.id,
                                  isLoan,
                                  status: 'Abgemeldet',
                                })
                              }
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border bg-[#EF4444]/15 border-[#EF4444]/40 text-[#FCA5A5] hover:bg-[#EF4444]/25 cursor-pointer"
                            >
                              Abmelden
                            </button>
                          </div>
                        ) : isLoan ? (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="number"
                              min={1}
                              required
                              placeholder="Leih-Zahlung in € (Pflichtfeld)"
                              value={rosterPayments[d.id] ?? ''}
                              onChange={(e) => {
                                setRegError('');
                                setRosterPayments((prev) => ({ ...prev, [d.id]: e.target.value }));
                              }}
                              className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-[#EAB308]/40 text-white focus:outline-none focus:border-[#EAB308]"
                            />
                            <button
                              type="button"
                              onClick={() => handleRosterRegister(d.id, true)}
                              className="px-4 py-1.5 text-xs font-semibold rounded-lg border bg-[#EAB308]/15 border-[#EAB308]/45 text-[#FDE047] hover:bg-[#EAB308]/25 whitespace-nowrap cursor-pointer"
                            >
                              Bezahlen &amp; anmelden
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  }
                )}
              </div>
            )}

            {/* TAB 2: Loan a driver & auto-register for next race with required payment */}
            {regTab === 'loan' && activeRegRace && (
              <form onSubmit={handleLoanSubmit} className="space-y-4">
                <div className="text-[11px] text-slate-400">
                  Wähle einen Fahrer eines anderen Teams oder einen Free Agent. Der Fahrer wird <strong className="text-white">automatisch für R{activeRegRace.round} ({activeRegRace.name}) angemeldet</strong>. Bei Fahrern mit Teamvertrag geht die Gebühr <strong className="text-[#FDE047]">direkt von Team zu Team (Fahrer erhält 0 €)</strong>.
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Leihfahrer auswählen</label>
                  <select
                    required
                    value={loanDriverId}
                    onChange={(e) => setLoanDriverId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white focus:outline-none focus:border-[#EAB308]"
                  >
                    {loanCandidates.map((d) => {
                      const origTeam = teams.find((t) => t.id === d.teamId);
                      return (
                        <option key={d.id} value={d.id}>
                          #{d.number} {d.name} ({origTeam?.shortName ?? 'Free Agent'}
                          {hasMultipleDivisions ? ` · Div ${d.division}` : ''})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Dauer (Rennen)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={loanRacesCount}
                      onChange={(e) => setLoanRacesCount(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white focus:outline-none focus:border-[#EAB308]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#FDE047] mb-1">
                      Zahlung / Leihgebühr in € (Pflicht)
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      placeholder="z. B. 150000"
                      value={loanPayment}
                      onChange={(e) => {
                        setRegError('');
                        setLoanPayment(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#060A0E] border border-[#EAB308]/45 text-white focus:outline-none focus:border-[#EAB308]"
                    />
                  </div>
                </div>

                {Number(loanPayment) > 0 && (() => {
                  const chosen = drivers.find((d) => d.id === loanDriverId);
                  const sourceTeam =
                    chosen?.teamId && chosen.teamId !== liveModalTeam.id
                      ? teams.find((t) => t.id === chosen.teamId)
                      : undefined;
                  const amt = Math.round(Number(loanPayment));
                  return (
                    <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] px-3.5 py-2.5 text-xs space-y-1 tabular-nums font-mono">
                      {sourceTeam ? (
                        <>
                          <div className="flex justify-between">
                            <span className="text-slate-400 font-sans">Abgebendes Team ({sourceTeam.shortName}):</span>
                            <span className="text-[#4ADE80]">+{formatCurrency(amt)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400 font-sans">Fahrerkonto ({chosen?.name}):</span>
                            <span className="text-slate-300">0 € (gültiger Vertrag)</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between">
                          <span className="text-slate-400 font-sans">Fahrerkonto erhält (Free Agent):</span>
                          <span className="text-[#4ADE80]">+{formatCurrency(amt)}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">Neues Team-Budget ({liveModalTeam.shortName}):</span>
                        <span className="text-[#FDE047]">
                          {formatCurrency(Math.max(0, liveModalTeam.baseBudget - amt))}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRegModalTeam(null)}
                    className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
                  >
                    Leihen, bezahlen &amp; anmelden
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </ModalShell>

      {/* Admin Edit Teamchef & Team-Sponsor Modal */}
      <ModalShell
        open={Boolean(editingTeam)}
        onClose={() => setEditingTeam(null)}
        title={editingTeam ? `Team bearbeiten · ${editingTeam.name}` : 'Team bearbeiten'}
        subtitle={`Teamchef & Team-Sponsor (${activeSeason.name})`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveTeam} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Teamchef-Name</label>
            <input
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              placeholder="z. B. T. Wolff"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Team-Sponsor ({activeSeason.name})
            </label>
            <select
              value={teamSponsorDraft}
              onChange={(e) => setTeamSponsorDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4]"
            >
              <option value="">— Kein Team-Sponsor —</option>
              {TEAM_SPONSORS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} · Sofort {formatCurrency(s.upfrontPayment)} · Saisonziel: {s.seasonGoal}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Verknüpfte Firebase-UID (optional für Cloud-Login)
            </label>
            <input
              value={principalUid}
              onChange={(e) => setPrincipalUid(e.target.value)}
              placeholder="Leer lassen für reinen Anzeigenamen"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingTeam(null)}
              className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 cursor-pointer"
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

      <TeamAuctionModal open={auctionOpen} onClose={() => setAuctionOpen(false)} />
    </div>
  );
};

/* === 4. FAHRER-LEIHEN === */
export const LoansView: React.FC = () => {
  const { loans, drivers, teams, races, activeSeason, isAdminMode, upsertLoan } = useLeague();
  const activeDrivers = useMemo(() => drivers.filter((d) => isDriverActiveInSeason(d)), [drivers]);
  const [open, setOpen] = useState(false);
  const [driverId, setDriverId] = useState(activeDrivers[0]?.id ?? '');
  const [toTeamId, setToTeamId] = useState(teams[1]?.id ?? teams[0]?.id ?? '');
  const [racesCount, setRacesCount] = useState(2);
  const [fee, setFee] = useState(120000);
  const [sponsorId, setSponsorId] = useState('');
  const [sponsorApprovedLate, setSponsorApprovedLate] = useState(false);

  const selectedDriver = activeDrivers.find((d) => d.id === driverId) ?? activeDrivers[0];
  const derivedFromTeamId = selectedDriver?.teamId || 'free-agent';
  const derivedFromTeam = teams.find((t) => t.id === selectedDriver?.teamId);
  const targetTeam = teams.find((t) => t.id === toTeamId);
  const isTeamToTeam = Boolean(derivedFromTeam && targetTeam && derivedFromTeam.id !== targetTeam.id);

  const driverHasRaced = useMemo(() => {
    if (!selectedDriver) return false;
    return races.some(
      (r) =>
        r.seasonId === activeSeason.id &&
        r.results.some((res) => res.driverId === selectedDriver.id)
    );
  }, [races, activeSeason.id, selectedDriver]);

  const seasonLoans = loans.filter((l) => l.seasonId === activeSeason.id);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriver || !toTeamId) return;
    if (derivedFromTeamId === toTeamId) return;
    const loan: DriverLoan = {
      id: `loan-${Date.now().toString(36)}`,
      seasonId: activeSeason.id,
      driverId: selectedDriver.id,
      fromTeamId: derivedFromTeamId,
      toTeamId,
      racesCount,
      startRound: 6,
      fee,
      driverGetsPaid: !isTeamToTeam,
      ...(sponsorId ? { sponsorId } : {}),
      ...(driverHasRaced && sponsorId ? { sponsorApprovedLate } : {}),
      status: 'Geplant',
    };
    await upsertLoan(loan);
    setSponsorId('');
    setSponsorApprovedLate(false);
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fahrer-Leihen"
        subtitle={`Team-zu-Team-Leihen (Gebühr zwischen Teams, Fahrer 0 €) & Free Agents · ${activeSeason.name}`}
        right={
          isAdminMode && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Leihvertrag anlegen</span>
            </button>
          )
        }
      />

      <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
              <tr>
                <th className="px-4 py-3 font-medium">Fahrer</th>
                <th className="px-4 py-3 font-medium">Abgebendes Team</th>
                <th className="px-4 py-3 font-medium">Aufnehmendes Team</th>
                <th className="px-4 py-3 font-medium">Abrechnung</th>
                <th className="px-4 py-3 font-medium">Fahrersponsor</th>
                <th className="px-4 py-3 font-medium text-right">Dauer</th>
                <th className="px-4 py-3 font-medium text-right">Leihgebühr</th>
                <th className="px-4 py-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 tabular-nums">
              {seasonLoans.map((l) => {
                const drv = drivers.find((d) => d.id === l.driverId);
                const from = teams.find((t) => t.id === l.fromTeamId);
                const to = teams.find((t) => t.id === l.toTeamId);
                const sp = getSponsorById(l.sponsorId);
                const teamTransfer = Boolean(from) || l.driverGetsPaid === false;
                return (
                  <tr key={l.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-medium text-white">{drv?.name ?? l.driverId}</td>
                    <td className="px-4 py-3 text-slate-300">{from?.name ?? 'Free Agent'}</td>
                    <td className="px-4 py-3 text-slate-300">{to?.name ?? l.toTeamId}</td>
                    <td className="px-4 py-3 text-xs">
                      {teamTransfer ? (
                        <span className="text-[#FDE047]">Team → Team (Fahrer 0 €)</span>
                      ) : (
                        <span className="text-[#22D3EE]">An Fahrer</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      {sp ? (
                        <span>
                          {sp.name}
                          {l.sponsorApprovedLate && (
                            <span className="ml-1 text-[10px] text-amber-300">(Admin-Freigabe)</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-400">
                      {l.racesCount} Rd. (ab R{l.startRound})
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#22D3EE]">
                      {formatCurrency(l.fee)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-300">{l.status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ModalShell open={open} onClose={() => setOpen(false)} title="Neuer Leihvertrag" maxWidth="max-w-md">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Fahrer wählen</label>
            <select
              value={driverId}
              onChange={(e) => {
                const nextId = e.target.value;
                setDriverId(nextId);
                const nextDrv = activeDrivers.find((d) => d.id === nextId);
                if (nextDrv?.teamId && nextDrv.teamId === toTeamId) {
                  const fallback = teams.find((t) => t.id !== nextDrv.teamId);
                  if (fallback) setToTeamId(fallback.id);
                }
              }}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
            >
              {activeDrivers.map((d) => {
                const tm = teams.find((t) => t.id === d.teamId);
                return (
                  <option key={d.id} value={d.id}>
                    {d.name} ({tm?.shortName ?? 'Free Agent'})
                  </option>
                );
              })}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Von (Stammteam)</label>
              <input
                disabled
                value={derivedFromTeam?.name ?? 'Free Agent'}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12]/60 border border-white/8 text-slate-300"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">An (Leih-Team)</label>
              <select
                value={toTeamId}
                onChange={(e) => setToTeamId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              >
                {teams
                  .filter((t) => t.id !== selectedDriver?.teamId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Dauer (Rennen)</label>
              <input type="number" min={1} value={racesCount} onChange={(e) => setRacesCount(Number(e.target.value))} placeholder="Rennen" className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Leihgebühr (€)</label>
              <input type="number" min={0} value={fee} onChange={(e) => setFee(Number(e.target.value))} placeholder="Gebühr €" className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Fahrersponsor (vor 1. Rennen des Fahrers)
            </label>
            <select
              value={sponsorId}
              onChange={(e) => setSponsorId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
            >
              <option value="">Kein Sponsor (ungültig nach 1. Rennen)</option>
              {CONTRACT_SPONSORS.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({formatCurrency(sp.totalValue)} ges.)
                </option>
              ))}
            </select>
            {driverHasRaced && (
              <div className="mt-2 rounded-md bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 text-[11px] text-amber-200 space-y-1.5">
                <div>
                  Hinweis: Dieser Fahrer hat in {activeSeason.name} bereits mindestens ein Rennen
                  absolviert.
                </div>
                {sponsorId && isAdminMode && (
                  <label className="flex items-center gap-2 text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sponsorApprovedLate}
                      onChange={(e) => setSponsorApprovedLate(e.target.checked)}
                      className="rounded border-white/20"
                    />
                    <span>Nachträglich per Admin als gültig freigeben</span>
                  </label>
                )}
              </div>
            )}
          </div>
          {fee > 0 && (
            <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] px-3.5 py-2.5 text-xs space-y-1 tabular-nums font-mono">
              {isTeamToTeam && derivedFromTeam && targetTeam ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">{targetTeam.shortName} zahlt:</span>
                    <span className="text-[#EF4444]">−{formatCurrency(fee)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">{derivedFromTeam.shortName} erhält:</span>
                    <span className="text-[#4ADE80]">+{formatCurrency(fee)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Fahrer ({selectedDriver?.name}):</span>
                    <span className="text-slate-300">0 € (gültiger Vertrag)</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Free Agent ({selectedDriver?.name}) erhält:</span>
                  <span className="text-[#4ADE80]">+{formatCurrency(fee)}</span>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 cursor-pointer">Abbrechen</button>
            <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-[#EAB308] text-[#0A0D12] cursor-pointer">Speichern</button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

/* === 5. STRAFEN === */
export const PenaltiesView: React.FC = () => {
  const {
    penalties,
    drivers,
    races,
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    isAdminMode,
    canManageRacesAndPenalties,
    upsertPenalty,
    deletePenalty,
    addTransaction,
  } = useLeague();
  const PP_FINE_PER_POINT = 200_000;
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [driverId, setDriverId] = useState(drivers[0]?.id ?? '');
  const [raceId, setRaceId] = useState('manual');
  const [reason, setReason] = useState('');
  const [timeSec, setTimeSec] = useState(0);
  const [penPts, setPenPts] = useState(0);
  const [wmDeduction, setWmDeduction] = useState(0);
  const [fine, setFine] = useState(0);
  const [bookFineToAccount, setBookFineToAccount] = useState(false);
  const [status, setStatus] = useState<Penalty['status']>('Bestätigt');

  const seasonRaces = useMemo(
    () =>
      races
        .filter((r) => r.seasonId === activeSeason.id)
        .sort((a, b) => a.division - b.division || a.round - b.round),
    [races, activeSeason.id]
  );

  const list = penalties
    .filter(
      (p) =>
        p.seasonId === activeSeason.id &&
        (!hasMultipleDivisions || selectedDivision === 'all' || p.division === selectedDivision)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalConfirmedWmDeductions = list
    .filter((p) => p.status === 'Bestätigt')
    .reduce((sum, p) => sum + Math.max(0, p.wmPointsDeduction ?? 0), 0);

  const totalConfirmedPP = list
    .filter((p) => p.status === 'Bestätigt')
    .reduce((sum, p) => sum + Math.max(0, p.penaltyPoints ?? 0), 0);

  const openNew = () => {
    setEditingId(null);
    setDriverId(drivers[0]?.id ?? '');
    setRaceId('manual');
    setReason('');
    setTimeSec(0);
    setPenPts(0);
    setWmDeduction(0);
    setFine(0);
    setBookFineToAccount(false);
    setStatus('Bestätigt');
    setOpen(true);
  };

  const openEdit = (p: Penalty) => {
    setEditingId(p.id);
    setDriverId(p.driverId);
    setRaceId(p.raceId || 'manual');
    setReason(p.reason);
    setTimeSec(p.timePenaltySec);
    setPenPts(p.penaltyPoints);
    setWmDeduction(p.wmPointsDeduction ?? 0);
    setFine(p.fineAmount);
    setBookFineToAccount(false);
    setStatus(p.status);
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const drv = drivers.find((d) => d.id === driverId);
    const selectedRace = seasonRaces.find((r) => r.id === raceId);
    const existing = editingId ? penalties.find((p) => p.id === editingId) : undefined;
    const pen: Penalty = {
      id: editingId ?? `pen-${Date.now().toString(36)}`,
      seasonId: activeSeason.id,
      raceId: raceId || 'manual',
      driverId,
      division: selectedRace?.division ?? existing?.division ?? drv?.division ?? 1,
      reason: reason.trim() || 'Regelverstoß Rennleitung',
      timePenaltySec: Math.max(0, timeSec),
      penaltyPoints: Math.max(0, penPts),
      wmPointsDeduction: Math.max(0, wmDeduction),
      deductFromTeam: false,
      gridDrop: existing?.gridDrop ?? 0,
      fineAmount: Math.max(0, fine),
      status,
      date: existing?.date ?? new Date().toISOString().slice(0, 10),
    };
    await upsertPenalty(pen);
    if (!editingId && bookFineToAccount && pen.status === 'Bestätigt') {
      const amountToBook = pen.fineAmount > 0 ? pen.fineAmount : pen.penaltyPoints * PP_FINE_PER_POINT;
      if (amountToBook > 0) {
        await addTransaction({
          driverId: pen.driverId,
          entityType: 'driver',
          seasonId: activeSeason.id,
          category: 'Strafe',
          amount: -amountToBook,
          description: `Strafe: ${pen.reason}${pen.penaltyPoints > 0 ? ` (${pen.penaltyPoints} PP × 200.000 €)` : ''}`,
          date: pen.date,
        });
      }
    }
    setReason('');
    setEditingId(null);
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Strafen & Stewards"
        subtitle={`PP = 200.000 € pro Punkt (nur Lizenz/Sperren, bereits in aktuellen Kontoständen berücksichtigt) · WM-Abzug nur Fahrer-WM · ${activeSeason.name}`}
        right={
          <>
            <DivisionSelector />
            {canManageRacesAndPenalties && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#EF4444] text-white hover:bg-[#DC2626] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Strafe / WM-Abzug</span>
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Einträge (gefiltert)</div>
          <div className="font-mono text-2xl font-bold text-white mt-0.5 tabular-nums">{list.length}</div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Bestätigte Strafpunkte (PP)</div>
          <div className="font-mono text-2xl font-bold text-[#EAB308] mt-0.5 tabular-nums">{totalConfirmedPP}</div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-4">
          <div className="text-xs text-slate-400">Bestätigte WM-Abzüge (abgezogen)</div>
          <div className="font-mono text-2xl font-bold text-[#EF4444] mt-0.5 tabular-nums">
            {totalConfirmedWmDeductions > 0 ? `−${totalConfirmedWmDeductions} Pkt.` : '0 Pkt.'}
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
              <tr>
                <th className="px-4 py-3 font-medium">Datum</th>
                <th className="px-4 py-3 font-medium">Fahrer</th>
                {hasMultipleDivisions && <th className="px-4 py-3 font-medium">Div</th>}
                <th className="px-4 py-3 font-medium">Grund</th>
                <th className="px-4 py-3 font-medium text-right">Zeit / Grid</th>
                <th className="px-4 py-3 font-medium text-right">Strafpkt (PP)</th>
                <th className="px-4 py-3 font-medium text-right">WM-Abzug</th>
                <th className="px-4 py-3 font-medium text-right">Geldstrafe</th>
                <th className="px-4 py-3 font-medium text-right">Status</th>
                {canManageRacesAndPenalties && <th className="px-4 py-3 font-medium text-right">Aktion</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 tabular-nums">
              {list.map((p) => {
                const drv = drivers.find((d) => d.id === p.driverId);
                const wmDed = Math.max(0, p.wmPointsDeduction ?? 0);
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">{formatDateDE(p.date)}</td>
                    <td className="px-4 py-3 font-medium text-white whitespace-nowrap">{drv?.name ?? p.driverId}</td>
                    {hasMultipleDivisions && <td className="px-4 py-3 text-xs text-[#22D3EE] whitespace-nowrap">Div {p.division}</td>}
                    <td className="px-4 py-3 text-slate-300">{p.reason}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#EAB308] whitespace-nowrap">
                      {p.timePenaltySec > 0 ? `+${p.timePenaltySec}s` : ''}
                      {p.gridDrop > 0 ? ` +${p.gridDrop} Grid` : ''}
                      {p.timePenaltySec === 0 && p.gridDrop === 0 ? '—' : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-200">{p.penaltyPoints > 0 ? `+${p.penaltyPoints}` : '—'}</td>
                    <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                      {wmDed > 0 ? (
                        <span className="font-semibold text-[#FCA5A5]">
                          −{wmDed}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300 whitespace-nowrap">{formatCurrency(p.fineAmount)}</td>
                    <td className="px-4 py-3 text-right text-xs whitespace-nowrap">
                      <span
                        className={
                          p.status === 'Bestätigt'
                            ? 'text-[#22D3EE]'
                            : p.status === 'In Prüfung'
                              ? 'text-[#EAB308]'
                              : 'text-slate-500 line-through'
                        }
                      >
                        {p.status}
                      </span>
                    </td>
                    {canManageRacesAndPenalties && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            title="Bearbeiten"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePenalty(p.id)}
                            className="p-1.5 rounded text-slate-500 hover:text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer"
                            title="Löschen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ModalShell
        open={open}
        onClose={() => setOpen(false)}
        title={editingId ? 'Strafe / WM-Abzug bearbeiten' : 'Neue Strafe / WM-Abzug eintragen'}
        subtitle="PP zählen nur für Lizenz & Sperren · WM-Abzug reduziert nur die Fahrer-WM (nicht KWM)"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Fahrer</label>
              <select
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (Div {d.division})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Rennen (optional)</label>
              <select
                value={raceId}
                onChange={(e) => setRaceId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              >
                <option value="manual">Allgemein / Nachträglich</option>
                {seasonRaces.map((r) => (
                  <option key={r.id} value={r.id}>
                    Div {r.division} · R{r.round} {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Begründung der Rennleitung</label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="z. B. Nachträgliche Steward-Entscheidung / Kollision"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Zeitstrafe (Sek.)</label>
              <input
                type="number"
                min={0}
                value={timeSec}
                onChange={(e) => setTimeSec(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Strafpkt. (PP)</label>
              <input
                type="number"
                min={0}
                value={penPts}
                onChange={(e) => setPenPts(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-[#EAB308] font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">WM-Abzug (Pkt.)</label>
              <input
                type="number"
                min={0}
                value={wmDeduction}
                onChange={(e) => setWmDeduction(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-[#EF4444]/40 text-[#FCA5A5] font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Geldstrafe (€)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={fine}
                onChange={(e) => setFine(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
              />
            </div>
          </div>

          {penPts > 0 && (
            <div className="rounded-lg bg-[#EAB308]/10 border border-[#EAB308]/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#FDE047]">
                Regel: {penPts} PP × 200.000 € = <strong>{formatCurrency(penPts * PP_FINE_PER_POINT)}</strong>
              </span>
              <button
                type="button"
                onClick={() => setFine(penPts * PP_FINE_PER_POINT)}
                className="px-2 py-1 rounded bg-[#EAB308]/20 text-[#FDE047] hover:bg-[#EAB308]/30 font-medium whitespace-nowrap cursor-pointer"
              >
                Übernehmen
              </button>
            </div>
          )}

          {isAdminMode && !editingId && (fine > 0 || penPts > 0) && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={bookFineToAccount}
                onChange={(e) => setBookFineToAccount(e.target.checked)}
                className="rounded border-white/20 bg-[#0A0D12]"
              />
              <span>
                Geldstrafe direkt vom Fahrerkonto abbuchen (nur für zukünftige Strafen — bestehende Saison-02/26-Werte bleiben unverändert)
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-400">
              WM-Abzug zählt nur für die Fahrer-WM (nicht für die KWM).
            </span>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Penalty['status'])}
              className="px-3 py-1.5 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white"
            >
              <option value="Bestätigt">Bestätigt</option>
              <option value="In Prüfung">In Prüfung</option>
              <option value="Aufgehoben">Aufgehoben</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 cursor-pointer">Abbrechen</button>
            <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-[#EF4444] text-white hover:bg-[#DC2626] cursor-pointer">
              {editingId ? 'Änderungen speichern' : 'Verhängen'}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

/* === 6. LIZENZEN === */
export const LicensesView: React.FC = () => {
  const {
    licenses,
    drivers,
    teams,
    races,
    finances,
    seasons,
    activeSeason,
    isAdminMode,
    upsertLicense,
    settleSeasonEndLicenses,
    revertSeasonLicenseBookings,
    chargeSingleDriverLicense,
    refundUnusedLicenses,
    hasPaidLicenseForSeason,
    toggleDriverLicense,
    openDriverProfile,
  } = useLeague();

  const [roleOverrides, setRoleOverrides] = useState<Record<string, DriverSeasonRole>>({});
  const [feeOverrides, setFeeOverrides] = useState<Record<string, number>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [otherOpen, setOtherOpen] = useState(false);
  const [confirmSettleOpen, setConfirmSettleOpen] = useState(false);
  const [confirmRevertScope, setConfirmRevertScope] = useState<null | 'season' | 'all'>(null);
  const [confirmBulkRefundOpen, setConfirmBulkRefundOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const div1Fee = activeSeason.licenseCostByDivision?.['1'] ?? 5000000;
  const div2Fee = activeSeason.licenseCostByDivision?.['2'] ?? 2500000;

  const allLicenseTxs = useMemo(
    () => finances.filter((tx) => tx.category === 'Lizenzkosten'),
    [finances]
  );
  const seasonLicenseTxs = useMemo(
    () => allLicenseTxs.filter((tx) => tx.seasonId === activeSeason.id),
    [allLicenseTxs, activeSeason.id]
  );
  const otherSeasonLicenseTxs = useMemo(
    () => allLicenseTxs.filter((tx) => tx.seasonId !== activeSeason.id),
    [allLicenseTxs, activeSeason.id]
  );

  const isSeasonSettled =
    Boolean(activeSeason.licenseSettled) || seasonLicenseTxs.length > 0;

  const activeSeasonCompletedRaces = useMemo(
    () => races.filter((r) => r.seasonId === activeSeason.id && r.status === 'completed' && r.results.length > 0),
    [races, activeSeason.id]
  );
  const activeSeasonUpcomingCount = useMemo(
    () => races.filter((r) => r.seasonId === activeSeason.id && r.status === 'upcoming').length,
    [races, activeSeason.id]
  );
  const activeSeasonHasCompletedRaces = activeSeasonCompletedRaces.length > 0;
  const isRefundEligibleSeason = activeSeason.id !== 's01-26' && activeSeason.id !== 's02-26';

  const unusedLicenseCandidates = useMemo(() => {
    if (!isRefundEligibleSeason) return [];
    const participatedIds = new Set<string>();
    activeSeasonCompletedRaces.forEach((race) => {
      race.results.forEach((res) => participatedIds.add(res.driverId));
    });

    return drivers
      .map((drv) => {
        const paidFromTxs = seasonLicenseTxs
          .filter((tx) => tx.driverId === drv.id && tx.amount < 0)
          .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
        const lic = licenses.find((l) => l.driverId === drv.id && l.seasonId === activeSeason.id);
        const paidAmount =
          paidFromTxs > 0
            ? paidFromTxs
            : lic?.feePaid && lic.cost > 0
            ? lic.cost
            : 0;
        if (paidAmount <= 0) return null;
        if (participatedIds.has(drv.id)) return null;

        const refundTxId = `tx-lic-ref-${activeSeason.id}-${drv.id}`.slice(0, 64);
        const refundTx = finances.find((tx) => tx.id === refundTxId);

        return {
          driver: drv,
          paidAmount,
          refunded: Boolean(refundTx),
          refundTx,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => Number(a.refunded) - Number(b.refunded) || a.driver.name.localeCompare(b.driver.name, 'de'));
  }, [isRefundEligibleSeason, activeSeasonCompletedRaces, drivers, seasonLicenseTxs, licenses, activeSeason.id, finances]);

  const openUnusedLicenseRefunds = useMemo(
    () => unusedLicenseCandidates.filter((c) => !c.refunded),
    [unusedLicenseCandidates]
  );
  const openUnusedLicenseRefundTotal = useMemo(
    () => openUnusedLicenseRefunds.reduce((sum, c) => sum + c.paidAmount, 0),
    [openUnusedLicenseRefunds]
  );

  const hasActiveSeasonPaidOrLicensed = useMemo(
    () =>
      licenses.some((l) => l.seasonId === activeSeason.id && l.feePaid === true) ||
      (!activeSeasonHasCompletedRaces && drivers.some((d) => d.licensed !== false)),
    [licenses, drivers, activeSeason.id, activeSeasonHasCompletedRaces]
  );

  const getDriverDefaultRole = (drv: (typeof drivers)[number]): DriverSeasonRole => {
    if (drv.seasonRole) return drv.seasonRole;
    if (drv.status === 'Nicht verfügbar' || drv.archived) return 'Nicht verfügbar';
    if (drv.status === 'Teamfahrer') return 'Stammfahrer';
    return 'Ersatzfahrer';
  };

  const getDriverRole = (drv: (typeof drivers)[number]): DriverSeasonRole =>
    roleOverrides[drv.id] ?? getDriverDefaultRole(drv);

  const getDriverDefaultFee = (drv: (typeof drivers)[number]): number =>
    activeSeason.divisionCount === 1
      ? div1Fee
      : drv.division === 1
      ? div1Fee
      : div2Fee;

  const getDriverFee = (drv: (typeof drivers)[number]): number =>
    feeOverrides[drv.id] ?? getDriverDefaultFee(drv);

  const allOnDiv1 = useMemo(
    () => drivers.length > 0 && drivers.every((d) => getDriverFee(d) === div1Fee),
    [drivers, feeOverrides, activeSeason.divisionCount, div1Fee, div2Fee]
  );

  const allOnDiv2 = useMemo(
    () => drivers.length > 0 && drivers.every((d) => getDriverFee(d) === div2Fee),
    [drivers, feeOverrides, activeSeason.divisionCount, div1Fee, div2Fee]
  );

  const applyFeeToAllDrivers = (fee: number) => {
    const next: Record<string, number> = {};
    drivers.forEach((d) => {
      next[d.id] = fee;
    });
    setFeeOverrides(next);
  };

  const sortedDrivers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...drivers]
      .filter((d) => (!q ? true : d.name.toLowerCase().includes(q)))
      .sort((a, b) => a.division - b.division || a.name.localeCompare(b.name));
  }, [drivers, searchTerm]);

  const roleSummary = useMemo(() => {
    let stamm = 0;
    let ef = 0;
    let unavailable = 0;
    let totalFee = 0;
    let insufficient = 0;

    drivers.forEach((drv) => {
      const r = getDriverRole(drv);
      if (r === 'Nicht verfügbar') {
        unavailable += 1;
        return;
      }
      if (r === 'Stammfahrer') stamm += 1;
      else ef += 1;

      const fee = getDriverFee(drv);
      if (drv.balance >= fee) {
        totalFee += fee;
      } else {
        insufficient += 1;
      }
    });

    return { stamm, ef, unavailable, totalFee, insufficient };
  }, [drivers, roleOverrides, feeOverrides, activeSeason, div1Fee, div2Fee]);

  const activeUnpaidDrivers = useMemo(() => {
    if (!isSeasonSettled) return [];
    return drivers.filter(
      (drv) =>
        !drv.archived &&
        drv.status !== 'Nicht verfügbar' &&
        !hasPaidLicenseForSeason(drv.id, activeSeason.id)
    );
  }, [drivers, isSeasonSettled, hasPaidLicenseForSeason, activeSeason.id]);

  const totalAllLicenseRefund = useMemo(
    () => allLicenseTxs.reduce((sum, tx) => sum + Math.abs(tx.amount), 0),
    [allLicenseTxs]
  );
  const totalSeasonLicenseRefund = useMemo(
    () => seasonLicenseTxs.reduce((sum, tx) => sum + Math.abs(tx.amount), 0),
    [seasonLicenseTxs]
  );

  const handleConfirmSettle = async () => {
    if (busy || isSeasonSettled) return;
    setBusy(true);
    try {
      const fullSelection: Record<string, DriverSeasonRole> = {};
      const fullFeeSelection: Record<string, number> = {};
      drivers.forEach((d) => {
        fullSelection[d.id] = getDriverRole(d);
        fullFeeSelection[d.id] = getDriverFee(d);
      });
      const ok = await settleSeasonEndLicenses(activeSeason.id, fullSelection, fullFeeSelection);
      if (ok) {
        setConfirmSettleOpen(false);
        setRoleOverrides({});
        setFeeOverrides({});
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRevert = async () => {
    if (busy || !confirmRevertScope) return;
    setBusy(true);
    try {
      await revertSeasonLicenseBookings(
        confirmRevertScope === 'all' ? 'ALL' : activeSeason.id
      );
      setConfirmRevertScope(null);
      setConfirmSettleOpen(false);
      setRoleOverrides({});
      setFeeOverrides({});
    } finally {
      setBusy(false);
    }
  };

  const cycleTier = async (lic: License) => {
    if (!isAdminMode) return;
    const order: License['tier'][] = ['Superlizenz A', 'Lizenz B', 'Rookie C', 'Gesperrt'];
    const nextTier = order[(order.indexOf(lic.tier) + 1) % order.length];
    await upsertLicense({
      ...lic,
      tier: nextTier,
      status: nextTier === 'Gesperrt' ? 'Entzogen' : lic.penaltyPoints >= 8 ? 'Verwarnung' : 'Aktiv',
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fahrerlizenzen"
        subtitle={`Div 1: ${formatCurrency(activeSeason.licenseCostByDivision?.['1'] ?? 5000000)} · Div 2: ${formatCurrency(activeSeason.licenseCostByDivision?.['2'] ?? 2500000)} · Nur Stamm- & Ersatzfahrer benötigen eine Lizenz`}
        right={
          isAdminMode ? (
            isSeasonSettled ? (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#161B24] border border-emerald-500/35 text-emerald-300 opacity-85 cursor-not-allowed"
                title="Bereits abgeschlossen – gegen Doppelbuchung gesperrt"
              >
                <Lock className="w-4 h-4" />
                <span>Abgeschlossen – Doppelbuchung gesperrt</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmSettleOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Lizenzen buchen &amp; Teams zurücksetzen</span>
              </button>
            )
          ) : undefined
        }
      />

      {/* Admin Rollback Banner whenever existing Lizenzkosten transactions or active unstarted licenses exist */}
      {isAdminMode && (allLicenseTxs.length > 0 || activeSeason.licenseSettled || hasActiveSeasonPaidOrLicensed) && (
        <div className="rounded-xl bg-[#EAB308]/10 border border-[#EAB308]/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <RotateCcw className="w-5 h-5 text-[#FACC15] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  {allLicenseTxs.length > 0
                    ? `${allLicenseTxs.length} Lizenz-Buchung${allLicenseTxs.length === 1 ? '' : 'en'} vorhanden (${formatCurrency(totalAllLicenseRefund)} abgebucht)`
                    : activeSeason.licenseSettled
                      ? `Lizenz-Abschluss für ${activeSeason.name} ist aktiv`
                      : `Aktive Lizenzen für ${activeSeason.name} vorhanden`}
                </div>
                <div className="text-xs text-slate-300">
                  {seasonLicenseTxs.length > 0 && (
                    <span>
                      Aktive Saison ({activeSeason.name}):{' '}
                      <strong className="text-[#FACC15]">{seasonLicenseTxs.length} Buchungen</strong> (
                      {formatCurrency(totalSeasonLicenseRefund)}).{' '}
                    </span>
                  )}
                  {otherSeasonLicenseTxs.length > 0 && (
                    <span>
                      Andere Saisons:{' '}
                      <strong className="text-[#FACC15]">{otherSeasonLicenseTxs.length} Buchungen</strong> (
                      {Array.from(new Set(otherSeasonLicenseTxs.map((t) => t.seasonId)))
                        .map((sid) => seasons.find((s) => s.id === sid)?.name ?? sid)
                        .join(', ')}
                      ).
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {seasonLicenseTxs.length > 0 && otherSeasonLicenseTxs.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRevertScope('season')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0A0D12] border border-[#EAB308]/45 text-[#FACC15] hover:bg-[#EAB308]/15 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Nur {activeSeason.name} stornieren</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRevertScope('all')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/45 text-[#FCA5A5] hover:bg-[#EF4444]/25 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {otherSeasonLicenseTxs.length > 0
                    ? 'Alle Lizenz-Buchungen rückgängig machen'
                    : 'Lizenz-Buchungen rückgängig machen'}
                </span>
              </button>
            </div>
          </div>

          {confirmRevertScope && (
            <div className="rounded-lg bg-[#0A0D12] border border-[#EF4444]/40 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-200">
                <strong className="text-[#FCA5A5]">Bestätigung:</strong>{' '}
                {confirmRevertScope === 'all'
                  ? `Alle ${allLicenseTxs.length} Lizenz-Buchungen (${formatCurrency(totalAllLicenseRefund)}) werden gelöscht, die Beträge auf die Fahrerkonten zurückerstattet und die Lizenz-Auswahl wieder entsperrt.`
                  : `Die ${seasonLicenseTxs.length} Lizenz-Buchungen für ${activeSeason.name} (${formatCurrency(totalSeasonLicenseRefund)}) werden gelöscht, die Beträge erstattet und die Buchung entsperrt.`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRevertScope(null)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-white/12 text-slate-300 hover:bg-white/5 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmRevert}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#EF4444] text-white hover:bg-[#DC2626] cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Wird storniert …' : 'Ja, jetzt rückgängig machen'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Locked / Completed Banner */}
      {isSeasonSettled && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white">
                Lizenz-Buchung für {activeSeason.name} abgeschlossen (gesperrt)
              </div>
              <div className="text-xs text-slate-300">
                Alle Fahrer wurden ohne Team zurückgesetzt und können neue Verträge erhalten. Eine erneute Massenbuchung ist gesperrt. Später reaktivierte Stamm- oder Ersatzfahrer können einzeln vor ihrem 1. Rennen nachgebucht werden.
                {activeSeason.licenseSettledAt && (
                  <span className="ml-2 font-mono text-emerald-300">
                    ({formatDateTimeDE(activeSeason.licenseSettledAt)})
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Automatische Lizenz-Erstattung bei 0 Rennteilnahmen (ab Saison 03/26) */}
      {isAdminMode && isRefundEligibleSeason && (isSeasonSettled || unusedLicenseCandidates.length > 0) && (
        <div className="rounded-xl bg-[#12161E] border border-[#06B6D4]/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#22D3EE]" />
                <span>Lizenz-Erstattung bei 0 Rennteilnahmen ({activeSeason.name})</span>
              </div>
              <div className="text-xs text-slate-400">
                {!activeSeasonHasCompletedRaces ? (
                  <span>
                    Automatische Erkennung aktiv: Sobald in {activeSeason.name} Rennen gefahren wurden, werden alle Fahrer mit bezahlter Lizenz und 0 Einsätzen hier automatisch für die Gutschrift gelistet.
                  </span>
                ) : unusedLicenseCandidates.length === 0 ? (
                  <span>
                    Alle Fahrer mit bezahlter Lizenz sind in {activeSeason.name} mindestens einmal gestartet ({activeSeasonCompletedRaces.length} gewertete Rennen).
                  </span>
                ) : (
                  <span>
                    {openUnusedLicenseRefunds.length > 0 ? (
                      <>
                        <strong className="text-[#22D3EE]">{openUnusedLicenseRefunds.length} Fahrer</strong> mit bezahlter Lizenz aber <strong className="text-white">0 Rennteilnahmen</strong> erkannt ({formatCurrency(openUnusedLicenseRefundTotal)} erstattbar).
                      </>
                    ) : (
                      <>Alle erkannten 0-Rennen-Fahrer in {activeSeason.name} wurden bereits erstattet.</>
                    )}
                    {activeSeasonUpcomingCount > 0 && openUnusedLicenseRefunds.length > 0 && (
                      <span className="text-amber-300 ml-1">
                        · Hinweis: Noch {activeSeasonUpcomingCount} geplante{activeSeasonUpcomingCount === 1 ? 's Rennen' : ' Rennen'} offen – Sammel-Erstattung am besten erst am Saisonende auslösen.
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>

            {activeSeasonHasCompletedRaces && openUnusedLicenseRefunds.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmBulkRefundOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#0A0D12] hover:bg-[#22D3EE] cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Alle erstatten (+{formatCurrency(openUnusedLicenseRefundTotal)})</span>
              </button>
            )}
          </div>

          {confirmBulkRefundOpen && openUnusedLicenseRefunds.length > 0 && (
            <div className="rounded-lg bg-[#0A0D12] border border-[#06B6D4]/35 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-200">
                <strong className="text-[#22D3EE]">Bestätigung:</strong>{' '}
                {openUnusedLicenseRefunds.length} Fahrer mit 0 Rennteilnahmen in {activeSeason.name} erhalten insgesamt{' '}
                <strong className="text-emerald-300">+{formatCurrency(openUnusedLicenseRefundTotal)}</strong> als Gutschrift zurück aufs Fahrerkonto (mit Doppelbuchungs-Schutz).
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmBulkRefundOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-white/12 text-slate-300 hover:bg-white/5 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await refundUnusedLicenses(activeSeason.id);
                      setConfirmBulkRefundOpen(false);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-[#0A0D12] hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Wird erstattet …' : 'Ja, Gutschrift jetzt buchen'}
                </button>
              </div>
            </div>
          )}

          {activeSeasonHasCompletedRaces && unusedLicenseCandidates.length > 0 && (
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.07] pt-1">
              {unusedLicenseCandidates.map((item) => (
                <div
                  key={item.driver.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => openDriverProfile(item.driver.id)}
                      className="font-medium text-white hover:text-[#22D3EE] truncate cursor-pointer"
                    >
                      {item.driver.name}
                    </button>
                    <span className="text-slate-500">
                      {item.driver.seasonRole ?? item.driver.status} · 0 Rennen
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-slate-300">
                      Lizenz: {formatCurrency(item.paidAmount)}
                    </span>
                    {item.refunded ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Erstattet</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await refundUnusedLicenses(activeSeason.id, [item.driver.id]);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25 font-medium cursor-pointer disabled:opacity-50"
                      >
                        +{formatCurrency(item.paidAmount)} erstatten
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Warning for active/reactivated drivers missing a license before Race 1 */}
      {isAdminMode && activeUnpaidDrivers.length > 0 && (
        <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white">
                Offene Lizenzen vor dem 1. Rennen ({activeUnpaidDrivers.length})
              </div>
              <div className="text-xs text-slate-300">
                Diese aktiven Stamm-/Ersatzfahrer haben für {activeSeason.name} noch keine Lizenz gebucht. Bitte vor ihrem ersten gefahrenen Rennen nachbuchen:
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeUnpaidDrivers.map((drv) => {
              const fee = getDriverFee(drv);
              return (
                <div
                  key={drv.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0A0D12] border border-[#F59E0B]/35 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => openDriverProfile(drv.id)}
                    className="font-medium text-white hover:text-[#22D3EE] cursor-pointer"
                  >
                    {drv.name}
                  </button>
                  <span className="text-slate-400">
                    ({drv.seasonRole ?? drv.status} · {fee === div1Fee ? 'Div 1' : 'Div 2'})
                  </span>
                  <button
                    type="button"
                    onClick={() => chargeSingleDriverLicense(drv.id, activeSeason.id, undefined, fee)}
                    className="px-2 py-0.5 rounded bg-[#EAB308] text-[#0A0D12] font-semibold hover:bg-[#FACC15] cursor-pointer"
                  >
                    Nachbuchen (-{formatCurrency(fee)})
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Panel before settling */}
      {isAdminMode && confirmSettleOpen && !isSeasonSettled && (
        <div className="rounded-xl bg-[#12161E] border border-[#EAB308]/50 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#FACC15] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-white">
                Lizenz-Buchung &amp; Team-Reset für {activeSeason.name} bestätigen
              </h3>
              <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                <li>
                  <strong className="text-[#22D3EE]">{roleSummary.stamm} Stammfahrer</strong> &amp;{' '}
                  <strong className="text-[#FACC15]">{roleSummary.ef} Ersatzfahrer</strong> erhalten eine Lizenz (Gesamtgebühren:{' '}
                  <strong className="text-white">{formatCurrency(roleSummary.totalFee)}</strong>
                  {roleSummary.insufficient > 0
                    ? ` · ${roleSummary.insufficient} Fahrer mit zu wenig Guthaben bleiben ohne Lizenz`
                    : ''}
                  ).
                </li>
                <li>
                  <strong className="text-slate-200">{roleSummary.unavailable} Fahrer „Nicht verfügbar“</strong> zahlen{' '}
                  <strong>0 €</strong> und benötigen keine Lizenz (später vor ihrem 1. Rennen nachbuchbar).
                </li>
                <li>
                  <strong className="text-white">Team-Reset:</strong> Nach Abschluss rutscht{' '}
                  <strong>jeder Fahrer zurück ohne Team</strong> (alle alten Verträge werden gelöst, frei für neue Verträge).
                </li>
                <li>
                  <strong className="text-emerald-300">Doppelbuchungs-Schutz:</strong> Der Buchungs-Button wird direkt nach Abschluss gesperrt.
                </li>
              </ul>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmSettleOpen(false)}
              className="px-4 py-2 text-xs rounded-lg border border-white/12 text-slate-300 hover:bg-white/5 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmSettle}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{busy ? 'Wird gebucht …' : 'Jetzt verbindlich buchen & abschließen'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Summary KPI Bar + Search */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Stammfahrer</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#22D3EE] tabular-nums">
            {roleSummary.stamm}
          </div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Ersatzfahrer</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#FACC15] tabular-nums">
            {roleSummary.ef}
          </div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Nicht verfügbar (0 €)</div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-400 tabular-nums">
            {roleSummary.unavailable}
          </div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Lizenzsumme</div>
          <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
            {formatCurrency(roleSummary.totalFee)}
          </div>
        </div>
        <div className="rounded-xl bg-[#12161E] border border-white/8 p-3.5 flex flex-col justify-center col-span-2 lg:col-span-1">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Fahrer suchen …"
            className="w-full px-3 py-1.5 text-xs rounded-lg bg-[#0A0D12] border border-white/12 text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Global License Tariff Selector (Div 1 = 5.000.000 € vs Div 2 = 2.500.000 €) */}
      {isAdminMode && (
        <div className="rounded-xl bg-[#12161E] border border-white/8 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-white">
              Lizenz-Betrag für alle festlegen (Haken setzen)
            </div>
            <div className="text-[11px] text-slate-400">
              Wähle zentral für alle Fahrer Div 1 (5.000.000 €) oder Div 2 (2.500.000 €) – oder passe den Haken unten pro Fahrer einzeln an.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors select-none ${
                allOnDiv1
                  ? 'bg-[#06B6D4]/15 border-[#06B6D4]/55 text-[#22D3EE]'
                  : 'bg-[#0A0D12] border-white/12 text-slate-300 hover:border-white/25'
              } ${isSeasonSettled ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
            >
              <input
                type="checkbox"
                checked={allOnDiv1}
                disabled={isSeasonSettled}
                onChange={() => applyFeeToAllDrivers(div1Fee)}
                className="w-3.5 h-3.5 accent-[#06B6D4] cursor-pointer disabled:cursor-default"
              />
              <span>Div 1 · {formatCurrency(div1Fee)}</span>
            </label>
            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors select-none ${
                allOnDiv2
                  ? 'bg-[#EAB308]/15 border-[#EAB308]/55 text-[#FACC15]'
                  : 'bg-[#0A0D12] border-white/12 text-slate-300 hover:border-white/25'
              } ${isSeasonSettled ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
            >
              <input
                type="checkbox"
                checked={allOnDiv2}
                disabled={isSeasonSettled}
                onChange={() => applyFeeToAllDrivers(div2Fee)}
                className="w-3.5 h-3.5 accent-[#EAB308] cursor-pointer disabled:cursor-default"
              />
              <span>Div 2 · {formatCurrency(div2Fee)}</span>
            </label>
          </div>
        </div>
      )}

      {/* Main Driver License Checklist Tables: Aktuelle Fahrer (open) & Sonstige Fahrer (collapsed) */}
      {(() => {
        const activeLicenseDrivers = sortedDrivers.filter((d) => isDriverActiveInSeason(d));
        const otherLicenseDrivers = sortedDrivers.filter((d) => !isDriverActiveInSeason(d));

        const renderLicenseTable = (tableDrivers: Driver[]) => (
          <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
                  <tr>
                    <th className="px-4 py-3 font-medium">Fahrer</th>
                    <th className="px-4 py-3 font-medium">Rolle nächste Saison (Haken setzen)</th>
                    <th className="px-4 py-3 font-medium">Lizenz-Betrag (Haken)</th>
                    <th className="px-4 py-3 font-medium">Lizenz</th>
                    <th className="px-4 py-3 font-medium">Stufe</th>
                    <th className="px-4 py-3 font-medium text-right">Kontostand</th>
                    <th className="px-4 py-3 font-medium text-right">Gebühr</th>
                    <th className="px-4 py-3 font-medium text-right">Aktion / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6 tabular-nums">
                  {tableDrivers.map((drv) => {
                    const lic = licenses.find((l) => l.driverId === drv.id && l.seasonId === activeSeason.id);
                    const tm = teams.find((t) => t.id === drv.teamId);
                    const role = getDriverRole(drv);
                    const needsLicense = role === 'Stammfahrer' || role === 'Ersatzfahrer';
                    const divCost = getDriverFee(drv);
                    const effectiveCost = needsLicense ? divCost : 0;
                    const paidForSeason = hasPaidLicenseForSeason(drv.id, activeSeason.id);
                    const hasLicense = drv.licensed !== false && !lic?.onlyTeamPoints;
                    const canAfford = drv.balance >= divCost;

                    const roles: Array<{
                      value: DriverSeasonRole;
                      label: string;
                      activeCls: string;
                    }> = [
                      {
                        value: 'Stammfahrer',
                        label: 'Stammfahrer',
                        activeCls: 'bg-[#06B6D4]/15 border-[#06B6D4]/50 text-[#22D3EE]',
                      },
                      {
                        value: 'Ersatzfahrer',
                        label: 'Ersatzfahrer',
                        activeCls: 'bg-[#EAB308]/15 border-[#EAB308]/50 text-[#FACC15]',
                      },
                      {
                        value: 'Nicht verfügbar',
                        label: 'Nicht verfügbar',
                        activeCls: 'bg-white/8 border-white/25 text-slate-300',
                      },
                    ];

                    return (
                      <tr
                        key={drv.id}
                        className={`hover:bg-white/[0.02] ${
                          role === 'Nicht verfügbar' ? 'opacity-70' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-medium text-white whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openDriverProfile(drv.id)}
                            className="hover:text-[#22D3EE] transition-colors cursor-pointer text-left"
                          >
                            {drv.name}
                          </button>
                          <div className="text-[11px] font-mono text-slate-500">
                            Div {drv.division} · {tm ? tm.shortName : 'Ohne Team'}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {roles.map((opt) => {
                              const checked = role === opt.value;
                              const locked = !isAdminMode || isSeasonSettled;
                              return (
                                <label
                                  key={opt.value}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors select-none ${
                                    checked
                                      ? opt.activeCls
                                      : 'bg-[#0A0D12] border-white/8 text-slate-500'
                                  } ${locked ? 'cursor-default' : 'cursor-pointer hover:border-white/25'}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={locked}
                                    onChange={() => {
                                      if (locked) return;
                                      setRoleOverrides((prev) => ({
                                        ...prev,
                                        [drv.id]: opt.value,
                                      }));
                                    }}
                                    className="w-3.5 h-3.5 accent-[#06B6D4] cursor-pointer disabled:cursor-default"
                                  />
                                  <span>{opt.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {[
                              {
                                label: 'Div 1 (5 Mio.)',
                                fee: div1Fee,
                                activeCls: 'bg-[#06B6D4]/15 border-[#06B6D4]/50 text-[#22D3EE]',
                              },
                              {
                                label: 'Div 2 (2,5 Mio.)',
                                fee: div2Fee,
                                activeCls: 'bg-[#EAB308]/15 border-[#EAB308]/50 text-[#FACC15]',
                              },
                            ].map((opt) => {
                              const checked = divCost === opt.fee;
                              const locked = !isAdminMode || (isSeasonSettled && paidForSeason);
                              return (
                                <label
                                  key={opt.label}
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors select-none ${
                                    checked
                                      ? opt.activeCls
                                      : 'bg-[#0A0D12] border-white/8 text-slate-500'
                                  } ${locked ? 'cursor-default opacity-75' : 'cursor-pointer hover:border-white/25'}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={locked}
                                    onChange={() => {
                                      if (locked) return;
                                      setFeeOverrides((prev) => ({
                                        ...prev,
                                        [drv.id]: opt.fee,
                                      }));
                                    }}
                                    className="w-3.5 h-3.5 accent-[#06B6D4] cursor-pointer disabled:cursor-default"
                                  />
                                  <span>{opt.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isAdminMode ? (
                            <button
                              type="button"
                              onClick={() => toggleDriverLicense(drv.id, activeSeason.id)}
                              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                                hasLicense
                                  ? 'bg-[#06B6D4]/15 border-[#06B6D4]/35 text-[#22D3EE] hover:bg-[#06B6D4]/25'
                                  : 'bg-[#EF4444]/15 border-[#EF4444]/35 text-[#FCA5A5] hover:bg-[#EF4444]/25'
                              }`}
                              title="Klicken zum Umschalten (Fahrer- & Team-WM vs. nur Team-Punkte)"
                            >
                              {hasLicense ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldOff className="w-3.5 h-3.5" />}
                              <span>{hasLicense ? 'Lizenz' : 'Keine'}</span>
                            </button>
                          ) : hasLicense ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#22D3EE]">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Lizenz</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#FCA5A5]">
                              <ShieldOff className="w-3.5 h-3.5" />
                              <span>Keine</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {lic && isAdminMode ? (
                            <button
                              type="button"
                              onClick={() => cycleTier(lic)}
                              className="text-xs text-slate-300 hover:text-[#22D3EE] hover:underline cursor-pointer"
                              title="Klicken zum Wechseln"
                            >
                              {lic.tier}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-300">
                              {lic?.tier ?? (divCost >= 5000000 ? 'Superlizenz A' : 'Lizenz B')}
                            </span>
                          )}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono ${!needsLicense || canAfford ? 'text-[#22D3EE]' : 'text-[#EF4444]'}`}>
                          {formatCurrency(drv.balance)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300">
                          {effectiveCost > 0 ? formatCurrency(effectiveCost) : '0 €'}
                        </td>
                        <td className="px-4 py-3 text-right text-xs whitespace-nowrap">
                          {paidForSeason ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Gebucht</span>
                            </span>
                          ) : isSeasonSettled && isAdminMode ? (
                            <button
                              type="button"
                              onClick={() =>
                                chargeSingleDriverLicense(
                                  drv.id,
                                  activeSeason.id,
                                  role === 'Stammfahrer' ? 'Stammfahrer' : 'Ersatzfahrer',
                                  divCost
                                )
                              }
                              disabled={!canAfford}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                canAfford
                                  ? 'bg-[#EAB308]/15 border-[#EAB308]/45 text-[#FACC15] hover:bg-[#EAB308]/25 cursor-pointer'
                                  : 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed'
                              }`}
                              title="Lizenz für diesen Fahrer vor seinem ersten Rennen nachbuchen"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              <span>Vor 1. Rennen buchen</span>
                            </button>
                          ) : !needsLicense ? (
                            <span className="text-slate-500">Keine Lizenz nötig (raus)</span>
                          ) : canAfford ? (
                            <span className="text-[#22D3EE]">Bereit ({role})</span>
                          ) : (
                            <span className="text-[#EF4444]">Zu wenig Guthaben</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {tableDrivers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">
                        Keine Fahrer in dieser Ansicht.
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
            <CollapsibleDriverSection
              title="Aktuelle Fahrer"
              subtitle={activeSeason.name}
              count={activeLicenseDrivers.length}
              defaultOpen={true}
            >
              {renderLicenseTable(activeLicenseDrivers)}
            </CollapsibleDriverSection>

            {otherLicenseDrivers.length > 0 && (
              <CollapsibleDriverSection
                title="Sonstige Fahrer"
                subtitle="Nicht verfügbar oder archiviert"
                count={otherLicenseDrivers.length}
                open={otherOpen || (searchTerm.trim().length > 0 && otherLicenseDrivers.length > 0)}
                onToggle={() => setOtherOpen((v) => !v)}
                tone="muted"
              >
                {renderLicenseTable(otherLicenseDrivers)}
              </CollapsibleDriverSection>
            )}
          </div>
        );
      })()}
    </div>
  );
};

/* === 7. SAISONARCHIV === */
export const ArchiveView: React.FC = () => {
  const { seasons, races, setActiveSeasonId, setRoute } = useLeague();

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Saisonarchiv"
        subtitle="Vergangene und geplante Saisons behalten exakt ihre jeweilige Divisions-Struktur"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {seasons.map((s) => {
          const completedCount = races.filter((r) => r.seasonId === s.id && r.status === 'completed').length;
          return (
            <div
              key={s.id}
              className="rounded-xl bg-[#12161E] border border-white/8 p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5" />
                    {s.status === 'archived' ? 'Archiviert' : s.status === 'preview' ? 'Vorschau' : 'Aktiv'}
                  </span>
                  <span className="font-mono text-[#22D3EE]">
                    {s.divisionCount === 1 ? '1 Division' : `${s.divisionCount} Divisionen`}
                  </span>
                </div>
                <h3 className="font-display text-3xl font-bold text-white">{s.name}</h3>
                <p className="text-xs text-slate-400">{s.description}</p>
                <div className="pt-2 text-xs text-slate-400 font-mono tabular-nums space-y-1">
                  <div>Zeitraum: {formatDateDE(s.startDate)} – {formatDateDE(s.endDate)}</div>
                  <div>Divisionen: {s.divisionNames.join(' · ')}</div>
                  <div>Gewertete Rennen: {completedCount}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveSeasonId(s.id);
                  setRoute('dashboard');
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-white/12 text-white hover:border-[#06B6D4]/50 hover:text-[#22D3EE] transition-colors cursor-pointer"
              >
                <span>Saison öffnen</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
