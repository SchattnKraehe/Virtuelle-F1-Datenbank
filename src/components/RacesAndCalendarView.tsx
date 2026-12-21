import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarRange,
  Check,
  Clock,
  Flag,
  Plus,
  ScanLine,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  countryCodeToFlag,
  formatDateDE,
  formatDateTimeDE,
  isDriverActiveInSeason,
  isPastRegistrationDeadline,
} from '../lib/calculations';
import { getWeatherMeta, normalizeRaceWeather, WEATHER_OPTIONS } from '../lib/driverProfileMeta';
import {
  BONUS_F1_CIRCUITS,
  computeLapsAndDistance,
  CURRENT_F1_CIRCUITS,
  F1_CIRCUITS,
  getF1CircuitById,
  RaceDistancePct,
} from '../lib/f1Circuits';
import { RaceWeather } from '../lib/types';
import { RaceImageScannerModal } from './RaceImageScannerModal';
import {
  CountryFlag,
  DivisionSelector,
  EmptyState,
  ModalShell,
  SectionHeader,
  TeamColorBar,
} from './SharedUI';

type AutoDeadlinePreset =
  | 'none'
  | 'same_day_12'
  | 'same_day_15'
  | 'same_day_18'
  | 'same_day_19'
  | 'prev_day_20';

const RACE_DAY_DEADLINE_TIMES = ['12:00', '15:00', '18:00', '19:00'] as const;

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildAutoDeadline(raceDate: string, preset: AutoDeadlinePreset): string | undefined {
  if (preset === 'none' || !raceDate) return undefined;
  if (preset === 'same_day_12') return `${raceDate}T12:00`;
  if (preset === 'same_day_15') return `${raceDate}T15:00`;
  if (preset === 'same_day_18') return `${raceDate}T18:00`;
  if (preset === 'same_day_19') return `${raceDate}T19:00`;
  if (preset === 'prev_day_20') return `${addDaysIso(raceDate, -1)}T20:00`;
  return undefined;
}

function getNextWednesdayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = (3 - day + 7) % 7 || 7;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const RacesView: React.FC<{ calendarOnly?: boolean }> = ({ calendarOnly = false }) => {
  const {
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    races,
    drivers,
    teams,
    settings,
    isAdminMode,
    canManageRacesAndPenalties,
    openDriverProfile,
    saveRace,
    createCalendarRaces,
    updateRaceWeather,
    updateRaceDeadline,
    deleteRace,
  } = useLeague();

  // Single race modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('belgium');
  const [raceName, setRaceName] = useState('Großer Preis von Belgien');
  const [track, setTrack] = useState('Circuit de Spa-Francorchamps');
  const [countryCode, setCountryCode] = useState('BE');
  const [round, setRound] = useState(6);
  const [date, setDate] = useState('2026-12-20');
  const [registrationDeadline, setRegistrationDeadline] = useState('');
  const [laps, setLaps] = useState(22);
  const [distanceKm, setDistanceKm] = useState(154.1);
  const [division, setDivision] = useState(1);
  const [status, setStatus] = useState<'upcoming' | 'completed'>(calendarOnly ? 'upcoming' : 'completed');
  const [weather, setWeather] = useState<RaceWeather>('Trocken Rennen');
  const [orderIds, setOrderIds] = useState<string[]>([]);

  // Season calendar builder modal state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderRaceCount, setBuilderRaceCount] = useState<number>(12);
  const [builderCircuitIds, setBuilderCircuitIds] = useState<string[]>(() =>
    CURRENT_F1_CIRCUITS.slice(0, 12).map((c) => c.id)
  );
  const [builderCatalogFilter, setBuilderCatalogFilter] = useState<'current' | 'bonus' | 'all'>('current');
  const [builderDistancePct, setBuilderDistancePct] = useState<RaceDistancePct>(50);
  const [builderStartDate, setBuilderStartDate] = useState<string>(() => getNextWednesdayIso());
  const [builderIntervalDays, setBuilderIntervalDays] = useState<number>(7);
  const [builderTime, setBuilderTime] = useState<string>('20:00');
  const [builderDeadlinePreset, setBuilderDeadlinePreset] = useState<AutoDeadlinePreset>('same_day_18');
  const [builderDivisionScope, setBuilderDivisionScope] = useState<'all' | number>('all');
  const [builderReplaceUpcoming, setBuilderReplaceUpcoming] = useState<boolean>(false);
  const [builderSaving, setBuilderSaving] = useState<boolean>(false);

  const filteredRaces = useMemo(() => {
    return races
      .filter((r) => {
        if (r.seasonId !== activeSeason.id) return false;
        if (hasMultipleDivisions && selectedDivision !== 'all' && r.division !== selectedDivision) {
          return false;
        }
        if (calendarOnly) return true;
        return r.status === 'completed';
      })
      .sort((a, b) => (calendarOnly ? a.round - b.round : b.round - a.round) || a.division - b.division);
  }, [races, activeSeason.id, hasMultipleDivisions, selectedDivision, calendarOnly]);

  const existingUpcomingCount = useMemo(
    () => races.filter((r) => r.seasonId === activeSeason.id && r.status === 'upcoming').length,
    [races, activeSeason.id]
  );

  const divDrivers = useMemo(
    () =>
      drivers.filter(
        (d) =>
          !d.isBlankProfile &&
          isDriverActiveInSeason(d) &&
          (!hasMultipleDivisions || d.division === division)
      ),
    [drivers, hasMultipleDivisions, division]
  );

  const applyCircuitPresetToSingleForm = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = getF1CircuitById(presetId);
    if (!preset) return;
    const { laps: calcLaps, distanceKm: calcDist } = computeLapsAndDistance(preset, 50);
    setRaceName(preset.gpName);
    setTrack(preset.track);
    setCountryCode(preset.countryCode);
    setLaps(calcLaps);
    setDistanceKm(calcDist);
  };

  const openModal = () => {
    const baseDiv = hasMultipleDivisions && selectedDivision !== 'all' ? selectedDivision : 1;
    setDivision(baseDiv);
    setStatus(calendarOnly ? 'upcoming' : 'completed');
    setRegistrationDeadline('');
    const nextRound =
      races
        .filter((r) => r.seasonId === activeSeason.id && r.division === baseDiv)
        .reduce((max, r) => Math.max(max, r.round), 0) + 1;
    setRound(nextRound);
    setDate(getNextWednesdayIso());
    const matching = drivers.filter(
      (d) => !d.isBlankProfile && isDriverActiveInSeason(d) && (!hasMultipleDivisions || d.division === baseDiv)
    );
    setOrderIds(matching.slice(0, 6).map((d) => d.id));
    setCreateOpen(true);
  };

  const openCalendarBuilder = () => {
    setBuilderStartDate(getNextWednesdayIso());
    setBuilderDivisionScope(
      hasMultipleDivisions && selectedDivision !== 'all' ? selectedDivision : 'all'
    );
    setBuilderReplaceUpcoming(existingUpcomingCount > 0);
    setBuilderOpen(true);
  };

  const handleBuilderCountChange = (rawCount: number) => {
    const count = Math.max(1, Math.min(F1_CIRCUITS.length, Math.round(rawCount) || 1));
    setBuilderRaceCount(count);
    setBuilderCircuitIds((prev) => {
      if (prev.length === count) return prev;
      if (prev.length > count) return prev.slice(0, count);
      const existing = new Set(prev);
      const pool = [...CURRENT_F1_CIRCUITS, ...BONUS_F1_CIRCUITS]
        .map((c) => c.id)
        .filter((id) => !existing.has(id));
      return [...prev, ...pool.slice(0, count - prev.length)];
    });
  };

  const toggleBuilderCircuit = (circuitId: string) => {
    setBuilderCircuitIds((prev) => {
      if (prev.includes(circuitId)) {
        const next = prev.filter((id) => id !== circuitId);
        return next;
      }
      const next = [...prev, circuitId];
      if (next.length > builderRaceCount) {
        setBuilderRaceCount(next.length);
      }
      return next;
    });
  };

  const moveBuilderCircuit = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    setBuilderCircuitIds((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const replaceBuilderSlot = (idx: number, newCircuitId: string) => {
    setBuilderCircuitIds((prev) => prev.map((id, i) => (i === idx ? newCircuitId : id)));
  };

  const removeBuilderSlot = (idx: number) => {
    setBuilderCircuitIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const fillStandardF1Order = () => {
    const all = [...CURRENT_F1_CIRCUITS, ...BONUS_F1_CIRCUITS];
    setBuilderCircuitIds(all.slice(0, builderRaceCount).map((c) => c.id));
  };

  const shuffleBuilderCircuits = () => {
    const sourcePool =
      builderCatalogFilter === 'bonus'
        ? F1_CIRCUITS
        : builderCatalogFilter === 'all'
          ? F1_CIRCUITS
          : CURRENT_F1_CIRCUITS;
    const copy = [...sourcePool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const targetLen = Math.min(builderRaceCount, copy.length);
    setBuilderCircuitIds(copy.slice(0, targetLen).map((c) => c.id));
  };

  const handleSaveCalendarBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (builderCircuitIds.length === 0 || builderSaving) return;
    setBuilderSaving(true);
    try {
      const targetDivisions =
        hasMultipleDivisions && builderDivisionScope === 'all'
          ? Array.from({ length: activeSeason.divisionCount }, (_, i) => i + 1)
          : [typeof builderDivisionScope === 'number' ? builderDivisionScope : 1];

      const items = builderCircuitIds
        .map((id, idx) => {
          const preset = getF1CircuitById(id);
          if (!preset) return null;
          const { laps: calcLaps, distanceKm: calcDist } = computeLapsAndDistance(
            preset,
            builderDistancePct
          );
          const raceDate = addDaysIso(builderStartDate, idx * builderIntervalDays);
          return {
            round: idx + 1,
            name: preset.gpName,
            track: preset.track,
            countryCode: preset.countryCode,
            date: raceDate,
            time: builderTime || '20:00',
            laps: calcLaps,
            distanceKm: calcDist,
            weather: 'Trocken Rennen' as RaceWeather,
            registrationDeadline: buildAutoDeadline(raceDate, builderDeadlinePreset),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      await createCalendarRaces({
        seasonId: activeSeason.id,
        divisions: targetDivisions,
        items,
        replaceExistingUpcoming: builderReplaceUpcoming,
      });
      setBuilderOpen(false);
    } finally {
      setBuilderSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawResults = orderIds.map((id, idx) => {
      const drv = drivers.find((d) => d.id === id);
      return {
        driverId: id,
        teamId: drv?.teamId ?? '',
        gridPos: Math.max(1, ((idx + 2) % Math.max(1, orderIds.length)) + 1),
        finishPos: idx + 1,
        dnf: false,
        dsq: false,
        fastestLap: idx === 0,
        dotd: idx === Math.min(1, orderIds.length - 1),
        timeGap: idx === 0 ? 'SIEGER' : `+${(idx * 3.12).toFixed(3)}s`,
        penaltySec: 0,
      };
    });

    await saveRace({
      seasonId: activeSeason.id,
      round,
      name: raceName,
      track,
      countryCode: countryCode.toUpperCase().slice(0, 2) || 'DE',
      date,
      time: '20:00',
      laps,
      distanceKm: distanceKm > 0 ? distanceKm : Math.round(laps * 5.2 * 10) / 10,
      status,
      division: hasMultipleDivisions ? division : 1,
      weather,
      registrationDeadline: registrationDeadline.trim() || undefined,
      dotdDriverId: rawResults.find((r) => r.dotd)?.driverId,
      fastestLapDriverId: rawResults.find((r) => r.fastestLap)?.driverId,
      rawResults,
    });
    setCreateOpen(false);
  };

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderIds.length) return;
    const copy = [...orderIds];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setOrderIds(copy);
  };

  const visibleCatalogCircuits = useMemo(() => {
    if (builderCatalogFilter === 'current') return CURRENT_F1_CIRCUITS;
    if (builderCatalogFilter === 'bonus') return BONUS_F1_CIRCUITS;
    return F1_CIRCUITS;
  }, [builderCatalogFilter]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title={calendarOnly ? 'Rennkalender' : 'Rennergebnisse'}
        subtitle={
          calendarOnly
            ? `Alle Termine in ${activeSeason.name} · 24 aktuelle F1-Strecken & Kalender-Konfigurator`
            : `Abgeschlossene Rennen mit gespeichertem Leistungs-Snapshot`
        }
        right={
          <>
            <DivisionSelector />
            {canManageRacesAndPenalties && (
              <>
                {calendarOnly && (
                  <button
                    type="button"
                    onClick={openCalendarBuilder}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/25 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <CalendarRange className="w-4 h-4" />
                    <span>Saisonkalender erstellen</span>
                  </button>
                )}
                {!calendarOnly && (
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/25 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ScanLine className="w-4 h-4" />
                    <span>Bild scannen (KI)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openModal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{calendarOnly ? 'Einzelnes Rennen' : 'Rennen eintragen'}</span>
                </button>
              </>
            )}
          </>
        }
      />

      {filteredRaces.length === 0 ? (
        <EmptyState
          title="Keine Rennen gefunden"
          description={
            calendarOnly
              ? 'Für diese Saison sind noch keine Termine geplant. Stelle deinen F1-Saisonkalender aus allen 24 aktuellen Strecken zusammen.'
              : 'In dieser Saison oder Division gibt es noch keine passenden Einträge.'
          }
          actionLabel={
            canManageRacesAndPenalties
              ? calendarOnly
                ? 'Saisonkalender zusammenstellen'
                : 'Jetzt Rennen eintragen'
              : undefined
          }
          onAction={
            canManageRacesAndPenalties
              ? calendarOnly
                ? openCalendarBuilder
                : openModal
              : undefined
          }
        />
      ) : calendarOnly ? (
        <div className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
                <tr>
                  <th className="px-4 py-3 font-medium">Runde</th>
                  <th className="px-4 py-3 font-medium">Datum</th>
                  <th className="px-4 py-3 font-medium">Grand Prix</th>
                  <th className="px-4 py-3 font-medium">Strecke</th>
                  {hasMultipleDivisions && <th className="px-4 py-3 font-medium">Division</th>}
                  <th className="px-4 py-3 font-medium">Distanz</th>
                  <th className="px-4 py-3 font-medium">An-/Abmeldeschluss</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {isAdminMode && <th className="px-4 py-3 font-medium text-right">Aktion</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 tabular-nums">
                {filteredRaces.map((r) => {
                  const deadlinePassed =
                    r.status === 'upcoming' && isPastRegistrationDeadline(r.registrationDeadline);
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono text-xs text-[#22D3EE]">R{r.round}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                        {formatDateDE(r.date)} · {r.time ?? '20:00'}
                      </td>
                      <td className="px-4 py-3 font-medium text-white whitespace-nowrap">
                        {countryCodeToFlag(r.countryCode)} {r.name}
                      </td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{r.track}</td>
                      {hasMultipleDivisions && (
                        <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                          {activeSeason.divisionNames[r.division - 1] || `Division ${r.division}`}
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {r.laps} Rd. / {r.distanceKm} km
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {canManageRacesAndPenalties ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="datetime-local"
                                value={r.registrationDeadline ?? ''}
                                onChange={(e) => updateRaceDeadline(r.id, e.target.value)}
                                aria-label={`An-/Abmeldeschluss für ${r.name}`}
                                className={`px-2 py-1 text-[11px] font-mono rounded bg-[#0A0D12] border text-slate-200 focus:outline-none focus:border-[#06B6D4] ${
                                  deadlinePassed ? 'border-[#F59E0B]/60 text-[#FBBF24]' : 'border-white/12'
                                }`}
                              />
                              {deadlinePassed && (
                                <span
                                  title="An-/Abmeldeschluss ist abgelaufen"
                                  className="inline-flex items-center text-[#F59E0B]"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {RACE_DAY_DEADLINE_TIMES.map((t) => {
                                const targetVal = `${r.date}T${t}`;
                                const isActive = r.registrationDeadline === targetVal;
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => updateRaceDeadline(r.id, targetVal)}
                                    title={`Renntag ${t} Uhr setzen`}
                                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors cursor-pointer ${
                                      isActive
                                        ? 'bg-[#06B6D4]/20 border-[#06B6D4]/55 text-[#22D3EE]'
                                        : 'bg-[#0A0D12] border-white/10 text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : r.registrationDeadline ? (
                          <span
                            className={`inline-flex items-center gap-1 font-mono ${
                              deadlinePassed ? 'text-[#F59E0B]' : 'text-slate-300'
                            }`}
                            title={deadlinePassed ? 'An-/Abmeldeschluss abgelaufen' : undefined}
                          >
                            <Clock className="w-3 h-3" />
                            <span>{formatDateTimeDE(r.registrationDeadline)}</span>
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            r.status === 'completed' ? 'text-slate-400' : 'text-[#22D3EE] font-medium'
                          }
                        >
                          {r.status === 'completed' ? 'Beendet' : 'Kommend'}
                        </span>
                      </td>
                      {isAdminMode && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => deleteRace(r.id)}
                            className="p-1.5 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                            title="Löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredRaces.map((race) => (
            <article
              key={race.id}
              className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/8 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    {hasMultipleDivisions && (
                      <>
                        <span className="text-[#22D3EE] font-medium">
                          {activeSeason.divisionNames[race.division - 1] || `Division ${race.division}`}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono">Runde {race.round}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{formatDateDE(race.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{race.track}</span>
                    <span aria-hidden="true">·</span>
                    {canManageRacesAndPenalties ? (
                      <select
                        value={normalizeRaceWeather(race.weather)}
                        onChange={(e) => updateRaceWeather(race.id, e.target.value as RaceWeather)}
                        aria-label={`Wetter für ${race.name}`}
                        className="px-2 py-0.5 text-[11px] rounded bg-[#0A0D12] border border-white/12 text-slate-200 focus:outline-none focus:border-[#06B6D4] cursor-pointer"
                      >
                        {WEATHER_OPTIONS.map((w) => (
                          <option key={w.value} value={w.value}>
                            {w.emoji} {w.value}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-300">
                        {getWeatherMeta(race.weather).emoji} {normalizeRaceWeather(race.weather)}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                    {countryCodeToFlag(race.countryCode)} {race.name}
                  </h2>
                </div>

                <div className="flex items-center gap-4">
                  {race.settingsSnapshot && (
                    <div className="text-right text-[11px] font-mono">
                      <div className="text-slate-400">
                        Snapshot v{race.settingsSnapshot.version} (gesperrt)
                      </div>
                      <div
                        className={
                          race.settingsSnapshot.realisticPerformance
                            ? 'text-[#EAB308]'
                            : 'text-slate-400'
                        }
                      >
                        Realistische Leistung:{' '}
                        {race.settingsSnapshot.realisticPerformance ? 'JA' : 'NEIN'}
                      </div>
                    </div>
                  )}
                  {isAdminMode && (
                    <button
                      type="button"
                      onClick={() => deleteRace(race.id)}
                      className="p-2 rounded-lg text-slate-500 hover:text-[#EF4444] hover:bg-white/5 cursor-pointer"
                      title="Rennen löschen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
                    <tr>
                      <th className="px-4 py-2.5 font-medium w-14">Pos</th>
                      <th className="px-4 py-2.5 font-medium">Fahrer</th>
                      <th className="px-4 py-2.5 font-medium">Team</th>
                      <th className="px-4 py-2.5 font-medium text-right">Grid</th>
                      <th className="px-4 py-2.5 font-medium text-right">Abstand</th>
                      {isAdminMode && <th className="px-4 py-2.5 font-medium text-right">Auto-Faktor</th>}
                      <th className="px-4 py-2.5 font-medium text-right">Rating</th>
                      <th className="px-4 py-2.5 font-medium text-right">Punkte</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 tabular-nums">
                    {race.results.map((res) => {
                      const drv = drivers.find((d) => d.id === res.driverId);
                      const tm = teams.find((t) => t.id === res.teamId);
                      return (
                        <tr
                          key={res.driverId}
                          onClick={() => drv && openDriverProfile(drv.id)}
                          className="hover:bg-white/[0.03] cursor-pointer"
                        >
                          <td
                            className={`px-4 py-2.5 font-mono font-semibold ${
                              res.dnf || res.dsq
                                ? 'text-[#EF4444]'
                                : res.finishPos === 1
                                  ? 'text-[#EAB308]'
                                  : 'text-white'
                            }`}
                          >
                            {res.dnf ? 'DNF' : res.dsq ? 'DSQ' : `P${res.finishPos}`}
                          </td>
                          <td className="px-4 py-2.5 text-white whitespace-nowrap">
                            {drv?.name ?? res.driverId}
                            {res.fastestLap && (
                              <span className="ml-2 text-[11px] font-mono text-[#22D3EE]">FL</span>
                            )}
                            {res.dotd && (
                              <span className="ml-2 text-[11px] font-mono text-[#EAB308]">DotD</span>
                            )}
                            {res.cleanestDriver && (
                              <span className="ml-2 text-[11px] font-mono text-[#4ADE80]">Sauber</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2 text-xs text-slate-300">
                              <TeamColorBar color={tm?.color ?? '#64748B'} className="w-1 h-3.5 rounded-full" />
                              <span>{tm?.name ?? 'Free Agent'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                            P{res.gridPos}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-300">
                            {res.timeGap}
                          </td>
                          {isAdminMode && (
                            <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-400">
                              {res.carFactorUsed.toFixed(2)}
                            </td>
                          )}
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#22D3EE]">
                            {res.performanceScore.toFixed(1)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-white">
                            {res.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Season Calendar Builder Modal (All 24 Current F1 Circuits + 6 Bonus Circuits) */}
      <ModalShell
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={`F1-Saisonkalender zusammenstellen · ${activeSeason.name}`}
        subtitle="Lege die Anzahl der Rennen fest und wähle aus allen 24 aktuellen Formel-1-Strecken (+ 6 Klassikern)."
        maxWidth="max-w-5xl"
      >
        <form onSubmit={handleSaveCalendarBuilder} className="space-y-5">
          {/* Top Config Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="builder-race-count" className="text-slate-400 font-medium">
                  Anzahl Rennen
                </label>
                <span className="font-mono font-semibold text-[#22D3EE]">
                  {builderCircuitIds.length} / {builderRaceCount}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="builder-race-count"
                  type="number"
                  min={1}
                  max={F1_CIRCUITS.length}
                  value={builderRaceCount}
                  onChange={(e) => handleBuilderCountChange(Number(e.target.value))}
                  className="w-20 px-2.5 py-1.5 text-sm font-mono rounded-lg bg-[#0D1318] border border-white/12 text-white"
                />
                <div className="flex flex-wrap gap-1">
                  {[8, 12, 16, 24].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleBuilderCountChange(preset)}
                      className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                        builderRaceCount === preset
                          ? 'bg-[#06B6D4]/20 border-[#06B6D4]/50 text-[#22D3EE]'
                          : 'bg-[#0D1318] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3 space-y-2">
              <label className="block text-xs text-slate-400 font-medium">
                Startdatum &amp; Uhrzeit
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  required
                  value={builderStartDate}
                  onChange={(e) => setBuilderStartDate(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/12 text-white"
                />
                <input
                  type="time"
                  value={builderTime}
                  onChange={(e) => setBuilderTime(e.target.value)}
                  className="w-22 px-2 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/12 text-white"
                />
              </div>
            </div>

            <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3 space-y-2">
              <label className="block text-xs text-slate-400 font-medium">
                Rhythmus &amp; Distanz
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={builderIntervalDays}
                  onChange={(e) => setBuilderIntervalDays(Number(e.target.value))}
                  aria-label="Rhythmus"
                  className="px-2 py-1.5 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
                >
                  <option value={7}>Wöchentlich</option>
                  <option value={14}>Alle 2 Wo.</option>
                </select>
                <select
                  value={builderDistancePct}
                  onChange={(e) => setBuilderDistancePct(Number(e.target.value) as RaceDistancePct)}
                  aria-label="Renndistanz"
                  className="px-2 py-1.5 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
                >
                  <option value={35}>35% Distanz</option>
                  <option value={50}>50% (Standard)</option>
                  <option value={100}>100% Voll</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3 space-y-2">
              <label className="block text-xs text-slate-400 font-medium">
                An-/Abmeldeschluss {hasMultipleDivisions ? '& Division' : '(Auto)'}
              </label>
              <div className={`grid gap-1.5 ${hasMultipleDivisions ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <select
                  value={builderDeadlinePreset}
                  onChange={(e) => setBuilderDeadlinePreset(e.target.value as AutoDeadlinePreset)}
                  aria-label="Automatischer An-/Abmeldeschluss"
                  className="px-2 py-1.5 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
                >
                  <option value="same_day_12">Renntag 12:00 Uhr</option>
                  <option value="same_day_15">Renntag 15:00 Uhr</option>
                  <option value="same_day_18">Renntag 18:00 Uhr</option>
                  <option value="same_day_19">Renntag 19:00 Uhr</option>
                  <option value="prev_day_20">1 Tag vorher 20:00</option>
                  <option value="none">Kein Schluss</option>
                </select>
                {hasMultipleDivisions && (
                  <select
                    value={String(builderDivisionScope)}
                    onChange={(e) =>
                      setBuilderDivisionScope(
                        e.target.value === 'all' ? 'all' : Number(e.target.value)
                      )
                    }
                    aria-label="Divisionen"
                    className="px-2 py-1.5 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
                  >
                    <option value="all">Alle {activeSeason.divisionCount} Div.</option>
                    {Array.from({ length: activeSeason.divisionCount }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {activeSeason.divisionNames[i] || `Division ${i + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* 2-Column Interactive Track Picker & Ordered Round List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Complete F1 Circuit Catalog */}
            <div className="lg:col-span-7 rounded-xl bg-[#060A0E] border border-white/10 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D1318] border border-white/10">
                  {[
                    { id: 'current' as const, label: `Aktuelle F1 (${CURRENT_F1_CIRCUITS.length})` },
                    { id: 'bonus' as const, label: `Bonus (${BONUS_F1_CIRCUITS.length})` },
                    { id: 'all' as const, label: `Alle (${F1_CIRCUITS.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBuilderCatalogFilter(tab.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        builderCatalogFilter === tab.id
                          ? 'bg-[#06B6D4]/20 text-[#22D3EE]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={fillStandardF1Order}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#0D1318] border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                  >
                    F1-Standard
                  </button>
                  <button
                    type="button"
                    onClick={shuffleBuilderCircuits}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#0D1318] border border-white/12 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>Zufall</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderCircuitIds([])}
                    className="px-2 py-1 text-[11px] rounded-md border border-white/10 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                  >
                    Leeren
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
                {visibleCatalogCircuits.map((circuit) => {
                  const selectedIndex = builderCircuitIds.indexOf(circuit.id);
                  const isSelected = selectedIndex >= 0;
                  const { laps: calcLaps } = computeLapsAndDistance(circuit, builderDistancePct);
                  return (
                    <button
                      key={circuit.id}
                      type="button"
                      onClick={() => toggleBuilderCircuit(circuit.id)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#06B6D4]/14 border-[#06B6D4]/55 text-white'
                          : 'bg-[#0D1318] border-white/[0.07] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CountryFlag
                          code={circuit.countryCode}
                          alt={circuit.shortName}
                          className="w-5 h-3.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{circuit.shortName}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {circuit.track} · {calcLaps} Rd.
                          </div>
                        </div>
                      </div>
                      {isSelected ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#06B6D4]/25 font-mono text-[10px] font-semibold text-[#22D3EE] shrink-0">
                          <Check className="w-3 h-3" />
                          <span>R{selectedIndex + 1}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">+</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Ordered Calendar Preview */}
            <div className="lg:col-span-5 rounded-xl bg-[#060A0E] border border-white/10 p-3.5 flex flex-col">
              <div className="flex items-center justify-between mb-2.5">
                <div className="text-xs font-semibold text-white">
                  Dein Kalender ({builderCircuitIds.length} Rennen)
                </div>
                <span className="text-[11px] text-slate-400">Reihenfolge anpassbar</span>
              </div>

              {builderCircuitIds.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500 text-center py-10 px-4">
                  Klicke links Strecken an oder nutze „F1-Standard“, um deinen Saisonkalender zu füllen.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1 flex-1">
                  {builderCircuitIds.map((circuitId, idx) => {
                    const preset = getF1CircuitById(circuitId);
                    const raceDate = addDaysIso(builderStartDate, idx * builderIntervalDays);
                    return (
                      <div
                        key={`${circuitId}-${idx}`}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0D1318] border border-white/[0.08]"
                      >
                        <span className="font-mono text-[11px] font-semibold text-[#EAB308] w-7 shrink-0">
                          R{idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <select
                            value={circuitId}
                            onChange={(e) => replaceBuilderSlot(idx, e.target.value)}
                            aria-label={`Strecke für Runde ${idx + 1}`}
                            className="w-full text-xs font-medium bg-transparent text-white focus:outline-none cursor-pointer truncate"
                          >
                            <optgroup label="Aktuelle F1-Strecken (24)" className="bg-[#0D1318]">
                              {CURRENT_F1_CIRCUITS.map((c) => (
                                <option key={c.id} value={c.id} className="bg-[#0D1318]">
                                  {countryCodeToFlag(c.countryCode)} {c.shortName} — {c.track}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Bonus / Klassiker (6)" className="bg-[#0D1318]">
                              {BONUS_F1_CIRCUITS.map((c) => (
                                <option key={c.id} value={c.id} className="bg-[#0D1318]">
                                  {countryCodeToFlag(c.countryCode)} {c.shortName} — {c.track}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          <div className="text-[10px] font-mono text-slate-400">
                            {formatDateDE(raceDate)} · {builderTime}
                            {preset ? ` · ${computeLapsAndDistance(preset, builderDistancePct).laps} Rd.` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveBuilderCircuit(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            title="Nach oben"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveBuilderCircuit(idx, 1)}
                            disabled={idx === builderCircuitIds.length - 1}
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            title="Nach unten"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeBuilderSlot(idx)}
                            className="p-1 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                            title="Entfernen"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Replace Existing Upcoming Option & Footer Actions */}
          <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={builderReplaceUpcoming}
                onChange={(e) => setBuilderReplaceUpcoming(e.target.checked)}
                className="rounded border-white/20 bg-[#0A0D12] accent-[#06B6D4]"
              />
              <span>
                Bestehende kommende Termine ersetzen ({existingUpcomingCount} vorhanden · beendete Rennen bleiben erhalten)
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-300 cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={builderCircuitIds.length === 0 || builderSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] disabled:opacity-40 cursor-pointer"
              >
                <CalendarRange className="w-3.5 h-3.5" />
                <span>
                  {builderSaving
                    ? 'Wird gespeichert…'
                    : `${builderCircuitIds.length} Rennen im Kalender anlegen`}
                </span>
              </button>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* Admin Add Single Race Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={calendarOnly ? 'Einzelnes Rennen planen' : 'Rennen eintragen'}
        subtitle={`Aktive Snapshot-Version v${settings.settingsVersion} · Realistische Leistung: ${settings.realisticPerformance ? 'JA' : 'NEIN'}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Quick F1 Circuit Preset Picker */}
          <div className="rounded-lg bg-[#060A0E] border border-[#06B6D4]/30 p-3">
            <label className="block text-[11px] font-medium text-[#22D3EE] mb-1.5">
              F1-Strecke aus Katalog wählen (füllt Name, Strecke, Land &amp; Runden automatisch aus)
            </label>
            <select
              value={selectedPresetId}
              onChange={(e) => applyCircuitPresetToSingleForm(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
            >
              <optgroup label="Aktuelle Formel-1-Strecken (24)">
                {CURRENT_F1_CIRCUITS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {countryCodeToFlag(c.countryCode)} {c.gpName} — {c.track}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Bonus- & Klassiker-Strecken (6)">
                {BONUS_F1_CIRCUITS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {countryCodeToFlag(c.countryCode)} {c.gpName} — {c.track}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Grand Prix Name</label>
              <input
                required
                value={raceName}
                onChange={(e) => setRaceName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Strecke</label>
              <input
                required
                value={track}
                onChange={(e) => setTrack(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Datum</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Runde</label>
                <input
                  type="number"
                  min={1}
                  value={round}
                  onChange={(e) => setRound(Number(e.target.value))}
                  className="w-full px-2 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Runden</label>
                <input
                  type="number"
                  min={1}
                  value={laps}
                  onChange={(e) => setLaps(Number(e.target.value))}
                  className="w-full px-2 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Land</label>
                <input
                  maxLength={2}
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-full px-2 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white uppercase font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'upcoming' | 'completed')}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              >
                <option value="completed">Abgeschlossen (Snapshot erfassen)</option>
                <option value="upcoming">Kommend (Kalendertermin)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Wetterbedingungen</label>
              <select
                value={weather}
                onChange={(e) => setWeather(e.target.value as RaceWeather)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
              >
                {WEATHER_OPTIONS.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.emoji} {w.value}
                  </option>
                ))}
              </select>
            </div>
            {hasMultipleDivisions && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Division</label>
                <select
                  value={division}
                  onChange={(e) => {
                    const nextDiv = Number(e.target.value);
                    setDivision(nextDiv);
                    const matching = drivers.filter(
                      (d) => !d.isBlankProfile && isDriverActiveInSeason(d) && d.division === nextDiv
                    );
                    setOrderIds(matching.slice(0, 6).map((d) => d.id));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white"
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

          <div className="space-y-2">
            <label className="block text-xs text-slate-400">
              An-/Abmeldeschluss (optional — spätere An-/Abmeldungen erhalten ein Spät-Symbol)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={registrationDeadline}
                onChange={(e) => setRegistrationDeadline(e.target.value)}
                className="w-full sm:w-64 px-3 py-2 text-sm rounded-lg bg-[#0A0D12] border border-white/10 text-white font-mono"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {RACE_DAY_DEADLINE_TIMES.map((t) => {
                  const targetVal = date ? `${date}T${t}` : '';
                  const isActive = Boolean(targetVal && registrationDeadline === targetVal);
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={!date}
                      onClick={() => targetVal && setRegistrationDeadline(targetVal)}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        isActive
                          ? 'bg-[#06B6D4]/20 border-[#06B6D4]/55 text-[#22D3EE]'
                          : 'bg-[#0A0D12] border-white/12 text-slate-300 hover:text-white'
                      }`}
                    >
                      Renntag {t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {status === 'completed' && (
            <div className="pt-3 border-t border-white/8 space-y-2">
              <div className="text-xs text-slate-400">
                Zielreihenfolge (Snapshot v{settings.settingsVersion} wird dauerhaft eingefroren):
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {(orderIds.length > 0 ? orderIds : divDrivers.map((d) => d.id)).map((id, idx) => {
                  const drv = drivers.find((d) => d.id === id);
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0A0D12] border border-white/8 text-xs"
                    >
                      <span className="font-mono text-[#EAB308] w-6">P{idx + 1}</span>
                      <span className="flex-1 text-white truncate">{drv?.name ?? id}</span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, -1)}
                          className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, 1)}
                          className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
            >
              {status === 'completed' ? <Flag className="w-3.5 h-3.5" /> : <Calendar className="w-3.5 h-3.5" />}
              <span>Speichern</span>
            </button>
          </div>
        </form>
      </ModalShell>

      <RaceImageScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} />
    </div>
  );
};
