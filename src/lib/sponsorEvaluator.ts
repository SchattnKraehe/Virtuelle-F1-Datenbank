import { getSponsorById } from './sponsors';
import {
  evaluateTeamSponsorRaceGoal,
  getTeamSponsorByName,
  TeamSeasonSheet,
} from './teamFinancesRules';
import { Driver, DriverLoan, Penalty, RaceResultEntry, Team } from './types';

export type SeasonGoalStatus = 'reached' | 'on_track' | 'behind' | 'missed' | 'open';

export interface SeasonGoalEvaluation {
  status: SeasonGoalStatus;
  achieved: boolean;
  progressLabel: string;
}

/**
 * Ermittelt den aktiven Fahrersponsor (primär aus dem Vertrag, alternativ aus einer Saison-Leihe).
 */
export function resolveDriverSponsorId(
  driver: Driver,
  loans: DriverLoan[],
  seasonId: string
): string | undefined {
  if (driver.contract?.sponsorId) return driver.contract.sponsorId;
  const seasonLoanWithSponsor = loans.find(
    (l) => l.seasonId === seasonId && l.driverId === driver.id && Boolean(l.sponsorId)
  );
  return seasonLoanWithSponsor?.sponsorId;
}

/**
 * Ermittelt den aktiven Team-Sponsor für eine Saison (Firestore Team-Feld vor lokalem Kostenbogen).
 */
export function resolveTeamSponsorName(
  team: Team,
  seasonId: string,
  sheet?: TeamSeasonSheet
): string {
  const fromTeam = team.sponsorBySeason?.[seasonId]?.trim();
  if (fromTeam && fromTeam !== '—') return fromTeam;
  const fromSheet = sheet?.divisions?.[0]?.sponsorName?.trim();
  if (fromSheet && fromSheet !== '—') return fromSheet;
  return '';
}

/**
 * Bewertet die Rennziele eines Fahrersponsors für ein einzelnes Rennen anhand Ergebnis & Strafen.
 */
export function evaluateDriverSponsorRaceGoal(
  sponsorId: string | undefined,
  entry: RaceResultEntry,
  totalStarters: number,
  confirmedPenaltiesForDriverInRace: Penalty[]
): boolean {
  const sponsor = getSponsorById(sponsorId);
  if (!sponsor) return false;

  const finishedOk = !entry.dnf && !entry.dsq && entry.finishPos > 0;
  const q2Limit = Math.min(15, Math.max(1, totalStarters - 5));
  const lastPos = Math.max(1, totalStarters);
  const hasAnyConfirmedPenalty = confirmedPenaltiesForDriverInRace.length > 0;
  const hasConfirmedTimePenalty = confirmedPenaltiesForDriverInRace.some(
    (p) => p.timePenaltySec > 0
  );

  switch (sponsor.id) {
    case 'apple':
      return finishedOk && entry.finishPos === 1 && entry.gridPos === 1;
    case 'onlyfans':
      return finishedOk && entry.finishPos <= 3 && entry.gridPos > 0 && entry.gridPos <= 4;
    case 'qatar-airways':
      return finishedOk && entry.finishPos <= 5 && entry.gridPos > 0 && entry.gridPos <= 7;
    case 'microsoft':
      return finishedOk && entry.finishPos <= 8 && entry.penaltySec === 0 && !hasAnyConfirmedPenalty;
    case 'discord':
      return (
        finishedOk &&
        entry.penaltySec === 0 &&
        !hasConfirmedTimePenalty &&
        entry.gridPos > 0 &&
        entry.gridPos <= q2Limit
      );
    case 'logitech':
      return finishedOk && entry.finishPos <= 10 && entry.gridPos > 0 && entry.gridPos < q2Limit;
    case 'twitch':
      return finishedOk && entry.points > 0 && entry.gridPos > 0 && entry.gridPos <= q2Limit;
    case 'tinder':
      return finishedOk && entry.finishPos <= 18 && entry.gridPos > 0 && entry.gridPos <= 18;
    case 'armani':
      return (
        finishedOk &&
        entry.finishPos < lastPos &&
        entry.gridPos > 0 &&
        entry.gridPos < lastPos
      );
    case 'louis-vuitton':
      return finishedOk;
    default:
      return false;
  }
}

