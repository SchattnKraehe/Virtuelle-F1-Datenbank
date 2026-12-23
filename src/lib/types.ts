export type SeasonStatus = 'active' | 'preview' | 'archived';

export interface Season {
  id: string;
  code: string; // e.g. "02/26"
  name: string; // e.g. "Saison 02/26"
  status: SeasonStatus;
  divisionCount: number; // 1, 2, 3, ...
  divisionNames: string[];
  pointValueByDivision?: Record<string, number>; // key = "1", "2", ... -> Kosten pro Punkt (€ Abzug vom Fahrerkonto)
  licenseCostByDivision?: Record<string, number>; // key = "1", "2", ... -> Lizenzkosten am Saisonende (€)
  startDate: string;
  endDate: string;
  description?: string;
  licenseSettled?: boolean;
  licenseSettledAt?: string;
  licenseSettledCount?: number;
  licenseResetTag?: string;
  updatedAt?: string;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  color: string;
  secondaryColor: string;
  countryCode: string;
  baseBudget: number;
  balance?: number; // Gesamt-Kontostand / Team-Vermögen in EUR
  performanceFactor: number; // 0.85 to 1.15
  principal?: string;
  principalUid?: string; // optional linked Firebase UID for team principal login
  carImageUrl?: string; // 3/4 F1 team car render (Fahrer page)
  carSideImageUrl?: string; // side-profile F1 team car render (WM & KWM tables)
  sponsorBySeason?: Record<string, string>; // key = seasonId -> Team-Sponsor name (e.g. "DISCORD")
  principalBySeason?: Record<string, string>; // key = seasonId -> Teamchef-Name in dieser Saison (Hall of Fame / Archiv)
  balanceBeforeSeasonBySeason?: Record<string, number>; // key = seasonId -> Kontostand vor Saison (cloud-synced, e.g. nach Auktion)
  updatedAt?: string;
}

export type DriverStatus = 'Teamfahrer' | 'Free Agent' | 'Nicht verfügbar';
export type DriverSeasonRole = 'Stammfahrer' | 'Ersatzfahrer' | 'Nicht verfügbar';

export interface MarketHistoryPoint {
  roundLabel: string;
  seasonId: string;
  value: number;
  delta: number;
}

export interface ContractObjectiveCondition {
  minWmPoints?: number;
  maxWmPosition?: number;
  minRaces?: number;
}

export interface SponsorContractDefinition {
  id: string;
  name: string;
  instantPayment: number;
  seasonBonus: number;
  seasonGoal: string;
  raceBonus: number;
  raceGoals: string[];
  totalValue: number; // based on 12 races as shown in sponsor sheet
}

export interface DriverContract {
  teamId: string;
  termSeasons: 1 | 2; // 1 = aktuelle Saison, 2 = +1 weitere Saison
  extensionSalaryIncreasePct: number; // Gehaltsanstieg in % bei Verlängerung
  autoExtendEnabled: boolean;
  autoExtend?: ContractObjectiveCondition;
  salary: number; // min. 5.000.000 €
  severance: number; // Abfindung, min. 15.000.000 €
  isTeamPrincipal: boolean; // TC haben keine Ausstiegsklausel
  releaseClause?: number; // min. aktueller Marktwert (entfällt bei TC)
  sponsorId?: string;
  bonusEnabled: boolean;
  bonusAmount?: number;
  bonusConditions?: ContractObjectiveCondition;
  clauseText?: string;
  payoutSeasonId?: string;
  paidSalaryAmount?: number;
  paidSponsorAmount?: number;
  paidTeamId?: string;
  paidAt?: string;
  updatedAt?: string;
}

