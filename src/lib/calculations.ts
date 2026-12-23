import {
  ConstructorStandingRow,
  ComputedDriverStats,
  Driver,
  DriverStandingRow,
  License,
  MarketHistoryPoint,
  Penalty,
  Race,
  RaceResultEntry,
  Season,
  SettingsSnapshot,
  Team,
} from './types';

export const POINTS_SYSTEM: number[] = [25, 21, 18, 15, 13, 11, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getPointsForPosition(finishPos: number, dnf: boolean, dsq: boolean, _fastestLap: boolean): number {
  if (dnf || dsq) return 0;
  return finishPos >= 1 && finishPos <= POINTS_SYSTEM.length ? POINTS_SYSTEM[finishPos - 1] : 0;
}

/**
 * Calculates the performance score of a single driver result strictly using
 * the provided SettingsSnapshot (immutable per race).
 */
export function calculateRacePerformance(
  result: Pick<
    RaceResultEntry,
    'finishPos' | 'gridPos' | 'dnf' | 'dsq' | 'fastestLap' | 'dotd' | 'cleanestDriver' | 'penaltySec' | 'teamId'
  >,
  snapshot: SettingsSnapshot
): { performanceScore: number; rawPerformanceScore: number; carFactorUsed: number } {
  const posDelta = result.gridPos - result.finishPos;
  let raw = 100 - (result.finishPos - 1) * 4.3 + posDelta * 0.9;
  if (result.fastestLap) raw += 2.5;
  if (result.dotd) raw += 3.0;
  if (result.cleanestDriver) raw += 2.0;
  if (result.penaltySec > 0) raw -= Math.min(8, result.penaltySec * 0.45);
  if (result.dnf) raw -= 16;
  if (result.dsq) raw -= 28;
  const uncappedRaw = Math.round(raw * 10) / 10;
  const rawPerformanceScore = Math.round(clamp(raw, 38, 100) * 10) / 10;

  if (!snapshot.realisticPerformance) {
    return {
      performanceScore: rawPerformanceScore,
      rawPerformanceScore,
      carFactorUsed: 1.0,
    };
  }

  const carFactor = snapshot.teamFactors[result.teamId] ?? 1.0;
  // Stronger car (>1.0) gets slightly normalized down; weaker car (<1.0) gets boosted up.
  // Car adjustment is applied to the uncapped raw value so strong races in top cars aren't penalized twice.
  const carAdjustment = (1.0 - carFactor) * 45;
  const adjusted = Math.round(clamp(uncappedRaw + carAdjustment, 40, 100) * 10) / 10;

  return {
    performanceScore: adjusted,
    rawPerformanceScore,
    carFactorUsed: carFactor,
  };
}

/**
 * Returns true if the driver is actively participating in the current season
 * (neither archived nor marked "Nicht verfügbar").
 */
export function isDriverActiveInSeason(driver: Driver): boolean {
  if (driver.archived) return false;
  if (driver.status === 'Nicht verfügbar') return false;
  if (driver.seasonRole === 'Nicht verfügbar') return false;
  return true;
}

export function getDriverStandings(
  seasonId: string,
  races: Race[],
  drivers: Driver[],
  teams: Team[],
  division?: number, // undefined => all divisions combined
  licenses?: License[],
  penalties?: Penalty[],
  options?: { archivedSeason?: boolean }
): DriverStandingRow[] {
  const relevantRaces = races
    .filter(
      (r) =>
        r.seasonId === seasonId &&
        r.status === 'completed' &&
        (division === undefined || r.division === division)
    )
    .sort((a, b) => a.round - b.round || a.date.localeCompare(b.date));

  const hasCompletedRacesInSeason = relevantRaces.length > 0;
  const isArchivedSeason = Boolean(options?.archivedSeason);

  const map = new Map<
    string,
    {
      points: number;
      wins: number;
      podiums: number;
      poles: number;
      fastestLaps: number;
      races: number;
      finishSum: number;
      ratingSum: number;
      lastTeamId: string;
      teamRaceCounts: Record<string, number>;
      teamPoints: Record<string, number>;
    }
  >();

  // Only pre-populate current active roster for non-archived seasons (archived seasons show strictly their actual participants)
  if (!isArchivedSeason) {
    drivers.forEach((d) => {
      if (!isDriverActiveInSeason(d)) return;
      if (division === undefined || d.division === division) {
        map.set(d.id, {
          points: 0,
          wins: 0,
          podiums: 0,
          poles: 0,
          fastestLaps: 0,
          races: 0,
          finishSum: 0,
          ratingSum: 0,
          lastTeamId: '',
          teamRaceCounts: {},
          teamPoints: {},
        });
      }
    });
  }

  relevantRaces.forEach((race) => {
    race.results.forEach((res) => {
      if (!map.has(res.driverId)) {
        map.set(res.driverId, {
          points: 0,
          wins: 0,
          podiums: 0,
          poles: 0,
          fastestLaps: 0,
          races: 0,
          finishSum: 0,
          ratingSum: 0,
          lastTeamId: '',
          teamRaceCounts: {},
          teamPoints: {},
        });
      }
      const stat = map.get(res.driverId)!;
      stat.points += res.points;
      stat.races += 1;
      stat.finishSum += res.finishPos;
      stat.ratingSum += res.performanceScore;
      if (res.teamId) {
        stat.lastTeamId = res.teamId;
        stat.teamRaceCounts[res.teamId] = (stat.teamRaceCounts[res.teamId] ?? 0) + 1;
        stat.teamPoints[res.teamId] = (stat.teamPoints[res.teamId] ?? 0) + res.points;
      }
      if (!res.dnf && !res.dsq && res.finishPos === 1) stat.wins += 1;
      if (!res.dnf && !res.dsq && res.finishPos <= 3) stat.podiums += 1;
      if (res.gridPos === 1) stat.poles += 1;
      if (res.fastestLap) stat.fastestLaps += 1;
    });
  });

  // Determine each driver's primary team (most starts in this season/division) and up to 2 Stammfahrer per team
  const primaryTeamByDriver = new Map<string, string>();
  map.forEach((stat, driverId) => {
    const teamEntries = Object.entries(stat.teamRaceCounts);
    if (teamEntries.length > 0) {
      teamEntries.sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        const ptsDiff = (stat.teamPoints[b[0]] ?? 0) - (stat.teamPoints[a[0]] ?? 0);
        if (ptsDiff !== 0) return ptsDiff;
        if (a[0] === stat.lastTeamId) return -1;
        if (b[0] === stat.lastTeamId) return 1;
        return 0;
      });
      primaryTeamByDriver.set(driverId, teamEntries[0][0]);
    }
  });

  // Assign at most MAX_DRIVERS_PER_TEAM_PER_DIVISION (2) Stammfahrer per team for seasons with completed races
  const regularTeamByDriver = new Map<string, string>();
  if (hasCompletedRacesInSeason) {
    const candidatesByTeam = new Map<string, Array<{ driverId: string; starts: number; points: number }>>();
    primaryTeamByDriver.forEach((teamId, driverId) => {
      const stat = map.get(driverId);
      if (!stat) return;
      const list = candidatesByTeam.get(teamId) ?? [];
      list.push({
        driverId,
        starts: stat.teamRaceCounts[teamId] ?? 0,
        points: stat.teamPoints[teamId] ?? 0,
      });
      candidatesByTeam.set(teamId, list);
    });

    candidatesByTeam.forEach((candidates, teamId) => {
      candidates.sort((a, b) => b.starts - a.starts || b.points - a.points);
      candidates.slice(0, MAX_DRIVERS_PER_TEAM_PER_DIVISION).forEach((cand) => {
        regularTeamByDriver.set(cand.driverId, teamId);
      });
    });
  }

  const deductionMap = new Map<string, number>();
  (penalties ?? []).forEach((p) => {
    if (p.seasonId !== seasonId || p.status !== 'Bestätigt') return;
    if (division !== undefined && p.division !== division) return;
    const ded = Math.max(0, p.wmPointsDeduction ?? 0);
    if (ded <= 0) return;
    deductionMap.set(p.driverId, (deductionMap.get(p.driverId) ?? 0) + ded);
  });

  const rows: DriverStandingRow[] = [];
  map.forEach((stat, driverId) => {
    const driver = drivers.find((d) => d.id === driverId);
    if (!driver) return;
    if (isArchivedSeason && stat.races === 0) return;
    if (division !== undefined && stat.races === 0 && driver.division !== division) return;
    const lic = licenses?.find((l) => l.driverId === driverId && l.seasonId === seasonId);
    // Season-scoped license check: never let a future season's driver.licensed=false zero out a completed season!
    const licRevoked =
      lic !== undefined
        ? Boolean(lic.onlyTeamPoints) && !(seasonId === 's02-26' && lic.status === 'Verwarnung')
        : hasCompletedRacesInSeason
        ? seasonId === 's02-26' && driverId === 'd-taikudo'
        : driver.licensed === false;
    const onlyTeamPoints = licRevoked;
    const licensed = !onlyTeamPoints;
    const wmDeduction = deductionMap.get(driverId) ?? 0;
    const rawPoints = stat.points;
    const netPoints = rawPoints - wmDeduction;

    let effectiveTeamId = '';
    let isSeasonSubstitute = false;
    let substituteTeams: Team[] | undefined;

    if (stat.races > 0) {
      if (isArchivedSeason) {
        // Archived seasons: strictly 2 Stammfahrer per team from race starts; 3rd/4th fill-ins are Ersatzfahrer (Free Agent)
        const regTeamId = regularTeamByDriver.get(driverId);
        if (regTeamId) {
          effectiveTeamId = regTeamId;
        } else {
          isSeasonSubstitute = true;
          const subIds = Object.entries(stat.teamRaceCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([tid]) => tid);
          substituteTeams = subIds
            .map((tid) => teams.find((t) => t.id === tid))
            .filter((t): t is Team => Boolean(t));
        }
      } else {
        // Active season: contracted Teamfahrer keep their cockpit; Free Agents / Ersatzfahrer filling in remain marked as Ersatz
        const isContractedRegular =
          driver.status === 'Teamfahrer' &&
          Boolean(driver.teamId) &&
          driver.seasonRole !== 'Ersatzfahrer';
        if (isContractedRegular) {
          effectiveTeamId = driver.teamId;
        } else {
          isSeasonSubstitute = true;
          const subIds = Object.entries(stat.teamRaceCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([tid]) => tid);
          substituteTeams = subIds
            .map((tid) => teams.find((t) => t.id === tid))
            .filter((t): t is Team => Boolean(t));
        }
      }
    } else {
      effectiveTeamId = driver.status === 'Teamfahrer' ? driver.teamId : '';
    }

    const team = effectiveTeamId ? teams.find((t) => t.id === effectiveTeamId) : undefined;
    rows.push({
      position: 0,
      driver,
      team,
      points: onlyTeamPoints ? 0 : netPoints,
      rawPoints,
      wmDeduction,
      wins: stat.wins,
      podiums: stat.podiums,
      poles: stat.poles,
      fastestLaps: stat.fastestLaps,
      races: stat.races,
      avgFinish: stat.races > 0 ? Math.round((stat.finishSum / stat.races) * 10) / 10 : 0,
      avgRating: stat.races > 0 ? Math.round((stat.ratingSum / stat.races) * 10) / 10 : driver.baseOvr,
      gapToLeader: 0,
      licensed,
      onlyTeamPoints,
      isSeasonSubstitute,
      substituteTeams,
    });
  });

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    return b.driver.baseOvr - a.driver.baseOvr;
  });

  const leaderPts = rows[0]?.points ?? 0;
  return rows.map((row, idx) => ({
    ...row,
    position: idx + 1,
    gapToLeader: leaderPts - row.points,
  }));
}