/**
 * Bewertet das Saisonziel eines Fahrersponsors (Live-Fortschritt während der Saison & Endstand nach 12 Rennen).
 */
export function evaluateDriverSponsorSeasonGoal(params: {
  sponsorId?: string;
  standingPos: number | null;
  points: number;
  wins: number;
  podiums: number;
  avgFinish: number;
  finishedRaces: number;
  completedSeasonRaces: number;
  totalSeasonRaces?: number;
}): SeasonGoalEvaluation {
  const {
    sponsorId,
    standingPos,
    points,
    wins,
    podiums,
    avgFinish,
    finishedRaces,
    completedSeasonRaces,
    totalSeasonRaces = 12,
  } = params;

  const sponsor = getSponsorById(sponsorId);
  if (!sponsor) {
    return { status: 'open', achieved: false, progressLabel: 'Kein Sponsor' };
  }

  const seasonFinished = completedSeasonRaces >= totalSeasonRaces;
  const noRacesYet = completedSeasonRaces === 0;

  const evalCumulative = (current: number, target: number, unit: string): SeasonGoalEvaluation => {
    const label = `${current}/${target} ${unit}`;
    if (current >= target) {
      return { status: 'reached', achieved: true, progressLabel: label };
    }
    if (noRacesYet) {
      return { status: 'open', achieved: false, progressLabel: label };
    }
    return {
      status: seasonFinished ? 'missed' : 'behind',
      achieved: false,
      progressLabel: label,
    };
  };

  const evalStandingOrAvg = (
    currentlyMet: boolean,
    label: string,
    hasData: boolean
  ): SeasonGoalEvaluation => {
    if (noRacesYet || !hasData) {
      return { status: 'open', achieved: false, progressLabel: label };
    }
    if (currentlyMet) {
      return {
        status: seasonFinished ? 'reached' : 'on_track',
        achieved: true,
        progressLabel: label,
      };
    }
    return {
      status: seasonFinished ? 'missed' : 'behind',
      achieved: false,
      progressLabel: label,
    };
  };

  switch (sponsor.id) {
    case 'apple':
      return evalStandingOrAvg(
        standingPos === 1,
        standingPos ? `Aktuell P${standingPos} (Ziel: P1)` : 'Ziel: P1 F-WM',
        standingPos !== null
      );
    case 'onlyfans':
      return evalCumulative(wins, 3, 'Siege');
    case 'qatar-airways':
      return evalCumulative(podiums, 7, 'Podien');
    case 'microsoft':
      return evalCumulative(podiums, 3, 'Podien');
    case 'discord':
      return evalStandingOrAvg(
        finishedRaces > 0 && avgFinish <= 7,
        finishedRaces > 0 ? `Ø P${avgFinish.toFixed(1).replace('.', ',')} (≤ P7)` : 'Ziel: Ø P7',
        finishedRaces > 0
      );
    case 'logitech':
      return evalStandingOrAvg(
        finishedRaces > 0 && avgFinish <= 10,
        finishedRaces > 0 ? `Ø P${avgFinish.toFixed(1).replace('.', ',')} (≤ P10)` : 'Ziel: Ø P10',
        finishedRaces > 0
      );
    case 'twitch':
      return evalStandingOrAvg(
        finishedRaces > 0 && avgFinish <= 15,
        finishedRaces > 0 ? `Ø P${avgFinish.toFixed(1).replace('.', ',')} (≤ P15)` : 'Ziel: Ø P15',
        finishedRaces > 0
      );
    case 'tinder':
      return evalCumulative(points, 10, 'Pkt.');
    case 'armani':
      return evalCumulative(points, 8, 'Pkt.');
    case 'louis-vuitton':
      return evalCumulative(points, 5, 'Pkt.');
    default:
      return { status: 'open', achieved: false, progressLabel: '—' };
  }
}

