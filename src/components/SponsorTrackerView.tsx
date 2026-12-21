import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Minus,
  Search,
  Shield,
  Target,
  TrendingUp,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  formatCurrency,
  getConstructorStandings,
  getDriverDisplayTeam,
  getDriverStandings,
  isDriverActiveInSeason,
} from '../lib/calculations';
import { getSponsorById } from '../lib/sponsors';
import {
  evaluateDriverSponsorRaceGoal,
  evaluateDriverSponsorSeasonGoal,
  evaluateTeamSponsorRaceGoal,
  evaluateTeamSponsorSeasonGoal,
  resolveDriverSponsorId,
  resolveTeamSponsorName,
  SeasonGoalEvaluation,
  SeasonGoalStatus,
} from '../lib/sponsorEvaluator';
import {
  getTeamSponsorByName,
  loadTeamSeasonSheetsForSeason,
  TEAM_SPONSORS,
} from '../lib/teamFinancesRules';
import { Driver, Race, RaceResultEntry, Team } from '../lib/types';
import { CountryFlag, DivisionSelector, SectionHeader, TeamColorBar } from './SharedUI';

const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

type TrackerTab = 'drivers' | 'teams' | 'raceday';
type SponsorFilter = 'all' | 'with' | 'without';

type RaceCellState =
  | { kind: 'upcoming' }
  | { kind: 'no_sponsor' }
  | { kind: 'dns'; raceName: string }
  | { kind: 'hit'; raceName: string; detail: string; bonus: number }
  | { kind: 'miss'; raceName: string; detail: string };

interface DriverSponsorRow {
  driver: Driver;
  team?: Team;
  sponsorId?: string;
  sponsorName: string;
  seasonGoalText: string;
  raceGoalsText: string;
  raceBonus: number;
  seasonBonus: number;
  instantPayment: number;
  cells: RaceCellState[];
  hits: number;
  started: number;
  earnedRaceBonus: number;
  seasonEval: SeasonGoalEvaluation;
  standingPos: number | null;
  points: number;
}

interface TeamSponsorRow {
  team: Team;
  sponsorName: string;
  seasonGoalText: string;
  raceGoalsText: string;
  raceBonus: number;
  seasonBonus: number;
  upfrontPayment: number;
  cells: RaceCellState[];
  hits: number;
  started: number;
  earnedRaceBonus: number;
  seasonEval: SeasonGoalEvaluation;
  kwmPos: number | null;
  teamPoints: number;
}

function formatCompactEuro(amount: number): string {
  if (amount === 0) return '0 €';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const str = Number.isInteger(m) ? String(m) : m.toFixed(2).replace(/0+$/, '').replace('.', ',');
    return `${sign}${str} Mio. €`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const str = Number.isInteger(k) ? String(k) : k.toFixed(1).replace(/0+$/, '').replace('.', ',');
    return `${sign}${str}k €`;
  }
  return `${sign}${abs} €`;
}

function formatResultBrief(entry: RaceResultEntry): string {
  if (entry.dsq) return `DSQ (Start P${entry.gridPos || '?'})`;
  if (entry.dnf) return `DNF (Start P${entry.gridPos || '?'})`;
  const pen = entry.penaltySec > 0 ? ` · +${entry.penaltySec}s` : '';
  return `P${entry.finishPos} (Start P${entry.gridPos || '?'})${pen}`;
}

const STATUS_SORT_ORDER: Record<SeasonGoalStatus, number> = {
  reached: 0,
  on_track: 1,
  behind: 2,
  open: 3,
  missed: 4,
};

const SeasonGoalBadge: React.FC<{ evalResult: SeasonGoalEvaluation; hasSponsor: boolean }> = ({
  evalResult,
  hasSponsor,
}) => {
  if (!hasSponsor) {
    return <span className="text-xs text-slate-600">—</span>;
  }
  switch (evalResult.status) {
    case 'reached':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4ADE80]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Erreicht</span>
        </span>
      );
    case 'on_track':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE]">
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
          <span>Auf Kurs</span>
        </span>
      );
    case 'behind':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#F59E0B]">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Offen</span>
        </span>
      );
    case 'missed':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F87171]">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Verfehlt</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
          <Minus className="w-3.5 h-3.5 shrink-0" />
          <span>Ausstehend</span>
        </span>
      );
  }
};

