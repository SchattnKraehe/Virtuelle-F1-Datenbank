import { getDriverStandings } from './calculations';
import { Driver, License, Penalty, Race, RaceResultEntry, RaceWeather, Season, Team } from './types';

export interface WeatherOptionMeta {
  value: RaceWeather;
  emoji: string;
  shortLabel: string;
  badgeClass: string;
}

export const WEATHER_OPTIONS: WeatherOptionMeta[] = [
  {
    value: 'Trocken Rennen',
    emoji: '☀️',
    shortLabel: 'Trocken',
    badgeClass: 'bg-[#EAB308]/12 border-[#EAB308]/35 text-[#FDE047]',
  },
  {
    value: 'Wechselhaftes Rennen',
    emoji: '⛅',
    shortLabel: 'Wechselhaft',
    badgeClass: 'bg-[#38BDF8]/12 border-[#38BDF8]/35 text-[#7DD3FC]',
  },
  {
    value: 'Regen Rennen',
    emoji: '🌧️',
    shortLabel: 'Regen',
    badgeClass: 'bg-[#3B82F6]/15 border-[#3B82F6]/45 text-[#93C5FD]',
  },
];

export function normalizeRaceWeather(raw?: string): RaceWeather {
  const s = (raw ?? '').trim().toLowerCase();
  if (s.includes('regen') || s.includes('nass') || s.includes('wet') || s.includes('rain')) {
    if (s.includes('wechsel') || s.includes('mixed') || s.includes('gemischt')) {
      return 'Wechselhaftes Rennen';
    }
    return 'Regen Rennen';
  }
  if (s.includes('wechsel') || s.includes('mixed') || s.includes('gemischt') || s.includes('bewölkt')) {
    return 'Wechselhaftes Rennen';
  }
  return 'Trocken Rennen';
}

export function getWeatherMeta(raw?: string): WeatherOptionMeta {
  const normalized = normalizeRaceWeather(raw);
  return WEATHER_OPTIONS.find((w) => w.value === normalized) ?? WEATHER_OPTIONS[0];
}

export interface CareerPhaseDefinition {
  id: string;
  emoji: string;
  name: string;
  label: string;
  criteria: string;
  accentClass: string;
}

export const CAREER_PHASES: CareerPhaseDefinition[] = [
  {
    id: 'newcomer',
    emoji: '🍼',
    name: 'Newcomer',
    label: '🍼 Newcomer',
    criteria: '0–10 Rennen',
    accentClass: 'text-slate-200',
  },
  {
    id: 'nachwuchsfahrer',
    emoji: '🚀',
    name: 'Nachwuchsfahrer',
    label: '🚀 Nachwuchsfahrer',
    criteria: '11–20 Rennen',
    accentClass: 'text-[#38BDF8]',
  },
  {
    id: 'etabliert',
    emoji: '🌱',
    name: 'Etablierter Fahrer',
    label: '🌱 Etablierter Fahrer',
    criteria: '21–30 Rennen',
    accentClass: 'text-[#4ADE80]',
  },
  {
    id: 'routiniert',
    emoji: '🎯',
    name: 'Routiniert',
    label: '🎯 Routiniert',
    criteria: '31–40 Rennen',
    accentClass: 'text-[#22D3EE]',
  },
  {
    id: 'elite',
    emoji: '🏎️',
    name: 'Elite Fahrer',
    label: '🏎️ Elite Fahrer',
    criteria: '41–50 Rennen',
    accentClass: 'text-[#F97316]',
  },
  {
    id: 'veteran',
    emoji: '🧠',
    name: 'Veteran',
    label: '🧠 Veteran',
    criteria: '51–60 Rennen',
    accentClass: 'text-[#C084FC]',
  },
  {
    id: 'legende_races',
    emoji: '⭐',
    name: 'Legende',
    label: '⭐ Legende',
    criteria: '60+ Rennen',
    accentClass: 'text-[#FACC15]',
  },
  {
    id: 'titelkandidat',
    emoji: '🏆',
    name: 'Titelkandidat',
    label: '🏆 Titelkandidat',
    criteria: 'Mehrfach Chancen auf einen Titel',
    accentClass: 'text-[#FBBF24]',
  },
  {
    id: 'champion',
    emoji: '👑',
    name: 'Champion',
    label: '👑 Champion',
    criteria: 'Ab 1 FWM-Titel',
    accentClass: 'text-[#EAB308]',
  },
  {
    id: 'goat_legende',
    emoji: '🐐',
    name: 'Legende',
    label: '🐐 Legende',
    criteria: 'Mindestens 3 Titel in der FWM',
    accentClass: 'text-[#FDE047]',
  },
];