export function getConstructorStandings(
  seasonId: string,
  races: Race[],
  drivers: Driver[],
  teams: Team[],
  division?: number
): ConstructorStandingRow[] {
  const relevantRaces = races.filter(
    (r) =>
      r.seasonId === seasonId &&
      r.status === 'completed' &&
      (division === undefined || r.division === division)
  );

  const map = new Map<
    string,
    {
      points: number;
      wins: number;
      podiums: number;
      driverIds: Set<string>;
      driverPoints: Map<string, number>;
      driverRaces: Map<string, number>;
    }
  >();
  teams.forEach((t) =>
    map.set(t.id, {
      points: 0,
      wins: 0,
      podiums: 0,
      driverIds: new Set(),
      driverPoints: new Map(),
      driverRaces: new Map(),
    })
  );

  // Track each driver's starts across teams so a 1-race loan from another team isn't listed as Stammfahrer
  const driverTeamStarts = new Map<string, Record<string, number>>();

  relevantRaces.forEach((race) => {
    race.results.forEach((res) => {
      if (!res.teamId) return;
      if (!map.has(res.teamId)) {
        map.set(res.teamId, {
          points: 0,
          wins: 0,
          podiums: 0,
          driverIds: new Set(),
          driverPoints: new Map(),
          driverRaces: new Map(),
        });
      }
      const entry = map.get(res.teamId)!;
      entry.points += res.points;
      entry.driverIds.add(res.driverId);
      entry.driverPoints.set(res.driverId, (entry.driverPoints.get(res.driverId) ?? 0) + res.points);
      entry.driverRaces.set(res.driverId, (entry.driverRaces.get(res.driverId) ?? 0) + 1);
      if (!res.dnf && !res.dsq && res.finishPos === 1) entry.wins += 1;
      if (!res.dnf && !res.dsq && res.finishPos <= 3) entry.podiums += 1;

      const dMap = driverTeamStarts.get(res.driverId) ?? {};
      dMap[res.teamId] = (dMap[res.teamId] ?? 0) + 1;
      driverTeamStarts.set(res.driverId, dMap);
    });
  });

  const primaryTeamForDriver = new Map<string, string>();
  driverTeamStarts.forEach((counts, driverId) => {
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (top) primaryTeamForDriver.set(driverId, top[0]);
  });

  const hasCompletedRaces = relevantRaces.length > 0;

  const rows: ConstructorStandingRow[] = teams.map((team) => {
    const stat = map.get(team.id) ?? {
      points: 0,
      wins: 0,
      podiums: 0,
      driverIds: new Set<string>(),
      driverPoints: new Map<string, number>(),
      driverRaces: new Map<string, number>(),
    };

    const allParticipants = drivers
      .filter((d) => stat.driverIds.has(d.id))
      .sort(
        (a, b) =>
          (stat.driverRaces.get(b.id) ?? 0) - (stat.driverRaces.get(a.id) ?? 0) ||
          (stat.driverPoints.get(b.id) ?? 0) - (stat.driverPoints.get(a.id) ?? 0)
      );

    // Primary Stammfahrer: drivers whose main team in this season/division was this team (max 2)
    const primaryCandidates = allParticipants.filter((d) => primaryTeamForDriver.get(d.id) === team.id);
    const regularDrivers = primaryCandidates.slice(0, MAX_DRIVERS_PER_TEAM_PER_DIVISION);
    const regularIdSet = new Set(regularDrivers.map((d) => d.id));
    const substituteDrivers = allParticipants.filter((d) => !regularIdSet.has(d.id));

    const currentTeamDrivers = drivers.filter(
      (d) =>
        isDriverActiveInSeason(d) &&
        d.teamId === team.id &&
        (division === undefined || d.division === division)
    );

    // Strictly use actual season race participants once races exist so future-season transfers never overwrite historical teams
    const teamDrivers = hasCompletedRaces
      ? regularDrivers.length > 0
        ? regularDrivers
        : allParticipants.slice(0, MAX_DRIVERS_PER_TEAM_PER_DIVISION)
      : currentTeamDrivers;

    return {
      position: 0,
      team,
      points: stat.points,
      rawPoints: stat.points,
      wmDeduction: 0,
      wins: stat.wins,
      podiums: stat.podiums,
      drivers: teamDrivers,
      substituteDrivers: hasCompletedRaces ? substituteDrivers : [],
      gapToLeader: 0,
    };
  });

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.podiums - a.podiums;
  });

  const leaderPts = rows[0]?.points ?? 0;
  return rows.map((row, idx) => ({
    ...row,
    position: idx + 1,
    gapToLeader: leaderPts - row.points,
  }));
}

