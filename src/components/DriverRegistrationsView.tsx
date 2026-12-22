import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Edit3,
  ExternalLink,
  Plus,
  Save,
  UserMinus,
  X,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  formatDateDE,
  isPastRegistrationDeadline,
  resolvePublicUrl,
} from '../lib/calculations';
import { DEFAULT_RACE_ORG } from '../lib/seedData';
import { Driver, Race, RaceOrganizationInfo, RaceRegistration, Team } from '../lib/types';
import { CountryFlag, DivisionSelector } from './SharedUI';

const WEEKDAYS_DE_UPPER = [
  'SONNTAG',
  'MONTAG',
  'DIENSTAG',
  'MITTWOCH',
  'DONNERSTAG',
  'FREITAG',
  'SAMSTAG',
];

const RACE_DAY_DEADLINE_TIMES = ['12:00', '15:00', '18:00', '19:00'] as const;

function formatDeadlineGraphicLabel(deadlineIso?: string): string {
  if (!deadlineIso) return 'NOCH NICHT FESTGELEGT';
  const m = deadlineIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return deadlineIso.toUpperCase();
  const [, yStr, moStr, dStr, hh, mm] = m;
  const dt = new Date(Number(yStr), Number(moStr) - 1, Number(dStr), Number(hh), Number(mm));
  if (Number.isNaN(dt.getTime())) return deadlineIso.toUpperCase();
  const weekday = WEEKDAYS_DE_UPPER[dt.getDay()] ?? '';
  return `${weekday} ${hh}:${mm} UHR`;
}

function getSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function extractRaceCountryTitle(race: Race): string {
  const cleaned = race.name
    .replace(/^Großer Preis (von|der|des)\s+/i, '')
    .replace(/^GP\s+/i, '')
    .trim();
  return (cleaned || race.track || race.name).toUpperCase();
}

interface SlotEntry {
  driver: Driver;
  registration?: RaceRegistration;
  isLoan: boolean;
  isLate: boolean;
  fromResultFallback: boolean;
}