export interface Driver {
  id: string;
  name: string;
  number: number;
  countryCode: string;
  countryName: string;
  status: DriverStatus;
  teamId: string; // "" for Free Agent
  principalTeamId?: string; // optional team assignment for non-driving Teamchef (TC)
  division: number; // 1-indexed division assignment for active season
  helmetUrl: string;
  avatarUrl?: string; // custom uploaded profile picture
  displayImageMode?: 'helmet' | 'avatar'; // preferred main portrait
  isBlankProfile: boolean;
  licensed?: boolean; // true = aktive Lizenz (Punkte für Fahrer-WM), false = keine Lizenz (nur Team-Punkte)
  seasonRole?: DriverSeasonRole; // Geplante Rolle für die Saison (Stammfahrer / Ersatzfahrer / Nicht verfügbar)
  archived?: boolean; // true = nicht in aktuelle Saison übernommen (für Teamchefs ausgeblendet, reaktivierbar)
  archivedAt?: string;
  archivedFromSeasonId?: string;
  contract?: DriverContract;
  ownerUid: string; // "" if unlinked
  marketValue: number; // in EUR
  baseOvr: number; // 40-100
  pace: number;
  consistency: number;
  racecraft: number;
  experience: number;
  careerPhase: string; // e.g. "🍼 Newcomer", "👑 Champion"
  careerPhaseManual?: string; // optional Admin override (empty = auto)
  dna: string; // e.g. "🏁 Vollstrecker", "🌧️ Regenmeister"
  dnaManual?: string; // optional Admin override (empty = auto)
  extraTitles?: number; // optional historical FWM titles before archived seasons
  careerRacesOffset?: number; // optional historical races before archived seasons
  strength: string; // e.g. "Reifenmanagement"
  eaName?: string; // optional EA ID
  psnName?: string; // optional PSN ID
  discordName?: string; // optional Discord Name
  showGamertagsOnProfile?: boolean; // opt-in: EA/PSN/Discord im Profil öffentlich anzeigen
  birthDate?: string; // optional YYYY-MM-DD
  showBirthdayOnProfile?: boolean; // opt-in: Geburtstag im Profil & automatischer Glückwunsch auf dem Dashboard
  f1Since?: string; // optional z. B. "2019" oder "F1 2020"
  balance: number; // current financial balance in EUR
  balanceBeforeSeason?: number; // Kontostand vor Saisonbeginn in EUR
  marketHistory: MarketHistoryPoint[];
  updatedAt?: string;
}

export interface SettingsSnapshot {
  version: number;
  realisticPerformance: boolean;
  teamFactors: Record<string, number>;
  capturedAt: string;
}

export interface RaceResultEntry {
  driverId: string;
  teamId: string;
  gridPos: number;
  finishPos: number;
  points: number;
  dnf: boolean;
  dsq: boolean;
  fastestLap: boolean;
  dotd: boolean;
  cleanestDriver?: boolean;
  timeGap: string; // e.g. "LEADER", "+2.418s", "DNF"
  penaltySec: number;
  performanceScore: number; // snapshot-locked computed rating for THIS race
  rawPerformanceScore: number; // unadjusted score
  carFactorUsed: number; // snapshot car factor applied (1.0 when realistic=false)
}

export type RaceWeather = 'Trocken Rennen' | 'Wechselhaftes Rennen' | 'Regen Rennen';

export interface RaceOrganizationInfo {
  lobbyHost: string;
  altHost: string;
  streamerName: string;
  streamUrl: string;
  streamerEa: string;
  streamerPsn: string;
  streamerNote: string;
}

export interface Race {
  id: string;
  seasonId: string;
  round: number;
  name: string;
  track: string;
  countryCode: string;
  date: string; // ISO YYYY-MM-DD
  time?: string; // e.g. "20:00"
  laps: number;
  distanceKm: number;
  status: 'upcoming' | 'completed';
  division: number; // 1-indexed (always 1 when season has 1 division)
  weather?: RaceWeather | string;
  dotdDriverId?: string;
  fastestLapDriverId?: string;
  cleanestDriverId?: string;
  results: RaceResultEntry[];
  settingsSnapshot?: SettingsSnapshot;
  trackImageUrl?: string;
  registrationDeadline?: string; // ISO local datetime YYYY-MM-DDTHH:mm (An-/Abmeldeschluss)
  raceOrg?: RaceOrganizationInfo;
  updatedAt?: string;
}

export interface RaceRegistration {
  id: string; // `${raceId}__${driverId}`
  raceId: string;
  seasonId: string;
  division: number;
  teamId: string; // registering team (own team or loan target team)
  driverId: string;
  isLoan: boolean;
  status: 'Angemeldet' | 'Abgemeldet';
  isLate?: boolean; // true wenn nach An-/Abmeldeschluss an- oder abgemeldet
  paymentAmount?: number; // paid by team, credited to driver
  registeredByRole: 'team_principal' | 'admin';
  registeredByName: string;
  updatedAt: string;
}

export type FinanceCategory =
  | 'Startguthaben'
  | 'Gutschrift'
  | 'Gehalt'
  | 'Sponsor'
  | 'Punkte-Prämie'
  | 'Lizenzkosten'
  | 'Leihvertrag'
  | 'Strafe'
  | 'Gebühr';

export interface FinanceTransaction {
  id: string;
  driverId: string;
  seasonId: string;
  category: FinanceCategory;
  amount: number; // positive = income, negative = expense
  description: string;
  date: string;
  teamId?: string;
  counterpartyTeamId?: string;
  entityType?: 'driver' | 'team';
  createdAt?: string;
}