export const SponsorTrackerView: React.FC = () => {
  const {
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    drivers,
    teams,
    races,
    loans,
    penalties,
    licenses,
    isAdminMode,
    openDriverProfile,
    setTeamSponsor,
  } = useLeague();

  const [tab, setTab] = useState<TrackerTab>('drivers');
  const [search, setSearch] = useState('');
  const [sponsorFilter, setSponsorFilter] = useState<SponsorFilter>('all');

  const effectiveDivision =
    hasMultipleDivisions && selectedDivision !== 'all' ? selectedDivision : undefined;
  const primaryTeamDivision = effectiveDivision ?? 1;

  // Season cost sheets (for fallback when team.sponsorBySeason isn't set yet, e.g. historical s02-26)
  const seasonSheets = useMemo(
    () => loadTeamSeasonSheetsForSeason(activeSeason, teams),
    [activeSeason, teams]
  );

  // All season races (optionally filtered by selected division)
  const seasonRaces = useMemo(
    () =>
      races
        .filter(
          (r) =>
            r.seasonId === activeSeason.id &&
            r.round >= 1 &&
            r.round <= 12 &&
            (effectiveDivision === undefined || r.division === effectiveDivision)
        )
        .sort((a, b) => a.round - b.round || a.division - b.division),
    [races, activeSeason.id, effectiveDivision]
  );

  // Primary calendar race per round (for column headers & team race evaluation)
  const raceByRoundForTeams = useMemo(() => {
    const map = new Map<number, Race>();
    for (const r of seasonRaces) {
      if (!map.has(r.round) || r.division === primaryTeamDivision) {
        map.set(r.round, r);
      }
    }
    return map;
  }, [seasonRaces, primaryTeamDivision]);

  const completedRoundsCount = useMemo(() => {
    let count = 0;
    for (const rd of ROUNDS) {
      const r = raceByRoundForTeams.get(rd);
      if (r && (r.status === 'completed' || r.results.length > 0)) count += 1;
    }
    return count;
  }, [raceByRoundForTeams]);

  const latestCompletedRound = useMemo(() => {
    let latest = 1;
    for (const rd of ROUNDS) {
      const r = raceByRoundForTeams.get(rd);
      if (r && (r.status === 'completed' || r.results.length > 0)) {
        latest = rd;
      }
    }
    return latest;
  }, [raceByRoundForTeams]);

  const [selectedRound, setSelectedRound] = useState<number>(latestCompletedRound);

  useEffect(() => {
    setSelectedRound(latestCompletedRound);
  }, [latestCompletedRound, activeSeason.id, effectiveDivision]);

  // Official standings for Season Goal evaluation
  const driverStandings = useMemo(
    () =>
      getDriverStandings(
        activeSeason.id,
        races,
        drivers,
        teams,
        effectiveDivision,
        licenses,
        penalties
      ),
    [activeSeason.id, races, drivers, teams, effectiveDivision, licenses, penalties]
  );

  const constructorStandings = useMemo(
    () =>
      getConstructorStandings(
        activeSeason.id,
        races,
        drivers,
        teams,
        effectiveDivision ?? (hasMultipleDivisions ? 1 : undefined)
      ),
    [activeSeason.id, races, drivers, teams, effectiveDivision, hasMultipleDivisions]
  );

  const fwmChampionDriverId = useMemo(() => {
    if (completedRoundsCount === 0 || driverStandings.length === 0) return null;
    const first = driverStandings[0];
    return first && first.points > 0 ? first.driver.id : null;
  }, [completedRoundsCount, driverStandings]);

  // Confirmed penalties indexed by `${raceId}__${driverId}`
  const confirmedPenaltiesMap = useMemo(() => {
    const map = new Map<string, typeof penalties>();
    for (const p of penalties) {
      if (p.seasonId !== activeSeason.id || p.status !== 'Bestätigt') continue;
      const key = `${p.raceId}__${p.driverId}`;
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    return map;
  }, [penalties, activeSeason.id]);

  // Build Driver 12-Race Rows
  const driverRows: DriverSponsorRow[] = useMemo(() => {
    const standingByDriver = new Map(driverStandings.map((row) => [row.driver.id, row]));

    // Active drivers + anyone who has results or a sponsor in this season
    const racedIds = new Set<string>();
    for (const r of seasonRaces) {
      for (const res of r.results) racedIds.add(res.driverId);
    }

    const relevantDrivers = drivers.filter((d) => {
      if (effectiveDivision !== undefined && d.division !== effectiveDivision && !racedIds.has(d.id)) {
        return false;
      }
      const spId = resolveDriverSponsorId(d, loans, activeSeason.id);
      return isDriverActiveInSeason(d) || racedIds.has(d.id) || Boolean(spId);
    });

    return relevantDrivers
      .map((driver): DriverSponsorRow => {
        const displayTeam = getDriverDisplayTeam(driver, teams).team;
        const sponsorId = resolveDriverSponsorId(driver, loans, activeSeason.id);
        const sponsor = getSponsorById(sponsorId);
        const standing = standingByDriver.get(driver.id);

        let hits = 0;
        let started = 0;
        let finishedRaces = 0;
        let finishPosSum = 0;
        let wins = 0;
        let podiums = 0;
        let driverCompletedRoundsInDiv = 0;

        const cells: RaceCellState[] = ROUNDS.map((round) => {
          // Find the race for this round in the driver's division (or whichever race they actually started)
          const roundRaces = seasonRaces.filter((r) => r.round === round);
          const race =
            roundRaces.find((r) => r.results.some((e) => e.driverId === driver.id)) ??
            roundRaces.find((r) => r.division === driver.division) ??
            roundRaces[0];

          const isCompleted = Boolean(race && (race.status === 'completed' || race.results.length > 0));
          if (isCompleted) driverCompletedRoundsInDiv += 1;

          const entry = race?.results.find((e) => e.driverId === driver.id);
          if (entry && !entry.dnf && !entry.dsq && entry.finishPos > 0) {
            finishedRaces += 1;
            finishPosSum += entry.finishPos;
            if (entry.finishPos === 1) wins += 1;
            if (entry.finishPos <= 3) podiums += 1;
          }

          if (!isCompleted || !race) {
            return { kind: 'upcoming' };
          }
          if (!sponsor) {
            return { kind: 'no_sponsor' };
          }
          if (!entry) {
            return { kind: 'dns', raceName: race.name };
          }

          started += 1;
          const driverRacePens = confirmedPenaltiesMap.get(`${race.id}__${driver.id}`) ?? [];
          const hit = evaluateDriverSponsorRaceGoal(
            sponsor.id,
            entry,
            race.results.length,
            driverRacePens
          );
          const detail = formatResultBrief(entry);
          if (hit) {
            hits += 1;
            return { kind: 'hit', raceName: race.name, detail, bonus: sponsor.raceBonus };
          }
          return { kind: 'miss', raceName: race.name, detail };
        });

        const avgFinish = finishedRaces > 0 ? finishPosSum / finishedRaces : 0;
        const seasonEval = evaluateDriverSponsorSeasonGoal({
          sponsorId: sponsor?.id,
          standingPos: standing && completedRoundsCount > 0 ? standing.position : null,
          points: standing?.points ?? 0,
          wins: standing?.wins ?? wins,
          podiums: standing?.podiums ?? podiums,
          avgFinish,
          finishedRaces,
          completedSeasonRaces: driverCompletedRoundsInDiv || completedRoundsCount,
          totalSeasonRaces: 12,
        });

        return {
          driver,
          team: displayTeam,
          sponsorId: sponsor?.id,
          sponsorName: sponsor?.name ?? '',
          seasonGoalText: sponsor?.seasonGoal ?? '',
          raceGoalsText: sponsor ? sponsor.raceGoals.join(' · ') : '',
          raceBonus: sponsor?.raceBonus ?? 0,
          seasonBonus: sponsor?.seasonBonus ?? 0,
          instantPayment: sponsor?.instantPayment ?? 0,
          cells,
          hits,
          started,
          earnedRaceBonus: hits * (sponsor?.raceBonus ?? 0),
          seasonEval,
          standingPos: standing?.position ?? null,
          points: standing?.points ?? 0,
        };
      })
      .sort((a, b) => {
        // Drivers with sponsors first, then by hits, then by WM standing / name
        if (Boolean(a.sponsorId) !== Boolean(b.sponsorId)) return a.sponsorId ? -1 : 1;
        if (b.hits !== a.hits) return b.hits - a.hits;
        if (b.points !== a.points) return b.points - a.points;
        return a.driver.name.localeCompare(b.driver.name);
      });
  }, [
    driverStandings,
    seasonRaces,
    drivers,
    effectiveDivision,
    loans,
    activeSeason.id,
    teams,
    confirmedPenaltiesMap,
    completedRoundsCount,
  ]);

  // Build Team 12-Race Rows
  const teamRows: TeamSponsorRow[] = useMemo(() => {
    const kwmByTeam = new Map(constructorStandings.map((row) => [row.team.id, row]));

    return teams
      .map((team): TeamSponsorRow => {
        const sponsorName = resolveTeamSponsorName(team, activeSeason.id, seasonSheets[team.id]);
        const sponsorRule = getTeamSponsorByName(sponsorName);
        const kwmRow = kwmByTeam.get(team.id);

        const hasFwmChampion = Boolean(
          fwmChampionDriverId &&
            (drivers.some((d) => d.id === fwmChampionDriverId && d.teamId === team.id) ||
              kwmRow?.drivers.some((d) => d.id === fwmChampionDriverId))
        );

        let hits = 0;
        let started = 0;

        const cells: RaceCellState[] = ROUNDS.map((round) => {
          const race = raceByRoundForTeams.get(round);
          const isCompleted = Boolean(race && (race.status === 'completed' || race.results.length > 0));
          if (!isCompleted || !race) return { kind: 'upcoming' };
          if (!sponsorRule) return { kind: 'no_sponsor' };

          const teamEntries = race.results.filter((e) => e.teamId === team.id);
          if (teamEntries.length === 0) {
            return { kind: 'dns', raceName: race.name };
          }
          started += 1;
          const hit = evaluateTeamSponsorRaceGoal(
            sponsorRule.name,
            teamEntries,
            race.results.length
          );
          const detail = teamEntries
            .map((e) => {
              const drv = drivers.find((d) => d.id === e.driverId);
              return `${drv?.name ?? e.driverId}: ${formatResultBrief(e)}`;
            })
            .join(' | ');

          if (hit) {
            hits += 1;
            return {
              kind: 'hit',
              raceName: race.name,
              detail,
              bonus: sponsorRule.raceGoalBonus,
            };
          }
          return { kind: 'miss', raceName: race.name, detail };
        });

        const seasonEval = evaluateTeamSponsorSeasonGoal({
          sponsorName: sponsorRule?.name,
          kwmPos: kwmRow && completedRoundsCount > 0 ? kwmRow.position : null,
          teamPoints: kwmRow?.points ?? 0,
          hasFwmChampion,
          completedSeasonRaces: completedRoundsCount,
          totalSeasonRaces: 12,
        });

        return {
          team,
          sponsorName: sponsorRule?.name ?? '',
          seasonGoalText: sponsorRule?.seasonGoal ?? '',
          raceGoalsText: sponsorRule ? sponsorRule.raceGoals.join(' · ') : '',
          raceBonus: sponsorRule?.raceGoalBonus ?? 0,
          seasonBonus: sponsorRule?.seasonGoalBonus ?? 0,
          upfrontPayment: sponsorRule?.upfrontPayment ?? 0,
          cells,
          hits,
          started,
          earnedRaceBonus: hits * (sponsorRule?.raceGoalBonus ?? 0),
          seasonEval,
          kwmPos: kwmRow?.position ?? null,
          teamPoints: kwmRow?.points ?? 0,
        };
      })
      .sort((a, b) => {
        if (Boolean(a.sponsorName) !== Boolean(b.sponsorName)) return a.sponsorName ? -1 : 1;
        if (b.hits !== a.hits) return b.hits - a.hits;
        if (b.teamPoints !== a.teamPoints) return b.teamPoints - a.teamPoints;
        return a.team.name.localeCompare(b.team.name);
      });
  }, [
    constructorStandings,
    teams,
    activeSeason.id,
    seasonSheets,
    fwmChampionDriverId,
    drivers,
    raceByRoundForTeams,
    completedRoundsCount,
  ]);

  // Filtered lists for tables
  const filteredDriverRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return driverRows.filter((row) => {
      if (sponsorFilter === 'with' && !row.sponsorId) return false;
      if (sponsorFilter === 'without' && row.sponsorId) return false;
      if (!q) return true;
      return (
        row.driver.name.toLowerCase().includes(q) ||
        row.sponsorName.toLowerCase().includes(q) ||
        (row.team?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [driverRows, search, sponsorFilter]);

  const filteredTeamRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamRows.filter((row) => {
      if (sponsorFilter === 'with' && !row.sponsorName) return false;
      if (sponsorFilter === 'without' && row.sponsorName) return false;
      if (!q) return true;
      return (
        row.team.name.toLowerCase().includes(q) ||
        row.sponsorName.toLowerCase().includes(q) ||
        (row.team.principal?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [teamRows, search, sponsorFilter]);

  // KPI summary numbers
  const driversWithSponsorCount = driverRows.filter((r) => Boolean(r.sponsorId)).length;
  const teamsWithSponsorCount = teamRows.filter((r) => Boolean(r.sponsorName)).length;
  const driversSeasonGoalOk = driverRows.filter(
    (r) => r.sponsorId && (r.seasonEval.status === 'reached' || r.seasonEval.status === 'on_track')
  ).length;
  const teamsSeasonGoalOk = teamRows.filter(
    (r) => r.sponsorName && (r.seasonEval.status === 'reached' || r.seasonEval.status === 'on_track')
  ).length;

  const selectedRaceObj = raceByRoundForTeams.get(selectedRound);
  const selectedRoundIdx = selectedRound - 1;

  const renderMatrixCell = (cell: RaceCellState, round: number) => {
    if (cell.kind === 'hit') {
      return (
        <td
          key={round}
          title={`R${round} · ${cell.raceName}: ${cell.detail} · Ziel erreicht (+${formatCurrency(cell.bonus)})`}
          className="px-1.5 py-2.5 text-center bg-[#4ADE80]/10 border-l border-white/[0.04]"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded text-[#4ADE80]">
            <Check className="w-4 h-4 stroke-[2.5]" />
          </span>
        </td>
      );
    }
    if (cell.kind === 'miss') {
      return (
        <td
          key={round}
          title={`R${round} · ${cell.raceName}: ${cell.detail} · Rennziel verfehlt`}
          className="px-1.5 py-2.5 text-center bg-[#EF4444]/[0.07] border-l border-white/[0.04]"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded text-[#F87171]">
            <X className="w-3.5 h-3.5 stroke-[2.25]" />
          </span>
        </td>
      );
    }
    if (cell.kind === 'dns') {
      return (
        <td
          key={round}
          title={`R${round} · ${cell.raceName}: Nicht gestartet`}
          className="px-1.5 py-2.5 text-center text-slate-600 font-mono text-xs border-l border-white/[0.04]"
        >
          —
        </td>
      );
    }
    return (
      <td
        key={round}
        title={
          cell.kind === 'no_sponsor'
            ? `R${round}: Kein Sponsor hinterlegt`
            : `R${round}: Rennen steht noch aus`
        }
        className="px-1.5 py-2.5 text-center text-slate-700 font-mono text-xs border-l border-white/[0.04]"
      >
        ·
      </td>
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Sponsoren-Ziele (R1–R12)"
        subtitle={`${activeSeason.name} · 12 Rennen im Überblick — Rennziele am Renntag & Saisonziel-Auswertung für alle Fahrer & Teams`}
        right={<DivisionSelector />}
      />

      {/* Compact 4-KPI Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3">
          <div className="text-[11px] text-slate-400">Saisonfortschritt</div>
          <div className="font-mono text-xl font-bold text-white mt-0.5">
            {completedRoundsCount} <span className="text-sm font-normal text-slate-500">/ 12 Rennen</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3">
          <div className="text-[11px] text-slate-400">Fahrer mit Sponsor</div>
          <div className="font-mono text-xl font-bold text-[#22D3EE] mt-0.5">
            {driversWithSponsorCount}{' '}
            <span className="text-sm font-normal text-slate-500">/ {driverRows.length}</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3">
          <div className="text-[11px] text-slate-400">Teams mit Sponsor</div>
          <div className="font-mono text-xl font-bold text-[#FDE047] mt-0.5">
            {teamsWithSponsorCount}{' '}
            <span className="text-sm font-normal text-slate-500">/ {teamRows.length}</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3">
          <div className="text-[11px] text-slate-400">
            {completedRoundsCount >= 12 ? 'Saisonziel erreicht' : 'Saisonziel erreicht / auf Kurs'}
          </div>
          <div className="font-mono text-xl font-bold text-[#4ADE80] mt-0.5">
            {driversSeasonGoalOk}{' '}
            <span className="text-xs font-sans font-normal text-slate-400">Fahrer</span>
            <span className="text-slate-600 mx-1.5">·</span>
            {teamsSeasonGoalOk}{' '}
            <span className="text-xs font-sans font-normal text-slate-400">Teams</span>
          </div>
        </div>
      </div>

      {/* Controls Bar: Segmented View Switcher + Search/Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-xl bg-[#090E13] border border-white/[0.08] p-1 w-fit max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('drivers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'drivers'
                ? 'bg-[#06B6D4] text-[#041218]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Fahrer (R1–R12)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('teams')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'teams'
                ? 'bg-[#EAB308] text-[#090D12]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Teams (R1–R12)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('raceday')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'raceday'
                ? 'bg-[#4ADE80] text-[#05140B]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Renntag &amp; Saison-Fazit</span>
          </button>
        </div>

        {tab !== 'raceday' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'drivers' ? 'Fahrer, Team oder Sponsor …' : 'Team oder Sponsor …'}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#090E13] border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#06B6D4] w-56"
              />
            </div>
            <div className="inline-flex items-center rounded-lg bg-[#090E13] border border-white/[0.08] p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: 'Alle' },
                  { id: 'with', label: 'Mit Sponsor' },
                  { id: 'without', label: 'Ohne Sponsor' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSponsorFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    sponsorFilter === opt.id
                      ? 'bg-white/12 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: FAHRER 12-RACE MATRIX */}
      {tab === 'drivers' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse tabular-nums">
                <thead>
                  <tr className="bg-[#090E13] border-b border-white/[0.08] text-[11px] text-slate-400">
                    <th className="px-3.5 py-3 font-semibold sticky left-0 bg-[#090E13] z-20 min-w-[175px]">
                      Fahrer
                    </th>
                    <th className="px-3 py-3 font-semibold min-w-[195px]">
                      Fahrer-Sponsor &amp; Ziele
                    </th>
                    {ROUNDS.map((rd) => {
                      const race = raceByRoundForTeams.get(rd);
                      const done = Boolean(race && (race.status === 'completed' || race.results.length > 0));
                      return (
                        <th
                          key={rd}
                          title={race ? `R${rd} · ${race.name} (${race.track})` : `Rennen ${rd}`}
                          className={`px-1.5 py-3 text-center font-mono font-semibold w-10 border-l border-white/[0.04] ${
                            done ? 'text-white border-b-2 border-b-[#06B6D4]/70' : 'text-slate-500'
                          }`}
                        >
                          <div>R{rd}</div>
                          {race?.countryCode && (
                            <div className="mt-0.5 flex justify-center">
                              <CountryFlag code={race.countryCode} alt={race.name} className="w-4 h-2.5" />
                            </div>
                          )}
                        </th>
                      );
                    })}
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap border-l border-white/[0.08] min-w-[108px]">
                      Rennziele
                    </th>
                    <th className="px-3.5 py-3 font-semibold whitespace-nowrap border-l border-white/[0.08] min-w-[175px]">
                      Saisonziel (Ende)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {filteredDriverRows.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="px-4 py-8 text-center text-slate-500">
                        Keine Fahrer für den aktuellen Filter gefunden.
                      </td>
                    </tr>
                  ) : (
                    filteredDriverRows.map((row) => (
                      <tr key={row.driver.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="px-3.5 py-2.5 sticky left-0 bg-[#0D1318] z-10">
                          <button
                            type="button"
                            onClick={() => openDriverProfile(row.driver.id)}
                            className="flex items-center gap-2 text-left group cursor-pointer max-w-[170px]"
                          >
                            <TeamColorBar
                              color={row.team?.color ?? '#64748B'}
                              className="w-1 h-7 rounded-full shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-white group-hover:text-[#22D3EE] transition-colors truncate">
                                {row.driver.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {row.team?.shortName ?? 'Free Agent'}
                                {row.standingPos && completedRoundsCount > 0 ? ` · WM P${row.standingPos}` : ''}
                              </div>
                            </div>
                          </button>
                        </td>

                        <td className="px-3 py-2.5">
                          {row.sponsorId ? (
                            <div className="space-y-0.5">
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                <span>{row.sponsorName}</span>
                                <span className="font-mono text-[10px] text-slate-400 font-normal">
                                  +{formatCompactEuro(row.raceBonus)}/R
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400 leading-snug">
                                Rennziel: {row.raceGoalsText}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500 italic">Noch kein Sponsor</span>
                          )}
                        </td>

                        {row.cells.map((cell, idx) => renderMatrixCell(cell, idx + 1))}

                        <td className="px-3 py-2.5 text-right border-l border-white/[0.08] whitespace-nowrap">
                          {row.sponsorId ? (
                            <div>
                              <div className="font-mono font-semibold text-white">
                                {row.hits}
                                <span className="text-slate-500 font-normal">/{row.started}</span>
                              </div>
                              <div className="font-mono text-[10px] text-[#4ADE80]">
                                {row.earnedRaceBonus > 0 ? `+${formatCompactEuro(row.earnedRaceBonus)}` : '0 €'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 border-l border-white/[0.08]">
                          {row.sponsorId ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <SeasonGoalBadge evalResult={row.seasonEval} hasSponsor />
                                <span className="font-mono text-[10px] text-[#FDE047]">
                                  +{formatCompactEuro(row.seasonBonus)}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-300 font-mono">
                                {row.seasonEval.progressLabel}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate max-w-[190px]" title={row.seasonGoalText}>
                                Ziel: {row.seasonGoalText}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                <Check className="w-3.5 h-3.5" /> Rennziel erreicht
              </span>
              <span className="inline-flex items-center gap-1 text-[#F87171]">
                <X className="w-3.5 h-3.5" /> Rennziel verfehlt
              </span>
              <span className="text-slate-400 font-mono">— Nicht gestartet (DNS)</span>
              <span className="text-slate-500 font-mono">· Rennen steht noch aus / kein Sponsor</span>
            </div>
            <span>Tipp: Fahre mit der Maus über eine Zelle für Platzierung &amp; Prämie.</span>
          </div>
        </div>
      )}

      {/* TAB 2: TEAMS 12-RACE MATRIX + INLINE ADMIN TEAM-SPONSOR PICKER */}
      {tab === 'teams' && (
        <div className="space-y-3">
          {isAdminMode && (
            <div className="rounded-xl bg-[#0D1318] border border-[#EAB308]/30 px-4 py-3 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong className="text-[#FDE047]">Admin-Schnellwahl:</strong> Wähle den Team-Sponsor für{' '}
                <strong className="text-white">{activeSeason.name}</strong> direkt im Dropdown je Team — wird sofort in der Cloud gespeichert und automatisch mit{' '}
                <strong className="text-white">Finanzen Teams</strong> &amp; <strong className="text-white">Teams</strong> synchronisiert.
              </span>
            </div>
          )}

          <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse tabular-nums">
                <thead>
                  <tr className="bg-[#090E13] border-b border-white/[0.08] text-[11px] text-slate-400">
                    <th className="px-3.5 py-3 font-semibold sticky left-0 bg-[#090E13] z-20 min-w-[175px]">
                      Team
                    </th>
                    <th className="px-3 py-3 font-semibold min-w-[225px]">
                      Team-Sponsor &amp; Ziele
                    </th>
                    {ROUNDS.map((rd) => {
                      const race = raceByRoundForTeams.get(rd);
                      const done = Boolean(race && (race.status === 'completed' || race.results.length > 0));
                      return (
                        <th
                          key={rd}
                          title={race ? `R${rd} · ${race.name} (${race.track})` : `Rennen ${rd}`}
                          className={`px-1.5 py-3 text-center font-mono font-semibold w-10 border-l border-white/[0.04] ${
                            done ? 'text-white border-b-2 border-b-[#EAB308]/75' : 'text-slate-500'
                          }`}
                        >
                          <div>R{rd}</div>
                          {race?.countryCode && (
                            <div className="mt-0.5 flex justify-center">
                              <CountryFlag code={race.countryCode} alt={race.name} className="w-4 h-2.5" />
                            </div>
                          )}
                        </th>
                      );
                    })}
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap border-l border-white/[0.08] min-w-[108px]">
                      Rennziele
                    </th>
                    <th className="px-3.5 py-3 font-semibold whitespace-nowrap border-l border-white/[0.08] min-w-[180px]">
                      Saisonziel (Ende)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {filteredTeamRows.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="px-4 py-8 text-center text-slate-500">
                        Keine Teams für den aktuellen Filter gefunden.
                      </td>
                    </tr>
                  ) : (
                    filteredTeamRows.map((row) => (
                      <tr key={row.team.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="px-3.5 py-2.5 sticky left-0 bg-[#0D1318] z-10">
                          <div className="flex items-center gap-2 max-w-[170px]">
                            <TeamColorBar
                              color={row.team.color}
                              className="w-1 h-7 rounded-full shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">{row.team.name}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {row.team.principal || 'Teamchef offen'}
                                {row.kwmPos && completedRoundsCount > 0 ? ` · KWM P${row.kwmPos}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="space-y-1">
                            {isAdminMode ? (
                              <select
                                value={row.sponsorName}
                                onChange={(e) =>
                                  void setTeamSponsor(row.team.id, e.target.value, activeSeason.id)
                                }
                                aria-label={`Team-Sponsor für ${row.team.name}`}
                                className="w-full max-w-[220px] px-2.5 py-1 text-xs rounded-lg bg-[#090E13] border border-white/15 text-white focus:outline-none focus:border-[#EAB308]"
                              >
                                <option value="">— Kein Team-Sponsor —</option>
                                {TEAM_SPONSORS.map((sp) => (
                                  <option key={sp.id} value={sp.name}>
                                    {sp.name} (Sofort {formatCompactEuro(sp.upfrontPayment)})
                                  </option>
                                ))}
                              </select>
                            ) : row.sponsorName ? (
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                <span>{row.sponsorName}</span>
                                <span className="font-mono text-[10px] text-slate-400 font-normal">
                                  +{formatCompactEuro(row.raceBonus)}/R
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-500 italic">Noch kein Team-Sponsor</span>
                            )}
                            {row.sponsorName && (
                              <div className="text-[10px] text-slate-400 leading-snug">
                                Rennziel: {row.raceGoalsText}
                              </div>
                            )}
                          </div>
                        </td>

                        {row.cells.map((cell, idx) => renderMatrixCell(cell, idx + 1))}

                        <td className="px-3 py-2.5 text-right border-l border-white/[0.08] whitespace-nowrap">
                          {row.sponsorName ? (
                            <div>
                              <div className="font-mono font-semibold text-white">
                                {row.hits}
                                <span className="text-slate-500 font-normal">/{row.started}</span>
                              </div>
                              <div className="font-mono text-[10px] text-[#4ADE80]">
                                {row.earnedRaceBonus > 0 ? `+${formatCompactEuro(row.earnedRaceBonus)}` : '0 €'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 border-l border-white/[0.08]">
                          {row.sponsorName ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <SeasonGoalBadge evalResult={row.seasonEval} hasSponsor />
                                <span className="font-mono text-[10px] text-[#FDE047]">
                                  +{formatCompactEuro(row.seasonBonus)}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-300 font-mono">
                                {row.seasonEval.progressLabel}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate max-w-[190px]" title={row.seasonGoalText}>
                                Ziel: {row.seasonGoalText}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                <Check className="w-3.5 h-3.5" /> Rennziel erreicht
              </span>
              <span className="inline-flex items-center gap-1 text-[#F87171]">
                <X className="w-3.5 h-3.5" /> Rennziel verfehlt
              </span>
              <span className="text-slate-400 font-mono">— Kein Auto gestartet</span>
              <span className="text-slate-500 font-mono">· Ausstehend / kein Sponsor</span>
            </div>
            <span>Sofortzahlungen &amp; Prämien werden automatisch aus dem Regelwerk übernommen.</span>
          </div>
        </div>
      )}

      {/* TAB 3: RENNTAG-CHECK (R1-R12) + SAISONZIEL-ABSCHLUSS */}
      {tab === 'raceday' && (
        <div className="space-y-6">
          {/* 12-Race Picker Strip */}
          <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Renntag auswählen (Rennen 1–12)
                </h3>
                <p className="text-xs text-slate-400">
                  Klicke auf einen Renntag, um direkt alle erreichten &amp; verfehlten Fahrer- und Team-Rennziele zu sehen.
                </p>
              </div>
              {selectedRaceObj && (
                <div className="flex items-center gap-2 text-xs text-slate-200 font-medium">
                  {selectedRaceObj.countryCode && (
                    <CountryFlag
                      code={selectedRaceObj.countryCode}
                      alt={selectedRaceObj.name}
                      className="w-5 h-3.5"
                    />
                  )}
                  <span>
                    R{selectedRaceObj.round} · {selectedRaceObj.name}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
              {ROUNDS.map((rd) => {
                const race = raceByRoundForTeams.get(rd);
                const done = Boolean(race && (race.status === 'completed' || race.results.length > 0));
                const active = selectedRound === rd;
                return (
                  <button
                    key={rd}
                    type="button"
                    onClick={() => setSelectedRound(rd)}
                    className={`rounded-lg border px-2 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#06B6D4]/20 border-[#06B6D4] text-white'
                        : done
                          ? 'bg-[#090E13] border-white/12 text-slate-200 hover:border-white/30'
                          : 'bg-[#090E13]/50 border-white/[0.05] text-slate-500 hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-bold">R{rd}</span>
                      {done && <CheckCircle2 className="w-3 h-3 text-[#4ADE80] shrink-0" />}
                    </div>
                    <div className="text-[10px] truncate mt-0.5 text-slate-400">
                      {race?.name?.replace(/\s*GP$/i, '') ?? 'Offen'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Race Day Results: Drivers & Teams side-by-side */}
          {(() => {
            const driverHits = driverRows.filter(
              (r) => r.cells[selectedRoundIdx]?.kind === 'hit'
            );
            const driverMisses = driverRows.filter(
              (r) => r.cells[selectedRoundIdx]?.kind === 'miss'
            );
            const teamHits = teamRows.filter(
              (r) => r.cells[selectedRoundIdx]?.kind === 'hit'
            );
            const teamMisses = teamRows.filter(
              (r) => r.cells[selectedRoundIdx]?.kind === 'miss'
            );
            const roundCompleted = Boolean(
              selectedRaceObj &&
                (selectedRaceObj.status === 'completed' || selectedRaceObj.results.length > 0)
            );

            return (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {/* Driver Race Day Card */}
                <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] overflow-hidden">
                  <div className="px-4 py-3 bg-[#090E13] border-b border-white/[0.08] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-[#22D3EE]" />
                      <h3 className="font-display text-lg font-bold text-white">
                        Fahrer-Sponsoren · R{selectedRound}
                      </h3>
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      <span className="text-[#4ADE80] font-semibold">{driverHits.length} erreicht</span>
                      <span className="text-slate-600 mx-1.5">·</span>
                      <span className="text-[#F87171]">{driverMisses.length} verfehlt</span>
                    </div>
                  </div>

                  {!roundCompleted ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Rennen {selectedRound} wurde noch nicht ausgewertet. Sobald Ergebnisse gespeichert sind, erscheinen hier alle Fahrer-Rennziele automatisch.
                    </div>
                  ) : driverHits.length === 0 && driverMisses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Keine gestarteten Fahrer mit hinterlegtem Sponsor in R{selectedRound}.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.06] text-xs">
                      {driverHits.map((r) => {
                        const cell = r.cells[selectedRoundIdx];
                        return (
                          <div
                            key={r.driver.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#4ADE80]/[0.04]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openDriverProfile(r.driver.id)}
                                  className="font-semibold text-white hover:text-[#22D3EE] truncate block cursor-pointer"
                                >
                                  {r.driver.name}{' '}
                                  <span className="text-slate-400 font-normal">· {r.sponsorName}</span>
                                </button>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {cell.kind === 'hit' ? cell.detail : ''}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono font-semibold text-[#4ADE80] shrink-0 tabular-nums">
                              +{formatCurrency(r.raceBonus)}
                            </span>
                          </div>
                        );
                      })}
                      {driverMisses.map((r) => {
                        const cell = r.cells[selectedRoundIdx];
                        return (
                          <div
                            key={r.driver.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <XCircle className="w-4 h-4 text-[#F87171]/80 shrink-0" />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openDriverProfile(r.driver.id)}
                                  className="font-medium text-slate-200 hover:text-[#22D3EE] truncate block cursor-pointer"
                                >
                                  {r.driver.name}{' '}
                                  <span className="text-slate-500 font-normal">· {r.sponsorName}</span>
                                </button>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {cell.kind === 'miss' ? cell.detail : ''} · Ziel: {r.raceGoalsText}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-slate-500 shrink-0">0 €</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Team Race Day Card */}
                <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] overflow-hidden">
                  <div className="px-4 py-3 bg-[#090E13] border-b border-white/[0.08] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#FDE047]" />
                      <h3 className="font-display text-lg font-bold text-white">
                        Team-Sponsoren · R{selectedRound}
                      </h3>
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      <span className="text-[#4ADE80] font-semibold">{teamHits.length} erreicht</span>
                      <span className="text-slate-600 mx-1.5">·</span>
                      <span className="text-[#F87171]">{teamMisses.length} verfehlt</span>
                    </div>
                  </div>

                  {!roundCompleted ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Rennen {selectedRound} wurde noch nicht ausgewertet. Sobald Ergebnisse gespeichert sind, erscheinen hier alle Team-Rennziele automatisch.
                    </div>
                  ) : teamHits.length === 0 && teamMisses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Keine Teams mit hinterlegtem Team-Sponsor in R{selectedRound}.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.06] text-xs">
                      {teamHits.map((r) => {
                        const cell = r.cells[selectedRoundIdx];
                        return (
                          <div
                            key={r.team.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#4ADE80]/[0.04]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                              <TeamColorBar color={r.team.color} className="w-1 h-7 rounded-full shrink-0" />
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {r.team.name}{' '}
                                  <span className="text-[#FDE047] font-normal">· {r.sponsorName}</span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {cell.kind === 'hit' ? cell.detail : ''}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono font-semibold text-[#4ADE80] shrink-0 tabular-nums">
                              +{formatCurrency(r.raceBonus)}
                            </span>
                          </div>
                        );
                      })}
                      {teamMisses.map((r) => {
                        const cell = r.cells[selectedRoundIdx];
                        return (
                          <div
                            key={r.team.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <XCircle className="w-4 h-4 text-[#F87171]/80 shrink-0" />
                              <TeamColorBar color={r.team.color} className="w-1 h-7 rounded-full shrink-0" />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-200 truncate">
                                  {r.team.name}{' '}
                                  <span className="text-slate-500 font-normal">· {r.sponsorName}</span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {cell.kind === 'miss' ? cell.detail : ''}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-slate-500 shrink-0">0 €</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Season-End Sponsor Goal Finale Summary */}
          <div className="rounded-xl bg-[#0D1318] border border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3.5 bg-[#090E13] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#EAB308]" />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Sponsor-Saisonziel · Abschlussübersicht ({completedRoundsCount}/12 Rennen)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Wer hat sein Sponsor-Saisonziel bereits sicher erreicht, wer liegt auf Kurs und wer verfehlt es?
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
              {/* Driver Season Goals */}
              <div className="p-4 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#22D3EE]">
                  Fahrer-Saisonziele
                </div>
                {driverRows.filter((r) => Boolean(r.sponsorId)).length === 0 ? (
                  <div className="text-xs text-slate-500 py-4">Noch keine Fahrersponsoren hinterlegt.</div>
                ) : (
                  <div className="divide-y divide-white/[0.05] text-xs tabular-nums">
                    {[...driverRows]
                      .filter((r) => Boolean(r.sponsorId))
                      .sort(
                        (a, b) =>
                          STATUS_SORT_ORDER[a.seasonEval.status] -
                            STATUS_SORT_ORDER[b.seasonEval.status] ||
                          b.seasonBonus - a.seasonBonus
                      )
                      .map((r) => (
                        <div
                          key={r.driver.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openDriverProfile(r.driver.id)}
                              className="font-semibold text-white hover:text-[#22D3EE] truncate block cursor-pointer"
                            >
                              {r.driver.name}{' '}
                              <span className="text-slate-400 font-normal">· {r.sponsorName}</span>
                            </button>
                            <div className="text-[11px] text-slate-400">
                              {r.seasonGoalText} ·{' '}
                              <span className="font-mono text-slate-300">{r.seasonEval.progressLabel}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <SeasonGoalBadge evalResult={r.seasonEval} hasSponsor />
                            <div className="font-mono text-[10px] text-[#FDE047] mt-0.5">
                              {r.seasonEval.achieved ? `+${formatCurrency(r.seasonBonus)}` : formatCurrency(r.seasonBonus)}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Team Season Goals */}
              <div className="p-4 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#FDE047]">
                  Team-Saisonziele
                </div>
                {teamRows.filter((r) => Boolean(r.sponsorName)).length === 0 ? (
                  <div className="text-xs text-slate-500 py-4">
                    Noch keine Team-Sponsoren für {activeSeason.name} eingetragen.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05] text-xs tabular-nums">
                    {[...teamRows]
                      .filter((r) => Boolean(r.sponsorName))
                      .sort(
                        (a, b) =>
                          STATUS_SORT_ORDER[a.seasonEval.status] -
                            STATUS_SORT_ORDER[b.seasonEval.status] ||
                          b.seasonBonus - a.seasonBonus
                      )
                      .map((r) => (
                        <div
                          key={r.team.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamColorBar color={r.team.color} className="w-1 h-7 rounded-full shrink-0" />
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">
                                {r.team.name}{' '}
                                <span className="text-[#FDE047] font-normal">· {r.sponsorName}</span>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {r.seasonGoalText} ·{' '}
                                <span className="font-mono text-slate-300">{r.seasonEval.progressLabel}</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <SeasonGoalBadge evalResult={r.seasonEval} hasSponsor />
                            <div className="font-mono text-[10px] text-[#FDE047] mt-0.5">
                              {r.seasonEval.achieved ? `+${formatCurrency(r.seasonBonus)}` : formatCurrency(r.seasonBonus)}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