export interface DriverDnaDefinition {
  id: string;
  emoji: string;
  name: string;
  label: string;
  summary: string;
}

export const DRIVER_DNAS: DriverDnaDefinition[] = [
  {
    id: 'vollstrecker',
    emoji: '🏁',
    name: 'Vollstrecker',
    label: '🏁 Vollstrecker',
    summary: 'Verwandelt starke Startplätze eiskalt in Siege & Podien',
  },
  {
    id: 'quali_koenig',
    emoji: '⚡',
    name: 'Quali-König',
    label: '⚡ Quali-König',
    summary: 'Überragende Qualifying-Pace mit Poles & Top-3-Starts',
  },
  {
    id: 'ueberholjaeger',
    emoji: '🦅',
    name: 'Überholjäger',
    label: '🦅 Überholjäger',
    summary: 'Macht im Rennen konstant Plätze gegenüber dem Startplatz gut',
  },
  {
    id: 'verteidiger',
    emoji: '🛡️',
    name: 'Verteidiger',
    label: '🛡️ Verteidiger',
    summary: 'Hält seine Position im Zweikampf stabil und verliert kaum Plätze',
  },
  {
    id: 'konstant',
    emoji: '🎯',
    name: 'Konstant',
    label: '🎯 Konstant',
    summary: 'Extrem zuverlässige Zielankunftsquote & stabile Ergebnisse',
  },
  {
    id: 'regenmeister',
    emoji: '🌧️',
    name: 'Regenmeister',
    label: '🌧️ Regenmeister',
    summary: 'Glänzt bei Regen- & Wechselhaft-Rennen mit Top-Ergebnissen',
  },
  {
    id: 'risikofahrer',
    emoji: '🔥',
    name: 'Risikofahrer',
    label: '🔥 Risikofahrer',
    summary: 'Hohe Pace & starke Peaks bei erhöhtem Ausfallrisiko',
  },
  {
    id: 'aggressor',
    emoji: '💥',
    name: 'Aggressor',
    label: '💥 Aggressor',
    summary: 'Kompromisslose Fahrweise mit vielen Zeit- oder Steward-Strafen',
  },
  {
    id: 'titelanwaerter',
    emoji: '🏆',
    name: 'Titelanwärter',
    label: '🏆 Titelanwärter',
    summary: 'Kämpft an der WM-Spitze konstant um den Meisterschaftstitel',
  },
];

export interface ComputedCareerPhase {
  phase: CareerPhaseDefinition;
  totalRaces: number;
  titles: number;
  contenderSeasons: number;
  reason: string;
  isManual: boolean;
}

export interface ComputedDriverDna {
  dna: DriverDnaDefinition;
  reason: string;
  isManual: boolean;
  wetRacesCount: number;
}

function getPhaseByLabel(label: string): CareerPhaseDefinition | undefined {
  return CAREER_PHASES.find((p) => p.label === label);
}

function getDnaByLabel(label: string): DriverDnaDefinition | undefined {
  return DRIVER_DNAS.find((d) => d.label === label);
}

function isSeasonFinished(season: Season, races: Race[]): boolean {
  if (season.status === 'preview') return false;
  const sRaces = races.filter((r) => r.seasonId === season.id);
  const completedCount = sRaces.filter((r) => r.status === 'completed').length;
  const upcomingCount = sRaces.filter((r) => r.status === 'upcoming').length;
  return completedCount > 0 && upcomingCount === 0;
}