export const DriverRegistrationsView: React.FC = () => {
  const {
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    races,
    raceRegistrations,
    teams,
    drivers,
    settings,
    canManageTeam,
    canManageRacesAndPenalties,
    isAdminMode,
    getEligibleDriversForTeam,
    setRaceRegistration,
    updateRaceOrganization,
    updateRaceDeadline,
    openDriverProfile,
    setRoute,
  } = useLeague();

  const effectiveDivision = hasMultipleDivisions
    ? selectedDivision === 'all'
      ? 1
      : selectedDivision
    : 1;

  const divisionLabel = hasMultipleDivisions
    ? (activeSeason.divisionNames[effectiveDivision - 1] ?? `Division ${effectiveDivision}`).toUpperCase()
    : 'GESAMTWERTUNG';

  const divisionRaces = useMemo(() => {
    return races
      .filter(
        (r) =>
          r.seasonId === activeSeason.id &&
          (!hasMultipleDivisions || r.division === effectiveDivision)
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round);
  }, [races, activeSeason.id, hasMultipleDivisions, effectiveDivision]);

  const defaultRaceId = useMemo(() => {
    const nextUpcoming = divisionRaces.find((r) => r.status === 'upcoming');
    if (nextUpcoming) return nextUpcoming.id;
    return divisionRaces[divisionRaces.length - 1]?.id ?? '';
  }, [divisionRaces]);

  const [selectedRaceId, setSelectedRaceId] = useState<string>(defaultRaceId);
  const [addingForTeamId, setAddingForTeamId] = useState<string | null>(null);
  const [selectedDriverIdToAdd, setSelectedDriverIdToAdd] = useState<string>('');
  const [editingOrg, setEditingOrg] = useState(false);
  const [orgDraft, setOrgDraft] = useState<RaceOrganizationInfo>(
    settings.defaultRaceOrg ?? DEFAULT_RACE_ORG
  );
  const [deadlineDraft, setDeadlineDraft] = useState<string>('');
  const [saveAsDefault, setSaveAsDefault] = useState<boolean>(false);

  useEffect(() => {
    if (!divisionRaces.some((r) => r.id === selectedRaceId)) {
      setSelectedRaceId(defaultRaceId);
    }
    setAddingForTeamId(null);
    setSelectedDriverIdToAdd('');
  }, [divisionRaces, selectedRaceId, defaultRaceId]);

  const selectedRace = useMemo(
    () => divisionRaces.find((r) => r.id === selectedRaceId) ?? divisionRaces[0] ?? null,
    [divisionRaces, selectedRaceId]
  );

  const activeOrg: RaceOrganizationInfo = useMemo(() => {
    const merged: RaceOrganizationInfo = {
      ...DEFAULT_RACE_ORG,
      ...(settings.defaultRaceOrg ?? {}),
      ...(selectedRace?.raceOrg ?? {}),
    };
    if (merged.lobbyHost === 'Salamander_no_Luca') {
      merged.lobbyHost = DEFAULT_RACE_ORG.lobbyHost;
    }
    if (merged.altHost === 'SchattnKraehe | Toby') {
      merged.altHost = DEFAULT_RACE_ORG.altHost;
    }
    return merged;
  }, [settings.defaultRaceOrg, selectedRace?.raceOrg]);

  const openOrgEditor = () => {
    setOrgDraft({ ...activeOrg });
    setDeadlineDraft(selectedRace?.registrationDeadline ?? '');
    setSaveAsDefault(isAdminMode);
    setEditingOrg(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRace) return;
    await updateRaceOrganization(selectedRace.id, orgDraft, isAdminMode && saveAsDefault);
    if ((selectedRace.registrationDeadline ?? '') !== deadlineDraft.trim()) {
      await updateRaceDeadline(selectedRace.id, deadlineDraft.trim());
    }
    setEditingOrg(false);
  };

  const activeRaceRegs = useMemo(() => {
    if (!selectedRace) return [];
    return raceRegistrations.filter(
      (reg) => reg.raceId === selectedRace.id && reg.status === 'Angemeldet'
    );
  }, [raceRegistrations, selectedRace]);

  const registeredDriverIdsForRace = useMemo(
    () => new Set(activeRaceRegs.map((r) => r.driverId)),
    [activeRaceRegs]
  );

  const useCompletedFallback = Boolean(
    selectedRace &&
      selectedRace.status === 'completed' &&
      activeRaceRegs.length === 0 &&
      selectedRace.results.length > 0
  );

  const slotsByTeamId = useMemo(() => {
    const map = new Map<string, SlotEntry[]>();
    if (!selectedRace) return map;

    teams.forEach((team) => {
      if (useCompletedFallback) {
        const resEntries = selectedRace.results
          .filter((res) => res.teamId === team.id)
          .map((res): SlotEntry | null => {
            const drv = drivers.find((d) => d.id === res.driverId);
            if (!drv) return null;
            return {
              driver: drv,
              isLoan: drv.teamId !== team.id,
              isLate: false,
              fromResultFallback: true,
            };
          })
          .filter((x): x is SlotEntry => x !== null);
        map.set(team.id, resEntries);
        return;
      }

      const teamRegs = activeRaceRegs
        .filter((reg) => reg.teamId === team.id)
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

      const entries = teamRegs
        .map((reg): SlotEntry | null => {
          const drv = drivers.find((d) => d.id === reg.driverId);
          if (!drv) return null;
          const isLate = Boolean(
            reg.isLate ||
              isPastRegistrationDeadline(selectedRace.registrationDeadline, reg.updatedAt)
          );
          return {
            driver: drv,
            registration: reg,
            isLoan: reg.isLoan,
            isLate,
            fromResultFallback: false,
          };
        })
        .filter((x): x is SlotEntry => x !== null);

      map.set(team.id, entries);
    });

    return map;
  }, [selectedRace, teams, drivers, activeRaceRegs, useCompletedFallback]);

  const totalRegisteredCount = useMemo(() => {
    let total = 0;
    slotsByTeamId.forEach((arr) => {
      total += arr.length;
    });
    return total;
  }, [slotsByTeamId]);

  const totalMaxSeats = teams.length * 2;
  const deadlinePassed = selectedRace
    ? isPastRegistrationDeadline(selectedRace.registrationDeadline)
    : false;

  const handleQuickRegister = async (team: Team) => {
    if (!selectedRace || !selectedDriverIdToAdd) return;
    const eligible = getEligibleDriversForTeam(team.id, activeSeason.id);
    const chosen = eligible.find((item) => item.driver.id === selectedDriverIdToAdd);
    if (!chosen) return;
    await setRaceRegistration({
      race: selectedRace,
      teamId: team.id,
      driverId: chosen.driver.id,
      isLoan: chosen.isLoan,
      status: 'Angemeldet',
    });
    setAddingForTeamId(null);
    setSelectedDriverIdToAdd('');
  };

  const handleQuickUnregister = async (team: Team, entry: SlotEntry) => {
    if (!selectedRace) return;
    await setRaceRegistration({
      race: selectedRace,
      teamId: team.id,
      driverId: entry.driver.id,
      isLoan: entry.isLoan,
      status: 'Abgemeldet',
    });
  };

  if (!selectedRace) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Fahrer Anmeldungen
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Rennübersicht · angemeldete Fahrer nach Team ({activeSeason.name})
            </p>
          </div>
          {hasMultipleDivisions && (
            <DivisionSelector allowAll={false} value={effectiveDivision} />
          )}
        </div>

        <div className="rounded-xl border border-[#143944] bg-[#081318] p-10 text-center space-y-4">
          <p className="text-sm text-slate-300">
            Für <span className="font-semibold text-white">{activeSeason.name}</span> sind noch
            keine Rennen im Rennkalender eingetragen.
          </p>
          <button
            type="button"
            onClick={() => setRoute('calendar')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
          >
            <Calendar className="w-4 h-4" />
            <span>Zum Rennkalender</span>
          </button>
        </div>
      </div>
    );
  }

  const streamHref = getSafeExternalUrl(activeOrg.streamUrl);
  const leagueShort = (settings.leagueName || 'DoG').trim().split(/\s+/)[0] || 'DoG';

  return (
    <div className="space-y-5">
      {/* Interactive Control Toolbar (outside the clean visual board) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {hasMultipleDivisions && (
            <DivisionSelector allowAll={false} value={effectiveDivision} />
          )}

          <select
            aria-label="Rennen auswählen"
            value={selectedRace.id}
            onChange={(e) => {
              setSelectedRaceId(e.target.value);
              setAddingForTeamId(null);
            }}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#0B161C] border border-[#143944] text-white focus:outline-none focus:border-[#22D3EE] cursor-pointer max-w-full sm:max-w-[340px]"
          >
            {divisionRaces.map((r) => (
              <option key={r.id} value={r.id}>
                Runde {r.round} · {r.name} ({formatDateDE(r.date)})
                {r.status === 'completed' ? ' · Gefahren' : ''}
              </option>
            ))}
          </select>

          <div className="text-xs font-mono tabular-nums text-slate-300 flex items-center gap-2">
            <span className="text-[#4ADE80] font-semibold">
              {totalRegisteredCount} / {totalMaxSeats}
            </span>
            <span className="text-slate-400">
              {useCompletedFallback ? 'Starter im Rennen' : 'Fahrer angemeldet'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('teams')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 bg-[#0B161C] text-slate-200 hover:text-white hover:border-[#22D3EE]/45 transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Zu den Teams</span>
          </button>

          {canManageRacesAndPenalties && (
            <button
              type="button"
              onClick={() => (editingOrg ? setEditingOrg(false) : openOrgEditor())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 text-[#22D3EE] hover:bg-[#06B6D4]/22 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editingOrg ? 'Bearbeitung schließen' : 'Rennorganisation bearbeiten'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Inline Editor for Rennorganisation & Anmeldeschluss (Admin / Ligaleiter) */}
      {editingOrg && canManageRacesAndPenalties && (
        <form
          onSubmit={handleSaveOrg}
          className="rounded-xl border border-[#06B6D4]/40 bg-[#081318] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Rennorganisation &amp; Anmeldeschluss bearbeiten
              </h2>
              <p className="text-xs text-slate-400">
                Runde {selectedRace.round} · {selectedRace.name} ({formatDateDE(selectedRace.date)})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingOrg(false)}
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Lobby-Host</span>
              <input
                type="text"
                maxLength={80}
                value={orgDraft.lobbyHost}
                onChange={(e) => setOrgDraft((p) => ({ ...p, lobbyHost: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Lobby-Ersatz</span>
              <input
                type="text"
                maxLength={80}
                value={orgDraft.altHost}
                onChange={(e) => setOrgDraft((p) => ({ ...p, altHost: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Streamer</span>
              <input
                type="text"
                maxLength={80}
                value={orgDraft.streamerName}
                onChange={(e) => setOrgDraft((p) => ({ ...p, streamerName: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Stream-Link (z. B. Twitch)</span>
              <input
                type="text"
                maxLength={140}
                value={orgDraft.streamUrl}
                onChange={(e) => setOrgDraft((p) => ({ ...p, streamUrl: e.target.value }))}
                placeholder="twitch.tv/..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Streamer EA-ID</span>
              <input
                type="text"
                maxLength={64}
                value={orgDraft.streamerEa}
                onChange={(e) => setOrgDraft((p) => ({ ...p, streamerEa: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-300">Streamer PSN-ID</span>
              <input
                type="text"
                maxLength={64}
                value={orgDraft.streamerPsn}
                onChange={(e) => setOrgDraft((p) => ({ ...p, streamerPsn: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">Zusatzhinweis Streamer</span>
              <input
                type="text"
                maxLength={160}
                value={orgDraft.streamerNote}
                onChange={(e) => setOrgDraft((p) => ({ ...p, streamerNote: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
              />
            </label>

            <div className="space-y-1.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-300">An-/Abmeldeschluss</span>
                <input
                  type="datetime-local"
                  value={deadlineDraft}
                  onChange={(e) => setDeadlineDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#050C10] border border-white/12 text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {RACE_DAY_DEADLINE_TIMES.map((timeStr) => (
                  <button
                    key={timeStr}
                    type="button"
                    onClick={() => setDeadlineDraft(`${selectedRace.date}T${timeStr}`)}
                    className="px-2 py-1 text-[11px] font-mono rounded bg-[#050C10] border border-white/12 text-slate-300 hover:border-[#22D3EE] hover:text-white transition-colors cursor-pointer"
                  >
                    Renntag {timeStr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
            {isAdminMode ? (
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsDefault}
                  onChange={(e) => setSaveAsDefault(e.target.checked)}
                  className="rounded border-white/25 bg-[#050C10] text-[#06B6D4] focus:ring-[#06B6D4]"
                />
                <span>Hosts &amp; Streamer auch als Standard für alle Rennen übernehmen</span>
              </label>
            ) : (
              <span className="text-xs text-slate-400">Gilt für dieses Rennen</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingOrg(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-300 hover:text-white cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Speichern</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Broadcast-Style Team Registration Board */}
      <section className="rounded-2xl border border-[#123A46] bg-gradient-to-b from-[#071319] via-[#061015] to-[#050D11] p-5 sm:p-8 space-y-6">
        {/* 1. Board Header */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <div className="w-36 sm:w-44 shrink-0 rounded-xl border border-[#22D3EE]/55 bg-[#06161C] px-4 py-3 flex items-center justify-center gap-3">
            {settings.logoUrl ? (
              <img
                src={resolvePublicUrl(settings.logoUrl)}
                alt={settings.leagueName || 'Liga-Logo'}
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-contain shrink-0"
              />
            ) : null}
            <div className="min-w-0">
              <div className="font-display text-3xl font-bold tracking-wider text-white leading-none truncate">
                {leagueShort}
              </div>
              <div className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#22D3EE] mt-0.5">
                LEAGUE
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-white leading-none [text-wrap:balance]">
              AKTUELLE TEAM-ANMELDUNGEN
            </h1>
            <div className="flex flex-wrap items-center gap-2 font-display text-lg sm:text-xl font-bold tracking-wider text-[#22D3EE]">
              <span>{divisionLabel}</span>
              <span aria-hidden="true" className="text-[#22D3EE]/60">
                |
              </span>
              <span>SAISON {activeSeason.code}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400">
              Rennübersicht · angemeldete Fahrer nach Team
            </p>
          </div>
        </div>

        {/* 2. Race Date / Country / Time / Status Bar */}
        <div className="rounded-xl border border-[#174857] bg-[#08171E] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 sm:gap-x-10 gap-y-2">
            <span className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {formatDateDE(selectedRace.date)}
            </span>

            <div className="inline-flex items-center gap-3">
              <span className="font-display text-lg sm:text-xl font-bold tracking-wider text-white">
                {extractRaceCountryTitle(selectedRace)}
              </span>
              <CountryFlag
                code={selectedRace.countryCode}
                alt={selectedRace.name}
                className="w-7 h-5 rounded-xs"
              />
            </div>

            <span className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {(selectedRace.time || '20:00').trim()} UHR
            </span>
          </div>

          <span
            className={`font-display text-sm sm:text-base font-bold tracking-widest ${
              selectedRace.status === 'completed'
                ? 'text-slate-300'
                : deadlinePassed
                  ? 'text-[#F59E0B]'
                  : 'text-[#EAB308]'
            }`}
          >
            {selectedRace.status === 'completed'
              ? 'ABGESCHLOSSEN'
              : deadlinePassed
                ? 'ANMELDESCHLUSS ERREICHT'
                : 'ANMELDUNG'}
          </span>
        </div>

        {/* 3. 2-Column Team Cards Grid (01 .. 11) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((team, idx) => {
            const teamNum = String(idx + 1).padStart(2, '0');
            const teamSlots = slotsByTeamId.get(team.id) ?? [];
            const slotCount = Math.max(2, teamSlots.length);
            const canEditThisTeam =
              selectedRace.status === 'upcoming' && canManageTeam(team.id);

            const eligibleToAdd = canEditThisTeam
              ? getEligibleDriversForTeam(team.id, activeSeason.id).filter(
                  (item) => !registeredDriverIdsForRace.has(item.driver.id)
                )
              : [];

            return (
              <div
                key={team.id}
                className="rounded-xl overflow-hidden border border-[#143C48] bg-[#07141A] flex flex-col"
              >
                {/* Team Color Top Accent Strip */}
                <div
                  className="h-1 w-full shrink-0"
                  style={{ backgroundColor: team.color || '#22D3EE' }}
                />

                <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                  {/* Team Number + Name */}
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="font-mono text-base font-bold text-[#EAB308] tabular-nums shrink-0">
                      {teamNum}
                    </span>
                    <h2 className="font-display text-lg sm:text-xl font-bold tracking-wide text-white truncate">
                      {team.name.toUpperCase()}
                    </h2>
                  </div>

                  {/* Teamchef Row */}
                  <div className="flex items-baseline gap-3 text-sm">
                    <span className="w-24 shrink-0 font-mono text-[11px] font-semibold tracking-wider text-[#22D3EE]">
                      TEAMCHEF
                    </span>
                    <span
                      className={`truncate ${
                        team.principal ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      {team.principal || 'ohne Teamchef'}
                    </span>
                  </div>

                  {/* Driver Slots */}
                  <div className="border-t border-white/[0.06] pt-2.5 space-y-2.5">
                    {Array.from({ length: slotCount }, (_, slotIdx) => {
                      const entry = teamSlots[slotIdx];
                      const slotLabel = `FAHRER ${slotIdx + 1}`;
                      const isFirstEmptySlot = !entry && slotIdx === teamSlots.length;

                      return (
                        <div
                          key={`${team.id}-slot-${slotIdx}`}
                          className="flex items-center justify-between gap-3 min-h-[28px]"
                        >
                          <div className="flex items-baseline gap-3 min-w-0 flex-1">
                            <span className="w-24 shrink-0 font-mono text-[11px] font-semibold tracking-wider text-[#22D3EE]">
                              {slotLabel}
                            </span>

                            {entry ? (
                              <div className="flex items-baseline gap-2 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openDriverProfile(entry.driver.id)}
                                  className="text-sm font-semibold text-white hover:text-[#22D3EE] transition-colors truncate text-left cursor-pointer"
                                >
                                  {entry.driver.name}
                                </button>
                                {entry.isLoan && (
                                  <span className="text-[11px] font-mono text-[#EAB308] shrink-0">
                                    · Leihfahrer
                                  </span>
                                )}
                                {entry.isLate && (
                                  <span className="text-[11px] font-mono text-[#F59E0B] shrink-0">
                                    · Spät
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-sm text-slate-500">
                                Noch nicht besetzt
                              </span>
                            )}
                          </div>

                          {/* Right Status / Action */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {entry ? (
                              <>
                                <span
                                  title={
                                    entry.fromResultFallback
                                      ? 'Im Rennen gestartet'
                                      : 'Angemeldet'
                                  }
                                  className="w-6 h-6 rounded-md border border-[#22C55E]/75 bg-[#22C55E]/12 text-[#4ADE80] inline-flex items-center justify-center"
                                >
                                  <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                                </span>
                                {canEditThisTeam && !entry.fromResultFallback && (
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickUnregister(team, entry)}
                                    title={`${entry.driver.name} abmelden`}
                                    aria-label={`${entry.driver.name} abmelden`}
                                    className="w-6 h-6 rounded-md border border-white/10 text-slate-400 hover:border-[#EF4444]/60 hover:text-[#F87171] hover:bg-[#EF4444]/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <UserMinus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : isFirstEmptySlot && canEditThisTeam && eligibleToAdd.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (addingForTeamId === team.id) {
                                    setAddingForTeamId(null);
                                    setSelectedDriverIdToAdd('');
                                  } else {
                                    setAddingForTeamId(team.id);
                                    setSelectedDriverIdToAdd(eligibleToAdd[0]?.driver.id ?? '');
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[#22D3EE] hover:bg-[#06B6D4]/20 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Anmelden</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}

                    {/* Inline Quick Registration Selector for Authorized Teamchef / Admin */}
                    {addingForTeamId === team.id && canEditThisTeam && (
                      <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Fahrer für ${team.name} auswählen`}
                          value={selectedDriverIdToAdd}
                          onChange={(e) => setSelectedDriverIdToAdd(e.target.value)}
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg bg-[#050C10] border border-[#174857] text-white focus:outline-none focus:border-[#22D3EE]"
                        >
                          {eligibleToAdd.map((item) => (
                            <option key={item.driver.id} value={item.driver.id}>
                              {item.driver.name}
                              {item.isLoan ? ` (Leihfahrer · ${item.fromTeamName ?? 'Leihe'})` : ''}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleQuickRegister(team)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#22C55E] text-[#052010] hover:bg-[#4ADE80] transition-colors cursor-pointer"
                        >
                          Bestätigen
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingForTeamId(null);
                            setSelectedDriverIdToAdd('');
                          }}
                          className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                          aria-label="Abbrechen"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 4. Bottom RENNORGANISATION Card */}
        <div className="rounded-xl border border-[#143C48] bg-[#07141A] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-wider text-[#22D3EE]">
                RENNORGANISATION
              </h2>
              <div className="text-sm text-slate-300 space-y-0.5">
                <div>
                  Lobby-Host:{' '}
                  <span className="text-white font-medium">
                    {activeOrg.lobbyHost || 'Noch nicht festgelegt'}
                  </span>
                </div>
                <div>
                  Lobby-Ersatz:{' '}
                  <span className="text-white font-medium">
                    {activeOrg.altHost || 'Noch nicht festgelegt'}
                  </span>
                </div>
              </div>
            </div>
            {canManageRacesAndPenalties && (
              <button
                type="button"
                onClick={openOrgEditor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 text-[#22D3EE] hover:bg-[#06B6D4]/22 transition-colors cursor-pointer shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Host &amp; Streamer bearbeiten</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-white/[0.06]">
            {/* Streamer Left */}
            <div className="space-y-1">
              <div className="font-mono text-xs font-semibold tracking-wider text-[#22D3EE]">
                STREAMER
              </div>
              <div className="font-display text-xl font-bold tracking-wide text-white">
                {activeOrg.streamerName || 'Noch nicht festgelegt'}
              </div>
              {activeOrg.streamUrl && (
                <div className="text-xs sm:text-sm text-slate-300">
                  {streamHref ? (
                    <a
                      href={streamHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-slate-300 hover:text-[#22D3EE] transition-colors"
                    >
                      <span>Twitch: {activeOrg.streamUrl.replace(/^https?:\/\//i, '')}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <span>{activeOrg.streamUrl}</span>
                  )}
                </div>
              )}
            </div>

            {/* Streamer IDs Right */}
            <div className="sm:text-right space-y-0.5 font-mono text-xs sm:text-sm text-slate-300 tabular-nums">
              {activeOrg.streamerEa && (
                <div>
                  EA: <span className="text-white">{activeOrg.streamerEa}</span>
                </div>
              )}
              {activeOrg.streamerPsn && (
                <div>
                  PSN: <span className="text-white">{activeOrg.streamerPsn}</span>
                </div>
              )}
              {activeOrg.streamerNote && (
                <div className="font-sans text-xs text-slate-400 pt-1">
                  {activeOrg.streamerNote}
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Right Deadline Highlight */}
          <div className="pt-2 flex justify-end">
            <div className="font-display text-sm sm:text-base font-bold tracking-wider text-[#EAB308]">
              ANMELDESCHLUSS: {formatDeadlineGraphicLabel(selectedRace.registrationDeadline)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