export function computeDriverStats(
  driver: Driver,
  races: Race[],
  penalties: Penalty[],
  seasonId?: string
): ComputedDriverStats {
  const completedRaces = races
    .filter((r) => r.status === 'completed' && (!seasonId || r.seasonId === seasonId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round);

  const entries: { race: Race; res: RaceResultEntry }[] = [];
  completedRaces.forEach((race) => {
    const res = race.results.find((item) => item.driverId === driver.id);
    if (res) entries.push({ race, res });
  });

  let wins = 0;
  let podiums = 0;
  let p4to6 = 0;
  let p7to10 = 0;
  let poles = 0;
  let top3Starts = 0;
  let startSum = 0;
  let finishSum = 0;
  let fastestLaps = 0;
  let dotdCount = 0;
  let grandSlams = 0;
  let biggestGain = 0;
  let netPositions = 0;
  let longestWinStreak = 0;
  let currentStreak = 0;
  let dnfs = 0;
  let dsqs = 0;
  let ratingSum = 0;
  let totalPoints = 0;

  entries.forEach(({ res }) => {
    totalPoints += res.points;
    startSum += res.gridPos;
    finishSum += res.finishPos;
    ratingSum += res.performanceScore;
    if (res.gridPos === 1) poles += 1;
    if (res.gridPos <= 3) top3Starts += 1;
    if (res.fastestLap) fastestLaps += 1;
    if (res.dotd) dotdCount += 1;

    if (res.dnf) {
      dnfs += 1;
      currentStreak = 0;
    } else if (res.dsq) {
      dsqs += 1;
      currentStreak = 0;
    } else {
      const gain = res.gridPos - res.finishPos;
      netPositions += gain;
      if (gain > biggestGain) biggestGain = gain;

      if (res.finishPos === 1) {
        wins += 1;
        currentStreak += 1;
        if (currentStreak > longestWinStreak) longestWinStreak = currentStreak;
        if (res.gridPos === 1 && res.fastestLap) grandSlams += 1;
      } else {
        currentStreak = 0;
      }
      if (res.finishPos <= 3) podiums += 1;
      else if (res.finishPos <= 6) p4to6 += 1;
      else if (res.finishPos <= 10) p7to10 += 1;
    }
  });

  const driverPenalties = penalties.filter(
    (p) => p.driverId === driver.id && p.status !== 'Aufgehoben' && (!seasonId || p.seasonId === seasonId)
  );
  const wmDeduction = driverPenalties
    .filter((p) => p.status === 'Bestätigt')
    .reduce((sum, p) => sum + Math.max(0, p.wmPointsDeduction ?? 0), 0);
  const rawPoints = totalPoints;
  const netPoints = rawPoints - wmDeduction;

  const racesCount = entries.length;
  const finishRate = racesCount > 0 ? Math.round(((racesCount - dnfs - dsqs) / racesCount) * 100) : 100;
  const avgRating = racesCount > 0 ? Math.round((ratingSum / racesCount) * 10) / 10 : driver.baseOvr;
  const computedOvr = Math.round(
    clamp(driver.pace * 0.34 + driver.racecraft * 0.32 + driver.consistency * 0.22 + driver.experience * 0.12, 40, 100)
  );

  return {
    races: racesCount,
    wins,
    podiums,
    p4to6,
    p7to10,
    poles,
    top3Starts,
    avgStart: racesCount > 0 ? Math.round((startSum / racesCount) * 10) / 10 : 0,
    avgFinish: racesCount > 0 ? Math.round((finishSum / racesCount) * 10) / 10 : 0,
    fastestLaps,
    dotdCount,
    grandSlams,
    biggestGain,
    netPositions,
    longestWinStreak,
    dnfs,
    dsqs,
    penaltiesCount: driverPenalties.length,
    finishRate,
    avgRating,
    totalPoints: netPoints,
    rawPoints,
    wmDeduction,
    computedOvr,
  };
}

export function formatCurrency(value: number): string {
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('de-DE', {
    maximumFractionDigits: 0,
  }).format(abs);
  return `${value < 0 ? '-' : ''}${formatted} €`;
}

export function formatMarketValue(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2).replace('.', ',')} Mio. €`;
  }
  return formatCurrency(value);
}

export function formatDateDE(iso: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function parseLocalDateTimeMs(dateTimeStr?: string): number | null {
  if (!dateTimeStr || !dateTimeStr.trim()) return null;
  const clean = dateTimeStr.trim();
  // Match YYYY-MM-DDTHH:mm (local time)
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) {
    const [, y, mo, d, hh, mm] = m;
    const ms = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), 0, 0).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  const parsed = Date.parse(clean);
  return Number.isNaN(parsed) ? null : parsed;
}

export function isPastRegistrationDeadline(deadline?: string, referenceIso?: string): boolean {
  const deadlineMs = parseLocalDateTimeMs(deadline);
  if (deadlineMs === null) return false;
  const refMs = referenceIso ? Date.parse(referenceIso) : Date.now();
  if (Number.isNaN(refMs)) return false;
  return refMs > deadlineMs;
}

export function formatDateTimeDE(dateTimeStr?: string): string {
  if (!dateTimeStr || !dateTimeStr.trim()) return 'Kein Limit';
  const m = dateTimeStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) {
    const [, y, mo, d, hh, mm] = m;
    return `${d}.${mo}.${y} · ${hh}:${mm} Uhr`;
  }
  return dateTimeStr;
}

export const COUNTRY_FLAG_IMAGES: Record<string, string> = {
  DE: '/assets/aistudio/83400e98-0d3e-4046-bc2a-57cfb86a6da6_02300db6.png',
  IN: '/assets/aistudio/Indien_Flagge_5b5ce2ae.png',
  NL: '/assets/aistudio/Holland_Flagge_94ad21c0.png',
  JP: '/assets/aistudio/Flagge_Japan_7c34d5b7.png',
  TH: '/assets/aistudio/Thailand_Flagge_9b2dbbd6.png',
  JM: '/assets/aistudio/Jamaika_Flagge_bd3f8e97.png',
  BE: '/assets/aistudio/Belgien_Flagge_35e8b0ea.png',
  IT: '/assets/aistudio/Italien_Flagge_1572e378.png',
  AT: '/assets/aistudio/_sterreich-Flagge_c5e89d69.png',
  CH: '/assets/aistudio/Schweiz-Flagge_b3ec56fe.png',
  DK: '/assets/aistudio/D_nemark-Flagge_090419d4.png',
  SE: '/assets/aistudio/Schweden-Flagge_071f7300.png',
  ES: '/assets/aistudio/Spanien-Flagge_bf76ecc5.png',
  GB: '/assets/aistudio/GB-Flagge_ba2f4344.png',
  UK: '/assets/aistudio/GB-Flagge_ba2f4344.png',
  PL: '/assets/aistudio/Polen-Flagge_84b2fe2f.png',
  NO: '/assets/aistudio/Norwegen-Flagge_033d2b3a.png',
  US: '/assets/aistudio/image_690ae19c.png',
  FR: '/assets/aistudio/image_863be13d.png',
  BR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23009C3B'/%3E%3Cpolygon points='30,5 54,20 30,35 6,20' fill='%23FFDF00'/%3E%3Ccircle cx='30' cy='20' r='9' fill='%23002776'/%3E%3Cpath d='M21.4 18.2 C26.5 16.4 33.8 17.6 38.7 21.4' fill='none' stroke='%23FFFFFF' stroke-width='2.1'/%3E%3C/svg%3E",
  PA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='30' height='20' fill='%23FFFFFF'/%3E%3Crect x='30' width='30' height='20' fill='%23DA121A'/%3E%3Crect y='20' width='30' height='20' fill='%23072357'/%3E%3Crect x='30' y='20' width='30' height='20' fill='%23FFFFFF'/%3E%3Cpolygon points='15,5 16.5,9.2 21,9.2 17.3,11.8 18.7,16 15,13.4 11.3,16 12.7,11.8 9,9.2 13.5,9.2' fill='%23072357'/%3E%3Cpolygon points='45,25 46.5,29.2 51,29.2 47.3,31.8 48.7,36 45,33.4 41.3,36 42.7,31.8 39,29.2 43.5,29.2' fill='%23DA121A'/%3E%3C/svg%3E",
  TR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23E30A17'/%3E%3Ccircle cx='24' cy='20' r='10' fill='%23FFFFFF'/%3E%3Ccircle cx='26.8' cy='20' r='8' fill='%23E30A17'/%3E%3Cpolygon points='35,20 38.2,21.1 38.2,24.4 40.2,21.7 43.3,22.7 41.4,20 43.3,17.3 40.2,18.3 38.2,15.6 38.2,18.9' fill='%23FFFFFF'/%3E%3C/svg%3E",
  FI: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23FFFFFF'/%3E%3Crect x='16' width='10' height='40' fill='%23003580'/%3E%3Crect y='15' width='60' height='10' fill='%23003580'/%3E%3C/svg%3E",
  IE: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='20' height='40' fill='%23169B62'/%3E%3Crect x='20' width='20' height='40' fill='%23FFFFFF'/%3E%3Crect x='40' width='20' height='40' fill='%23FF883E'/%3E%3C/svg%3E",
  LU: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23ED2939'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%2300A1DE'/%3E%3C/svg%3E",
  MC: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='20' fill='%23CE1126'/%3E%3Crect y='20' width='60' height='20' fill='%23FFFFFF'/%3E%3C/svg%3E",
  UA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='20' fill='%230057B7'/%3E%3Crect y='20' width='60' height='20' fill='%23FFD700'/%3E%3C/svg%3E",
  HU: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23CD2A3E'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23436F4D'/%3E%3C/svg%3E",
  RO: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='20' height='40' fill='%23002B7F'/%3E%3Crect x='20' width='20' height='40' fill='%23FCD116'/%3E%3Crect x='40' width='20' height='40' fill='%23CE1126'/%3E%3C/svg%3E",
  BG: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%2300966E'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23D62612'/%3E%3C/svg%3E",
  CZ: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='20' fill='%23FFFFFF'/%3E%3Crect y='20' width='60' height='20' fill='%23D7141A'/%3E%3Cpolygon points='0,0 28,20 0,40' fill='%2311457E'/%3E%3C/svg%3E",
  SK: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%230B4EA2'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23EE1C25'/%3E%3C/svg%3E",
  SI: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23005DA4'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23ED1C24'/%3E%3C/svg%3E",
  HR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23FF0000'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23171796'/%3E%3Crect x='25' y='14' width='10' height='12' rx='2' fill='%23FF0000'/%3E%3C/svg%3E",
  RS: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%23C6363C'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%230C4076'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23FFFFFF'/%3E%3C/svg%3E",
  BA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23002395'/%3E%3Cpolygon points='14,0 44,0 44,40' fill='%23FECB00'/%3E%3C/svg%3E",
  PT: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='24' height='40' fill='%23006600'/%3E%3Crect x='24' width='36' height='40' fill='%23FF0000'/%3E%3Ccircle cx='24' cy='20' r='7' fill='%23FFCC00'/%3E%3C/svg%3E",
  GR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%230D5EAF'/%3E%3Crect y='4.4' width='60' height='4.4' fill='%23FFFFFF'/%3E%3Crect y='13.3' width='60' height='4.4' fill='%23FFFFFF'/%3E%3Crect y='22.2' width='60' height='4.4' fill='%23FFFFFF'/%3E%3Crect y='31.1' width='60' height='4.4' fill='%23FFFFFF'/%3E%3Crect width='22' height='22' fill='%230D5EAF'/%3E%3Crect x='9' width='4' height='22' fill='%23FFFFFF'/%3E%3Crect y='9' width='22' height='4' fill='%23FFFFFF'/%3E%3C/svg%3E",
  CA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='15' height='40' fill='%23FF0000'/%3E%3Crect x='15' width='30' height='40' fill='%23FFFFFF'/%3E%3Crect x='45' width='15' height='40' fill='%23FF0000'/%3E%3Cpolygon points='30,10 33,18 39,17 35,22 38,26 31,25 31,30 29,30 29,25 22,26 25,22 21,17 27,18' fill='%23FF0000'/%3E%3C/svg%3E",
  MX: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='20' height='40' fill='%23006847'/%3E%3Crect x='20' width='20' height='40' fill='%23FFFFFF'/%3E%3Crect x='40' width='20' height='40' fill='%23CE1126'/%3E%3Ccircle cx='30' cy='20' r='4.5' fill='%238B5A2B'/%3E%3C/svg%3E",
  AR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%2374ACDF'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23FFFFFF'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%2374ACDF'/%3E%3Ccircle cx='30' cy='20' r='4.2' fill='%23F6B40E'/%3E%3C/svg%3E",
  AU: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%2300008B'/%3E%3Crect width='28' height='20' fill='%23012169'/%3E%3Cpath d='M0,0 L28,20 M28,0 L0,20' stroke='%23FFFFFF' stroke-width='3'/%3E%3Cpath d='M14,0 V20 M0,10 H28' stroke='%23FFFFFF' stroke-width='5'/%3E%3Cpath d='M14,0 V20 M0,10 H28' stroke='%23C8102E' stroke-width='2.6'/%3E%3Ccircle cx='44' cy='12' r='2' fill='%23FFFFFF'/%3E%3Ccircle cx='50' cy='20' r='2' fill='%23FFFFFF'/%3E%3Ccircle cx='42' cy='24' r='1.8' fill='%23FFFFFF'/%3E%3Ccircle cx='45' cy='31' r='2.2' fill='%23FFFFFF'/%3E%3Ccircle cx='14' cy='30' r='3' fill='%23FFFFFF'/%3E%3C/svg%3E",
  NZ: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%2300247D'/%3E%3Crect width='28' height='20' fill='%23012169'/%3E%3Cpath d='M0,0 L28,20 M28,0 L0,20' stroke='%23FFFFFF' stroke-width='3'/%3E%3Cpath d='M14,0 V20 M0,10 H28' stroke='%23FFFFFF' stroke-width='5'/%3E%3Cpath d='M14,0 V20 M0,10 H28' stroke='%23C8102E' stroke-width='2.6'/%3E%3Ccircle cx='45' cy='10' r='2' fill='%23CC142B' stroke='%23FFFFFF' stroke-width='0.8'/%3E%3Ccircle cx='51' cy='19' r='2' fill='%23CC142B' stroke='%23FFFFFF' stroke-width='0.8'/%3E%3Ccircle cx='40' cy='21' r='1.8' fill='%23CC142B' stroke='%23FFFFFF' stroke-width='0.8'/%3E%3Ccircle cx='45' cy='31' r='2.3' fill='%23CC142B' stroke='%23FFFFFF' stroke-width='0.8'/%3E%3C/svg%3E",
  CN: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23DE2910'/%3E%3Cpolygon points='11,6 12.6,11 17.8,11 13.6,14 15.2,19 11,16 6.8,19 8.4,14 4.2,11 9.4,11' fill='%23FFDE00'/%3E%3C/svg%3E",
  KR: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23FFFFFF'/%3E%3Ccircle cx='30' cy='20' r='9' fill='%23CD2E3A'/%3E%3Cpath d='M21,20 A9,9 0 0,0 39,20 A4.5,4.5 0 0,0 30,20 A4.5,4.5 0 0,1 21,20 Z' fill='%230047A0'/%3E%3C/svg%3E",
  AE: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='15' height='40' fill='%23FF0000'/%3E%3Crect x='15' width='45' height='13.4' fill='%2300732F'/%3E%3Crect x='15' y='13.3' width='45' height='13.4' fill='%23FFFFFF'/%3E%3Crect x='15' y='26.6' width='45' height='13.4' fill='%23000000'/%3E%3C/svg%3E",
  SA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23006C35'/%3E%3Crect x='14' y='16' width='32' height='4' rx='2' fill='%23FFFFFF'/%3E%3Crect x='18' y='24' width='24' height='2.2' rx='1' fill='%23FFFFFF'/%3E%3C/svg%3E",
  ZA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='20' fill='%23E03C31'/%3E%3Crect y='20' width='60' height='20' fill='%23001489'/%3E%3Cpath d='M0,0 L26,20 L0,40 M26,20 H60' fill='none' stroke='%23FFFFFF' stroke-width='9'/%3E%3Cpath d='M0,0 L26,20 L0,40 M26,20 H60' fill='none' stroke='%23007749' stroke-width='6'/%3E%3Cpolygon points='0,6 18,20 0,34' fill='%23000000' stroke='%23FFB81C' stroke-width='2.5'/%3E%3C/svg%3E",
  AL: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23E41E20'/%3E%3Cg fill='%23000000'%3E%3Cpath d='M30 13.5 C28.5 11.5 27.6 10.2 26 9.3 C24.8 8.7 23.4 9.2 22.8 10.3 C24.1 10.2 25 10.8 25.5 11.6 C24.4 11.4 23.4 12.1 24.4 12.9 C25.6 13.7 27.3 13.4 28.4 14.8 L27.6 16.5 L20.5 11.2 L19.2 12.6 L24.2 16.4 L17.6 14.3 L17.2 16 L23.5 18.4 L17.6 18 L17.8 19.8 L23.8 20.6 L19 21.8 L19.8 23.4 L25.4 22.5 L22.2 25 L23.4 26.2 L27.4 23.8 L26 27.8 L24 29.8 L25.5 30.8 L27.8 28.4 L28.8 26.2 L28.2 31.4 L30 33.4 L31.8 31.4 L31.2 26.2 L32.2 28.4 L34.5 30.8 L36 29.8 L34 27.8 L32.6 23.8 L36.6 26.2 L37.8 25 L34.6 22.5 L40.2 23.4 L41 21.8 L36.2 20.6 L42.2 19.8 L42.4 18 L36.5 18.4 L42.8 16 L42.4 14.3 L35.8 16.4 L40.8 12.6 L39.5 11.2 L32.4 16.5 L31.6 14.8 C32.7 13.4 34.4 13.7 35.6 12.9 C36.6 12.1 35.6 11.4 34.5 11.6 C35 10.8 35.9 10.2 37.2 10.3 C36.6 9.2 35.2 8.7 34 9.3 C32.4 10.2 31.5 11.5 30 13.5 Z'/%3E%3C/g%3E%3C/svg%3E",
  AZ: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='13.4' fill='%2300B5E2'/%3E%3Crect y='13.3' width='60' height='13.4' fill='%23EF3340'/%3E%3Crect y='26.6' width='60' height='13.4' fill='%23509E2F'/%3E%3Ccircle cx='28.5' cy='20' r='5' fill='%23FFFFFF'/%3E%3Ccircle cx='30' cy='20' r='4' fill='%23EF3340'/%3E%3Cpolygon points='35,17 35.8,19 37.8,19 36.2,20.2 36.8,22.2 35,21 33.2,22.2 33.8,20.2 32.2,19 34.2,19' fill='%23FFFFFF'/%3E%3C/svg%3E",
  BH: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23DA291C'/%3E%3Cpolygon points='0,0 16,0 24,4 16,8 24,12 16,16 24,20 16,24 24,28 16,32 24,36 16,40 0,40' fill='%23FFFFFF'/%3E%3C/svg%3E",
  QA: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%238A1538'/%3E%3Cpolygon points='0,0 16,0 22,2.2 16,4.4 22,6.7 16,8.9 22,11.1 16,13.3 22,15.6 16,17.8 22,20 16,22.2 22,24.4 16,26.7 22,28.9 16,31.1 22,33.3 16,35.6 22,37.8 16,40 0,40' fill='%23FFFFFF'/%3E%3C/svg%3E",
  SG: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='20' fill='%23EF3340'/%3E%3Crect y='20' width='60' height='20' fill='%23FFFFFF'/%3E%3Ccircle cx='14' cy='10' r='6.2' fill='%23FFFFFF'/%3E%3Ccircle cx='16.3' cy='10' r='5.6' fill='%23EF3340'/%3E%3Ccircle cx='21' cy='6.5' r='1.1' fill='%23FFFFFF'/%3E%3Ccircle cx='24.2' cy='9' r='1.1' fill='%23FFFFFF'/%3E%3Ccircle cx='23' cy='12.8' r='1.1' fill='%23FFFFFF'/%3E%3Ccircle cx='19' cy='12.8' r='1.1' fill='%23FFFFFF'/%3E%3Ccircle cx='17.8' cy='9' r='1.1' fill='%23FFFFFF'/%3E%3C/svg%3E",
  XK: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 40'%3E%3Crect width='60' height='40' fill='%23244AA5'/%3E%3Cpolygon points='30,15 37,22 33,31 27,31 23,22' fill='%23D0A650'/%3E%3Ccircle cx='20' cy='12' r='1.3' fill='%23FFFFFF'/%3E%3Ccircle cx='24' cy='9.8' r='1.3' fill='%23FFFFFF'/%3E%3Ccircle cx='28' cy='8.8' r='1.3' fill='%23FFFFFF'/%3E%3Ccircle cx='32' cy='8.8' r='1.3' fill='%23FFFFFF'/%3E%3Ccircle cx='36' cy='9.8' r='1.3' fill='%23FFFFFF'/%3E%3Ccircle cx='40' cy='12' r='1.3' fill='%23FFFFFF'/%3E%3C/svg%3E",
};

export interface NationalityOption {
  code: string;
  name: string;
}

export const NATIONALITY_OPTIONS: NationalityOption[] = [
  { code: 'DE', name: 'Deutschland' },
  { code: 'AT', name: 'Österreich' },
  { code: 'CH', name: 'Schweiz' },
  { code: 'AL', name: 'Albanien' },
  { code: 'AR', name: 'Argentinien' },
  { code: 'AZ', name: 'Aserbaidschan' },
  { code: 'AU', name: 'Australien' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'BE', name: 'Belgien' },
  { code: 'BA', name: 'Bosnien-Herzegowina' },
  { code: 'BR', name: 'Brasilien' },
  { code: 'BG', name: 'Bulgarien' },
  { code: 'CN', name: 'China' },
  { code: 'DK', name: 'Dänemark' },
  { code: 'FI', name: 'Finnland' },
  { code: 'FR', name: 'Frankreich' },
  { code: 'GR', name: 'Griechenland' },
  { code: 'GB', name: 'Großbritannien' },
  { code: 'IN', name: 'Indien' },
  { code: 'IE', name: 'Irland' },
  { code: 'IT', name: 'Italien' },
  { code: 'JM', name: 'Jamaika' },
  { code: 'JP', name: 'Japan' },
  { code: 'CA', name: 'Kanada' },
  { code: 'QA', name: 'Katar' },
  { code: 'XK', name: 'Kosovo' },
  { code: 'HR', name: 'Kroatien' },
  { code: 'LU', name: 'Luxemburg' },
  { code: 'MX', name: 'Mexiko' },
  { code: 'MC', name: 'Monaco' },
  { code: 'NZ', name: 'Neuseeland' },
  { code: 'NL', name: 'Niederlande' },
  { code: 'NO', name: 'Norwegen' },
  { code: 'PA', name: 'Panama' },
  { code: 'PL', name: 'Polen' },
  { code: 'PT', name: 'Portugal' },
  { code: 'RO', name: 'Rumänien' },
  { code: 'SA', name: 'Saudi-Arabien' },
  { code: 'SE', name: 'Schweden' },
  { code: 'RS', name: 'Serbien' },
  { code: 'SG', name: 'Singapur' },
  { code: 'SK', name: 'Slowakei' },
  { code: 'SI', name: 'Slowenien' },
  { code: 'ES', name: 'Spanien' },
  { code: 'ZA', name: 'Südafrika' },
  { code: 'KR', name: 'Südkorea' },
  { code: 'TH', name: 'Thailand' },
  { code: 'CZ', name: 'Tschechien' },
  { code: 'TR', name: 'Türkei' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'HU', name: 'Ungarn' },
  { code: 'US', name: 'USA' },
  { code: 'AE', name: 'Vereinigte Arabische Emirate' },
];

export function getCountryNameByCode(code?: string, fallback?: string): string {
  const upper = (code || '').trim().toUpperCase();
  if (!upper) return fallback || 'Deutschland';
  const normalized = upper === 'UK' ? 'GB' : upper;
  const match = NATIONALITY_OPTIONS.find((item) => item.code === normalized);
  if (match) return match.name;
  return fallback || upper;
}

export function resolvePublicUrl(url?: string): string {
  if (!url) return '';
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(url)) return url;
  const rawBase =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  if (base === '/' || url.startsWith(base)) return url;
  if (url.startsWith('/')) {
    return `${base}${url.slice(1)}`;
  }
  return url;
}

export function getCountryFlagUrl(code?: string): string | undefined {
  if (!code) return undefined;
  const raw = COUNTRY_FLAG_IMAGES[code.trim().toUpperCase()];
  return raw ? resolvePublicUrl(raw) : undefined;
}

export function countryCodeToFlag(code: string): string {
  if (!code || code.length !== 2) return '🏁';
  const upper = code.toUpperCase();
  const points = [...upper].map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...points);
}

export const MAX_DRIVERS_PER_TEAM_PER_DIVISION = 2;

export function findDriverNumberConflict(
  drivers: Driver[],
  number: number,
  options: {
    excludeDriverId?: string;
    division?: number;
    hasMultipleDivisions?: boolean;
  } = {}
): Driver | undefined {
  const num = Math.round(Number(number));
  if (!Number.isFinite(num) || num < 0) return undefined;
  const { excludeDriverId } = options;
  return drivers.find((d) => {
    if (d.id === excludeDriverId) return false;
    if (!isDriverActiveInSeason(d)) return false;
    return d.number === num;
  });
}

export function findNextFreeDriverNumber(
  drivers: Driver[],
  options: {
    excludeDriverId?: string;
    division?: number;
    hasMultipleDivisions?: boolean;
    preferredStart?: number;
  } = {}
): number {
  const { excludeDriverId, preferredStart = 2 } = options;
  const used = new Set<number>();
  drivers.forEach((d) => {
    if (d.id === excludeDriverId) return;
    if (!isDriverActiveInSeason(d)) return;
    used.add(d.number);
  });
  for (let n = Math.max(1, preferredStart); n <= 99; n++) {
    if (!used.has(n)) return n;
  }
  for (let n = 2; n < Math.max(2, preferredStart); n++) {
    if (!used.has(n)) return n;
  }
  let n = 100;
  while (used.has(n)) n++;
  return n;
}

export function getTeamDivisionDrivers(
  drivers: Driver[],
  teamId: string,
  division: number,
  excludeDriverId?: string
): Driver[] {
  if (!teamId) return [];
  return drivers.filter(
    (d) =>
      d.teamId === teamId &&
      d.division === division &&
      d.status === 'Teamfahrer' &&
      d.id !== excludeDriverId
  );
}

export function canAssignDriverToTeam(
  drivers: Driver[],
  teamId: string,
  division: number,
  excludeDriverId?: string
): boolean {
  if (!teamId) return true;
  return (
    getTeamDivisionDrivers(drivers, teamId, division, excludeDriverId).length <
    MAX_DRIVERS_PER_TEAM_PER_DIVISION
  );
}

/**
 * Findet das Team, für das ein Fahrer als Teamchef (TC) eingetragen ist —
 * auch wenn er selbst nicht als aktiver Teamfahrer im Cockpit sitzt.
 */
export function getDriverPrincipalTeam(driver: Driver, teams: Team[]): Team | undefined {
  if (driver.principalTeamId) {
    const explicit = teams.find((t) => t.id === driver.principalTeamId);
    if (explicit) return explicit;
  }

  if (driver.ownerUid) {
    const byUid = teams.find(
      (t) => Boolean(t.principalUid) && t.principalUid === driver.ownerUid
    );
    if (byUid) return byUid;
  }

  const normName = driver.name.trim().toLowerCase();
  if (normName) {
    const byName = teams.find(
      (t) => Boolean(t.principal) && t.principal!.trim().toLowerCase() === normName
    );
    if (byName) return byName;
  }

  if (driver.contract?.isTeamPrincipal && driver.contract.teamId) {
    const byContract = teams.find((t) => t.id === driver.contract!.teamId);
    if (byContract) return byContract;
  }

  return undefined;
}

/**
 * Liefert das anzuzeigende Team für Fahrzeug-Symbol & Profil-Farben:
 * Primär das aktive Renn-Team (`driver.teamId`), oder falls der Fahrer
 * selbst nicht im Cockpit sitzt, aber Teamchef (TC) ist, sein Teamchef-Team.
 */
export function getDriverDisplayTeam(
  driver: Driver,
  teams: Team[]
): { team?: Team; isNonDrivingPrincipal: boolean; isPrincipal: boolean } {
  const raceTeam =
    driver.status === 'Teamfahrer' && driver.teamId
      ? teams.find((t) => t.id === driver.teamId)
      : undefined;
  const principalTeam = getDriverPrincipalTeam(driver, teams);

  if (raceTeam) {
    return {
      team: raceTeam,
      isNonDrivingPrincipal: false,
      isPrincipal: Boolean(principalTeam && principalTeam.id === raceTeam.id),
    };
  }

  if (principalTeam) {
    return {
      team: principalTeam,
      isNonDrivingPrincipal: true,
      isPrincipal: true,
    };
  }

  return {
    team: undefined,
    isNonDrivingPrincipal: false,
    isPrincipal: false,
  };
}

export const DIV2_MARKET_VALUE_RATIO = 0.6;

export function computeDiv2AdjustedMarketValues(drivers: Driver[]): Driver[] {
  const div1 = drivers.filter((d) => d.division === 1 && !d.archived);
  const div2 = drivers.filter((d) => d.division === 2 && !d.archived);
  if (!div1.length || !div2.length) return drivers;
  const div1Avg = div1.reduce((s, d) => s + d.marketValue, 0) / div1.length;
  const div2Avg = div2.reduce((s, d) => s + d.marketValue, 0) / div2.length;
  const targetAvg = div1Avg * DIV2_MARKET_VALUE_RATIO;
  if (div2Avg <= 0 || Math.abs(div2Avg - targetAvg) / targetAvg < 0.005) return drivers;
  const excessAvg = div2Avg - MARKET_VALUE_MIN;
  const targetExcess = Math.max(0, targetAvg - MARKET_VALUE_MIN);
  const excessScale = excessAvg > 0 ? targetExcess / excessAvg : DIV2_MARKET_VALUE_RATIO;
  return drivers.map((d) => {
    if (d.division !== 2) return d;
    const scaled =
      excessAvg > 0
        ? MARKET_VALUE_MIN + (d.marketValue - MARKET_VALUE_MIN) * excessScale
        : d.marketValue * (targetAvg / div2Avg);
    const nextValue = Math.max(MARKET_VALUE_MIN, Math.round(scaled / 100_000) * 100_000);
    const history = d.marketHistory.map((h, i) =>
      i === d.marketHistory.length - 1
        ? { ...h, value: nextValue, delta: nextValue - (d.marketHistory[i - 1]?.value ?? h.value) }
        : h
    );
    return { ...d, marketValue: nextValue, marketHistory: history };
  });
}

export const MARKET_VALUE_MIN = 25_000_000;
export const MARKET_VALUE_MAX = 120_000_000;
export const MARKET_VALUE_OVR_MAX = 100;

export function getDriverExactOvr(
  driver: Pick<Driver, 'baseOvr' | 'pace' | 'racecraft' | 'consistency' | 'experience'>
): number {
  const weighted =
    driver.pace * 0.34 +
    driver.racecraft * 0.32 +
    driver.consistency * 0.22 +
    driver.experience * 0.12;
  return Number.isFinite(weighted) && weighted > 0
    ? clamp(weighted, 40, MARKET_VALUE_OVR_MAX)
    : clamp(driver.baseOvr, 40, MARKET_VALUE_OVR_MAX);
}

/**
 * Calculates driver market value from OVR where:
 * - OVR 100 = 120.000.000 € (targetMax)
 * - lowest OVR in the league = 25.000.000 € (targetMin)
 * Drivers below OVR 100 sit proportionally below 120.000.000 €.
 */
export function computeMarketValueFromOvr(
  ovr: number,
  minOvr: number,
  targetMin = MARKET_VALUE_MIN,
  targetMax = MARKET_VALUE_MAX
): number {
  const safeMin = Math.min(minOvr, MARKET_VALUE_OVR_MAX - 1);
  const span = MARKET_VALUE_OVR_MAX - safeMin;
  const ratio = clamp((ovr - safeMin) / span, 0, 1);
  const raw = targetMin + ratio * (targetMax - targetMin);
  return Math.round(raw / 100_000) * 100_000;
}

export function rescaleMarketValues(
  drivers: Driver[],
  targetMin = MARKET_VALUE_MIN,
  targetMax = MARKET_VALUE_MAX
): Driver[] {
  if (!drivers.length) return drivers;
  const ovrs = drivers.map((d) => getDriverExactOvr(d));
  const minOvr = Math.min(...ovrs);
  return drivers.map((d, idx) => {
    const nextValue = computeMarketValueFromOvr(ovrs[idx], minOvr, targetMin, targetMax);
    const history = d.marketHistory.map((h, i) =>
      i === d.marketHistory.length - 1
        ? { ...h, value: nextValue, delta: nextValue - (d.marketHistory[i - 1]?.value ?? h.value) }
        : h
    );
    return { ...d, marketValue: nextValue, marketHistory: history };
  });
}

interface CareerAttributeSnapshot {
  pace: number;
  racecraft: number;
  consistency: number;
  experience: number;
  baseOvr: number;
  exactOvr: number;
}

function computeAttributesFromEntries(
  entries: Array<{ race: Race; res: RaceResultEntry }>,
  seasonDivCountMap: Map<string, number>,
  totalWmDeduction: number
): CareerAttributeSnapshot {
  const n = entries.length;
  const finished = entries.filter((e) => !e.res.dnf && !e.res.dsq);
  const dsqs = entries.filter((e) => e.res.dsq).length;

  let gridSum = 0;
  let perfSum = 0;
  let penSecSum = 0;
  let divOffsetSum = 0;
  let poles = 0;
  let fastestLaps = 0;
  let wins = 0;
  let podiums = 0;
  let dotds = 0;
  const seasonSet = new Set<string>();

  entries.forEach(({ race, res }) => {
    gridSum += res.gridPos;
    perfSum += res.performanceScore;
    penSecSum += Math.max(0, res.penaltySec ?? 0);
    const divCount = seasonDivCountMap.get(race.seasonId) ?? 1;
    if (divCount > 1 && race.division > 1) {
      divOffsetSum -= 6.0;
    }
    if (res.gridPos === 1) poles += 1;
    if (res.fastestLap) fastestLaps += 1;
    if (res.dotd) dotds += 1;
    if (!res.dnf && !res.dsq) {
      if (res.finishPos === 1) wins += 1;
      if (res.finishPos <= 3) podiums += 1;
    }
    seasonSet.add(race.seasonId);
  });

  const avgGrid = gridSum / n;
  const avgPerf = perfSum / n;
  const avgPenSec = penSecSum / n;
  const avgDivOffset = divOffsetSum / n;
  const finishRate = finished.length / n;
  const dsqRate = dsqs / n;

  const avgFinish =
    finished.length > 0
      ? finished.reduce((s, e) => s + e.res.finishPos, 0) / finished.length
      : 16;
  const avgGain =
    finished.length > 0
      ? finished.reduce((s, e) => s + (e.res.gridPos - e.res.finishPos), 0) / finished.length
      : -2;

  let finishStdDev = 0;
  if (finished.length > 1) {
    const variance =
      finished.reduce((s, e) => s + Math.pow(e.res.finishPos - avgFinish, 2), 0) / finished.length;
    finishStdDev = Math.sqrt(variance);
  }

  const polesRate = poles / n;
  const flRate = fastestLaps / n;
  const winRate = wins / n;
  const podiumRate = podiums / n;
  const dotdRate = dotds / n;
  const wmDedPerRace = totalWmDeduction / n;

  // TEM (Tempo / Pace)
  const gridPace = clamp(96 - (avgGrid - 1) * 1.9, 58, 96);
  const rawPace =
    gridPace * 0.45 +
    clamp(avgPerf, 58, 98) * 0.55 +
    polesRate * 6 +
    flRate * 4 +
    avgDivOffset;

  // REN (Racecraft / Zweikampf)
  const finishPace = clamp(96 - (avgFinish - 1) * 1.85, 58, 96);
  const gainBonus = clamp(avgGain * 1.15, -4, 6.5);
  const rawRacecraft =
    finishPace * 0.42 +
    clamp(avgPerf, 58, 98) * 0.58 +
    gainBonus +
    winRate * 5 +
    podiumRate * 2.5 +
    dotdRate * 4 +
    avgDivOffset;

  // KON (Konstanz / Consistency)
  const rawConsistency =
    60 +
    finishRate * 32 -
    Math.min(finishStdDev * 1.1, 10) -
    Math.min(avgPenSec * 0.85, 9) -
    dsqRate * 14 -
    Math.min(wmDedPerRace * 1.5, 6);

  // Small-sample smoothing (N < 5 blends smoothly with neutral 74 baseline)
  const sampleWeight = Math.min(1, n / 5);
  const baseline = 74;
  const pace = Math.round(clamp(baseline + (rawPace - baseline) * sampleWeight, 58, 99));
  const racecraft = Math.round(clamp(baseline + (rawRacecraft - baseline) * sampleWeight, 58, 99));
  const consistency = Math.round(
    clamp(baseline + (rawConsistency - baseline) * sampleWeight, 58, 99)
  );
  const experience = Math.round(
    clamp(62 + Math.sqrt(n) * 5.6 + Math.min(seasonSet.size, 5) * 2.2, 60, 99)
  );

  const exactOvr = clamp(
    pace * 0.34 + racecraft * 0.32 + consistency * 0.22 + experience * 0.12,
    40,
    MARKET_VALUE_OVR_MAX
  );
  const baseOvr = Math.round(exactOvr);

  return { pace, racecraft, consistency, experience, baseOvr, exactOvr };
}

/**
 * Live career computation of REN (racecraft), TEM (pace), KON (consistency),
 * ERF (experience), OVR (baseOvr), marketValue & chronological marketHistory
 * across ALL completed races from Race 1 of Saison 01/26 up to today.
 * Drivers with 0 completed races retain their base attributes.
 */
export function applyCareerRatingsAndMarketValues(
  drivers: Driver[],
  races: Race[],
  penalties: Penalty[],
  seasons: Season[]
): Driver[] {
  if (!drivers.length) return drivers;

  const completedRaces = races
    .filter((r) => r.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round);

  if (!completedRaces.length) return drivers;

  const seasonDivCountMap = new Map<string, number>();
  const seasonCodeMap = new Map<string, string>();
  seasons.forEach((s) => {
    seasonDivCountMap.set(s.id, s.divisionCount ?? 1);
    seasonCodeMap.set(s.id, s.code || s.name);
  });

  // Group chronological race entries per driver
  const entriesByDriver = new Map<string, Array<{ race: Race; res: RaceResultEntry }>>();
  completedRaces.forEach((race) => {
    race.results.forEach((res) => {
      const list = entriesByDriver.get(res.driverId);
      if (list) list.push({ race, res });
      else entriesByDriver.set(res.driverId, [{ race, res }]);
    });
  });

  // Confirmed WM point deductions per driver (total career)
  const wmDedByDriver = new Map<string, number>();
  penalties.forEach((p) => {
    if (p.status !== 'Bestätigt') return;
    const ded = Math.max(0, p.wmPointsDeduction ?? 0);
    if (ded > 0) {
      wmDedByDriver.set(p.driverId, (wmDedByDriver.get(p.driverId) ?? 0) + ded);
    }
  });

  // 1. Compute live career attributes + Div-2 race share for every driver
  const computedAttrs = drivers.map((drv) => {
    const entries = entriesByDriver.get(drv.id) ?? [];
    if (entries.length === 0) {
      const exactOvr = getDriverExactOvr(drv);
      const d2Share = drv.division > 1 ? 1 : 0;
      return {
        drv,
        entries,
        d2Share,
        attrs: {
          pace: drv.pace,
          racecraft: drv.racecraft,
          consistency: drv.consistency,
          experience: drv.experience,
          baseOvr: Math.round(exactOvr),
          exactOvr,
        },
      };
    }
    const d2Races = entries.filter(
      ({ race }) => (seasonDivCountMap.get(race.seasonId) ?? 1) > 1 && race.division > 1
    ).length;
    const d2Share = d2Races / entries.length;
    const attrs = computeAttributesFromEntries(
      entries,
      seasonDivCountMap,
      wmDedByDriver.get(drv.id) ?? 0
    );
    return { drv, entries, d2Share, attrs };
  });

  // 2. Determine league-wide OVR floor across active (non-archived) drivers
  const activeItems = computedAttrs.filter((item) => !item.drv.archived);
  const activeOvrs = activeItems.map((item) => item.attrs.exactOvr);
  const allOvrs = computedAttrs.map((item) => item.attrs.exactOvr);
  const minOvr = activeOvrs.length > 0 ? Math.min(...activeOvrs) : Math.min(...allOvrs);

  // 2b. Calibrate Division-2 market value scaling so Div-2 average = 60% of Div-1 average
  // while preserving the 25 Mio. € league floor and smooth blending for drivers who race in both divisions.
  const d1Pool = activeItems.filter((item) => item.entries.length > 0 && item.d2Share <= 0.5);
  const d2Pool = activeItems.filter((item) => item.entries.length > 0 && item.d2Share > 0.5);
  let div2ExcessScale = DIV2_MARKET_VALUE_RATIO;
  if (d1Pool.length > 0 && d2Pool.length > 0) {
    const d1RawAvg =
      d1Pool.reduce(
        (s, item) =>
          s + computeMarketValueFromOvr(item.attrs.exactOvr, minOvr, MARKET_VALUE_MIN, MARKET_VALUE_MAX),
        0
      ) / d1Pool.length;
    const targetD2Avg = d1RawAvg * DIV2_MARKET_VALUE_RATIO;
    const d2RawAvg =
      d2Pool.reduce(
        (s, item) =>
          s + computeMarketValueFromOvr(item.attrs.exactOvr, minOvr, MARKET_VALUE_MIN, MARKET_VALUE_MAX),
        0
      ) / d2Pool.length;
    const d2WeightedExcess =
      d2Pool.reduce((s, item) => {
        const raw = computeMarketValueFromOvr(
          item.attrs.exactOvr,
          minOvr,
          MARKET_VALUE_MIN,
          MARKET_VALUE_MAX
        );
        return s + item.d2Share * (raw - MARKET_VALUE_MIN);
      }, 0) / d2Pool.length;
    if (d2WeightedExcess > 0) {
      div2ExcessScale = clamp(1 - (d2RawAvg - targetD2Avg) / d2WeightedExcess, 0.15, 1);
    }
  }

  const computeScaledMarketValue = (exactOvr: number, d2Share: number): number => {
    const raw = computeMarketValueFromOvr(exactOvr, minOvr, MARKET_VALUE_MIN, MARKET_VALUE_MAX);
    if (d2Share <= 0) return raw;
    const div2Adjusted = MARKET_VALUE_MIN + (raw - MARKET_VALUE_MIN) * div2ExcessScale;
    const blended = raw * (1 - d2Share) + div2Adjusted * d2Share;
    return Math.max(MARKET_VALUE_MIN, Math.round(blended / 100_000) * 100_000);
  };

  // 3. Map final marketValue + chronological career marketHistory
  return computedAttrs.map(({ drv, entries, d2Share, attrs }) => {
    const marketValue = computeScaledMarketValue(attrs.exactOvr, d2Share);

    let marketHistory: MarketHistoryPoint[];
    if (entries.length === 0) {
      const startVal = Math.max(MARKET_VALUE_MIN, Math.round((marketValue * 0.96) / 100_000) * 100_000);
      marketHistory = [
        { roundLabel: 'Start', seasonId: seasons[seasons.length - 1]?.id ?? 's03-26', value: startVal, delta: 0 },
        { roundLabel: 'Aktuell', seasonId: seasons[seasons.length - 1]?.id ?? 's03-26', value: marketValue, delta: marketValue - startVal },
      ];
    } else {
      // Sample up to ~10 chronological checkpoints across career (always including first & last race)
      const total = entries.length;
      const indices: number[] = [];
      if (total <= 10) {
        for (let i = 0; i < total; i++) indices.push(i);
      } else {
        const step = (total - 1) / 9;
        for (let k = 0; k < 10; k++) {
          const idx = Math.round(k * step);
          if (indices[indices.length - 1] !== idx) indices.push(idx);
        }
        if (indices[indices.length - 1] !== total - 1) indices.push(total - 1);
      }

      const rawPoints: Array<{ roundLabel: string; seasonId: string; value: number }> = [];
      const totalWm = wmDedByDriver.get(drv.id) ?? 0;

      indices.forEach((endIdx) => {
        const slice = entries.slice(0, endIdx + 1);
        const lastEntry = slice[slice.length - 1];
        const sCode = seasonCodeMap.get(lastEntry.race.seasonId) ?? lastEntry.race.seasonId;
        const partialWm = Math.round((totalWm * slice.length) / total);
        const sliceD2Share =
          slice.filter(
            ({ race }) => (seasonDivCountMap.get(race.seasonId) ?? 1) > 1 && race.division > 1
          ).length / slice.length;
        const snap =
          endIdx === total - 1
            ? attrs
            : computeAttributesFromEntries(slice, seasonDivCountMap, partialWm);
        const val = computeScaledMarketValue(snap.exactOvr, sliceD2Share);
        rawPoints.push({
          roundLabel: `${sCode} R${lastEntry.race.round}`,
          seasonId: lastEntry.race.seasonId,
          value: val,
        });
      });

      marketHistory = rawPoints.map((pt, idx) => ({
        roundLabel: pt.roundLabel,
        seasonId: pt.seasonId,
        value: pt.value,
        delta: idx === 0 ? 0 : pt.value - rawPoints[idx - 1].value,
      }));
    }

    return {
      ...drv,
      pace: attrs.pace,
      racecraft: attrs.racecraft,
      consistency: attrs.consistency,
      experience: attrs.experience,
      baseOvr: attrs.baseOvr,
      marketValue,
      marketHistory,
    };
  });
}

export interface DriverBirthdayInfo {
  birthDate: string;
  day: number;
  month: number;
  year: number | null;
  formattedShort: string; // e.g. "22.12."
  formattedFull: string; // e.g. "22.12.1996" or "22.12."
  isToday: boolean;
  daysUntil: number; // 0 = today, 1 = tomorrow, ...
  turningAge: number | null; // age reached on this/upcoming birthday
}

export function getDriverBirthdayInfo(
  birthDate?: string,
  referenceDate: Date = new Date()
): DriverBirthdayInfo | null {
  if (!birthDate) return null;
  const trimmed = birthDate.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const currentYear = today.getFullYear();

  const makeBirthdayForYear = (y: number) => {
    // Handle Feb 29 on non-leap years gracefully -> Feb 28
    const candidate = new Date(y, month - 1, day);
    if (month === 2 && day === 29 && candidate.getMonth() !== 1) {
      return new Date(y, 1, 28);
    }
    return candidate;
  };

  let nextBirthday = makeBirthdayForYear(currentYear);
  if (nextBirthday.getTime() < today.getTime()) {
    nextBirthday = makeBirthdayForYear(currentYear + 1);
  }

  const diffMs = nextBirthday.getTime() - today.getTime();
  const daysUntil = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const isToday = daysUntil === 0;
  const validYear = year >= 1920 && year <= currentYear ? year : null;
  const turningAge = validYear !== null ? nextBirthday.getFullYear() - validYear : null;

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const formattedShort = `${dd}.${mm}.`;
  const formattedFull = validYear !== null ? `${dd}.${mm}.${validYear}` : formattedShort;

  return {
    birthDate: trimmed,
    day,
    month,
    year: validYear,
    formattedShort,
    formattedFull,
    isToday,
    daysUntil,
    turningAge: turningAge !== null && turningAge > 0 && turningAge < 120 ? turningAge : null,
  };
}


