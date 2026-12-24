import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, Plus, Search, ShieldCheck, ShieldOff, UserSquare2 } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  computeDriverStats,
  findDriverNumberConflict,
  findNextFreeDriverNumber,
  formatMarketValue,
  getCountryNameByCode,
  getDriverDisplayTeam,
  getTeamDivisionDrivers,
  isDriverActiveInSeason,
  MAX_DRIVERS_PER_TEAM_PER_DIVISION,
  NATIONALITY_OPTIONS,
} from '../lib/calculations';
import { computeDriverCareerPhase, computeDriverDna } from '../lib/driverProfileMeta';
import { HELMET_PRESETS } from '../lib/seedData';
import { Driver } from '../lib/types';
import { DriverProfileView } from './DriverProfileView';
import {
  CollapsibleDriverSection,
  CountryFlag,
  DivisionSelector,
  DriverCarVisual,
  getDriverPortraitUrl,
  HelmetImage,
  ModalShell,
  TeamColorBar,
} from './SharedUI';

export const DriversView: React.FC = () => {
  const {
    drivers,
    teams,
    races,
    penalties,
    licenses,
    seasons,
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    selectedDriverId,
    openDriverProfile,
    closeDriverProfile,
    isAdminMode,
    upsertDriver,
    hasPaidLicenseForSeason,
  } = useLeague();

  const [queryText, setQueryText] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [otherOpen, setOtherOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'dossier' | 'grid'>('dossier');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (selectedDriverId) {
      setViewMode('dossier');
    }
  }, [selectedDriverId]);

  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('99');
  const [newCountry, setNewCountry] = useState('DE');
  const [newTeamId, setNewTeamId] = useState(teams[0]?.id ?? '');
  const [newDiv, setNewDiv] = useState(1);
  const [newBlank, setNewBlank] = useState(false);

  const filtered = useMemo(() => {
    return drivers
      .filter((d) => {
        if (hasMultipleDivisions && selectedDivision !== 'all' && d.division !== selectedDivision) {
          return false;
        }
        const { team: displayTeam, isNonDrivingPrincipal } = getDriverDisplayTeam(d, teams);
        if (teamFilter === 'ROLE_STAMM') {
          if (d.seasonRole !== 'Stammfahrer') return false;
        } else if (teamFilter === 'ROLE_EF') {
          if (d.seasonRole !== 'Ersatzfahrer') return false;
        } else if (teamFilter === 'FREE_AGENT') {
          if (d.status !== 'Free Agent' || isNonDrivingPrincipal) return false;
        } else if (teamFilter === 'NOT_AVAILABLE') {
          if (d.status !== 'Nicht verfügbar' && d.seasonRole !== 'Nicht verfügbar' && !d.archived) {
            return false;
          }
        } else if (teamFilter !== 'all' && d.teamId !== teamFilter && displayTeam?.id !== teamFilter) {
          return false;
        }
        if (queryText.trim()) {
          const q = queryText.toLowerCase();
          return (
            d.name.toLowerCase().includes(q) ||
            String(d.number).includes(q) ||
            d.status.toLowerCase().includes(q) ||
            (displayTeam?.name.toLowerCase().includes(q) ?? false) ||
            (isNonDrivingPrincipal && 'teamchef'.includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => b.baseOvr - a.baseOvr);
  }, [drivers, teams, hasMultipleDivisions, selectedDivision, teamFilter, queryText]);

  const filteredActive = useMemo(
    () => filtered.filter((d) => isDriverActiveInSeason(d)),
    [filtered]
  );

  const filteredOther = useMemo(
    () => filtered.filter((d) => !isDriverActiveInSeason(d)),
    [filtered]
  );

  const activeDriver = useMemo(() => {
    if (selectedDriverId) {
      return drivers.find((d) => d.id === selectedDriverId) ?? filteredActive[0] ?? filteredOther[0] ?? null;
    }
    return filteredActive[0] ?? filteredOther[0] ?? null;
  }, [selectedDriverId, drivers, filteredActive, filteredOther]);

  const isOtherSectionOpen =
    otherOpen || teamFilter === 'NOT_AVAILABLE' || (queryText.trim().length > 0 && filteredOther.length > 0);

  const targetCreateDiv = hasMultipleDivisions ? newDiv : 1;

  const createNumberConflict = useMemo(
    () =>
      findDriverNumberConflict(drivers, Number(newNumber), {
        division: targetCreateDiv,
        hasMultipleDivisions,
      }),
    [drivers, newNumber, targetCreateDiv, hasMultipleDivisions]
  );

  const nextFreeCreateNumber = useMemo(
    () =>
      findNextFreeDriverNumber(drivers, {
        division: targetCreateDiv,
        hasMultipleDivisions,
      }),
    [drivers, targetCreateDiv, hasMultipleDivisions]
  );

  const handleOpenCreate = () => {
    const initialDiv = hasMultipleDivisions ? newDiv : 1;
    setNewNumber(
      String(
        findNextFreeDriverNumber(drivers, {
          division: initialDiv,
          hasMultipleDivisions,
        })
      )
    );
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createNumberConflict) return;
    const id = `d-${Date.now().toString(36)}`;
    const targetDiv = hasMultipleDivisions ? newDiv : 1;
    const assignedTeamId =
      newTeamId &&
      getTeamDivisionDrivers(drivers, newTeamId, targetDiv).length < MAX_DRIVERS_PER_TEAM_PER_DIVISION
        ? newTeamId
        : '';
    const nextDriver: Driver = {
      id,
      name: newName.trim() || `Fahrer #${newNumber}`,
      number: Number(newNumber) || nextFreeCreateNumber,
      countryCode: newCountry.toUpperCase().slice(0, 2) || 'DE',
      countryName: getCountryNameByCode(newCountry, 'Deutschland'),
      status: assignedTeamId ? 'Teamfahrer' : 'Free Agent',
      teamId: assignedTeamId,
      division: targetDiv,
      helmetUrl: HELMET_PRESETS[0].url,
      displayImageMode: 'helmet',
      isBlankProfile: newBlank,
      ownerUid: '',
      marketValue: 1200000,
      baseOvr: 74,
      pace: 75,
      consistency: 73,
      racecraft: 74,
      experience: 65,
      careerPhase: '🍼 Newcomer',
      dna: '⏳ Noch kein Rennen',
      strength: newBlank ? 'Noch nicht festgelegt' : 'Konstanz',
      balance: 100000,
      marketHistory: [{ roundLabel: 'R1', seasonId: activeSeason.id, value: 1200000, delta: 0 }],
    };
    const saved = await upsertDriver(nextDriver);
    if (!saved) return;
    openDriverProfile(nextDriver.id);
    setViewMode('dossier');
    setCreateOpen(false);
    setNewName('');
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-medium tracking-[0.14em] text-[#22D3EE] uppercase">
            Racehub · Fahrer
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-none mt-1">
            Fahrer
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Eine kompakte, vollständige Übersicht aller Fahrer in {activeSeason.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DivisionSelector />
          <div className="inline-flex items-center gap-1 p-1 bg-[#0D1318] border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('dossier')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'dossier' ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserSquare2 className="w-3.5 h-3.5" />
              <span>Fahrerakte</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid' ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Alle ({filteredActive.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Signature Filter & Action Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Fahrer suchen …"
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg bg-[#0D1318] border border-white/12 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#06B6D4]"
          />
        </div>

        <select
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          aria-label="Nach Team oder Status filtern"
          className="px-3 py-2 text-sm rounded-lg bg-[#0D1318] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4] cursor-pointer sm:w-56"
        >
          <option value="all">Team / Rolle: Alle</option>
          <option value="ROLE_STAMM">Stammfahrer</option>
          <option value="ROLE_EF">Ersatzfahrer (EF)</option>
          <option value="FREE_AGENT">Free Agent (ohne Team)</option>
          <option value="NOT_AVAILABLE">Nicht verfügbar</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        {isAdminMode && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#DC2626] text-white hover:bg-[#EF4444] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Fahrer hinzufügen</span>
          </button>
        )}
      </div>

      {/* Quick Driver Switcher Dropdown (Matches screenshot) */}
      {viewMode === 'dossier' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 max-w-md">
              <label htmlFor="quick-driver-select" className="block text-xs text-slate-400 mb-1.5">
                Fahrer wechseln ({filteredActive.length} aktuelle Fahrer)
              </label>
              <select
                id="quick-driver-select"
                value={activeDriver?.id ?? ''}
                onChange={(e) => openDriverProfile(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-medium rounded-lg bg-[#0D1318] border border-white/14 text-white focus:outline-none focus:border-[#06B6D4] cursor-pointer"
              >
                <optgroup label={`Aktuelle Fahrer (${filteredActive.length})`}>
                  {filteredActive.map((d) => {
                    const { team: tm, isNonDrivingPrincipal } = getDriverDisplayTeam(d, teams);
                    return (
                      <option key={d.id} value={d.id}>
                        #{d.number} · {d.name} ·{' '}
                        {tm ? (isNonDrivingPrincipal ? `${tm.shortName} (TC)` : tm.shortName) : 'FA'} ·{' '}
                        {isNonDrivingPrincipal ? 'Teamchef' : d.seasonRole ?? d.status}
                      </option>
                    );
                  })}
                </optgroup>
                {activeDriver && !isDriverActiveInSeason(activeDriver) && (
                  <optgroup label="Ausgewählter sonstiger Fahrer">
                    <option value={activeDriver.id}>
                      #{activeDriver.number} · {activeDriver.name} · {activeDriver.archived ? 'Archiviert' : 'Nicht verfügbar'}
                    </option>
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {activeDriver ? (
            <DriverProfileView
              driver={activeDriver}
              onBack={() => {
                closeDriverProfile();
                setViewMode('grid');
              }}
              embedded
            />
          ) : (
            <div className="rounded-xl bg-[#0D1318] border border-white/10 p-8 text-center text-sm text-slate-400">
              Keine passenden Fahrer gefunden.
            </div>
          )}

          {filteredOther.length > 0 && (
            <CollapsibleDriverSection
              title="Sonstige Fahrer"
              subtitle="Nicht verfügbar oder archiviert"
              count={filteredOther.length}
              open={isOtherSectionOpen}
              onToggle={() => setOtherOpen((v) => !v)}
              tone="muted"
            >
              <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] p-4 flex flex-wrap gap-2">
                {filteredOther.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => openDriverProfile(d.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      activeDriver?.id === d.id
                        ? 'bg-[#06B6D4]/15 border-[#06B6D4]/50 text-[#22D3EE]'
                        : 'bg-[#090D12] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <CountryFlag code={d.countryCode} alt={d.countryName} className="w-5 h-3.5" />
                    <span className="font-mono text-slate-500">#{d.number}</span>
                    <span className="font-medium">{d.name}</span>
                    <span className="text-[10px] text-slate-500">
                      ({d.archived ? 'Archiv' : 'Nicht verf.'})
                    </span>
                  </button>
                ))}
              </div>
            </CollapsibleDriverSection>
          )}
        </div>
      )}

      {/* Optional Full Roster Grid */}
      {viewMode === 'grid' && (() => {
        const renderDriverCard = (drv: Driver, muted = false) => {
          const { team, isNonDrivingPrincipal } = getDriverDisplayTeam(drv, teams);
          const stats = computeDriverStats(drv, races, penalties);
          const career = computeDriverCareerPhase(drv, seasons, races, drivers, teams, licenses, penalties);
          const dna = computeDriverDna(drv, seasons, races, drivers, teams, licenses, penalties, activeSeason.id);
          return (
            <button
              key={drv.id}
              type="button"
              onClick={() => {
                openDriverProfile(drv.id);
                setViewMode('dossier');
              }}
              className={`group rounded-xl bg-[#0D1318] border border-white/[0.09] hover:border-[#06B6D4]/50 p-5 text-left transition-all flex flex-col gap-4 cursor-pointer ${
                muted ? 'opacity-75 hover:opacity-100' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <HelmetImage
                    src={getDriverPortraitUrl(drv)}
                    alt={`Profil von ${drv.name}`}
                    teamColor={team?.color}
                    className="w-16 h-16"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-slate-400">
                      <span className="font-mono text-[#22D3EE]">#{drv.number}</span>
                      <span aria-hidden="true">·</span>
                      <CountryFlag code={drv.countryCode} alt={drv.countryName} className="w-7 h-5" />
                      {drv.isBlankProfile && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#EAB308]">Blanko</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white group-hover:text-[#22D3EE] transition-colors truncate flex items-center gap-1.5">
                      <span className="truncate">{drv.name}</span>
                      {drv.licensed === false ? (
                        <span title="Ohne Lizenz — nur Team-Punkte" className="text-[#EF4444] shrink-0">
                          <ShieldOff className="w-4 h-4" />
                        </span>
                      ) : (
                        <span title="Aktive Lizenz" className="text-[#22D3EE] shrink-0">
                          <ShieldCheck className="w-4 h-4" />
                        </span>
                      )}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 truncate">
                      <TeamColorBar color={team?.color ?? '#64748B'} className="w-1 h-3 rounded-full" />
                      <span className="truncate">
                        {team
                          ? isNonDrivingPrincipal
                            ? `${team.name} · Teamchef`
                            : team.name
                          : drv.status}
                        {drv.seasonRole && drv.seasonRole !== 'Nicht verfügbar' && !team
                          ? ` · ${drv.seasonRole}`
                          : ''}
                      </span>
                      {Boolean(activeSeason.licenseSettled) &&
                        drv.status !== 'Nicht verfügbar' &&
                        !drv.archived &&
                        !hasPaidLicenseForSeason(drv.id, activeSeason.id) && (
                          <span
                            title="Lizenz für diese Saison noch offen – vor dem 1. Rennen buchen"
                            className="text-[10px] font-semibold text-[#FBBF24] shrink-0"
                          >
                            · Lizenz offen
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-lg bg-[#090D12] border border-[#EF4444]/45 text-center shrink-0">
                  <div className="text-[9px] text-slate-400 leading-none">OVR</div>
                  <div className="font-display text-2xl font-bold leading-tight text-white tabular-nums">
                    {stats.computedOvr}
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-[#070B0F] border border-white/[0.06] px-3 py-1.5">
                <DriverCarVisual
                  team={team}
                  status={drv.status}
                  forceShowCar={isNonDrivingPrincipal}
                  variant="card"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300 truncate">
                <span className={`truncate ${career.phase.accentClass}`}>{career.phase.label}</span>
                <span aria-hidden="true" className="text-slate-600 shrink-0">·</span>
                <span className="text-[#22D3EE] truncate">{dna.dna.label}</span>
              </div>

              <div className="pt-3 border-t border-white/[0.06] grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <div className="text-slate-500">Punkte</div>
                  <div className="font-mono font-semibold text-white inline-flex items-center gap-1">
                    <span>{stats.totalPoints}</span>
                    {stats.wmDeduction && stats.wmDeduction > 0 ? (
                      <span
                        title={`${stats.rawPoints ?? stats.totalPoints} Pkt. − ${stats.wmDeduction} WM-Abzug`}
                        className="text-[10px] text-[#FCA5A5]"
                      >
                        (−{stats.wmDeduction})
                      </span>
                    ) : null}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Ø Rating</div>
                  <div className="font-mono font-semibold text-[#22D3EE]">{stats.avgRating.toFixed(1)}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Marktwert</div>
                  <div className="font-mono font-semibold text-[#EAB308]">{formatMarketValue(drv.marketValue)}</div>
                </div>
              </div>
            </button>
          );
        };

        return (
          <div className="space-y-5">
            {teamFilter !== 'NOT_AVAILABLE' && (
              <CollapsibleDriverSection
                title="Aktuelle Fahrer"
                subtitle={activeSeason.name}
                count={filteredActive.length}
                defaultOpen={true}
              >
                {filteredActive.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredActive.map((drv) => renderDriverCard(drv, false))}
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#0D1318] border border-white/10 p-8 text-center text-sm text-slate-400">
                    Keine passenden aktuellen Fahrer gefunden.
                  </div>
                )}
              </CollapsibleDriverSection>
            )}

            {filteredOther.length > 0 && (
              <CollapsibleDriverSection
                title="Sonstige Fahrer"
                subtitle="Nicht verfügbar oder archiviert"
                count={filteredOther.length}
                open={isOtherSectionOpen}
                onToggle={() => setOtherOpen((v) => !v)}
                tone="muted"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredOther.map((drv) => renderDriverCard(drv, true))}
                </div>
              </CollapsibleDriverSection>
            )}
          </div>
        );
      })()}

      {/* Create Driver / Blank Profile Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Neues Fahrerprofil anlegen"
        subtitle="Admin kann auch Blanko-Profile für nicht angemeldete Fahrer erstellen"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Fahrername</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="z. B. Max Mustermann"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Startnummer (#)</label>
              <input
                type="number"
                min={0}
                max={999}
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                className={`w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border text-white font-mono focus:outline-none ${
                  createNumberConflict
                    ? 'border-[#EF4444] focus:border-[#EF4444]'
                    : 'border-white/10 focus:border-[#06B6D4]'
                }`}
              />
              {createNumberConflict && (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#FCA5A5]">
                  <span>Vergeben an {createNumberConflict.name}</span>
                  <button
                    type="button"
                    onClick={() => setNewNumber(String(nextFreeCreateNumber))}
                    className="text-[#22D3EE] hover:underline font-medium cursor-pointer"
                  >
                    #{nextFreeCreateNumber} nehmen
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Nationalität</label>
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg bg-[#060A0E] border border-white/10 flex items-center justify-center shrink-0">
                  <CountryFlag
                    code={newCountry}
                    alt={getCountryNameByCode(newCountry)}
                    className="w-5 h-3.5"
                  />
                </div>
                <select
                  value={newCountry.toUpperCase()}
                  onChange={(e) => setNewCountry(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
                >
                  {NATIONALITY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.name} ({opt.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Team (max. {MAX_DRIVERS_PER_TEAM_PER_DIVISION} pro Div.)
              </label>
              <select
                value={newTeamId}
                onChange={(e) => setNewTeamId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
              >
                <option value="">Free Agent</option>
                {teams.map((t) => {
                  const targetDiv = hasMultipleDivisions ? newDiv : 1;
                  const taken = getTeamDivisionDrivers(drivers, t.id, targetDiv).length;
                  const full = taken >= MAX_DRIVERS_PER_TEAM_PER_DIVISION;
                  return (
                    <option key={t.id} value={t.id} disabled={full}>
                      {t.name} ({taken}/{MAX_DRIVERS_PER_TEAM_PER_DIVISION}){full ? ' · Voll' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            {hasMultipleDivisions && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Division</label>
                <select
                  value={newDiv}
                  onChange={(e) => setNewDiv(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/10 text-white"
                >
                  {Array.from({ length: activeSeason.divisionCount }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {activeSeason.divisionNames[i] || `Division ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newBlank}
              onChange={(e) => setNewBlank(e.target.checked)}
              className="accent-[#EAB308]"
            />
            <span>Als Blanko-Profil markieren</span>
          </label>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={Boolean(createNumberConflict)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#DC2626] text-white hover:bg-[#EF4444] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Anlegen
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