/**
 * Bewertet das Saisonziel eines Team-Sponsors (Live-Fortschritt während der Saison & Endstand nach 12 Rennen).
 */
export function evaluateTeamSponsorSeasonGoal(params: {
  sponsorName?: string;
  kwmPos: number | null;
  teamPoints: number;
  hasFwmChampion: boolean;
  completedSeasonRaces: number;
  totalSeasonRaces?: number;
}): SeasonGoalEvaluation {
  const {
    sponsorName,
    kwmPos,
    teamPoints,
    hasFwmChampion,
    completedSeasonRaces,
    totalSeasonRaces = 12,
  } = params;

  const sponsor = getTeamSponsorByName(sponsorName);
  if (!sponsor) {
    return { status: 'open', achieved: false, progressLabel: 'Kein Sponsor' };
  }

  const seasonFinished = completedSeasonRaces >= totalSeasonRaces;
  const noRacesYet = completedSeasonRaces === 0;

  const evalCumulative = (current: number, target: number): SeasonGoalEvaluation => {
    const label = `${current}/${target} K-WM Pkt.`;
    if (current >= target) {
      return { status: 'reached', achieved: true, progressLabel: label };
    }
    if (noRacesYet) {
      return { status: 'open', achieved: false, progressLabel: label };
    }
    return {
      status: seasonFinished ? 'missed' : 'behind',
      achieved: false,
      progressLabel: label,
    };
  };

  const evalStanding = (met: boolean, label: string): SeasonGoalEvaluation => {
    if (noRacesYet || kwmPos === null) {
      return { status: 'open', achieved: false, progressLabel: label };
    }
    if (met) {
      return {
        status: seasonFinished ? 'reached' : 'on_track',
        achieved: true,
        progressLabel: label,
      };
    }
    return {
      status: seasonFinished ? 'missed' : 'behind',
      achieved: false,
      progressLabel: label,
    };
  };

  switch (sponsor.id) {
    case 'apple':
    case 'onlyfans':
      return evalStanding(
        kwmPos === 1 && hasFwmChampion,
        `KWM ${kwmPos ? `P${kwmPos}` : '—'} · FWM ${hasFwmChampion ? 'P1' : 'nicht P1'}`
      );
    case 'qatar-airways':
      return evalStanding(kwmPos === 1, `KWM ${kwmPos ? `P${kwmPos}` : '—'} (Ziel: P1)`);
    case 'microsoft':
      return evalStanding(
        hasFwmChampion,
        hasFwmChampion ? 'F-WM Leader im Team' : 'Kein F-WM P1 im Team'
      );
    case 'discord':
      return evalStanding(
        kwmPos !== null && kwmPos <= 3,
        `KWM ${kwmPos ? `P${kwmPos}` : '—'} (Top 3)`
      );
    case 'logitech':
      return evalStanding(
        kwmPos !== null && kwmPos <= 5,
        `KWM ${kwmPos ? `P${kwmPos}` : '—'} (Top 5)`
      );
    case 'twitch':
      return evalStanding(
        kwmPos !== null && kwmPos <= 7,
        `KWM ${kwmPos ? `P${kwmPos}` : '—'} (Top 7)`
      );
    case 'tinder':
      return evalStanding(
        kwmPos !== null && kwmPos <= 9,
        `KWM ${kwmPos ? `P${kwmPos}` : '—'} (Top 9)`
      );
    case 'armani':
      return evalCumulative(teamPoints, 10);
    case 'louis-vuitton':
      return evalCumulative(teamPoints, 5);
    default:
      return { status: 'open', achieved: false, progressLabel: '—' };
  }
}

export { evaluateTeamSponsorRaceGoal };