export function computeDriverCareerPhase(
  driver: Driver,
  seasons: Season[],
  races: Race[],
  drivers: Driver[],
  teams: Team[],
  licenses: License[],
  penalties: Penalty[]
): ComputedCareerPhase {
  // Total career completed races across all seasons + optional historical offset
  let loggedRaces = 0;
  races.forEach((r) => {
    if (r.status !== 'completed') return;
    if (r.results.some((res) => res.driverId === driver.id)) {
      loggedRaces += 1;
    }
  });
  const totalRaces = loggedRaces + Math.max(0, driver.careerRacesOffset ?? 0);

  // Count FWM titles & close title fights across all finished seasons with at least 3 races
  let autoTitles = 0;
  let contenderSeasons = 0;
  let closeContender = false;
  let fullFinishedSeasons = 0;
  const finishedSeasons = seasons.filter((s) => isSeasonFinished(s, races));

  finishedSeasons.forEach((s) => {
    const divCount = Math.max(1, s.divisionCount);
    let seasonHasFullDiv = false;
    for (let div = 1; div <= divCount; div += 1) {
      const divRaces = races.filter(
        (r) => r.seasonId === s.id && r.status === 'completed' && (divCount === 1 || r.division === div)
      );
      if (divRaces.length < 3) continue;
      seasonHasFullDiv = true;
      const standings = getDriverStandings(
        s.id,
        races,
        drivers,
        teams,
        divCount === 1 ? undefined : div,
        licenses,
        penalties
      );
      const row = standings.find((r) => r.driver.id === driver.id && r.races > 0 && r.licensed !== false);
      if (!row) continue;
      if (row.position === 1) {
        autoTitles += 1;
      } else if (row.position <= 3 && row.gapToLeader <= 45) {
        contenderSeasons += 1;
        if (row.gapToLeader <= 25 && (row.wins >= 2 || row.podiums >= 5)) {
          closeContender = true;
        }
      }
    }
    if (seasonHasFullDiv) fullFinishedSeasons += 1;
  });

  const titles = autoTitles + Math.max(0, driver.extraTitles ?? 0);

  // Respect optional Admin override
  if (driver.careerPhaseManual) {
    const manual = getPhaseByLabel(driver.careerPhaseManual);
    if (manual) {
      return {
        phase: manual,
        totalRaces,
        titles,
        contenderSeasons,
        reason: `Manuell gesetzt · ${totalRaces} Rennen${titles > 0 ? ` · ${titles} Titel` : ''}`,
        isManual: true,
      };
    }
  }

  // Priority 1: 3+ FWM Titles -> GOAT Legende
  if (titles >= 3) {
    return {
      phase: CAREER_PHASES[9],
      totalRaces,
      titles,
      contenderSeasons,
      reason: `${titles} FWM-Titel · ${totalRaces} Rennen`,
      isManual: false,
    };
  }

  // Priority 2: 1–2 FWM Titles -> Champion
  if (titles >= 1) {
    return {
      phase: CAREER_PHASES[8],
      totalRaces,
      titles,
      contenderSeasons,
      reason: `${titles}× FWM-Champion · ${totalRaces} Rennen`,
      isManual: false,
    };
  }

  // Priority 3: Titelkandidat (multiple title chances, or tight single-season title fight while only 1 full season is recorded)
  if (contenderSeasons >= 2 || (fullFinishedSeasons <= 1 && closeContender)) {
    return {
      phase: CAREER_PHASES[7],
      totalRaces,
      titles,
      contenderSeasons,
      reason:
        contenderSeasons >= 2
          ? `${contenderSeasons}× im Titelkampf · ${totalRaces} Rennen`
          : `Enger Top-3-Titelkampf · ${totalRaces} Rennen`,
      isManual: false,
    };
  }

  // Priority 4: Race-count progression ladder
  let phase = CAREER_PHASES[0]; // 🍼 Newcomer (0–10)
  if (totalRaces > 60) phase = CAREER_PHASES[6]; // ⭐ Legende (60+)
  else if (totalRaces >= 51) phase = CAREER_PHASES[5]; // 🧠 Veteran (51–60)
  else if (totalRaces >= 41) phase = CAREER_PHASES[4]; // 🏎️ Elite Fahrer (41–50)
  else if (totalRaces >= 31) phase = CAREER_PHASES[3]; // 🎯 Routiniert (31–40)
  else if (totalRaces >= 21) phase = CAREER_PHASES[2]; // 🌱 Etablierter Fahrer (21–30)
  else if (totalRaces >= 11) phase = CAREER_PHASES[1]; // 🚀 Nachwuchsfahrer (11–20)

  return {
    phase,
    totalRaces,
    titles,
    contenderSeasons,
    reason: `${totalRaces} gewertete Rennen (${phase.criteria})`,
    isManual: false,
  };
}

