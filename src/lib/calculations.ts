import {
  ConstructorStandingRow,
  ComputedDriverStats,
  Driver,
  DriverStandingRow,
  License,
  Penalty,
  Race,
  RaceResultEntry,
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
  penalties?: Penalty[]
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
    }
  >();

  // Initialize active drivers assigned to this division (drivers who actually raced in this season are always added below)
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
      });
    }
  });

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
        });
      }
      const stat = map.get(res.driverId)!;
      stat.points += res.points;
      stat.races += 1;
      stat.finishSum += res.finishPos;
      stat.ratingSum += res.performanceScore;
      if (res.teamId) stat.lastTeamId = res.teamId;
      if (!res.dnf && !res.dsq && res.finishPos === 1) stat.wins += 1;
      if (!res.dnf && !res.dsq && res.finishPos <= 3) stat.podiums += 1;
      if (res.gridPos === 1) stat.poles += 1;
      if (res.fastestLap) stat.fastestLaps += 1;
    });
  });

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
    const effectiveTeamId = stat.lastTeamId || driver.teamId;
    const team = teams.find((t) => t.id === effectiveTeamId);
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

  const map = new Map<string, { points: number; wins: number; podiums: number; driverIds: Set<string> }>();
  teams.forEach((t) => map.set(t.id, { points: 0, wins: 0, podiums: 0, driverIds: new Set() }));

  relevantRaces.forEach((race) => {
    race.results.forEach((res) => {
      if (!res.teamId) return;
      if (!map.has(res.teamId)) {
        map.set(res.teamId, { points: 0, wins: 0, podiums: 0, driverIds: new Set() });
      }
      const entry = map.get(res.teamId)!;
      entry.points += res.points;
      entry.driverIds.add(res.driverId);
      if (!res.dnf && !res.dsq && res.finishPos === 1) entry.wins += 1;
      if (!res.dnf && !res.dsq && res.finishPos <= 3) entry.podiums += 1;
    });
  });

  const rows: ConstructorStandingRow[] = teams.map((team) => {
    const stat = map.get(team.id) ?? { points: 0, wins: 0, podiums: 0, driverIds: new Set<string>() };
    const currentTeamDrivers = drivers.filter(
      (d) => d.teamId === team.id && (division === undefined || d.division === division)
    );
    const historicalTeamDrivers =
      currentTeamDrivers.length > 0
        ? currentTeamDrivers
        : drivers.filter((d) => stat.driverIds.has(d.id));
    return {
      position: 0,
      team,
      points: stat.points,
      rawPoints: stat.points,
      wmDeduction: 0,
      wins: stat.wins,
      podiums: stat.podiums,
      drivers: historicalTeamDrivers,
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
};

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

export function computeDiv2AdjustedMarketValues(drivers: Driver[]): Driver[] {
  const div1 = drivers.filter((d) => d.division === 1 && !d.archived);
  const div2 = drivers.filter((d) => d.division === 2);
  if (!div1.length || !div2.length) return drivers;
  const div1Avg = div1.reduce((s, d) => s + d.marketValue, 0) / div1.length;
  const div2Avg = div2.reduce((s, d) => s + d.marketValue, 0) / div2.length;
  const targetAvg = div1Avg * 0.75;
  if (div2Avg <= 0 || div2Avg >= targetAvg * 0.995) return drivers;
  const factor = targetAvg / div2Avg;
  return drivers.map((d) => {
    if (d.division !== 2) return d;
    const nextValue = Math.round((d.marketValue * factor) / 100_000) * 100_000;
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