export interface DriverLoan {
  id: string;
  seasonId: string;
  driverId: string;
  fromTeamId: string;
  toTeamId: string;
  racesCount: number;
  startRound: number;
  fee: number;
  driverGetsPaid?: boolean; // false bei Team-zu-Team-Leihe (Fahrer hat gültigen Vertrag)
  sponsorId?: string; // Fahrersponsor bei Leihbuchung (muss vor 1. Rennen des Fahrers eingetragen sein)
  sponsorApprovedLate?: boolean; // Admin-Freigabe bei nachträglicher Sponsor-Eintragung
  note?: string;
  status: 'Aktiv' | 'Abgeschlossen' | 'Geplant';
  updatedAt?: string;
}

export interface Penalty {
  id: string;
  seasonId: string;
  raceId: string;
  driverId: string;
  division: number;
  reason: string;
  timePenaltySec: number;
  penaltyPoints: number; // Lizenz-/Strafpunkte (PP) – kein Einfluss auf WM/KWM
  wmPointsDeduction?: number; // Nachträglicher WM-Punkte-Abzug (nur Fahrer-WM, niemals KWM)
  deductFromTeam?: boolean; // Veraltet / ungenutzt: WM-Abzug gilt niemals für die KWM
  gridDrop: number;
  fineAmount: number;
  status: 'Bestätigt' | 'In Prüfung' | 'Aufgehoben';
  date: string;
}

export interface License {
  id: string;
  seasonId: string;
  driverId: string;
  tier: 'Superlizenz A' | 'Lizenz B' | 'Rookie C' | 'Gesperrt';
  penaltyPoints: number;
  cost: number;
  feePaid?: boolean;
  onlyTeamPoints?: boolean; // true = Fahrer fährt ohne Lizenz (nur Punkte für Konstrukteurs-WM)
  status: 'Aktiv' | 'Verwarnung' | 'Entzogen';
  validUntil: string;
}

export interface LeagueSettings {
  leagueName: string;
  logoUrl?: string; // optional custom league logo replacing the "R" crest
  realisticPerformance: boolean;
  settingsVersion: number;
  teamFactors: Record<string, number>;
  defaultRaceOrg?: RaceOrganizationInfo;
  deletedDriverIds?: string[];
  updatedAt: string;
}

export interface SettingsHistoryEntry {
  id: string;
  version: number;
  realisticPerformance: boolean;
  teamFactors: Record<string, number>;
  note: string;
  changedAt: string;
}

export type NavRoute =
  | 'dashboard'
  | 'drivers'
  | 'market'
  | 'compare'
  | 'teams'
  | 'registrations'
  | 'races'
  | 'standings'
  | 'constructors'
  | 'loans'
  | 'finances'
  | 'teamFinances'
  | 'sponsors'
  | 'penalties'
  | 'calendar'
  | 'licenses'
  | 'hallOfFame'
  | 'archive'
  | 'settings';

export type UserRole = 'visitor' | 'driver' | 'team_principal' | 'league_director' | 'admin';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'pending' | 'active';
  linkedDriverId: string;
  linkedTeamId: string;
  eaName?: string;
  psnName?: string;
  discordName?: string;
  lastSeenAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VisitDayStat {
  date: string; // YYYY-MM-DD
  visits: number;
  signedInVisits: number;
  updatedAt: string;
}

export interface DriverStandingRow {
  position: number;
  driver: Driver;
  team: Team | undefined;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  races: number;
  avgFinish: number;
  avgRating: number;
  gapToLeader: number;
  licensed?: boolean;
  onlyTeamPoints?: boolean;
  isSeasonSubstitute?: boolean;
  substituteTeams?: Team[];
  rawPoints?: number;
  wmDeduction?: number;
}

export interface ConstructorStandingRow {
  position: number;
  team: Team;
  points: number;
  wins: number;
  podiums: number;
  drivers: Driver[];
  substituteDrivers?: Driver[];
  gapToLeader: number;
  rawPoints?: number;
  wmDeduction?: number;
}

export interface ComputedDriverStats {
  races: number;
  wins: number;
  podiums: number;
  p4to6: number;
  p7to10: number;
  poles: number;
  top3Starts: number;
  avgStart: number;
  avgFinish: number;
  fastestLaps: number;
  dotdCount: number;
  grandSlams: number;
  biggestGain: number;
  netPositions: number;
  longestWinStreak: number;
  dnfs: number;
  dsqs: number;
  penaltiesCount: number;
  finishRate: number;
  avgRating: number;
  totalPoints: number;
  rawPoints?: number;
  wmDeduction?: number;
  computedOvr: number;
}