export function computeDriverDna(
  driver: Driver,
  seasons: Season[],
  races: Race[],
  drivers: Driver[],
  teams: Team[],
  licenses: License[],
  penalties: Penalty[],
  activeSeasonId?: string
): ComputedDriverDna {
  const entries: { race: Race; res: RaceResultEntry }[] = [];
  races
    .filter((r) => r.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round)
    .forEach((race) => {
      const res = race.results.find((item) => item.driverId === driver.id);
      if (res) entries.push({ race, res });
    });

  const wetEntries = entries.filter((e) => normalizeRaceWeather(e.race.weather) !== 'Trocken Rennen');
  const rainOnlyEntries = entries.filter((e) => normalizeRaceWeather(e.race.weather) === 'Regen Rennen');

  // Respect optional Admin override
  if (driver.dnaManual) {
    const manual = getDnaByLabel(driver.dnaManual);
    if (manual) {
      return {
        dna: manual,
        reason: 'Manuell vom Admin festgelegt',
        isManual: true,
        wetRacesCount: wetEntries.length,
      };
    }
  }

  // Fallback when driver has no completed races yet: derive from base attributes
  if (entries.length === 0) {
    const topAttr = [
      { id: 'quali_koenig', val: driver.pace, reason: `Hohes Grundtempo (TEM ${driver.pace})` },
      { id: 'konstant', val: driver.consistency, reason: `Starke Konstanz (KON ${driver.consistency})` },
      { id: 'ueberholjaeger', val: driver.racecraft, reason: `Starke Rennkunst (REN ${driver.racecraft})` },
    ].sort((a, b) => b.val - a.val)[0];
    const dnaObj = DRIVER_DNAS.find((d) => d.id === topAttr.id) ?? DRIVER_DNAS[4];
    return {
      dna: dnaObj,
      reason: `${topAttr.reason} · noch keine Rennen`,
      isManual: false,
      wetRacesCount: 0,
    };
  }

  const racesCount = entries.length;
  const finished = entries.filter((e) => !e.res.dnf && !e.res.dsq);
  const finishedCount = finished.length;
  const dnfs = entries.filter((e) => e.res.dnf).length;
  const dsqs = entries.filter((e) => e.res.dsq).length;

  const wins = finished.filter((e) => e.res.finishPos === 1).length;
  const podiums = finished.filter((e) => e.res.finishPos <= 3).length;
  const poles = entries.filter((e) => e.res.gridPos === 1).length;
  const top3Starts = entries.filter((e) => e.res.gridPos <= 3).length;

  const avgGrid = entries.reduce((s, e) => s + e.res.gridPos, 0) / racesCount;
  const avgFinish =
    finishedCount > 0 ? finished.reduce((s, e) => s + e.res.finishPos, 0) / finishedCount : 15;
  const avgRating = entries.reduce((s, e) => s + e.res.performanceScore, 0) / racesCount;
  const totalPoints = entries.reduce((s, e) => s + e.res.points, 0);
  const ptsPerRace = totalPoints / racesCount;

  const gains = finished.map((e) => e.res.gridPos - e.res.finishPos);
  const avgGain = finishedCount > 0 ? gains.reduce((s, g) => s + g, 0) / finishedCount : 0;
  const biggestGain = gains.length > 0 ? Math.max(0, ...gains) : 0;
  const heldCount = finished.filter(
    (e) => e.res.finishPos <= e.res.gridPos + 1 && e.res.gridPos - e.res.finishPos <= 2
  ).length;
  const heldRate = finishedCount > 0 ? heldCount / finishedCount : 0;
  const lostAvg =
    finishedCount > 0
      ? finished.reduce((s, e) => s + Math.max(0, e.res.finishPos - e.res.gridPos), 0) / finishedCount
      : 0;

  const finishRate = finishedCount / racesCount;
  const dnfRate = (dnfs + dsqs) / racesCount;
  const finishVariance =
    finishedCount > 1
      ? finished.reduce((s, e) => s + Math.pow(e.res.finishPos - avgFinish, 2), 0) / finishedCount
      : 16;
  const finishStdDev = Math.sqrt(finishVariance);

  const racePenaltySec = entries.reduce((s, e) => s + (e.res.penaltySec ?? 0), 0);
  const stewardPenalties = penalties.filter(
    (p) => p.driverId === driver.id && p.status !== 'Aufgehoben'
  );
  const stewardPenaltyPts = stewardPenalties.reduce((s, p) => s + (p.penaltyPoints ?? 0), 0);
  const penaltiesPerRace = (stewardPenalties.length + racePenaltySec / 5) / racesCount;

  // Check active/latest season standing position for Titelanwärter
  const targetSeason =
    seasons.find((s) => s.id === activeSeasonId) ??
    seasons.find((s) => s.status === 'active') ??
    seasons[0];
  let bestStandingPos = 99;
  let gapToLeader = 999;
  if (targetSeason) {
    const standings = getDriverStandings(
      targetSeason.id,
      races,
      drivers,
      teams,
      targetSeason.divisionCount > 1 ? driver.division : undefined,
      licenses,
      penalties
    );
    const row = standings.find((r) => r.driver.id === driver.id && r.races >= 3);
    if (row) {
      bestStandingPos = row.position;
      gapToLeader = row.gapToLeader;
    }
  }

  // Score each of the 9 DNA profiles on a comparable 0–100 scale
  const scores: Record<string, { score: number; reason: string }> = {
    vollstrecker: {
      score: 0,
      reason: `${wins} Siege · ${podiums} Podien in ${racesCount} Rennen`,
    },
    quali_koenig: {
      score: 0,
      reason: `${poles} Poles · ${top3Starts}× Top-3-Start (Ø Start P${avgGrid.toFixed(1)})`,
    },
    ueberholjaeger: {
      score: 0,
      reason: `Ø +${Math.max(0, avgGain).toFixed(1)} Plätze/Rennen (Bestwert +${biggestGain})`,
    },
    verteidiger: {
      score: 0,
      reason: `Position in ${Math.round(heldRate * 100)}% der Rennen gehalten`,
    },
    konstant: {
      score: 0,
      reason: `${Math.round(finishRate * 100)}% Zielankunft · Ø P${avgFinish.toFixed(1)}`,
    },
    regenmeister: {
      score: 0,
      reason: 'Starke Pace im Regen',
    },
    risikofahrer: {
      score: 0,
      reason: `${dnfs + dsqs} Ausfälle bei ${Math.round(avgRating)} Ø Rating`,
    },
    aggressor: {
      score: 0,
      reason: `${stewardPenalties.length} Strafen · ${racePenaltySec}s Zeitstrafen`,
    },
    titelanwaerter: {
      score: 0,
      reason: `P${bestStandingPos} in der WM · ${ptsPerRace.toFixed(1)} Pkt./Rennen`,
    },
  };

  // 1. 🏁 Vollstrecker: clinical race winner / podium converter
  if (wins >= 2 || (podiums >= 4 && wins >= 1)) {
    const winRatio = wins / racesCount;
    const podRatio = podiums / racesCount;
    scores.vollstrecker.score =
      42 + winRatio * 95 + podRatio * 30 + (avgFinish <= avgGrid + 0.5 ? 8 : 0);
  }

  // 2. ⚡ Quali-König: strong qualifying pace relative to race finish & Poles/Top-3 grid
  if (poles >= 2 || top3Starts >= 3 || (avgGrid <= 4.8 && avgGrid < avgFinish - 0.6)) {
    scores.quali_koenig.score =
      36 +
      (poles / racesCount) * 85 +
      (top3Starts / racesCount) * 35 +
      Math.max(0, avgFinish - avgGrid) * 7 +
      (avgGrid <= 4.5 ? 10 : 0);
  }

  // 3. 🦅 Überholjäger: consistently climbs forward from grid to finish
  if (avgGain >= 1.4 && finishedCount >= 2) {
    scores.ueberholjaeger.score =
      40 + avgGain * 14 + Math.min(18, biggestGain * 2.2);
  }

  // 4. 🛡️ Verteidiger: holds starting position tightly with minimal places lost & clean driving
  if (finishedCount >= 2 && heldRate >= 0.45 && lostAvg <= 1.8 && avgGain > -1.2 && avgGain < 2.2) {
    scores.verteidiger.score =
      42 + heldRate * 42 + Math.max(0, 2.0 - lostAvg) * 14 + (dnfs === 0 ? 6 : 0);
  }

  // 5. 🎯 Konstant: high finish rate & low position spread
  if (racesCount >= 2 && finishRate >= 0.8) {
    const stabilityBonus = Math.max(0, 4.5 - finishStdDev) * 8.5;
    scores.konstant.score = 34 + finishRate * 30 + stabilityBonus + (racesCount >= 6 ? 8 : 0);
  }

  // 6. 🌧️ Regenmeister: shines in Rain / Mixed races (priority when wet data is strong!)
  if (wetEntries.length >= 1) {
    const wetFinished = wetEntries.filter((e) => !e.res.dnf && !e.res.dsq);
    if (wetFinished.length >= 1) {
      const wetAvgFinish =
        wetFinished.reduce((s, e) => s + e.res.finishPos, 0) / wetFinished.length;
      const wetAvgRating =
        wetFinished.reduce((s, e) => s + e.res.performanceScore, 0) / wetFinished.length;
      const wetAvgGain =
        wetFinished.reduce((s, e) => s + (e.res.gridPos - e.res.finishPos), 0) / wetFinished.length;
      const wetPodiums = wetFinished.filter((e) => e.res.finishPos <= 3).length;
      const dryFinished = finished.filter((e) => normalizeRaceWeather(e.race.weather) === 'Trocken Rennen');
      const dryAvgFinish =
        dryFinished.length > 0
          ? dryFinished.reduce((s, e) => s + e.res.finishPos, 0) / dryFinished.length
          : avgFinish;
      const wetAdvantage = dryAvgFinish - wetAvgFinish;

      if (wetAvgFinish <= 4.5 || wetAdvantage >= 2.0 || wetAvgGain >= 2.5 || wetPodiums >= 1) {
        const rainWeight = rainOnlyEntries.length > 0 ? 14 : 6;
        scores.regenmeister.score =
          50 +
          rainWeight +
          Math.max(0, 6 - wetAvgFinish) * 8 +
          Math.max(0, wetAdvantage) * 7 +
          Math.max(0, wetAvgGain) * 4 +
          (wetAvgRating >= 84 ? 10 : 0);
        scores.regenmeister.reason = `Ø P${wetAvgFinish.toFixed(1)} in ${wetEntries.length} Regen-/Wechselhaft-Rennen`;
      }
    }
  }

  // 7. 🔥 Risikofahrer: high DNF/DSQ volatility paired with strong peak results or overtaking
  if (dnfRate >= 0.25 && racesCount >= 2) {
    const bestFinish = finishedCount > 0 ? Math.min(...finished.map((e) => e.res.finishPos)) : 20;
    const peakBonus = bestFinish <= 5 ? 16 : bestFinish <= 8 ? 8 : 0;
    scores.risikofahrer.score = 44 + dnfRate * 68 + peakBonus + (biggestGain >= 4 ? 8 : 0);
  }

  // 8. 💥 Aggressor: genuinely high penalty load (multiple steward penalties / penalty points or heavy time penalties)
  const avgPenaltySecPerRace = racePenaltySec / racesCount;
  if (
    stewardPenalties.length >= 3 ||
    stewardPenaltyPts >= 6 ||
    (racePenaltySec >= 24 && avgPenaltySecPerRace >= 3.0) ||
    penaltiesPerRace >= 2.2
  ) {
    scores.aggressor.score =
      46 +
      Math.min(30, avgPenaltySecPerRace * 6) +
      stewardPenalties.length * 8 +
      stewardPenaltyPts * 4;
  }

  // 9. 🏆 Titelanwärter: top 3 in championship with high points/race
  if (bestStandingPos <= 3 && racesCount >= 5 && ptsPerRace >= 14 && gapToLeader <= 55) {
    scores.titelanwaerter.score =
      52 +
      (bestStandingPos === 1 ? 26 : bestStandingPos === 2 ? 22 : 16) +
      Math.min(20, (ptsPerRace - 12) * 1.8) +
      (finishRate >= 0.9 ? 8 : 0);
  }

  // Pick highest scoring DNA
  let bestId = 'konstant';
  let bestScore = -1;
  Object.entries(scores).forEach(([id, entry]) => {
    if (entry.score > bestScore) {
      bestScore = entry.score;
      bestId = id;
    }
  });

  const matchedDna = DRIVER_DNAS.find((d) => d.id === bestId) ?? DRIVER_DNAS[4];
  return {
    dna: matchedDna,
    reason: scores[bestId]?.reason ?? matchedDna.summary,
    isManual: false,
    wetRacesCount: wetEntries.length,
  };
}
