import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  DEFAULT_LEAGUE_LOGO_URL,
  DEFAULT_RACE_ORG,
  HISTORICAL_ARCHIVED_DRIVERS,
  INITIAL_DRIVERS,
  INITIAL_FINANCES,
  INITIAL_LICENSES,
  INITIAL_LOANS,
  INITIAL_PENALTIES,
  INITIAL_RACE_REGISTRATIONS,
  INITIAL_RACES,
  INITIAL_SEASONS,
  INITIAL_SETTINGS,
  INITIAL_SETTINGS_HISTORY,
  INITIAL_TEAMS,
} from '../lib/seedData';
import { applyS03RosterMigration } from '../lib/s03RosterMigration';
import { getSponsorById } from '../lib/sponsors';
import {
  computeEffectiveTeamFinanceSummary,
  getTeamSponsorByName,
  loadTeamSeasonSheetsForSeason,
  saveTeamSeasonSheetsForSeason,
} from '../lib/teamFinancesRules';
import {
  applyCareerRatingsAndMarketValues,
  calculateRacePerformance,
  computeDiv2AdjustedMarketValues,
  findDriverNumberConflict,
  getPointsForPosition,
  getTeamDivisionDrivers,
  isDriverActiveInSeason,
  isPastRegistrationDeadline,
  MARKET_VALUE_MAX,
  MARKET_VALUE_MIN,
  MAX_DRIVERS_PER_TEAM_PER_DIVISION,
  rescaleMarketValues,
} from '../lib/calculations';
import {
  Driver,
  DriverContract,
  DriverLoan,
  DriverSeasonRole,
  FinanceTransaction,
  LeagueSettings,
  License,
  NavRoute,
  Penalty,
  Race,
  RaceOrganizationInfo,
  RaceRegistration,
  RaceResultEntry,
  RaceWeather,
  Season,
  SettingsHistoryEntry,
  SettingsSnapshot,
  Team,
  UserAccount,
  UserRole,
  VisitDayStat,
} from '../lib/types';

const STORAGE_KEY = 'racehub_state_v25';
const VISIT_DAY_STORAGE_KEY = 'racehub_visit_day_v1';

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeSettings(raw?: LeagueSettings): LeagueSettings {
  if (!raw) return INITIAL_SETTINGS;
  const mergedOrg: RaceOrganizationInfo = {
    ...DEFAULT_RACE_ORG,
    ...(raw.defaultRaceOrg ?? {}),
  };
  if (mergedOrg.lobbyHost === 'Salamander_no_Luca') {
    mergedOrg.lobbyHost = DEFAULT_RACE_ORG.lobbyHost;
  }
  if (mergedOrg.altHost === 'SchattnKraehe | Toby') {
    mergedOrg.altHost = DEFAULT_RACE_ORG.altHost;
  }
  return {
    ...INITIAL_SETTINGS,
    ...raw,
    logoUrl: raw.logoUrl === undefined ? DEFAULT_LEAGUE_LOGO_URL : raw.logoUrl,
    defaultRaceOrg: mergedOrg,
  };
}

function mergeTeamCarImages(list: Team[]): Team[] {
  return list.map((t) => {
    const seed = INITIAL_TEAMS.find((it) => it.id === t.id);
    return {
      ...t,
      balance: t.balance ?? seed?.balance,
      carImageUrl: t.carImageUrl || seed?.carImageUrl,
      carSideImageUrl: t.carSideImageUrl || seed?.carSideImageUrl,
    };
  });
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'cyan' | 'gold' | 'red';
}

interface StoredLeagueState {
  seasons: Season[];
  teams: Team[];
  drivers: Driver[];
  races: Race[];
  raceRegistrations: RaceRegistration[];
  finances: FinanceTransaction[];
  loans: DriverLoan[];
  penalties: Penalty[];
  licenses: License[];
  settings: LeagueSettings;
  settingsHistory: SettingsHistoryEntry[];
}

function mergeById<T extends { id: string }>(baseList: T[], overrideList: T[]): T[] {
  const map = new Map<string, T>();
  baseList.forEach((item) => map.set(item.id, item));
  overrideList.forEach((item) => map.set(item.id, item));
  return Array.from(map.values());
}

function getSeasonChronoKey(season: Season): number {
  const code = typeof season?.code === 'string' ? season.code.trim() : '';
  const m = code.match(/^(\d{1,2})\s*[/\-.\s]\s*(\d{2,4})$/);
  if (m) {
    const seq = Number(m[1]);
    const rawYear = Number(m[2]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    return year * 100 + seq;
  }
  const ts = typeof season?.startDate === 'string' ? Date.parse(season.startDate) : Number.NaN;
  if (!Number.isNaN(ts)) return ts;
  return 0;
}

/** Sort seasons strictly by age: oldest first (01/26 -> 02/26 -> 03/26 -> ...) */
function sortSeasons(list: Season[]): Season[] {
  return [...list].sort((a, b) => {
    const keyDiff = getSeasonChronoKey(a) - getSeasonChronoKey(b);
    if (keyDiff !== 0) return keyDiff;
    const dateDiff = String(a?.startDate ?? '').localeCompare(String(b?.startDate ?? ''));
    if (dateDiff !== 0) return dateDiff;
    return String(a?.code ?? '').localeCompare(String(b?.code ?? ''));
  });
}

const S03_ACTIVATION_CUTOFF = '2026-12-19T21:41:00Z';
const S03_ACTIVATION_TS = '2026-12-19T21:42:00Z';

function applySeasonStatusMigration(list: Season[]): { seasons: Season[]; changed: Season[] } {
  const changed: Season[] = [];
  const next = list.map((s) => {
    const isPreCutoff = !s.updatedAt || s.updatedAt < S03_ACTIVATION_CUTOFF;
    if (s.id === 's03-26' && s.status === 'preview' && isPreCutoff) {
      const desc =
        !s.description || s.description.toLowerCase().includes('vorschau')
          ? 'Aktive Ein-Divisions-Meisterschaft als Gesamtwertung.'
          : s.description;
      const updated: Season = {
        ...s,
        status: 'active',
        description: desc,
        updatedAt: S03_ACTIVATION_TS,
      };
      changed.push(updated);
      return updated;
    }
    if (s.id === 's02-26' && s.status === 'active' && isPreCutoff) {
      const desc =
        !s.description || s.description.toLowerCase().includes('aktive')
          ? 'Abgeschlossene DoG-Meisterschaft mit 2 getrennten Divisionen (Top-15 Punkte).'
          : s.description;
      const updated: Season = {
        ...s,
        status: 'archived',
        description: desc,
        updatedAt: S03_ACTIVATION_TS,
      };
      changed.push(updated);
      return updated;
    }
    return s;
  });
  return { seasons: sortSeasons(next), changed };
}

function pickDefaultSeasonId(list: Season[]): string {
  const sorted = sortSeasons(list);
  // Prefer the newest active season, then s02-26, then the newest season overall
  const activeSeasons = sorted.filter((s) => s.status === 'active');
  if (activeSeasons.length > 0) {
    return activeSeasons[activeSeasons.length - 1].id;
  }
  return (
    sorted.find((s) => s.id === 's02-26')?.id ??
    sorted[sorted.length - 1]?.id ??
    's02-26'
  );
}

const OBSOLETE_PLACEHOLDER_RACE_IDS = new Set<string>(['s01-d1-finale']);

const ARCHIVED_SEED_RACES: Race[] = INITIAL_RACES.filter(
  (r) => (r.seasonId === 's01-26' || r.seasonId === 's02-26') && r.status === 'completed'
);

const S01_SEED_RACES: Race[] = ARCHIVED_SEED_RACES.filter((r) => r.seasonId === 's01-26');

const ARCHIVED_SEED_PENALTIES: Penalty[] = INITIAL_PENALTIES.filter(
  (p) => p.seasonId === 's01-26' || p.seasonId === 's02-26'
);

const S01_SEED_PENALTIES: Penalty[] = ARCHIVED_SEED_PENALTIES.filter((p) => p.seasonId === 's01-26');

function healHistoricalS02Licenses(list: License[]): License[] {
  return list.map((lic) => {
    if (lic.seasonId === 's02-26' && lic.status === 'Verwarnung' && lic.onlyTeamPoints) {
      const isTaikudo = lic.driverId === 'd-taikudo';
      return {
        ...lic,
        onlyTeamPoints: isTaikudo,
        feePaid: !isTaikudo,
        status: isTaikudo ? 'Entzogen' : 'Aktiv',
      };
    }
    return lic;
  });
}

function getDefaultState(): StoredLeagueState {
  return {
    seasons: sortSeasons(INITIAL_SEASONS),
    teams: INITIAL_TEAMS,
    drivers: applyS03RosterMigration(INITIAL_DRIVERS).drivers,
    races: INITIAL_RACES,
    raceRegistrations: INITIAL_RACE_REGISTRATIONS,
    finances: INITIAL_FINANCES,
    loans: INITIAL_LOANS,
    penalties: INITIAL_PENALTIES,
    licenses: INITIAL_LICENSES,
    settings: INITIAL_SETTINGS,
    settingsHistory: INITIAL_SETTINGS_HISTORY,
  };
}

function loadLocalState(): StoredLeagueState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw) as Partial<StoredLeagueState>;
    if (!parsed.seasons?.length || !parsed.drivers?.length || !parsed.teams?.length) {
      return getDefaultState();
    }
    const normalizedSettings = normalizeSettings(parsed.settings);
    const deletedSet = new Set(normalizedSettings.deletedDriverIds ?? []);
    return {
      seasons: applySeasonStatusMigration(mergeById(INITIAL_SEASONS, parsed.seasons)).seasons,
      teams: mergeTeamCarImages(mergeById(INITIAL_TEAMS, parsed.teams)),
      drivers: applyS03RosterMigration(
        mergeById(INITIAL_DRIVERS, parsed.drivers).filter((d) => !deletedSet.has(d.id))
      ).drivers.filter((d) => !deletedSet.has(d.id)),
      races: mergeById(ARCHIVED_SEED_RACES, parsed.races ?? INITIAL_RACES).filter(
        (r) => !OBSOLETE_PLACEHOLDER_RACE_IDS.has(r.id)
      ),
      raceRegistrations: (parsed.raceRegistrations ?? INITIAL_RACE_REGISTRATIONS).filter(
        (r) => !deletedSet.has(r.driverId)
      ),
      finances: mergeById(INITIAL_FINANCES, parsed.finances ?? []).filter(
        (f) => f.entityType === 'team' || !deletedSet.has(f.driverId)
      ),
      loans: (parsed.loans ?? INITIAL_LOANS).filter((l) => !deletedSet.has(l.driverId)),
      penalties: mergeById(ARCHIVED_SEED_PENALTIES, parsed.penalties ?? INITIAL_PENALTIES).filter(
        (p) => !deletedSet.has(p.driverId)
      ),
      licenses: healHistoricalS02Licenses(mergeById(INITIAL_LICENSES, parsed.licenses ?? [])).filter(
        (l) => !deletedSet.has(l.driverId)
      ),
      settings: normalizedSettings,
      settingsHistory: parsed.settingsHistory ?? INITIAL_SETTINGS_HISTORY,
    };
  } catch {
    return getDefaultState();
  }
}

export interface RaceDraftInput {
  id?: string;
  seasonId: string;
  round: number;
  name: string;
  track: string;
  countryCode: string;
  date: string;
  time?: string;
  laps: number;
  distanceKm: number;
  status: 'upcoming' | 'completed';
  division: number;
  weather?: RaceWeather | string;
  registrationDeadline?: string;
  dotdDriverId?: string;
  fastestLapDriverId?: string;
  cleanestDriverId?: string;
  rawResults: Array<{
    driverId: string;
    teamId: string;
    gridPos: number;
    finishPos: number;
    dnf: boolean;
    dsq: boolean;
    fastestLap: boolean;
    dotd: boolean;
    cleanestDriver?: boolean;
    timeGap: string;
    penaltySec: number;
  }>;
}

export interface CalendarRaceSeed {
  round: number;
  name: string;
  track: string;
  countryCode: string;
  date: string;
  time: string;
  laps: number;
  distanceKm: number;
  weather: RaceWeather;
  registrationDeadline?: string;
}

interface LeagueContextValue {
  // Navigation & Season
  route: NavRoute;
  setRoute: (route: NavRoute) => void;
  selectedDriverId: string | null;
  driverProfileAutoEdit: boolean;
  clearDriverProfileAutoEdit: () => void;
  openDriverProfile: (driverId: string, options?: { autoEdit?: boolean }) => void;
  closeDriverProfile: () => void;
  activeSeasonId: string;
  setActiveSeasonId: (seasonId: string) => void;
  activeSeason: Season;
  hasMultipleDivisions: boolean;
  selectedDivision: 'all' | number;
  setSelectedDivision: (div: 'all' | number) => void;

  // Data
  seasons: Season[];
  teams: Team[];
  drivers: Driver[];
  races: Race[];
  raceRegistrations: RaceRegistration[];
  finances: FinanceTransaction[];
  loans: DriverLoan[];
  penalties: Penalty[];
  licenses: License[];
  settings: LeagueSettings;
  settingsHistory: SettingsHistoryEntry[];
  cloudConnected: boolean;
  cloudSynced: boolean;

  // Auth & Roles
  authReady: boolean;
  user: User | null;
  isCloudAdmin: boolean;
  role: UserRole;
  activeDriverId: string | null;
  activeTeamId: string | null;
  isAdminMode: boolean;
  isLeagueDirector: boolean;
  canManageRacesAndPenalties: boolean;
  canEditDriver: (driver: Driver) => boolean;
  canManageTeam: (teamId: string) => boolean;
  getEligibleDriversForTeam: (
    teamId: string,
    seasonId?: string
  ) => Array<{ driver: Driver; isLoan: boolean; fromTeamName?: string }>;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  toggleAdminMode: () => void;
  setDemoRole: (role: UserRole, driverId?: string, teamId?: string) => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Admin / Driver / Teamchef Mutations
  upsertSeason: (season: Season) => Promise<void>;
  deleteSeason: (seasonId: string) => Promise<void>;
  upsertTeam: (team: Team) => Promise<void>;
  setTeamSponsor: (teamId: string, sponsorName: string, seasonId?: string) => Promise<void>;
  executeTeamAuction: (params: {
    buyerTeamId: string;
    targetTeamId: string;
    auctionPrice: number;
    mode: 'swap' | 'buy_free';
    swapBalances: boolean;
  }) => Promise<boolean>;
  upsertDriver: (driver: Driver) => Promise<boolean>;
  saveDriverContract: (driverId: string, contract: DriverContract) => Promise<boolean>;
  terminateDriverContract: (params: {
    driverId: string;
    nextRole: 'Ersatzfahrer' | 'Nicht verfügbar';
    paySeverance?: boolean;
    severanceAmount?: number;
  }) => Promise<void>;
  executeReleaseClause: (params: {
    driverId: string;
    direction: 'team_to_team' | 'driver_to_team' | 'team_to_driver';
    amount: number;
    buyerTeamId?: string;
    moveToBuyerTeam?: boolean;
    nextRole?: 'Ersatzfahrer' | 'Nicht verfügbar';
  }) => Promise<void>;
  deleteDriver: (driverId: string) => Promise<boolean>;
  saveRace: (draft: RaceDraftInput) => Promise<void>;
  createCalendarRaces: (params: {
    seasonId: string;
    divisions: number[];
    items: CalendarRaceSeed[];
    replaceExistingUpcoming: boolean;
  }) => Promise<void>;
  updateRaceWeather: (raceId: string, weather: RaceWeather) => Promise<void>;
  updateRaceDeadline: (raceId: string, registrationDeadline: string) => Promise<void>;
  updateRaceOrganization: (
    raceId: string,
    org: RaceOrganizationInfo,
    saveAsDefault?: boolean
  ) => Promise<void>;
  deleteRace: (raceId: string) => Promise<void>;
  setRaceRegistration: (params: {
    race: Race;
    teamId: string;
    driverId: string;
    isLoan: boolean;
    status: 'Angemeldet' | 'Abgemeldet';
    paymentAmount?: number;
  }) => Promise<void>;
  loanAndRegisterDriver: (params: {
    race: Race;
    toTeamId: string;
    driverId: string;
    racesCount: number;
    paymentAmount: number;
  }) => Promise<void>;
  addTransaction: (tx: Omit<FinanceTransaction, 'id' | 'createdAt'>) => Promise<void>;
  deleteTransaction: (txId: string) => Promise<void>;
  upsertLoan: (loan: DriverLoan) => Promise<void>;
  applySeasonCarryover: (keepDriverIds: string[], seasonId: string) => Promise<void>;
  reactivateDriver: (driverId: string) => Promise<void>;
  adjustDiv2MarketValuesTo60Pct: () => Promise<void>;
  rescaleMarketValuesToSpan: () => Promise<void>;
  upsertPenalty: (penalty: Penalty) => Promise<void>;
  deletePenalty: (penaltyId: string) => Promise<void>;
  upsertLicense: (license: License) => Promise<void>;
  settleSeasonEndLicenses: (
    seasonId: string,
    roleSelection?: Record<string, DriverSeasonRole>,
    feeSelection?: Record<string, number>
  ) => Promise<boolean>;
  revertSeasonLicenseBookings: (
    seasonId?: string | 'ALL',
    options?: { markResetTagOnS03?: boolean; restoreOfficial02Balances?: boolean }
  ) => Promise<{ revertedCount: number; refundedTotal: number }>;
  chargeSingleDriverLicense: (
    driverId: string,
    seasonId: string,
    roleOverride?: 'Stammfahrer' | 'Ersatzfahrer',
    feeOverride?: number
  ) => Promise<boolean>;
  refundUnusedLicenses: (
    seasonId: string,
    driverIds?: string[]
  ) => Promise<{ refundedCount: number; refundedTotal: number }>;
  hasPaidLicenseForSeason: (driverId: string, seasonId: string) => boolean;
  toggleDriverLicense: (driverId: string, seasonId: string) => Promise<void>;
  updateLeagueIdentity: (leagueName: string, logoUrl: string) => Promise<void>;
  updateRealisticSettings: (
    realisticPerformance: boolean,
    teamFactors: Record<string, number>,
    note: string
  ) => Promise<void>;
  seedCloudDatabase: () => Promise<void>;
  resetDemoData: () => void;

  // User Accounts & Role Management (Admin)
  userAccounts: UserAccount[];
  currentUserAccount: UserAccount | null;
  pendingUsersCount: number;
  refreshUserAccounts: () => Promise<void>;
  assignUserRole: (params: {
    uid: string;
    role: UserRole;
    linkedDriverId?: string;
    linkedTeamId?: string;
  }) => Promise<void>;
  deleteUserAccount: (uid: string) => Promise<void>;
  updateOwnProfileIds: (ids: {
    eaName: string;
    psnName: string;
    discordName: string;
  }) => Promise<void>;

  // Admin-only Visitor Statistics
  visitDays: VisitDayStat[];
  visitStatsLoading: boolean;
  refreshVisitStats: () => Promise<void>;

  // Toast Feedback
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: 'cyan' | 'gold' | 'red') => void;
  dismissToast: (id: string) => void;
}

const LeagueContext = createContext<LeagueContextValue | null>(null);

export const LeagueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadLocalState(), []);

  const [seasons, setSeasons] = useState<Season[]>(initial.seasons);
  const [teams, setTeams] = useState<Team[]>(initial.teams);
  const [drivers, setDrivers] = useState<Driver[]>(initial.drivers);
  const [races, setRaces] = useState<Race[]>(initial.races);
  const [raceRegistrations, setRaceRegistrations] = useState<RaceRegistration[]>(
    initial.raceRegistrations
  );
  const [finances, setFinances] = useState<FinanceTransaction[]>(initial.finances);
  const [loans, setLoans] = useState<DriverLoan[]>(initial.loans);
  const [penalties, setPenalties] = useState<Penalty[]>(initial.penalties);
  const [licenses, setLicenses] = useState<License[]>(initial.licenses);
  const [settings, setSettings] = useState<LeagueSettings>(initial.settings);
  const [settingsHistory, setSettingsHistory] = useState<SettingsHistoryEntry[]>(initial.settingsHistory);

  const [route, setRouteRaw] = useState<NavRoute>('dashboard');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [driverProfileAutoEdit, setDriverProfileAutoEdit] = useState(false);
  const [activeSeasonId, setActiveSeasonIdRaw] = useState<string>(() =>
    pickDefaultSeasonId(initial.seasons)
  );
  const [selectedDivision, setSelectedDivision] = useState<'all' | number>('all');

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('visitor');
  const [activeDriverId, setActiveDriverId] = useState<string | null>(null);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [userAccounts, setUserAccounts] = useState<UserAccount[]>([]);
  const [currentUserAccount, setCurrentUserAccount] = useState<UserAccount | null>(null);
  const [visitDays, setVisitDays] = useState<VisitDayStat[]>([]);
  const [visitStatsLoading, setVisitStatsLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pendingSeasonCloudSyncRef = useRef<Season[]>([]);
  const didSyncSeasonMigrationRef = useRef(false);
  const pendingDriverCloudSyncRef = useRef<Driver[]>([]);
  const pendingDriverRemovalsCloudSyncRef = useRef<string[]>([]);
  const didSyncDriverMigrationRef = useRef(false);
  const pendingArchivedRacesSyncRef = useRef<Race[]>([]);
  const pendingArchivedRaceRemovalsRef = useRef<string[]>([]);
  const pendingArchivedPenaltiesSyncRef = useRef<Penalty[]>([]);
  const didSyncArchivedRacesRef = useRef(false);
  const didAutoResetS03LicensesRef = useRef(false);
  const didRecordVisitRef = useRef(false);

  const pushToast = useCallback((text: string, tone: 'cyan' | 'gold' | 'red' = 'cyan') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist local mirror so demo edits survive refreshes
  useEffect(() => {
    try {
      const payload: StoredLeagueState = {
        seasons,
        teams,
        drivers,
        races,
        raceRegistrations,
        finances,
        loans,
        penalties,
        licenses,
        settings,
        settingsHistory,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [seasons, teams, drivers, races, raceRegistrations, finances, loans, penalties, licenses, settings, settingsHistory]);

  // Helper: sync a Firebase Auth user with their Firestore /userAccounts/{uid} record
  const syncUserAccountFromAuth = useCallback(async (fbUser: User) => {
    const isBootstrap = Boolean(fbUser.emailVerified && fbUser.email === ADMIN_EMAIL);
    try {
      const ref = doc(db, 'userAccounts', fbUser.uid);
      const snap = await getDoc(ref);
      const now = new Date().toISOString();
      if (snap.exists()) {
        const acc = snap.data() as UserAccount;
        let resolvedAcc = acc;
        if (fbUser.emailVerified) {
          try {
            const seenKey = `racehub_last_seen_${fbUser.uid}`;
            const lastPing = Number(localStorage.getItem(seenKey) || '0');
            if (!lastPing || Date.now() - lastPing > 30 * 60 * 1000) {
              localStorage.setItem(seenKey, String(Date.now()));
              resolvedAcc = { ...acc, lastSeenAt: now, updatedAt: now };
              void updateDoc(ref, { lastSeenAt: now, updatedAt: now }).catch(() => {
                // ignore transient network errors on lastSeenAt ping
              });
            }
          } catch {
            // ignore storage errors
          }
        }
        setCurrentUserAccount(resolvedAcc);
        setRole(isBootstrap ? 'admin' : resolvedAcc.role);
        setActiveDriverId(resolvedAcc.role === 'driver' && resolvedAcc.linkedDriverId ? resolvedAcc.linkedDriverId : null);
        setActiveTeamId(resolvedAcc.role === 'team_principal' && resolvedAcc.linkedTeamId ? resolvedAcc.linkedTeamId : null);
        return resolvedAcc;
      }
      if (!fbUser.emailVerified) {
        setRole('visitor');
        return null;
      }
      const newAccount: UserAccount = {
        uid: fbUser.uid,
        email: (fbUser.email ?? '').slice(0, 160),
        displayName: (fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'Benutzer').slice(0, 80),
        role: isBootstrap ? 'admin' : 'visitor',
        status: isBootstrap ? 'active' : 'pending',
        linkedDriverId: '',
        linkedTeamId: '',
        eaName: '',
        psnName: '',
        discordName: '',
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(ref, newAccount);
      setCurrentUserAccount(newAccount);
      setRole(newAccount.role);
      setActiveDriverId(null);
      setActiveTeamId(null);
      return newAccount;
    } catch (err) {
      console.warn('Could not sync userAccount from Firestore:', err);
      if (isBootstrap) {
        setRole('admin');
      } else {
        setRole('visitor');
      }
      return null;
    }
  }, []);

  // Auth listener & initial cloud connectivity + public read sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        void syncUserAccountFromAuth(fbUser);
      } else {
        setCurrentUserAccount(null);
        setUserAccounts([]);
        setVisitDays([]);
      }
    });

    (async () => {
      const online = await testFirestoreConnection();
      setCloudConnected(online);
      if (!online) return;
      try {
        const [seasonsSnap, settingsDoc] = await Promise.all([
          getDocs(query(collection(db, 'seasons'), limit(25))),
          getDoc(doc(db, 'settings', 'league')),
        ]);
        if (!seasonsSnap.empty) {
          const [
            teamsSnap,
            driversSnap,
            racesSnap,
            regSnap,
            finSnap,
            loansSnap,
            penSnap,
            licSnap,
            histSnap,
          ] = await Promise.all([
            getDocs(query(collection(db, 'teams'), limit(40))),
            getDocs(query(collection(db, 'drivers'), limit(150))),
            getDocs(query(collection(db, 'races'), limit(300))),
            getDocs(query(collection(db, 'raceRegistrations'), limit(400))),
            getDocs(query(collection(db, 'finances'), limit(500))),
            getDocs(query(collection(db, 'loans'), limit(150))),
            getDocs(query(collection(db, 'penalties'), limit(400))),
            getDocs(query(collection(db, 'licenses'), limit(300))),
            getDocs(query(collection(db, 'settingsHistory'), limit(50))),
          ]);

          const migratedSeasons = applySeasonStatusMigration(
            mergeById(
              INITIAL_SEASONS,
              seasonsSnap.docs.map((d) => d.data() as Season)
            )
          );
          const mergedSeasons = migratedSeasons.seasons;
          if (migratedSeasons.changed.length > 0) {
            pendingSeasonCloudSyncRef.current = migratedSeasons.changed;
          }
          setSeasons(mergedSeasons);
          setActiveSeasonIdRaw((curr) =>
            mergedSeasons.some((s) => s.id === curr) ? curr : pickDefaultSeasonId(mergedSeasons)
          );

          if (!teamsSnap.empty) {
            setTeams(
              mergeTeamCarImages(
                mergeById(
                  INITIAL_TEAMS,
                  teamsSnap.docs.map((d) => d.data() as Team)
                )
              )
            );
          }
          const cloudSettings = settingsDoc.exists()
            ? normalizeSettings(settingsDoc.data() as LeagueSettings)
            : null;
          const deletedDriverSet = new Set(cloudSettings?.deletedDriverIds ?? []);

          if (!driversSnap.empty) {
            const cloudDrivers = driversSnap.docs.map((d) => d.data() as Driver);
            const cloudDriverIds = new Set(cloudDrivers.map((d) => d.id));
            const missingArchivedDrivers = HISTORICAL_ARCHIVED_DRIVERS.filter(
              (d) => !cloudDriverIds.has(d.id) && !deletedDriverSet.has(d.id)
            );
            const migratedDrivers = applyS03RosterMigration(
              mergeById(INITIAL_DRIVERS, cloudDrivers).filter((d) => !deletedDriverSet.has(d.id))
            );
            const filteredChanged = migratedDrivers.changed.filter(
              (d) => !deletedDriverSet.has(d.id)
            );
            const driversToPersistMap = new Map<string, Driver>();
            missingArchivedDrivers.forEach((d) => driversToPersistMap.set(d.id, d));
            filteredChanged.forEach((d) => driversToPersistMap.set(d.id, d));
            if (driversToPersistMap.size > 0) {
              pendingDriverCloudSyncRef.current = Array.from(driversToPersistMap.values());
            }
            if (migratedDrivers.removedIds.length > 0) {
              pendingDriverRemovalsCloudSyncRef.current = migratedDrivers.removedIds;
            }
            setDrivers(migratedDrivers.drivers.filter((d) => !deletedDriverSet.has(d.id)));
          }
          if (!racesSnap.empty) {
            const cloudRaces = racesSnap.docs.map((d) => d.data() as Race);
            const cloudRaceIds = new Set(cloudRaces.map((r) => r.id));
            const missingS01Races = S01_SEED_RACES.filter((r) => !cloudRaceIds.has(r.id));
            const obsoleteCloudRaceIds = cloudRaces
              .filter((r) => OBSOLETE_PLACEHOLDER_RACE_IDS.has(r.id))
              .map((r) => r.id);
            if (missingS01Races.length > 0) {
              pendingArchivedRacesSyncRef.current = missingS01Races;
            }
            if (obsoleteCloudRaceIds.length > 0) {
              pendingArchivedRaceRemovalsRef.current = obsoleteCloudRaceIds;
            }
            setRaces(
              mergeById(ARCHIVED_SEED_RACES, cloudRaces).filter(
                (r) => !OBSOLETE_PLACEHOLDER_RACE_IDS.has(r.id)
              )
            );
          }
          if (!regSnap.empty) {
            setRaceRegistrations(
              regSnap.docs
                .map((d) => d.data() as RaceRegistration)
                .filter((r) => !deletedDriverSet.has(r.driverId))
            );
          }
          if (!finSnap.empty) {
            setFinances(
              mergeById(
                INITIAL_FINANCES,
                finSnap.docs.map((d) => d.data() as FinanceTransaction)
              ).filter((f) => f.entityType === 'team' || !deletedDriverSet.has(f.driverId))
            );
          }
          if (!loansSnap.empty) {
            setLoans(
              loansSnap.docs
                .map((d) => d.data() as DriverLoan)
                .filter((l) => !deletedDriverSet.has(l.driverId))
            );
          }
          if (!penSnap.empty) {
            const cloudPenalties = penSnap.docs.map((d) => d.data() as Penalty);
            const cloudPenaltyIds = new Set(cloudPenalties.map((p) => p.id));
            const missingS01Penalties = S01_SEED_PENALTIES.filter(
              (p) => !cloudPenaltyIds.has(p.id) && !deletedDriverSet.has(p.driverId)
            );
            if (missingS01Penalties.length > 0) {
              pendingArchivedPenaltiesSyncRef.current = missingS01Penalties;
            }
            setPenalties(
              mergeById(ARCHIVED_SEED_PENALTIES, cloudPenalties).filter(
                (p) => !deletedDriverSet.has(p.driverId)
              )
            );
          }
          if (!licSnap.empty) {
            setLicenses(
              healHistoricalS02Licenses(
                mergeById(
                  INITIAL_LICENSES,
                  licSnap.docs.map((d) => d.data() as License)
                )
              ).filter((l) => !deletedDriverSet.has(l.driverId))
            );
          }
          if (settingsDoc.exists()) setSettings(normalizeSettings(settingsDoc.data() as LeagueSettings));
          if (!histSnap.empty) {
            const sorted = histSnap.docs
              .map((d) => d.data() as SettingsHistoryEntry)
              .sort((a, b) => b.version - a.version);
            setSettingsHistory(sorted);
          }
          setCloudSynced(true);
        }
      } catch (err) {
        console.warn('Firestore initial public read skipped:', err);
      }
    })();

    return unsubscribe;
  }, [syncUserAccountFromAuth]);

  const isCloudAdmin = Boolean(
    user && user.emailVerified && (user.email === ADMIN_EMAIL || currentUserAccount?.role === 'admin')
  );
  const isCloudLeagueDirector = Boolean(
    user &&
      user.emailVerified &&
      currentUserAccount?.role === 'league_director' &&
      currentUserAccount?.status === 'active'
  );
  const isAdminMode = role === 'admin';
  const isLeagueDirector = role === 'league_director';
  const canManageRacesAndPenalties = isAdminMode || isLeagueDirector;
  const pendingUsersCount = useMemo(
    () => userAccounts.filter((u) => u.status === 'pending').length,
    [userAccounts]
  );

  const refreshUserAccounts = useCallback(async () => {
    if (!isCloudAdmin || !cloudConnected) return;
    try {
      const snap = await getDocs(query(collection(db, 'userAccounts'), limit(200)));
      const list = snap.docs
        .map((d) => d.data() as UserAccount)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
          return b.createdAt.localeCompare(a.createdAt);
        });
      setUserAccounts(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'userAccounts');
    }
  }, [isCloudAdmin, cloudConnected]);

  const refreshVisitStats = useCallback(async () => {
    if (!isCloudAdmin || !cloudConnected) return;
    setVisitStatsLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'visitDays'), orderBy('date', 'desc'), limit(90))
      );
      const list = snap.docs
        .map((d) => d.data() as VisitDayStat)
        .filter((v) => typeof v?.date === 'string' && typeof v?.visits === 'number');
      setVisitDays(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'visitDays');
    } finally {
      setVisitStatsLoading(false);
    }
  }, [isCloudAdmin, cloudConnected]);

  useEffect(() => {
    if (isCloudAdmin && cloudConnected) {
      void refreshUserAccounts();
      void refreshVisitStats();
    }
  }, [isCloudAdmin, cloudConnected, refreshUserAccounts, refreshVisitStats]);

  // Anonymous 1x/day visit tracking (skips signed-in admins so admin checks don't skew counts)
  useEffect(() => {
    if (!authReady || !cloudConnected || didRecordVisitRef.current) return;
    // If a non-bootstrap user is signed in, wait until their account role loads before deciding
    if (user && user.email !== ADMIN_EMAIL && !currentUserAccount) return;
    const isAdminUser = Boolean(
      user && (user.email === ADMIN_EMAIL || currentUserAccount?.role === 'admin')
    );
    if (isAdminUser) {
      didRecordVisitRef.current = true;
      return;
    }
    const today = getTodayDateKey();
    try {
      if (localStorage.getItem(VISIT_DAY_STORAGE_KEY) === today) {
        didRecordVisitRef.current = true;
        return;
      }
      localStorage.setItem(VISIT_DAY_STORAGE_KEY, today);
    } catch {
      // ignore storage errors
    }
    didRecordVisitRef.current = true;
    const now = new Date().toISOString();
    void setDoc(
      doc(db, 'visitDays', today),
      {
        date: today,
        visits: increment(1),
        signedInVisits: increment(user ? 1 : 0),
        updatedAt: now,
      },
      { merge: true }
    ).catch(() => {
      // silently ignore offline/blocked writes
    });
  }, [authReady, cloudConnected, user, currentUserAccount]);

  // Persist one-time season status migration (03/26 -> active, 02/26 -> archived) to Firestore when admin is signed in
  useEffect(() => {
    if (!isCloudAdmin || !cloudConnected || !cloudSynced) return;
    if (didSyncSeasonMigrationRef.current) return;
    const toPersist = pendingSeasonCloudSyncRef.current;
    if (toPersist.length === 0) return;
    didSyncSeasonMigrationRef.current = true;
    pendingSeasonCloudSyncRef.current = [];
    void (async () => {
      for (const s of toPersist) {
        try {
          await setDoc(doc(db, 'seasons', s.id), s);
        } catch (err) {
          console.warn('Season status migration sync skipped:', err);
        }
      }
    })();
  }, [isCloudAdmin, cloudConnected, cloudSynced]);

  // Persist one-time Saison 03/26 driver roster, country & racing number migration to Firestore when admin is signed in
  useEffect(() => {
    if (!isCloudAdmin || !cloudConnected || !cloudSynced) return;
    if (didSyncDriverMigrationRef.current) return;
    const toPersist = pendingDriverCloudSyncRef.current;
    const toRemove = pendingDriverRemovalsCloudSyncRef.current;
    if (toPersist.length === 0 && toRemove.length === 0) return;
    didSyncDriverMigrationRef.current = true;
    pendingDriverCloudSyncRef.current = [];
    pendingDriverRemovalsCloudSyncRef.current = [];
    void (async () => {
      try {
        const CHUNK_SIZE = 300;
        for (let i = 0; i < toPersist.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          toPersist.slice(i, i + CHUNK_SIZE).forEach((drv) => {
            const clean = JSON.parse(JSON.stringify(drv)) as Driver;
            batch.set(doc(db, 'drivers', clean.id), clean);
          });
          await batch.commit();
        }
        if (toRemove.length > 0) {
          const delBatch = writeBatch(db);
          toRemove.forEach((id) => delBatch.delete(doc(db, 'drivers', id)));
          await delBatch.commit();
        }
      } catch (err) {
        console.warn('S03 driver roster migration sync skipped:', err);
      }
    })();
  }, [isCloudAdmin, cloudConnected, cloudSynced]);

  // Persist imported historical Saison 01/26 archived races & remove obsolete placeholder race when admin is signed in
  useEffect(() => {
    if (!isCloudAdmin || !cloudConnected || !cloudSynced) return;
    if (didSyncArchivedRacesRef.current) return;
    const toPersist = pendingArchivedRacesSyncRef.current;
    const toRemove = pendingArchivedRaceRemovalsRef.current;
    const penaltiesToPersist = pendingArchivedPenaltiesSyncRef.current;
    if (toPersist.length === 0 && toRemove.length === 0 && penaltiesToPersist.length === 0) return;
    didSyncArchivedRacesRef.current = true;
    pendingArchivedRacesSyncRef.current = [];
    pendingArchivedRaceRemovalsRef.current = [];
    pendingArchivedPenaltiesSyncRef.current = [];
    void (async () => {
      try {
        const CHUNK_SIZE = 300;
        for (let i = 0; i < toPersist.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          toPersist.slice(i, i + CHUNK_SIZE).forEach((race) => {
            const clean = JSON.parse(JSON.stringify(race)) as Race;
            batch.set(doc(db, 'races', clean.id), clean);
          });
          await batch.commit();
        }
        for (let i = 0; i < penaltiesToPersist.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          penaltiesToPersist.slice(i, i + CHUNK_SIZE).forEach((pen) => {
            const clean = JSON.parse(JSON.stringify(pen)) as Penalty;
            batch.set(doc(db, 'penalties', clean.id), clean);
          });
          await batch.commit();
        }
        if (toRemove.length > 0) {
          const delBatch = writeBatch(db);
          toRemove.forEach((id) => delBatch.delete(doc(db, 'races', id)));
          await delBatch.commit();
        }
      } catch (err) {
        console.warn('Archived race/penalty sync skipped:', err);
      }
    })();
  }, [isCloudAdmin, cloudConnected, cloudSynced]);

  const activeSeason = useMemo(() => {
    return seasons.find((s) => s.id === activeSeasonId) ?? seasons[0] ?? INITIAL_SEASONS[0];
  }, [seasons, activeSeasonId]);

  const hasMultipleDivisions = activeSeason.divisionCount > 1;

  const setActiveSeasonId = useCallback(
    (seasonId: string) => {
      setActiveSeasonIdRaw(seasonId);
      setSelectedDivision('all');
      setSelectedDriverId(null);
      const nextSeason = seasons.find((s) => s.id === seasonId);
      if (nextSeason) {
        pushToast(
          nextSeason.divisionCount > 1
            ? `${nextSeason.name} geladen · ${nextSeason.divisionCount} Divisionen`
            : `${nextSeason.name} geladen · Gesamtwertung`,
          'cyan'
        );
      }
    },
    [seasons, pushToast]
  );

  const setRoute = useCallback((nextRoute: NavRoute) => {
    setRouteRaw(nextRoute);
    setSelectedDriverId(null);
    setDriverProfileAutoEdit(false);
  }, []);

  const openDriverProfile = useCallback((driverId: string, options?: { autoEdit?: boolean }) => {
    setSelectedDriverId(driverId);
    setDriverProfileAutoEdit(Boolean(options?.autoEdit));
    setRouteRaw('drivers');
  }, []);

  const clearDriverProfileAutoEdit = useCallback(() => {
    setDriverProfileAutoEdit(false);
  }, []);

  const closeDriverProfile = useCallback(() => {
    setSelectedDriverId(null);
    setDriverProfileAutoEdit(false);
  }, []);

  const canEditDriver = useCallback(
    (driver: Driver) => {
      if (role === 'admin') return true;
      if (role === 'driver' && activeDriverId && driver.id === activeDriverId) return true;
      if (currentUserAccount?.linkedDriverId && driver.id === currentUserAccount.linkedDriverId) return true;
      if (user && driver.ownerUid && driver.ownerUid === user.uid) return true;
      return false;
    },
    [role, activeDriverId, currentUserAccount?.linkedDriverId, user]
  );

  const canManageTeam = useCallback(
    (teamId: string) => {
      if (role === 'admin') return true;
      if (role === 'team_principal' && activeTeamId && activeTeamId === teamId) return true;
      const team = teams.find((t) => t.id === teamId);
      if (user && team?.principalUid && team.principalUid === user.uid) return true;
      return false;
    },
    [role, activeTeamId, teams, user]
  );

  const getEligibleDriversForTeam = useCallback(
    (teamId: string, seasonId?: string) => {
      const targetSeason = seasonId ?? activeSeason.id;
      const own = drivers
        .filter((d) => !d.archived && d.teamId === teamId && d.status !== 'Nicht verfügbar')
        .map((driver) => ({ driver, isLoan: false as const }));

      const activeLoansToTeam = loans.filter(
        (l) =>
          l.seasonId === targetSeason &&
          l.toTeamId === teamId &&
          (l.status === 'Aktiv' || l.status === 'Geplant')
      );

      const loaned = activeLoansToTeam
        .map((loan) => {
          const driver = drivers.find((d) => !d.archived && d.id === loan.driverId);
          if (!driver || own.some((o) => o.driver.id === driver.id)) return null;
          const fromTeam = teams.find((t) => t.id === loan.fromTeamId);
          return {
            driver,
            isLoan: true as const,
            fromTeamName: fromTeam?.shortName ?? fromTeam?.name ?? 'Leihvertrag',
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      return [...own, ...loaned];
    },
    [drivers, loans, teams, activeSeason.id]
  );

  const toggleAdminMode = useCallback(() => {
    if (!isCloudAdmin) {
      pushToast('Nur für verifizierte Admins verfügbar.', 'red');
      return;
    }
    if (role === 'admin') {
      setRole('visitor');
      pushToast('Ansichtsmodus: Besucher', 'cyan');
    } else {
      setRole('admin');
      pushToast('Bearbeiten: Admin (Cloud-Speicherung aktiv)', 'gold');
    }
  }, [role, isCloudAdmin, pushToast]);

  const setDemoRole = useCallback(
    (nextRole: UserRole, driverId?: string, teamId?: string) => {
      if (!isCloudAdmin) {
        return;
      }
      setRole(nextRole);
      setActiveDriverId(nextRole === 'driver' ? driverId ?? drivers[0]?.id ?? null : null);
      setActiveTeamId(nextRole === 'team_principal' ? teamId ?? teams[0]?.id ?? null : null);
      if (nextRole === 'admin') {
        pushToast('Admin-Modus aktiviert', 'gold');
      } else if (nextRole === 'league_director') {
        pushToast('Ligaleiter-Modus aktiv (Rennergebnisse & Strafen)', 'gold');
      } else if (nextRole === 'team_principal') {
        const tm = teams.find((t) => t.id === (teamId ?? teams[0]?.id));
        pushToast(
          `Teamchef-Modus: ${tm?.principal || 'Teamchef'} (${tm?.shortName ?? 'Team'})`,
          'cyan'
        );
      } else if (nextRole === 'driver') {
        const d = drivers.find((x) => x.id === (driverId ?? drivers[0]?.id));
        pushToast(`Angemeldet als Fahrer: ${d?.name ?? 'Fahrer'}`, 'cyan');
      } else {
        pushToast('Besucher-Modus aktiv (nur Lesen)', 'cyan');
      }
    },
    [isCloudAdmin, drivers, teams, pushToast]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithGoogle();
      const account = await syncUserAccountFromAuth(cred.user);
      await setDoc(
        doc(db, 'users', cred.user.uid, 'private', 'info'),
        {
          email: cred.user.email ?? '',
          displayName: cred.user.displayName ?? '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => {});

      if (account?.role === 'admin') {
        pushToast('Als Admin über Google angemeldet', 'gold');
      } else if (account?.status === 'pending') {
        pushToast(
          'Registriert! Der Admin weist dir nun deine Rolle zu. Du kannst im Profil optional EA/PSN/Discord angeben.',
          'gold'
        );
      } else if (account?.role === 'league_director') {
        pushToast('Als Ligaleiter angemeldet (Rennergebnisse & Strafen)', 'gold');
      } else if (account?.role === 'team_principal') {
        const tm = teams.find((t) => t.id === account.linkedTeamId);
        pushToast(`Als Teamchef${tm ? ` von ${tm.name}` : ''} angemeldet`, 'cyan');
      } else if (account?.role === 'driver') {
        const drv = drivers.find((d) => d.id === account.linkedDriverId);
        pushToast(`Willkommen, ${drv?.name ?? cred.user.displayName ?? 'Fahrer'}`, 'cyan');
      } else {
        pushToast(`Angemeldet als Besucher: ${cred.user.displayName ?? cred.user.email}`, 'cyan');
      }
      setLoginModalOpen(false);
    } catch (err) {
      pushToast('Google-Anmeldung wurde abgebrochen.', 'red');
      console.error(err);
    }
  }, [syncUserAccountFromAuth, drivers, teams, pushToast]);

  const logout = useCallback(async () => {
    try {
      await signOutUser();
    } catch {
      // ignore if not signed in
    }
    setRole('visitor');
    setActiveDriverId(null);
    setActiveTeamId(null);
    pushToast('Erfolgreich abgemeldet', 'cyan');
  }, [pushToast]);

  // Strip `undefined` keys recursively before sending to Firestore (Firestore rejects undefined values)
  const cleanFirestoreData = useCallback(<T,>(value: T): T => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      return value.map((item) => cleanFirestoreData(item)) as unknown as T;
    }
    const cleaned: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        cleaned[k] = cleanFirestoreData(v);
      }
    });
    return cleaned as T;
  }, []);

  const commitFirestoreOps = useCallback(
    async (
      ops: Array<
        | { type: 'set'; col: string; id: string; data: unknown }
        | { type: 'delete'; col: string; id: string }
      >,
      opName: string
    ) => {
      if (!isCloudAdmin || !cloudConnected || ops.length === 0) return;
      const CHUNK_SIZE = 350;
      try {
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const chunk = ops.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((op) => {
            if (op.type === 'set') {
              batch.set(doc(db, op.col, op.id), cleanFirestoreData(op.data) as Record<string, unknown>);
            } else {
              batch.delete(doc(db, op.col, op.id));
            }
          });
          await batch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, opName);
      }
    },
    [isCloudAdmin, cloudConnected, cleanFirestoreData]
  );

  // Helper to optionally persist to Firestore if authenticated as verified Admin
  const persistAdminDoc = useCallback(
    async (col: string, id: string, data: unknown) => {
      if (!isCloudAdmin || !cloudConnected) return;
      try {
        await setDoc(doc(db, col, id), cleanFirestoreData(data) as Record<string, unknown>);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${col}/${id}`);
      }
    },
    [isCloudAdmin, cloudConnected, cleanFirestoreData]
  );

  const removeAdminDoc = useCallback(
    async (col: string, id: string) => {
      if (!isCloudAdmin || !cloudConnected) return;
      try {
        await deleteDoc(doc(db, col, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${col}/${id}`);
      }
    },
    [isCloudAdmin, cloudConnected]
  );

  // Helper for collections editable by both Admin and Ligaleiter (races & penalties)
  const persistDirectorOrAdminDoc = useCallback(
    async (col: string, id: string, data: unknown) => {
      if ((!isCloudAdmin && !isCloudLeagueDirector) || !cloudConnected) return;
      try {
        await setDoc(doc(db, col, id), cleanFirestoreData(data) as Record<string, unknown>);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${col}/${id}`);
      }
    },
    [isCloudAdmin, isCloudLeagueDirector, cloudConnected, cleanFirestoreData]
  );

  const removeDirectorOrAdminDoc = useCallback(
    async (col: string, id: string) => {
      if ((!isCloudAdmin && !isCloudLeagueDirector) || !cloudConnected) return;
      try {
        await deleteDoc(doc(db, col, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${col}/${id}`);
      }
    },
    [isCloudAdmin, isCloudLeagueDirector, cloudConnected]
  );

  const upsertSeason = useCallback(
    async (season: Season) => {
      const normalizedNames = Array.from({ length: season.divisionCount }, (_, i) => {
        const existingName = season.divisionNames[i]?.trim();
        if (existingName) return existingName;
        return season.divisionCount === 1 ? 'Gesamtwertung' : `Division ${i + 1}`;
      });
      const normalizedPointValues: Record<string, number> = {};
      const normalizedLicenseCosts: Record<string, number> = {};
      for (let i = 1; i <= season.divisionCount; i += 1) {
        const key = String(i);
        const rawPt = season.pointValueByDivision?.[key];
        normalizedPointValues[key] =
          typeof rawPt === 'number' && Number.isFinite(rawPt) && rawPt >= 0 ? Math.round(rawPt) : 0;
        const rawLic = season.licenseCostByDivision?.[key];
        normalizedLicenseCosts[key] =
          typeof rawLic === 'number' && Number.isFinite(rawLic) && rawLic >= 0
            ? Math.round(rawLic)
            : i === 1
              ? 5000000
              : 2500000;
      }
      const updated: Season = {
        ...season,
        divisionNames: normalizedNames,
        pointValueByDivision: normalizedPointValues,
        licenseCostByDivision: normalizedLicenseCosts,
        updatedAt: new Date().toISOString(),
      };
      setSeasons((prev) => {
        const exists = prev.some((s) => s.id === updated.id);
        const next = exists
          ? prev.map((s) => (s.id === updated.id ? updated : s))
          : [...prev, updated];
        return sortSeasons(next);
      });
      await persistAdminDoc('seasons', updated.id, updated);
      pushToast(`Saison „${updated.name}“ (${updated.divisionCount} ${updated.divisionCount === 1 ? 'Division' : 'Divisionen'}) gespeichert`, 'gold');
    },
    [persistAdminDoc, pushToast]
  );

  const deleteSeason = useCallback(
    async (seasonId: string) => {
      if (seasons.length <= 1) {
        pushToast('Mindestens eine Saison muss bestehen bleiben.', 'red');
        return;
      }
      setSeasons((prev) => prev.filter((s) => s.id !== seasonId));
      if (activeSeasonId === seasonId) {
        const fallback = seasons.find((s) => s.id !== seasonId);
        if (fallback) setActiveSeasonIdRaw(fallback.id);
      }
      await removeAdminDoc('seasons', seasonId);
      pushToast('Saison entfernt', 'cyan');
    },
    [seasons, activeSeasonId, removeAdminDoc, pushToast]
  );

  const upsertTeam = useCallback(
    async (team: Team) => {
      const updated: Team = { ...team, updatedAt: new Date().toISOString() };
      setTeams((prev) => {
        const exists = prev.some((t) => t.id === updated.id);
        return exists ? prev.map((t) => (t.id === updated.id ? updated : t)) : [...prev, updated];
      });
      await persistAdminDoc('teams', updated.id, updated);
      pushToast(`Team „${updated.name}“ gespeichert`, 'cyan');
    },
    [persistAdminDoc, pushToast]
  );

  const setTeamSponsor = useCallback(
    async (teamId: string, sponsorName: string, seasonId?: string) => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Team-Sponsoren ändern.', 'red');
        return;
      }
      const targetSeason = seasons.find((s) => s.id === (seasonId ?? activeSeason.id)) ?? activeSeason;
      const team = teams.find((t) => t.id === teamId);
      if (!team) return;

      const trimmed = sponsorName.trim();
      const rule = trimmed && trimmed !== '—' ? getTeamSponsorByName(trimmed) : undefined;
      const normalizedName = rule ? rule.name : '';
      const now = new Date().toISOString();

      const updated: Team = {
        ...team,
        sponsorBySeason: {
          ...(team.sponsorBySeason ?? {}),
          [targetSeason.id]: normalizedName,
        },
        updatedAt: now,
      };

      const nextTeams = teams.map((t) => (t.id === updated.id ? updated : t));
      setTeams(nextTeams);

      // Keep local Team Cost Sheet synchronized with Firestore selection
      const sheets = loadTeamSeasonSheetsForSeason(targetSeason, nextTeams);
      if (sheets[team.id]) {
        sheets[team.id] = {
          ...sheets[team.id],
          divisions: sheets[team.id].divisions.map((div) =>
            div.division === 1 || sheets[team.id].divisions.length === 1
              ? {
                  ...div,
                  sponsorName: rule ? rule.name : '—',
                  sponsorUpfront: rule ? rule.upfrontPayment : 0,
                }
              : div
          ),
        };
        saveTeamSeasonSheetsForSeason(targetSeason.id, sheets);
      }

      await persistAdminDoc('teams', updated.id, updated);
      pushToast(
        rule
          ? `Team-Sponsor für ${team.name} (${targetSeason.code}): ${rule.name}`
          : `Team-Sponsor für ${team.name} (${targetSeason.code}) entfernt`,
        'cyan'
      );
    },
    [isAdminMode, seasons, activeSeason, teams, persistAdminDoc, pushToast]
  );

  const executeTeamAuction = useCallback(
    async (params: {
      buyerTeamId: string;
      targetTeamId: string;
      auctionPrice: number;
      mode: 'swap' | 'buy_free';
      swapBalances: boolean;
    }): Promise<boolean> => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Team-Auktionen durchführen.', 'red');
        return false;
      }
      const { buyerTeamId, targetTeamId, mode, swapBalances } = params;
      if (!buyerTeamId || !targetTeamId || buyerTeamId === targetTeamId) {
        pushToast('Bitte zwei unterschiedliche Teams auswählen.', 'red');
        return false;
      }
      const buyerTeam = teams.find((t) => t.id === buyerTeamId);
      const targetTeam = teams.find((t) => t.id === targetTeamId);
      if (!buyerTeam || !targetTeam) return false;

      const cleanPrice = Math.max(0, Math.round(params.auctionPrice * 100) / 100);
      const now = new Date().toISOString();

      const sheets = loadTeamSeasonSheetsForSeason(activeSeason, teams);
      const buyerSheet = sheets[buyerTeam.id];
      const targetSheet = sheets[targetTeam.id];

      const buyerStart = buyerSheet
        ? buyerSheet.balanceBeforeSeason
        : (buyerTeam.balance ?? buyerTeam.baseBudget);
      const targetStart = targetSheet
        ? targetSheet.balanceBeforeSeason
        : (targetTeam.balance ?? targetTeam.baseBudget);

      const buyerAfterAuction = Math.round((buyerStart - cleanPrice) * 100) / 100;
      const nextTargetStart = swapBalances ? buyerAfterAuction : targetStart;
      const nextBuyerStart = swapBalances ? targetStart : buyerAfterAuction;

      const nextTargetPrincipal = buyerTeam.principal ?? '';
      const nextTargetPrincipalUid = buyerTeam.principalUid ?? '';
      const nextBuyerPrincipal = mode === 'swap' ? (targetTeam.principal ?? '') : '';
      const nextBuyerPrincipalUid = mode === 'swap' ? (targetTeam.principalUid ?? '') : '';

      const updatedTargetSheet = targetSheet
        ? { ...targetSheet, balanceBeforeSeason: nextTargetStart }
        : undefined;
      const updatedBuyerSheet = buyerSheet
        ? { ...buyerSheet, balanceBeforeSeason: nextBuyerStart }
        : undefined;

      const nextTargetBalance = updatedTargetSheet
        ? computeEffectiveTeamFinanceSummary({
            team: targetTeam,
            activeSeason,
            finances,
            sheet: updatedTargetSheet,
          }).balance
        : nextTargetStart;
      const nextBuyerBalance = updatedBuyerSheet
        ? computeEffectiveTeamFinanceSummary({
            team: buyerTeam,
            activeSeason,
            finances,
            sheet: updatedBuyerSheet,
          }).balance
        : nextBuyerStart;

      const updatedTargetTeam: Team = {
        ...targetTeam,
        principal: nextTargetPrincipal,
        principalUid: nextTargetPrincipalUid,
        balance: nextTargetBalance,
        balanceBeforeSeasonBySeason: {
          ...(targetTeam.balanceBeforeSeasonBySeason ?? {}),
          [activeSeason.id]: nextTargetStart,
        },
        updatedAt: now,
      };

      const updatedBuyerTeam: Team = {
        ...buyerTeam,
        principal: nextBuyerPrincipal,
        principalUid: nextBuyerPrincipalUid,
        balance: nextBuyerBalance,
        balanceBeforeSeasonBySeason: {
          ...(buyerTeam.balanceBeforeSeasonBySeason ?? {}),
          [activeSeason.id]: nextBuyerStart,
        },
        updatedAt: now,
      };

      const nextTeams = teams.map((t) => {
        if (t.id === updatedTargetTeam.id) return updatedTargetTeam;
        if (t.id === updatedBuyerTeam.id) return updatedBuyerTeam;
        return t;
      });
      setTeams(nextTeams);

      // Update local season cost sheets
      if (updatedTargetSheet) sheets[updatedTargetTeam.id] = updatedTargetSheet;
      if (updatedBuyerSheet) sheets[updatedBuyerTeam.id] = updatedBuyerSheet;
      saveTeamSeasonSheetsForSeason(activeSeason.id, sheets);

      // Swap non-driving Teamchef principalTeamId links on drivers
      const changedDrivers: Driver[] = [];
      const nextDrivers = drivers.map((d) => {
        if (d.principalTeamId === buyerTeam.id) {
          const updated: Driver = { ...d, principalTeamId: targetTeam.id, updatedAt: now };
          changedDrivers.push(updated);
          return updated;
        }
        if (d.principalTeamId === targetTeam.id) {
          const updated: Driver = {
            ...d,
            principalTeamId: mode === 'swap' ? buyerTeam.id : '',
            updatedAt: now,
          };
          changedDrivers.push(updated);
          return updated;
        }
        return d;
      });
      if (changedDrivers.length > 0) {
        setDrivers(nextDrivers);
      }

      // Swap team_principal userAccount links so logins follow the TC automatically
      const changedAccounts: UserAccount[] = [];
      const nextAccounts = userAccounts.map((acc) => {
        if (acc.role !== 'team_principal') return acc;
        if (acc.linkedTeamId === buyerTeam.id) {
          const updated: UserAccount = { ...acc, linkedTeamId: targetTeam.id, updatedAt: now };
          changedAccounts.push(updated);
          return updated;
        }
        if (acc.linkedTeamId === targetTeam.id) {
          const updated: UserAccount = {
            ...acc,
            linkedTeamId: mode === 'swap' ? buyerTeam.id : '',
            updatedAt: now,
          };
          changedAccounts.push(updated);
          return updated;
        }
        return acc;
      });
      if (changedAccounts.length > 0) {
        setUserAccounts(nextAccounts);
      }

      await persistAdminDoc('teams', updatedTargetTeam.id, updatedTargetTeam);
      await persistAdminDoc('teams', updatedBuyerTeam.id, updatedBuyerTeam);
      for (const drv of changedDrivers) {
        await persistAdminDoc('drivers', drv.id, drv);
      }
      for (const acc of changedAccounts) {
        await persistAdminDoc('userAccounts', acc.uid, acc);
      }

      pushToast(
        `Team-Auktion gebucht: ${buyerTeam.principal || buyerTeam.shortName} übernimmt ${targetTeam.name} (-${cleanPrice.toLocaleString('de-DE')} € vom Kontostand, Budget Cap unverändert)`,
        'gold'
      );
      return true;
    },
    [isAdminMode, teams, activeSeason, finances, drivers, userAccounts, persistAdminDoc, pushToast]
  );

  const upsertDriver = useCallback(
    async (driver: Driver): Promise<boolean> => {
      const normalizedTeamId = driver.status === 'Teamfahrer' ? driver.teamId : '';
      const normalizedStatus =
        driver.status === 'Teamfahrer' && !normalizedTeamId ? 'Free Agent' : driver.status;
      const cleanNumber = Math.max(0, Math.min(999, Math.round(Number(driver.number) || 0)));
      const cleanEa = (driver.eaName ?? '').trim().slice(0, 64);
      const cleanPsn = (driver.psnName ?? '').trim().slice(0, 64);
      const cleanDc = (driver.discordName ?? '').trim().slice(0, 64);
      const cleanBirthDate = (driver.birthDate ?? '').trim().slice(0, 16);
      const cleanF1Since = (driver.f1Since ?? '').trim().slice(0, 32);
      const updated: Driver = {
        ...driver,
        number: cleanNumber,
        teamId: normalizedTeamId,
        status: normalizedStatus,
        eaName: cleanEa,
        psnName: cleanPsn,
        discordName: cleanDc,
        showGamertagsOnProfile: Boolean(driver.showGamertagsOnProfile),
        birthDate: cleanBirthDate,
        showBirthdayOnProfile: Boolean(driver.showBirthdayOnProfile),
        f1Since: cleanF1Since,
        updatedAt: new Date().toISOString(),
      };
      const existingDriver = drivers.find((d) => d.id === updated.id);
      const teamOrDivisionChanged =
        !existingDriver ||
        existingDriver.teamId !== normalizedTeamId ||
        existingDriver.division !== driver.division ||
        existingDriver.status !== normalizedStatus;
      if (isAdminMode && teamOrDivisionChanged && normalizedStatus === 'Teamfahrer' && normalizedTeamId) {
        const currentTeamDrivers = getTeamDivisionDrivers(
          drivers,
          normalizedTeamId,
          driver.division,
          driver.id
        );
        if (currentTeamDrivers.length >= MAX_DRIVERS_PER_TEAM_PER_DIVISION) {
          const teamName = teams.find((t) => t.id === normalizedTeamId)?.name ?? normalizedTeamId;
          pushToast(
            `${teamName} hat in Division ${driver.division} bereits ${MAX_DRIVERS_PER_TEAM_PER_DIVISION} Fahrer (Maximum).`,
            'red'
          );
          return false;
        }
      }
      const shouldCheckNumberUniqueness =
        isDriverActiveInSeason(updated) &&
        (!existingDriver ||
          existingDriver.number !== updated.number ||
          !isDriverActiveInSeason(existingDriver));

      if (shouldCheckNumberUniqueness) {
        const conflict = findDriverNumberConflict(drivers, updated.number, {
          excludeDriverId: updated.id,
        });
        if (conflict) {
          pushToast(
            `Startnummer #${updated.number} ist in dieser Liga bereits an ${conflict.name} vergeben.`,
            'red'
          );
          return false;
        }
      }

      const isSelfLinkedDriver = Boolean(
        user &&
          (updated.ownerUid === user.uid ||
            existingDriver?.ownerUid === user.uid ||
            (role === 'driver' && activeDriverId === updated.id) ||
            currentUserAccount?.linkedDriverId === updated.id)
      );

      if (isCloudAdmin && cloudConnected) {
        setDrivers((prev) => {
          const exists = prev.some((d) => d.id === updated.id);
          return exists ? prev.map((d) => (d.id === updated.id ? updated : d)) : [...prev, updated];
        });
        await persistAdminDoc('drivers', updated.id, updated);
      } else if (isSelfLinkedDriver && cloudConnected) {
        try {
          await setDoc(
            doc(db, 'drivers', updated.id),
            {
              name: updated.name,
              number: updated.number,
              countryCode: updated.countryCode,
              countryName: updated.countryName,
              helmetUrl: updated.helmetUrl,
              avatarUrl: updated.avatarUrl ?? '',
              displayImageMode: updated.displayImageMode ?? 'helmet',
              dna: updated.dna,
              strength: updated.strength,
              eaName: cleanEa,
              psnName: cleanPsn,
              discordName: cleanDc,
              showGamertagsOnProfile: Boolean(updated.showGamertagsOnProfile),
              birthDate: cleanBirthDate,
              showBirthdayOnProfile: Boolean(updated.showBirthdayOnProfile),
              f1Since: cleanF1Since,
              isBlankProfile: false,
              updatedAt: updated.updatedAt,
            },
            { merge: true }
          );
          setDrivers((prev) => {
            const exists = prev.some((d) => d.id === updated.id);
            return exists ? prev.map((d) => (d.id === updated.id ? updated : d)) : [...prev, updated];
          });
        } catch (err) {
          console.error('Driver self-edit Firestore update failed:', err);
          pushToast(
            'Speichern in der Cloud fehlgeschlagen. Bitte neu anmelden oder den Admin informieren.',
            'red'
          );
          return false;
        }
      } else {
        setDrivers((prev) => {
          const exists = prev.some((d) => d.id === updated.id);
          return exists ? prev.map((d) => (d.id === updated.id ? updated : d)) : [...prev, updated];
        });
      }
      pushToast(`Profil „${updated.name}“ aktualisiert`, 'cyan');
      return true;
    },
    [
      drivers,
      teams,
      isAdminMode,
      isCloudAdmin,
      cloudConnected,
      user,
      role,
      activeDriverId,
      currentUserAccount?.linkedDriverId,
      persistAdminDoc,
      pushToast,
    ]
  );

  const saveDriverContract = useCallback(
    async (driverId: string, contract: DriverContract): Promise<boolean> => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Verträge speichern.', 'red');
        return false;
      }
      const driver = drivers.find((d) => d.id === driverId);
      if (!driver) return false;

      const team = teams.find((t) => t.id === contract.teamId);
      const takenCockpits = contract.teamId
        ? getTeamDivisionDrivers(drivers, contract.teamId, driver.division, driver.id)
        : [];
      const teamIsFull = takenCockpits.length >= MAX_DRIVERS_PER_TEAM_PER_DIVISION;

      if (teamIsFull && !contract.isTeamPrincipal) {
        pushToast(
          `${team?.name ?? contract.teamId} hat bereits ${MAX_DRIVERS_PER_TEAM_PER_DIVISION} Stammfahrer im Cockpit. Bitte zuerst einen bestehenden Vertrag auflösen.`,
          'red'
        );
        return false;
      }

      const sponsor = getSponsorById(contract.sponsorId);
      const now = new Date().toISOString();
      const today = now.slice(0, 10);

      const cleanKey = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 22);
      const seasonKey = cleanKey(activeSeason.id);
      const driverKey = cleanKey(driver.id);

      const txDriverSalaryId = `tx-csal-${seasonKey}-${driverKey}`;
      const txTeamSalaryId = `tx-ctsal-${seasonKey}-${driverKey}`;
      const txDriverSponsorId = `tx-cspon-${seasonKey}-${driverKey}`;

      const existingDriverSalTx = finances.find((f) => f.id === txDriverSalaryId);
      const existingTeamSalTx = finances.find((f) => f.id === txTeamSalaryId);
      const existingSponsorTx = finances.find((f) => f.id === txDriverSponsorId);

      const prevContract = driver.contract;
      const wasPaidThisSeason = prevContract?.payoutSeasonId === activeSeason.id;

      const prevSalary =
        existingDriverSalTx?.amount ??
        (wasPaidThisSeason ? (prevContract?.paidSalaryAmount ?? 0) : 0);
      const prevSponsor =
        existingSponsorTx?.amount ??
        (wasPaidThisSeason ? (prevContract?.paidSponsorAmount ?? 0) : 0);
      const prevTeamId =
        existingTeamSalTx?.teamId ??
        (wasPaidThisSeason ? prevContract?.paidTeamId : undefined);

      const newSalary = Math.max(0, Math.round(contract.salary || 0));
      const newSponsor = Math.max(0, Math.round(sponsor?.instantPayment || 0));
      const salaryDelta = newSalary - prevSalary;
      const sponsorDelta = newSponsor - prevSponsor;
      const driverBalanceDelta = salaryDelta + sponsorDelta;

      const txsToUpsert: FinanceTransaction[] = [];

      if (newSalary > 0) {
        txsToUpsert.push({
          id: txDriverSalaryId,
          driverId: driver.id,
          seasonId: activeSeason.id,
          teamId: contract.teamId,
          entityType: 'driver',
          category: 'Gehalt',
          amount: newSalary,
          description: `Vertragsgehalt (${team?.shortName ?? contract.teamId}, ${activeSeason.code})`.slice(0, 160),
          date: existingDriverSalTx?.date ?? today,
          createdAt: existingDriverSalTx?.createdAt ?? now,
        });

        if (team) {
          txsToUpsert.push({
            id: txTeamSalaryId,
            driverId: `team-${team.id}`,
            seasonId: activeSeason.id,
            teamId: team.id,
            entityType: 'team',
            category: 'Gehalt',
            amount: -newSalary,
            description: `Fahrergehalt ${driver.name} (${activeSeason.code})`.slice(0, 160),
            date: existingTeamSalTx?.date ?? today,
            createdAt: existingTeamSalTx?.createdAt ?? now,
          });
        }
      }

      if (sponsor && newSponsor > 0) {
        txsToUpsert.push({
          id: txDriverSponsorId,
          driverId: driver.id,
          seasonId: activeSeason.id,
          teamId: contract.teamId,
          entityType: 'driver',
          category: 'Sponsor',
          amount: newSponsor,
          description: `Sponsor-Sofortzahlung: ${sponsor.name} (${activeSeason.code})`.slice(0, 160),
          date: existingSponsorTx?.date ?? today,
          createdAt: existingSponsorTx?.createdAt ?? now,
        });
      }

      const updatedContract: DriverContract = {
        ...contract,
        payoutSeasonId: activeSeason.id,
        paidSalaryAmount: newSalary,
        paidSponsorAmount: newSponsor,
        paidTeamId: contract.teamId,
        paidAt: now,
        updatedAt: now,
      };

      const assignToCockpit = Boolean(contract.teamId && !teamIsFull);
      const updatedDriver: Driver = {
        ...driver,
        teamId: assignToCockpit ? contract.teamId : driver.teamId,
        status: assignToCockpit ? 'Teamfahrer' : driver.status,
        seasonRole: assignToCockpit ? 'Stammfahrer' : driver.seasonRole,
        archived: assignToCockpit ? false : driver.archived,
        balance: Math.round((driver.balance + driverBalanceDelta) * 100) / 100,
        principalTeamId: contract.isTeamPrincipal ? contract.teamId : driver.principalTeamId,
        contract: updatedContract,
        updatedAt: now,
      };

      setDrivers((prev) => prev.map((d) => (d.id === updatedDriver.id ? updatedDriver : d)));

      const removeSponsorTx = Boolean(newSponsor === 0 && existingSponsorTx);

      if (txsToUpsert.length > 0 || removeSponsorTx) {
        setFinances((prev) => {
          const filtered = removeSponsorTx ? prev.filter((f) => f.id !== txDriverSponsorId) : prev;
          if (txsToUpsert.length === 0) return filtered;
          const map = new Map(txsToUpsert.map((tx) => [tx.id, tx]));
          const replaced = filtered.map((f) => map.get(f.id) ?? f);
          const existingIds = new Set(filtered.map((f) => f.id));
          const added = txsToUpsert.filter((tx) => !existingIds.has(tx.id));
          return [...added, ...replaced];
        });
      }

      // Team balance & budget update (handles first payout, salary edits, and team switches)
      const teamsToPersist: Team[] = [];
      const teamSwitched = Boolean(prevTeamId && prevTeamId !== contract.teamId && prevSalary > 0);

      if (teamSwitched || (salaryDelta !== 0 && team)) {
        const nextTeams = teams.map((t) => {
          if (teamSwitched && t.id === prevTeamId) {
            const refunded: Team = {
              ...t,
              baseBudget: Math.max(0, t.baseBudget + prevSalary),
              balance: Math.round(((t.balance ?? t.baseBudget) + prevSalary) * 100) / 100,
              updatedAt: now,
            };
            teamsToPersist.push(refunded);
            return refunded;
          }
          if (t.id === contract.teamId) {
            const deltaForTeam = teamSwitched ? -newSalary : -salaryDelta;
            if (deltaForTeam === 0) return t;
            const charged: Team = {
              ...t,
              baseBudget: Math.max(0, t.baseBudget + deltaForTeam),
              balance: Math.round(((t.balance ?? t.baseBudget) + deltaForTeam) * 100) / 100,
              updatedAt: now,
            };
            teamsToPersist.push(charged);
            return charged;
          }
          return t;
        });
        setTeams(nextTeams);
      }

      await persistAdminDoc('drivers', updatedDriver.id, updatedDriver);
      for (const tx of txsToUpsert) {
        await persistAdminDoc('finances', tx.id, tx);
      }
      if (removeSponsorTx) {
        await removeAdminDoc('finances', txDriverSponsorId);
      }
      for (const tm of teamsToPersist) {
        await persistAdminDoc('teams', tm.id, tm);
      }

      if (driverBalanceDelta > 0) {
        pushToast(
          `Vertrag gespeichert · ${driver.name} ist jetzt Stammfahrer (${team?.shortName ?? contract.teamId}) · +${driverBalanceDelta.toLocaleString('de-DE')} € gebucht`,
          'gold'
        );
      } else if (driverBalanceDelta < 0) {
        pushToast(
          `Vertrag aktualisiert · Kontokorrektur ${driverBalanceDelta.toLocaleString('de-DE')} € verbucht`,
          'cyan'
        );
      } else {
        pushToast(
          `Vertrag für „${driver.name}“ gespeichert (${team?.shortName ?? contract.teamId} · Stammfahrer)`,
          'cyan'
        );
      }
      return true;
    },
    [isAdminMode, drivers, teams, finances, activeSeason, persistAdminDoc, removeAdminDoc, pushToast]
  );

  const terminateDriverContract = useCallback(
    async (params: {
      driverId: string;
      nextRole: 'Ersatzfahrer' | 'Nicht verfügbar';
      paySeverance?: boolean;
      severanceAmount?: number;
    }) => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Verträge auflösen.', 'red');
        return;
      }
      const driver = drivers.find((d) => d.id === params.driverId);
      if (!driver) return;

      const oldTeamId = driver.contract?.teamId || driver.teamId || '';
      const oldTeam = teams.find((t) => t.id === oldTeamId);
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const stamp = Date.now().toString(36);
      const cleanKey = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18);
      const drvKey = cleanKey(driver.id);

      const cleanSeverance =
        params.paySeverance && params.severanceAmount && params.severanceAmount > 0
          ? Math.round(params.severanceAmount)
          : 0;

      const nextStatus: Driver['status'] =
        params.nextRole === 'Nicht verfügbar' ? 'Nicht verfügbar' : 'Free Agent';

      const { contract: _removedContract, ...driverBase } = driver;
      const updatedDriver: Driver = {
        ...driverBase,
        teamId: '',
        status: nextStatus,
        seasonRole: params.nextRole,
        balance: Math.round((driver.balance + cleanSeverance) * 100) / 100,
        updatedAt: now,
      };

      const txs: FinanceTransaction[] = [];
      let updatedOldTeam: Team | undefined;

      if (cleanSeverance > 0) {
        txs.push({
          id: `tx-term-d-${stamp}-${drvKey}`.slice(0, 64),
          driverId: driver.id,
          seasonId: activeSeason.id,
          teamId: oldTeam?.id,
          entityType: 'driver',
          category: 'Gebühr',
          amount: cleanSeverance,
          description: `Vertragsauflösung · Abfindung von ${oldTeam?.shortName ?? 'Team'} (${activeSeason.code})`.slice(0, 160),
          date: today,
          createdAt: now,
        });

        if (oldTeam) {
          txs.push({
            id: `tx-term-t-${stamp}-${drvKey}`.slice(0, 64),
            driverId: `team-${oldTeam.id}`,
            seasonId: activeSeason.id,
            teamId: oldTeam.id,
            entityType: 'team',
            category: 'Gebühr',
            amount: -cleanSeverance,
            description: `Vertragsauflösung · Abfindung an ${driver.name} (${activeSeason.code})`.slice(0, 160),
            date: today,
            createdAt: now,
          });
          updatedOldTeam = {
            ...oldTeam,
            baseBudget: Math.max(0, oldTeam.baseBudget - cleanSeverance),
            balance: Math.round(((oldTeam.balance ?? oldTeam.baseBudget) - cleanSeverance) * 100) / 100,
            updatedAt: now,
          };
        }
      }

      setDrivers((prev) => prev.map((d) => (d.id === updatedDriver.id ? updatedDriver : d)));
      if (txs.length > 0) {
        setFinances((prev) => [...txs, ...prev]);
      }
      if (updatedOldTeam) {
        const tm = updatedOldTeam;
        setTeams((prev) => prev.map((t) => (t.id === tm.id ? tm : t)));
      }

      await persistAdminDoc('drivers', updatedDriver.id, updatedDriver);
      for (const tx of txs) {
        await persistAdminDoc('finances', tx.id, tx);
      }
      if (updatedOldTeam) {
        await persistAdminDoc('teams', updatedOldTeam.id, updatedOldTeam);
      }

      pushToast(
        cleanSeverance > 0
          ? `Vertrag von „${driver.name}“ aufgelöst (${params.nextRole}) · Abfindung ${cleanSeverance.toLocaleString('de-DE')} € verbucht`
          : `Vertrag von „${driver.name}“ aufgelöst · Status: ${params.nextRole}`,
        'cyan'
      );
    },
    [isAdminMode, drivers, teams, activeSeason, persistAdminDoc, pushToast]
  );

  const executeReleaseClause = useCallback(
    async (params: {
      driverId: string;
      direction: 'team_to_team' | 'driver_to_team' | 'team_to_driver';
      amount: number;
      buyerTeamId?: string;
      moveToBuyerTeam?: boolean;
      nextRole?: 'Ersatzfahrer' | 'Nicht verfügbar';
    }) => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen eine Ausstiegsklausel ausführen.', 'red');
        return;
      }
      const driver = drivers.find((d) => d.id === params.driverId);
      if (!driver) return;

      const oldTeamId = driver.contract?.teamId || driver.teamId || '';
      const oldTeam = teams.find((t) => t.id === oldTeamId);
      const buyerTeam =
        params.direction === 'team_to_team' && params.buyerTeamId
          ? teams.find((t) => t.id === params.buyerTeamId)
          : undefined;

      if (params.direction === 'team_to_team' && (!buyerTeam || buyerTeam.id === oldTeam?.id)) {
        pushToast('Bitte ein anderes zahlendes Team auswählen.', 'red');
        return;
      }

      const cleanAmount = Math.max(0, Math.round(params.amount || 0));
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const stamp = Date.now().toString(36);
      const cleanKey = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18);
      const drvKey = cleanKey(driver.id);

      let driverBalanceDelta = 0;
      const teamDeltas = new Map<string, number>();
      const txs: FinanceTransaction[] = [];

      if (cleanAmount > 0) {
        if (params.direction === 'team_to_team' && buyerTeam) {
          teamDeltas.set(buyerTeam.id, (teamDeltas.get(buyerTeam.id) ?? 0) - cleanAmount);
          txs.push({
            id: `tx-cl-b-${stamp}-${drvKey}`.slice(0, 64),
            driverId: `team-${buyerTeam.id}`,
            seasonId: activeSeason.id,
            teamId: buyerTeam.id,
            counterpartyTeamId: oldTeam?.id,
            entityType: 'team',
            category: 'Gebühr',
            amount: -cleanAmount,
            description: `Ausstiegsklausel ${driver.name} (an ${oldTeam?.shortName ?? 'Team'}, ${activeSeason.code})`.slice(0, 160),
            date: today,
            createdAt: now,
          });
          if (oldTeam) {
            teamDeltas.set(oldTeam.id, (teamDeltas.get(oldTeam.id) ?? 0) + cleanAmount);
            txs.push({
              id: `tx-cl-s-${stamp}-${drvKey}`.slice(0, 64),
              driverId: `team-${oldTeam.id}`,
              seasonId: activeSeason.id,
              teamId: oldTeam.id,
              counterpartyTeamId: buyerTeam.id,
              entityType: 'team',
              category: 'Gebühr',
              amount: cleanAmount,
              description: `Ausstiegsklausel ${driver.name} (von ${buyerTeam.shortName}, ${activeSeason.code})`.slice(0, 160),
              date: today,
              createdAt: now,
            });
          }
        } else if (params.direction === 'driver_to_team') {
          driverBalanceDelta = -cleanAmount;
          txs.push({
            id: `tx-cl-d-${stamp}-${drvKey}`.slice(0, 64),
            driverId: driver.id,
            seasonId: activeSeason.id,
            teamId: oldTeam?.id,
            entityType: 'driver',
            category: 'Gebühr',
            amount: -cleanAmount,
            description: `Ausstiegsklausel bezahlt an ${oldTeam?.shortName ?? 'Team'} (${activeSeason.code})`.slice(0, 160),
            date: today,
            createdAt: now,
          });
          if (oldTeam) {
            teamDeltas.set(oldTeam.id, (teamDeltas.get(oldTeam.id) ?? 0) + cleanAmount);
            txs.push({
              id: `tx-cl-t-${stamp}-${drvKey}`.slice(0, 64),
              driverId: `team-${oldTeam.id}`,
              seasonId: activeSeason.id,
              teamId: oldTeam.id,
              entityType: 'team',
              category: 'Gebühr',
              amount: cleanAmount,
              description: `Ausstiegsklausel erhalten von ${driver.name} (${activeSeason.code})`.slice(0, 160),
              date: today,
              createdAt: now,
            });
          }
        } else if (params.direction === 'team_to_driver') {
          driverBalanceDelta = cleanAmount;
          txs.push({
            id: `tx-cl-d-${stamp}-${drvKey}`.slice(0, 64),
            driverId: driver.id,
            seasonId: activeSeason.id,
            teamId: oldTeam?.id,
            entityType: 'driver',
            category: 'Gebühr',
            amount: cleanAmount,
            description: `Ausstiegsklausel erhalten von ${oldTeam?.shortName ?? 'Team'} (${activeSeason.code})`.slice(0, 160),
            date: today,
            createdAt: now,
          });
          if (oldTeam) {
            teamDeltas.set(oldTeam.id, (teamDeltas.get(oldTeam.id) ?? 0) - cleanAmount);
            txs.push({
              id: `tx-cl-t-${stamp}-${drvKey}`.slice(0, 64),
              driverId: `team-${oldTeam.id}`,
              seasonId: activeSeason.id,
              teamId: oldTeam.id,
              entityType: 'team',
              category: 'Gebühr',
              amount: -cleanAmount,
              description: `Ausstiegsklausel gezahlt an ${driver.name} (${activeSeason.code})`.slice(0, 160),
              date: today,
              createdAt: now,
            });
          }
        }
      }

      // Check if driver moves straight to buyer team (only if slot is available)
      const canMoveToBuyer = Boolean(
        params.direction === 'team_to_team' &&
          buyerTeam &&
          params.moveToBuyerTeam &&
          getTeamDivisionDrivers(drivers, buyerTeam.id, driver.division, driver.id).length <
            MAX_DRIVERS_PER_TEAM_PER_DIVISION
      );

      const fallbackRole: 'Ersatzfahrer' | 'Nicht verfügbar' = params.nextRole ?? 'Ersatzfahrer';
      const { contract: _removedContract, ...driverBase } = driver;
      const updatedDriver: Driver = {
        ...driverBase,
        teamId: canMoveToBuyer && buyerTeam ? buyerTeam.id : '',
        status: canMoveToBuyer
          ? 'Teamfahrer'
          : fallbackRole === 'Nicht verfügbar'
            ? 'Nicht verfügbar'
            : 'Free Agent',
        seasonRole: canMoveToBuyer ? 'Stammfahrer' : fallbackRole,
        balance: Math.round((driver.balance + driverBalanceDelta) * 100) / 100,
        updatedAt: now,
      };

      const updatedTeamsToPersist: Team[] = [];
      if (teamDeltas.size > 0) {
        const nextTeams = teams.map((t) => {
          const delta = teamDeltas.get(t.id);
          if (!delta) return t;
          const updated: Team = {
            ...t,
            baseBudget: Math.max(0, t.baseBudget + delta),
            balance: Math.round(((t.balance ?? t.baseBudget) + delta) * 100) / 100,
            updatedAt: now,
          };
          updatedTeamsToPersist.push(updated);
          return updated;
        });
        setTeams(nextTeams);
      }

      setDrivers((prev) => prev.map((d) => (d.id === updatedDriver.id ? updatedDriver : d)));
      if (txs.length > 0) {
        setFinances((prev) => [...txs, ...prev]);
      }

      await persistAdminDoc('drivers', updatedDriver.id, updatedDriver);
      for (const tx of txs) {
        await persistAdminDoc('finances', tx.id, tx);
      }
      for (const tm of updatedTeamsToPersist) {
        await persistAdminDoc('teams', tm.id, tm);
      }

      const directionLabel =
        params.direction === 'team_to_team' && buyerTeam
          ? `${buyerTeam.shortName} → ${oldTeam?.shortName ?? 'Team'}`
          : params.direction === 'driver_to_team'
            ? `${driver.name} → ${oldTeam?.shortName ?? 'Team'}`
            : `${oldTeam?.shortName ?? 'Team'} → ${driver.name}`;

      pushToast(
        `Ausstiegsklausel gezogen (${directionLabel}) · ${cleanAmount.toLocaleString('de-DE')} € verbucht`,
        'gold'
      );
    },
    [isAdminMode, drivers, teams, activeSeason, persistAdminDoc, pushToast]
  );

  const deleteDriver = useCallback(
    async (driverId: string): Promise<boolean> => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Fahrer dauerhaft löschen.', 'red');
        return false;
      }
      const target = drivers.find((d) => d.id === driverId);
      if (!target) return false;

      const nowIso = new Date().toISOString();
      const nextDeletedIds = Array.from(
        new Set([...(settings.deletedDriverIds ?? []), driverId])
      );
      const nextSettings: LeagueSettings = {
        ...settings,
        deletedDriverIds: nextDeletedIds,
        updatedAt: nowIso,
      };

      const relatedLicIds = licenses.filter((l) => l.driverId === driverId).map((l) => l.id);
      const relatedFinIds = finances
        .filter((f) => f.entityType !== 'team' && f.driverId === driverId)
        .map((f) => f.id);
      const relatedLoanIds = loans.filter((l) => l.driverId === driverId).map((l) => l.id);
      const relatedPenIds = penalties.filter((p) => p.driverId === driverId).map((p) => p.id);
      const relatedRegIds = raceRegistrations
        .filter((r) => r.driverId === driverId)
        .map((r) => r.id);

      setSettings(nextSettings);
      setDrivers((prev) => prev.filter((d) => d.id !== driverId));
      setLicenses((prev) => prev.filter((l) => l.driverId !== driverId));
      setFinances((prev) => prev.filter((f) => f.entityType === 'team' || f.driverId !== driverId));
      setLoans((prev) => prev.filter((l) => l.driverId !== driverId));
      setPenalties((prev) => prev.filter((p) => p.driverId !== driverId));
      setRaceRegistrations((prev) => prev.filter((r) => r.driverId !== driverId));
      setSelectedDriverId((curr) => (curr === driverId ? null : curr));

      const ops: Array<
        | { type: 'set'; col: string; id: string; data: unknown }
        | { type: 'delete'; col: string; id: string }
      > = [
        { type: 'set', col: 'settings', id: 'league', data: nextSettings },
        { type: 'delete', col: 'drivers', id: driverId },
        ...relatedLicIds.map((id) => ({ type: 'delete' as const, col: 'licenses', id })),
        ...relatedFinIds.map((id) => ({ type: 'delete' as const, col: 'finances', id })),
        ...relatedLoanIds.map((id) => ({ type: 'delete' as const, col: 'loans', id })),
        ...relatedPenIds.map((id) => ({ type: 'delete' as const, col: 'penalties', id })),
        ...relatedRegIds.map((id) => ({ type: 'delete' as const, col: 'raceRegistrations', id })),
      ];
      await commitFirestoreOps(ops, 'deleteDriver');

      pushToast(`Fahrer „${target.name}“ dauerhaft gelöscht`, 'cyan');
      return true;
    },
    [
      isAdminMode,
      drivers,
      settings,
      licenses,
      finances,
      loans,
      penalties,
      raceRegistrations,
      commitFirestoreOps,
      pushToast,
    ]
  );

  const saveRace = useCallback(
    async (draft: RaceDraftInput) => {
      const raceId =
        draft.id ||
        `${draft.seasonId}-d${draft.division}-r${draft.round}-${Date.now().toString(36).slice(-4)}`;

      // Existing completed race keeps its original immutable snapshot!
      const existingRace = races.find((r) => r.id === raceId);
      const snapshotToUse: SettingsSnapshot =
        existingRace?.status === 'completed' && existingRace.settingsSnapshot
          ? existingRace.settingsSnapshot
          : {
              version: settings.settingsVersion,
              realisticPerformance: settings.realisticPerformance,
              teamFactors: { ...settings.teamFactors },
              capturedAt: new Date().toISOString(),
            };

      let finalResults: RaceResultEntry[] = [];
      if (draft.status === 'completed') {
        finalResults = draft.rawResults
          .map((row) => {
            const calc = calculateRacePerformance(row, snapshotToUse);
            return {
              ...row,
              points: getPointsForPosition(row.finishPos, row.dnf, row.dsq, row.fastestLap),
              performanceScore: calc.performanceScore,
              rawPerformanceScore: calc.rawPerformanceScore,
              carFactorUsed: calc.carFactorUsed,
            };
          })
          .sort((a, b) => a.finishPos - b.finishPos);
      }

      const race: Race = {
        id: raceId,
        seasonId: draft.seasonId,
        round: draft.round,
        name: draft.name,
        track: draft.track,
        countryCode: draft.countryCode,
        date: draft.date,
        time: draft.time ?? '20:00',
        laps: draft.laps,
        distanceKm: draft.distanceKm,
        status: draft.status,
        division: draft.division,
        weather: draft.weather ?? 'Trocken Rennen',
        ...(draft.registrationDeadline ? { registrationDeadline: draft.registrationDeadline.slice(0, 32) } : {}),
        dotdDriverId:
          draft.dotdDriverId || finalResults.find((r) => r.dotd)?.driverId || finalResults[0]?.driverId,
        fastestLapDriverId:
          draft.fastestLapDriverId || finalResults.find((r) => r.fastestLap)?.driverId,
        cleanestDriverId:
          draft.cleanestDriverId || finalResults.find((r) => r.cleanestDriver)?.driverId,
        results: finalResults,
        settingsSnapshot: draft.status === 'completed' ? snapshotToUse : undefined,
        updatedAt: new Date().toISOString(),
      };

      setRaces((prev) => {
        const exists = prev.some((r) => r.id === race.id);
        return exists ? prev.map((r) => (r.id === race.id ? race : r)) : [...prev, race];
      });

      // Automatically update driver market value trend & deduct point costs on newly completed races
      if (draft.status === 'completed' && (!existingRace || existingRace.status !== 'completed')) {
        const seasonObj = seasons.find((s) => s.id === draft.seasonId);
        const pointCostRate =
          seasonObj?.pointValueByDivision?.[String(draft.division)] ??
          (draft.division === 1 ? 200000 : 100000);
        const nowIso = new Date().toISOString();
        const newPointCostTxs: FinanceTransaction[] = [];

        setDrivers((prevDrivers) =>
          prevDrivers.map((drv) => {
            const res = finalResults.find((r) => r.driverId === drv.id);
            if (!res) return drv;
            const mvDelta = Math.round((res.performanceScore - 74) * 9000);
            const nextVal = Math.max(MARKET_VALUE_MIN, Math.min(MARKET_VALUE_MAX, drv.marketValue + mvDelta));
            const label = `R${draft.round}`;
            const pointCost = pointCostRate > 0 && res.points > 0 ? res.points * pointCostRate : 0;
            if (pointCost > 0) {
              newPointCostTxs.push({
                id: `tx-pt-${race.id}-${drv.id}`,
                driverId: drv.id,
                seasonId: draft.seasonId,
                category: 'Gebühr',
                amount: -pointCost,
                description: `Punkte-Kosten R${draft.round} ${draft.name} (${res.points} Pkt. × ${pointCostRate.toLocaleString('de-DE')} €)`,
                date: draft.date || nowIso.slice(0, 10),
                createdAt: nowIso,
              });
            }
            return {
              ...drv,
              marketValue: nextVal,
              balance: drv.balance - pointCost,
              marketHistory: [
                ...drv.marketHistory.slice(-11),
                { roundLabel: label, seasonId: draft.seasonId, value: nextVal, delta: mvDelta },
              ],
            };
          })
        );

        if (newPointCostTxs.length > 0) {
          setFinances((prev) => [...newPointCostTxs, ...prev]);
          for (const tx of newPointCostTxs) {
            await persistAdminDoc('finances', tx.id, tx);
          }
        }
      }

      await persistDirectorOrAdminDoc('races', race.id, race);
      pushToast(
        draft.status === 'completed'
          ? `Rennen gespeichert · Snapshot v${snapshotToUse.version} (${snapshotToUse.realisticPerformance ? 'Realistisch: JA' : 'Realistisch: NEIN'})`
          : `Rennen „${race.name}“ im Kalender angelegt`,
        'gold'
      );
    },
    [races, seasons, settings, persistAdminDoc, persistDirectorOrAdminDoc, pushToast]
  );

  const updateRaceWeather = useCallback(
    async (raceId: string, weather: RaceWeather) => {
      const target = races.find((r) => r.id === raceId);
      if (!target) return;
      const updated: Race = {
        ...target,
        weather,
        updatedAt: new Date().toISOString(),
      };
      setRaces((prev) => prev.map((r) => (r.id === raceId ? updated : r)));
      await persistDirectorOrAdminDoc('races', updated.id, updated);
      pushToast(`Wetter für ${target.name} auf „${weather}“ gesetzt`, 'cyan');
    },
    [races, persistDirectorOrAdminDoc, pushToast]
  );

  const updateRaceDeadline = useCallback(
    async (raceId: string, registrationDeadline: string) => {
      const target = races.find((r) => r.id === raceId);
      if (!target) return;
      const cleanDeadline = registrationDeadline.trim().slice(0, 32);
      const updated: Race = {
        ...target,
        registrationDeadline: cleanDeadline,
        updatedAt: new Date().toISOString(),
      };
      setRaces((prev) => prev.map((r) => (r.id === raceId ? updated : r)));
      await persistDirectorOrAdminDoc('races', updated.id, updated);
      pushToast(
        cleanDeadline
          ? `An-/Abmeldeschluss für ${target.name} aktualisiert`
          : `An-/Abmeldeschluss für ${target.name} entfernt`,
        'cyan'
      );
    },
    [races, persistDirectorOrAdminDoc, pushToast]
  );

  const updateRaceOrganization = useCallback(
    async (raceId: string, org: RaceOrganizationInfo, saveAsDefault = false) => {
      const sanitized: RaceOrganizationInfo = {
        lobbyHost: org.lobbyHost.trim().slice(0, 80),
        altHost: org.altHost.trim().slice(0, 80),
        streamerName: org.streamerName.trim().slice(0, 80),
        streamUrl: org.streamUrl.trim().slice(0, 140),
        streamerEa: org.streamerEa.trim().slice(0, 64),
        streamerPsn: org.streamerPsn.trim().slice(0, 64),
        streamerNote: org.streamerNote.trim().slice(0, 160),
      };
      const now = new Date().toISOString();
      const target = races.find((r) => r.id === raceId);
      if (target) {
        const updated: Race = {
          ...target,
          raceOrg: sanitized,
          updatedAt: now,
        };
        setRaces((prev) => prev.map((r) => (r.id === raceId ? updated : r)));
        await persistDirectorOrAdminDoc('races', updated.id, updated);
      }
      if (saveAsDefault) {
        const nextSettings: LeagueSettings = {
          ...settings,
          defaultRaceOrg: sanitized,
          updatedAt: now,
        };
        setSettings(nextSettings);
        if (isCloudAdmin && cloudConnected) {
          try {
            await setDoc(doc(db, 'settings', 'league'), nextSettings);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, 'settings/league');
          }
        }
      }
      pushToast(
        saveAsDefault
          ? 'Rennorganisation gespeichert & als Standard übernommen'
          : 'Rennorganisation für dieses Rennen gespeichert',
        'cyan'
      );
    },
    [races, settings, isCloudAdmin, cloudConnected, persistDirectorOrAdminDoc, pushToast]
  );

  const createCalendarRaces = useCallback(
    async ({
      seasonId,
      divisions,
      items,
      replaceExistingUpcoming,
    }: {
      seasonId: string;
      divisions: number[];
      items: CalendarRaceSeed[];
      replaceExistingUpcoming: boolean;
    }) => {
      if (items.length === 0 || divisions.length === 0) return;

      const divSet = new Set(divisions);
      const nowIso = new Date().toISOString();
      const batchTag = Date.now().toString(36).slice(-5);
      const cleanSeasonSlug = seasonId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || 's';

      const upcomingToRemove = replaceExistingUpcoming
        ? races.filter((r) => r.seasonId === seasonId && r.status === 'upcoming' && divSet.has(r.division))
        : [];
      const removeIdSet = new Set(upcomingToRemove.map((r) => r.id));

      const maxCompletedRoundByDiv = new Map<number, number>();
      races.forEach((r) => {
        if (r.seasonId !== seasonId || !divSet.has(r.division)) return;
        if (removeIdSet.has(r.id)) return;
        const prevMax = maxCompletedRoundByDiv.get(r.division) ?? 0;
        if (r.round > prevMax) maxCompletedRoundByDiv.set(r.division, r.round);
      });

      const createdRaces: Race[] = [];
      for (const div of divisions) {
        const baseRound = replaceExistingUpcoming
          ? races
              .filter((r) => r.seasonId === seasonId && r.division === div && r.status === 'completed')
              .reduce((m, r) => Math.max(m, r.round), 0)
          : maxCompletedRoundByDiv.get(div) ?? 0;

        items.forEach((item, idx) => {
          const roundNum = baseRound + idx + 1;
          const id = `cal-${cleanSeasonSlug}-d${div}-r${roundNum}-${batchTag}${idx}`.slice(0, 64);
          const race: Race = {
            id,
            seasonId,
            round: roundNum,
            name: item.name.slice(0, 80),
            track: item.track.slice(0, 80),
            countryCode: item.countryCode.toUpperCase().slice(0, 2) || 'DE',
            date: item.date,
            time: item.time || '20:00',
            laps: item.laps,
            distanceKm: item.distanceKm,
            status: 'upcoming',
            division: div,
            weather: item.weather || 'Trocken Rennen',
            ...(item.registrationDeadline ? { registrationDeadline: item.registrationDeadline.slice(0, 32) } : {}),
            results: [],
            updatedAt: nowIso,
          };
          createdRaces.push(race);
        });
      }

      setRaces((prev) => [
        ...prev.filter((r) => !removeIdSet.has(r.id)),
        ...createdRaces,
      ]);

      for (const oldRace of upcomingToRemove) {
        await removeAdminDoc('races', oldRace.id);
      }
      for (const race of createdRaces) {
        await persistDirectorOrAdminDoc('races', race.id, race);
      }

      pushToast(
        divisions.length > 1
          ? `${items.length} Rennen (${createdRaces.length} Termine für ${divisions.length} Divisionen) im Rennkalender gespeichert`
          : `${items.length} Rennen im Rennkalender gespeichert`,
        'gold'
      );
    },
    [races, removeAdminDoc, persistDirectorOrAdminDoc, pushToast]
  );

  const deleteRace = useCallback(
    async (raceId: string) => {
      setRaces((prev) => prev.filter((r) => r.id !== raceId));
      await removeAdminDoc('races', raceId);
      pushToast('Rennen gelöscht', 'cyan');
    },
    [removeAdminDoc, pushToast]
  );

  const setRaceRegistration = useCallback(
    async ({
      race,
      teamId,
      driverId,
      isLoan,
      status,
      paymentAmount = 0,
    }: {
      race: Race;
      teamId: string;
      driverId: string;
      isLoan: boolean;
      status: 'Angemeldet' | 'Abgemeldet';
      paymentAmount?: number;
    }) => {
      if (!canManageTeam(teamId)) {
        pushToast('Nur der zuständige Teamchef oder Admin darf dieses Team verwalten.', 'red');
        return;
      }

      const eligible = getEligibleDriversForTeam(teamId, race.seasonId);
      if (role !== 'admin' && !eligible.some((e) => e.driver.id === driverId)) {
        pushToast('Nur eigene Fahrer oder Leihfahrer dieses Teams können angemeldet werden.', 'red');
        return;
      }

      const cleanPayment = isLoan ? Math.max(0, Math.round(Number(paymentAmount) || 0)) : 0;
      if (status === 'Angemeldet' && isLoan && cleanPayment <= 0) {
        pushToast('Für Leihfahrer bitte eine gültige Zahlung größer als 0 € eingeben.', 'red');
        return;
      }

      const team = teams.find((t) => t.id === teamId);
      const drv = drivers.find((d) => d.id === driverId);
      if (status === 'Angemeldet' && isLoan && team && team.baseBudget < cleanPayment) {
        pushToast(`Nicht genug Team-Budget (${team.name}).`, 'red');
        return;
      }

      const id = `${race.id}__${driverId}`;
      const now = new Date().toISOString();
      const isLate = isPastRegistrationDeadline(race.registrationDeadline, now);
      const record: RaceRegistration = {
        id,
        raceId: race.id,
        seasonId: race.seasonId,
        division: race.division,
        teamId,
        driverId,
        isLoan,
        status,
        isLate,
        paymentAmount: status === 'Angemeldet' && isLoan ? cleanPayment : 0,
        registeredByRole: role === 'admin' ? 'admin' : 'team_principal',
        registeredByName: role === 'admin' ? 'Admin' : team?.principal || 'Teamchef',
        updatedAt: now,
      };

      setRaceRegistrations((prev) => {
        const exists = prev.some((r) => r.id === id);
        return exists ? prev.map((r) => (r.id === id ? record : r)) : [...prev, record];
      });

      if (status === 'Angemeldet' && isLoan && cleanPayment > 0) {
        const tx: FinanceTransaction = {
          id: `tx-reg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          driverId,
          seasonId: race.seasonId,
          category: 'Leihvertrag',
          amount: cleanPayment,
          description: `Leih-Zahlung R${race.round} ${race.name} (Team: ${team?.shortName ?? teamId})`,
          date: now.slice(0, 10),
          createdAt: now,
        };

        setFinances((prev) => [tx, ...prev]);
        setDrivers((prev) =>
          prev.map((d) => (d.id === driverId ? { ...d, balance: d.balance + cleanPayment, updatedAt: now } : d))
        );
        setTeams((prev) =>
          prev.map((t) =>
            t.id === teamId
              ? {
                  ...t,
                  baseBudget: Math.max(0, t.baseBudget - cleanPayment),
                  balance: (t.balance ?? t.baseBudget) - cleanPayment,
                  updatedAt: now,
                }
              : t
          )
        );

        await persistAdminDoc('finances', tx.id, tx);
        if (drv) {
          await persistAdminDoc('drivers', drv.id, {
            ...drv,
            balance: drv.balance + cleanPayment,
            updatedAt: now,
          });
        }
        if (team) {
          await persistAdminDoc('teams', team.id, {
            ...team,
            baseBudget: Math.max(0, team.baseBudget - cleanPayment),
            balance: (team.balance ?? team.baseBudget) - cleanPayment,
            updatedAt: now,
          });
        }
      }

      const isPrincipalCloud = Boolean(user && user.emailVerified && team?.principalUid === user.uid);
      if ((isCloudAdmin || isPrincipalCloud) && cloudConnected) {
        try {
          await setDoc(doc(db, 'raceRegistrations', id), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `raceRegistrations/${id}`);
        }
      }

      const lateSuffix = isLate ? ' ⏰ (Nach An-/Abmeldeschluss)' : '';
      pushToast(
        status === 'Angemeldet'
          ? isLoan
            ? `${drv?.name ?? 'Leihfahrer'} angemeldet${lateSuffix} · +${cleanPayment.toLocaleString('de-DE')} € an Fahrer, vom Team abgezogen`
            : `${drv?.name ?? 'Fahrer'} für ${race.name} angemeldet (${team?.shortName ?? 'Team'})${lateSuffix}`
          : `${drv?.name ?? 'Fahrer'} von ${race.name} abgemeldet${lateSuffix}`,
        isLate ? 'gold' : status === 'Angemeldet' ? 'cyan' : 'gold'
      );
    },
    [
      canManageTeam,
      getEligibleDriversForTeam,
      role,
      teams,
      drivers,
      user,
      isCloudAdmin,
      cloudConnected,
      persistAdminDoc,
      pushToast,
    ]
  );

  const loanAndRegisterDriver = useCallback(
    async ({
      race,
      toTeamId,
      driverId,
      racesCount,
      paymentAmount,
    }: {
      race: Race;
      toTeamId: string;
      driverId: string;
      racesCount: number;
      paymentAmount: number;
    }) => {
      if (!canManageTeam(toTeamId)) {
        pushToast('Nur der zuständige Teamchef oder Admin darf dieses Team verwalten.', 'red');
        return;
      }

      const cleanPayment = Math.max(0, Math.round(Number(paymentAmount) || 0));
      if (cleanPayment <= 0) {
        pushToast('Bitte eine gültige Zahlung (Leihgebühr) größer als 0 € eingeben.', 'red');
        return;
      }

      const toTeam = teams.find((t) => t.id === toTeamId);
      const drv = drivers.find((d) => d.id === driverId);
      if (!toTeam || !drv) {
        pushToast('Fahrer oder Team wurde nicht gefunden.', 'red');
        return;
      }
      if (toTeam.baseBudget < cleanPayment) {
        pushToast(`Nicht genug Team-Budget (${toTeam.name}).`, 'red');
        return;
      }

      const now = new Date().toISOString();
      const cleanRacesCount = Math.max(1, Math.min(20, Math.round(Number(racesCount) || 1)));
      const fromTeam =
        drv.teamId && drv.teamId !== toTeamId
          ? teams.find((t) => t.id === drv.teamId)
          : undefined;
      const isTeamToTeam = Boolean(fromTeam);

      const newLoan: DriverLoan = {
        id: `loan-${Date.now().toString(36)}`,
        seasonId: race.seasonId,
        driverId,
        fromTeamId: fromTeam ? fromTeam.id : 'free-agent',
        toTeamId,
        racesCount: cleanRacesCount,
        startRound: race.round,
        fee: cleanPayment,
        driverGetsPaid: !isTeamToTeam,
        status: 'Aktiv',
        updatedAt: now,
      };

      const regId = `${race.id}__${driverId}`;
      const isLate = isPastRegistrationDeadline(race.registrationDeadline, now);
      const record: RaceRegistration = {
        id: regId,
        raceId: race.id,
        seasonId: race.seasonId,
        division: race.division,
        teamId: toTeamId,
        driverId,
        isLoan: true,
        status: 'Angemeldet',
        isLate,
        paymentAmount: cleanPayment,
        registeredByRole: role === 'admin' ? 'admin' : 'team_principal',
        registeredByName: role === 'admin' ? 'Admin' : toTeam.principal || 'Teamchef',
        updatedAt: now,
      };

      setLoans((prev) => [newLoan, ...prev]);
      setRaceRegistrations((prev) => {
        const exists = prev.some((r) => r.id === regId);
        return exists ? prev.map((r) => (r.id === regId ? record : r)) : [...prev, record];
      });

      if (isTeamToTeam && fromTeam) {
        // Team-to-Team loan: Team B pays -> Team A receives, Driver receives 0 EUR
        const outTx: FinanceTransaction = {
          id: `tx-loan-out-${Date.now().toString(36)}`,
          driverId: `team-${toTeam.id}`,
          teamId: toTeam.id,
          counterpartyTeamId: fromTeam.id,
          entityType: 'team',
          seasonId: race.seasonId,
          category: 'Leihvertrag',
          amount: -cleanPayment,
          description: `Leihgebühr an ${fromTeam.shortName} für ${drv.name} (R${race.round} ${race.name})`,
          date: now.slice(0, 10),
          createdAt: now,
        };
        const inTx: FinanceTransaction = {
          id: `tx-loan-in-${Date.now().toString(36)}`,
          driverId: `team-${fromTeam.id}`,
          teamId: fromTeam.id,
          counterpartyTeamId: toTeam.id,
          entityType: 'team',
          seasonId: race.seasonId,
          category: 'Leihvertrag',
          amount: cleanPayment,
          description: `Leiheinnahme von ${toTeam.shortName} für ${drv.name} (R${race.round} ${race.name})`,
          date: now.slice(0, 10),
          createdAt: now,
        };
        setFinances((prev) => [inTx, outTx, ...prev]);
        setTeams((prev) =>
          prev.map((t) => {
            if (t.id === toTeamId) {
              return {
                ...t,
                baseBudget: Math.max(0, t.baseBudget - cleanPayment),
                balance: (t.balance ?? t.baseBudget) - cleanPayment,
                updatedAt: now,
              };
            }
            if (t.id === fromTeam.id) {
              return {
                ...t,
                baseBudget: t.baseBudget + cleanPayment,
                balance: (t.balance ?? t.baseBudget) + cleanPayment,
                updatedAt: now,
              };
            }
            return t;
          })
        );
        await persistAdminDoc('loans', newLoan.id, newLoan);
        await persistAdminDoc('finances', outTx.id, outTx);
        await persistAdminDoc('finances', inTx.id, inTx);
        await persistAdminDoc('teams', toTeam.id, {
          ...toTeam,
          baseBudget: Math.max(0, toTeam.baseBudget - cleanPayment),
          balance: (toTeam.balance ?? toTeam.baseBudget) - cleanPayment,
          updatedAt: now,
        });
        await persistAdminDoc('teams', fromTeam.id, {
          ...fromTeam,
          baseBudget: fromTeam.baseBudget + cleanPayment,
          balance: (fromTeam.balance ?? fromTeam.baseBudget) + cleanPayment,
          updatedAt: now,
        });
      } else {
        // Free-Agent loan: Team pays, Driver receives fee
        const tx: FinanceTransaction = {
          id: `tx-loan-${Date.now().toString(36)}`,
          driverId,
          entityType: 'driver',
          teamId: toTeam.id,
          seasonId: race.seasonId,
          category: 'Leihvertrag',
          amount: cleanPayment,
          description: `Leihvertrag & Anmeldung R${race.round} ${race.name} (Team: ${toTeam.shortName})`,
          date: now.slice(0, 10),
          createdAt: now,
        };
        setFinances((prev) => [tx, ...prev]);
        setDrivers((prev) =>
          prev.map((d) =>
            d.id === driverId ? { ...d, balance: d.balance + cleanPayment, updatedAt: now } : d
          )
        );
        setTeams((prev) =>
          prev.map((t) =>
            t.id === toTeamId
              ? {
                  ...t,
                  baseBudget: Math.max(0, t.baseBudget - cleanPayment),
                  balance: (t.balance ?? t.baseBudget) - cleanPayment,
                  updatedAt: now,
                }
              : t
          )
        );
        await persistAdminDoc('loans', newLoan.id, newLoan);
        await persistAdminDoc('finances', tx.id, tx);
        await persistAdminDoc('drivers', drv.id, {
          ...drv,
          balance: drv.balance + cleanPayment,
          updatedAt: now,
        });
        await persistAdminDoc('teams', toTeam.id, {
          ...toTeam,
          baseBudget: Math.max(0, toTeam.baseBudget - cleanPayment),
          balance: (toTeam.balance ?? toTeam.baseBudget) - cleanPayment,
          updatedAt: now,
        });
      }

      const isPrincipalCloud = Boolean(user && user.emailVerified && toTeam.principalUid === user.uid);
      if ((isCloudAdmin || isPrincipalCloud) && cloudConnected) {
        try {
          await setDoc(doc(db, 'raceRegistrations', regId), record);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `raceRegistrations/${regId}`);
        }
      }

      pushToast(
        isTeamToTeam && fromTeam
          ? `${drv.name} geliehen (${fromTeam.shortName} → ${toTeam.shortName}) · ${cleanPayment.toLocaleString('de-DE')} € Team-Transfer (Fahrer: 0 €)`
          : `${drv.name} geliehen & für R${race.round} angemeldet · +${cleanPayment.toLocaleString('de-DE')} € (vom Team abgezogen)`,
        'gold'
      );
    },
    [canManageTeam, teams, drivers, role, user, isCloudAdmin, cloudConnected, persistAdminDoc, pushToast]
  );

  const addTransaction = useCallback(
    async (tx: Omit<FinanceTransaction, 'id' | 'createdAt'>) => {
      const now = new Date().toISOString();
      const created: FinanceTransaction = {
        ...tx,
        description: (tx.description || '').trim().slice(0, 160) || tx.category,
        id: `tx-${Date.now().toString(36)}`,
        createdAt: now,
      };
      setFinances((prev) => [created, ...prev]);
      if (tx.entityType === 'team' && tx.teamId) {
        setTeams((prev) =>
          prev.map((t) =>
            t.id === tx.teamId
              ? {
                  ...t,
                  baseBudget: Math.max(0, t.baseBudget + tx.amount),
                  balance: Math.round(((t.balance ?? t.baseBudget) + tx.amount) * 100) / 100,
                  updatedAt: now,
                }
              : t
          )
        );
        await persistAdminDoc('finances', created.id, created);
        const tm = teams.find((t) => t.id === tx.teamId);
        if (tm) {
          await persistAdminDoc('teams', tm.id, {
            ...tm,
            baseBudget: Math.max(0, tm.baseBudget + tx.amount),
            balance: Math.round(((tm.balance ?? tm.baseBudget) + tx.amount) * 100) / 100,
            updatedAt: now,
          });
        }
      } else {
        setDrivers((prev) =>
          prev.map((d) => (d.id === tx.driverId ? { ...d, balance: d.balance + tx.amount } : d))
        );
        await persistAdminDoc('finances', created.id, created);
        const drv = drivers.find((d) => d.id === tx.driverId);
        if (drv) {
          await persistAdminDoc('drivers', drv.id, { ...drv, balance: drv.balance + tx.amount });
        }
      }
      pushToast(`Buchung (${tx.category}) erfasst`, 'cyan');
    },
    [drivers, teams, persistAdminDoc, pushToast]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      if (!isAdminMode) {
        pushToast('Nur Admins können Buchungen stornieren', 'red');
        return;
      }
      const tx = finances.find((f) => f.id === txId);
      if (!tx) return;
      const now = new Date().toISOString();

      setFinances((prev) => prev.filter((f) => f.id !== txId));
      await removeAdminDoc('finances', txId);

      if (tx.entityType === 'team' && tx.teamId) {
        const tm = teams.find((t) => t.id === tx.teamId || `team-${t.id}` === tx.driverId);
        if (tm) {
          const nextTeam: Team = {
            ...tm,
            baseBudget: Math.max(0, tm.baseBudget - tx.amount),
            balance: Math.round(((tm.balance ?? tm.baseBudget) - tx.amount) * 100) / 100,
            updatedAt: now,
          };
          setTeams((prev) => prev.map((t) => (t.id === tm.id ? nextTeam : t)));
          await persistAdminDoc('teams', tm.id, nextTeam);
        }
      } else if (tx.driverId) {
        const drv = drivers.find((d) => d.id === tx.driverId);
        if (drv) {
          const nextDriver: Driver = {
            ...drv,
            balance: drv.balance - tx.amount,
            updatedAt: now,
          };
          setDrivers((prev) => prev.map((d) => (d.id === drv.id ? nextDriver : d)));
          await persistAdminDoc('drivers', drv.id, nextDriver);
        }
      }

      pushToast(`Buchung (${tx.category}) storniert · Kontostand korrigiert`, 'gold');
    },
    [isAdminMode, finances, drivers, teams, removeAdminDoc, persistAdminDoc, pushToast]
  );

  const upsertLoan = useCallback(
    async (loan: DriverLoan) => {
      const isNew = !loans.some((l) => l.id === loan.id);
      const fromTeam =
        loan.fromTeamId && loan.fromTeamId !== 'free-agent'
          ? teams.find((t) => t.id === loan.fromTeamId)
          : undefined;
      const toTeam = teams.find((t) => t.id === loan.toTeamId);
      const drv = drivers.find((d) => d.id === loan.driverId);
      const isTeamToTeam = Boolean(fromTeam && toTeam && fromTeam.id !== toTeam.id);
      const now = new Date().toISOString();
      const updated: DriverLoan = {
        ...loan,
        driverGetsPaid: !isTeamToTeam,
        updatedAt: now,
      };
      setLoans((prev) => {
        const exists = prev.some((l) => l.id === updated.id);
        return exists ? prev.map((l) => (l.id === updated.id ? updated : l)) : [updated, ...prev];
      });
      await persistAdminDoc('loans', updated.id, updated);

      // Book Team-to-Team finances on new loans (driver receives 0 EUR because of valid contract)
      if (isNew && updated.fee > 0 && isTeamToTeam && fromTeam && toTeam) {
        const fee = Math.round(updated.fee);
        const outTx: FinanceTransaction = {
          id: `tx-loan-out-${Date.now().toString(36)}`,
          driverId: `team-${toTeam.id}`,
          teamId: toTeam.id,
          counterpartyTeamId: fromTeam.id,
          entityType: 'team',
          seasonId: updated.seasonId,
          category: 'Leihvertrag',
          amount: -fee,
          description: `Leihgebühr an ${fromTeam.shortName} für ${drv?.name ?? updated.driverId} (${updated.racesCount} Rd.)`,
          date: now.slice(0, 10),
          createdAt: now,
        };
        const inTx: FinanceTransaction = {
          id: `tx-loan-in-${Date.now().toString(36)}`,
          driverId: `team-${fromTeam.id}`,
          teamId: fromTeam.id,
          counterpartyTeamId: toTeam.id,
          entityType: 'team',
          seasonId: updated.seasonId,
          category: 'Leihvertrag',
          amount: fee,
          description: `Leiheinnahme von ${toTeam.shortName} für ${drv?.name ?? updated.driverId} (${updated.racesCount} Rd.)`,
          date: now.slice(0, 10),
          createdAt: now,
        };
        setFinances((prev) => [inTx, outTx, ...prev]);
        setTeams((prev) =>
          prev.map((t) => {
            if (t.id === toTeam.id) {
              return {
                ...t,
                baseBudget: Math.max(0, t.baseBudget - fee),
                balance: (t.balance ?? t.baseBudget) - fee,
                updatedAt: now,
              };
            }
            if (t.id === fromTeam.id) {
              return {
                ...t,
                baseBudget: t.baseBudget + fee,
                balance: (t.balance ?? t.baseBudget) + fee,
                updatedAt: now,
              };
            }
            return t;
          })
        );
        await persistAdminDoc('finances', outTx.id, outTx);
        await persistAdminDoc('finances', inTx.id, inTx);
        await persistAdminDoc('teams', toTeam.id, {
          ...toTeam,
          baseBudget: Math.max(0, toTeam.baseBudget - fee),
          balance: (toTeam.balance ?? toTeam.baseBudget) - fee,
          updatedAt: now,
        });
        await persistAdminDoc('teams', fromTeam.id, {
          ...fromTeam,
          baseBudget: fromTeam.baseBudget + fee,
          balance: (fromTeam.balance ?? fromTeam.baseBudget) + fee,
          updatedAt: now,
        });
        pushToast(
          `Team-zu-Team-Leihe gespeichert: ${toTeam.shortName} → ${fromTeam.shortName} (${fee.toLocaleString('de-DE')} €, Fahrer: 0 €)`,
          'gold'
        );
        return;
      }

      pushToast('Leihvertrag gespeichert', 'cyan');
    },
    [loans, teams, drivers, persistAdminDoc, pushToast]
  );

  const applySeasonCarryover = useCallback(
    async (keepDriverIds: string[], seasonId: string) => {
      const keepSet = new Set(keepDriverIds);
      const now = new Date().toISOString();
      const updatedList: Driver[] = drivers.map((d) => {
        const shouldKeep = keepSet.has(d.id);
        return {
          ...d,
          archived: !shouldKeep,
          archivedAt: shouldKeep ? undefined : now,
          archivedFromSeasonId: shouldKeep ? undefined : seasonId,
          updatedAt: now,
        };
      });
      setDrivers(updatedList);
      await Promise.all(updatedList.map((d) => persistAdminDoc('drivers', d.id, d)));
      const kept = updatedList.filter((d) => !d.archived).length;
      const archived = updatedList.filter((d) => d.archived).length;
      pushToast(`Saison-Übernahme gespeichert: ${kept} aktiv, ${archived} archiviert`, 'cyan');
    },
    [drivers, persistAdminDoc, pushToast]
  );

  const reactivateDriver = useCallback(
    async (driverId: string) => {
      const target = drivers.find((d) => d.id === driverId);
      if (!target) return;
      const nextStatus = target.status === 'Nicht verfügbar' ? 'Free Agent' : target.status;
      const nextSeasonRole: DriverSeasonRole =
        target.seasonRole === 'Stammfahrer' || target.seasonRole === 'Ersatzfahrer'
          ? target.seasonRole
          : 'Ersatzfahrer';
      const updated: Driver = {
        ...target,
        archived: false,
        archivedAt: undefined,
        archivedFromSeasonId: undefined,
        status: nextStatus,
        seasonRole: nextSeasonRole,
        updatedAt: new Date().toISOString(),
      };
      setDrivers((prev) => prev.map((d) => (d.id === driverId ? updated : d)));
      await persistAdminDoc('drivers', updated.id, updated);

      const alreadyPaid =
        finances.some(
          (tx) =>
            tx.category === 'Lizenzkosten' &&
            tx.seasonId === activeSeason.id &&
            tx.driverId === driverId &&
            tx.amount < 0
        ) ||
        licenses.some(
          (l) => l.seasonId === activeSeason.id && l.driverId === driverId && l.feePaid === true
        );

      if (activeSeason.licenseSettled && !alreadyPaid) {
        pushToast(
          `${target.name} reaktiviert – Hinweis: Lizenz für ${activeSeason.name} ist noch offen und muss vor dem ersten Rennen gebucht werden!`,
          'gold'
        );
      } else {
        pushToast(`${target.name} wurde wieder reaktiviert`, 'cyan');
      }
    },
    [drivers, finances, licenses, activeSeason, persistAdminDoc, pushToast]
  );

  const adjustDiv2MarketValuesTo60Pct = useCallback(async () => {
    const adjusted = computeDiv2AdjustedMarketValues(drivers);
    const changed = adjusted.filter((d, idx) => d.marketValue !== drivers[idx]?.marketValue);
    if (changed.length === 0) {
      pushToast('Division-2-Marktwerte liegen bereits bei 60% vom Div-1-Schnitt', 'cyan');
      return;
    }
    const now = new Date().toISOString();
    const withTs = adjusted.map((d, idx) =>
      d.marketValue !== drivers[idx]?.marketValue ? { ...d, updatedAt: now } : d
    );
    setDrivers(withTs);
    await Promise.all(
      withTs
        .filter((d, idx) => d.marketValue !== drivers[idx]?.marketValue)
        .map((d) => persistAdminDoc('drivers', d.id, d))
    );
    pushToast(`${changed.length} Div-2-Marktwerte auf 60% vom Div-1-Schnitt angepasst`, 'gold');
  }, [drivers, persistAdminDoc, pushToast]);

  const rescaleMarketValuesToSpan = useCallback(async () => {
    const rescaled = rescaleMarketValues(drivers, MARKET_VALUE_MIN, MARKET_VALUE_MAX);
    const now = new Date().toISOString();
    const changed = rescaled.filter((d, idx) => d.marketValue !== drivers[idx]?.marketValue);
    if (changed.length === 0) {
      pushToast('Marktwerte entsprechen bereits der OVR-Skala (Min 25 Mio. € · OVR 100 = 120 Mio. €)', 'cyan');
      return;
    }
    const withTs = rescaled.map((d, idx) =>
      d.marketValue !== drivers[idx]?.marketValue ? { ...d, updatedAt: now } : d
    );
    setDrivers(withTs);
    await Promise.all(
      withTs
        .filter((d, idx) => d.marketValue !== drivers[idx]?.marketValue)
        .map((d) => persistAdminDoc('drivers', d.id, d))
    );
    pushToast(`${changed.length} Marktwerte neu berechnet (Min 25 Mio. € · OVR 100 = 120 Mio. €)`, 'gold');
  }, [drivers, persistAdminDoc, pushToast]);

  const upsertPenalty = useCallback(
    async (penalty: Penalty) => {
      setPenalties((prev) => {
        const exists = prev.some((p) => p.id === penalty.id);
        return exists ? prev.map((p) => (p.id === penalty.id ? penalty : p)) : [penalty, ...prev];
      });
      await persistDirectorOrAdminDoc('penalties', penalty.id, penalty);
      pushToast('Strafe gespeichert', 'red');
    },
    [persistDirectorOrAdminDoc, pushToast]
  );

  const deletePenalty = useCallback(
    async (penaltyId: string) => {
      setPenalties((prev) => prev.filter((p) => p.id !== penaltyId));
      await removeDirectorOrAdminDoc('penalties', penaltyId);
      pushToast('Strafe gelöscht', 'cyan');
    },
    [removeDirectorOrAdminDoc, pushToast]
  );

  const upsertLicense = useCallback(
    async (license: License) => {
      setLicenses((prev) => {
        const exists = prev.some((l) => l.id === license.id);
        return exists ? prev.map((l) => (l.id === license.id ? license : l)) : [...prev, license];
      });
      await persistAdminDoc('licenses', license.id, license);
      pushToast('Lizenzstatus aktualisiert', 'cyan');
    },
    [persistAdminDoc, pushToast]
  );

  const hasPaidLicenseForSeason = useCallback(
    (driverId: string, seasonId: string) => {
      const hasTx = finances.some(
        (tx) =>
          tx.category === 'Lizenzkosten' &&
          tx.seasonId === seasonId &&
          tx.driverId === driverId &&
          tx.amount < 0
      );
      if (hasTx) return true;
      return licenses.some(
        (l) => l.seasonId === seasonId && l.driverId === driverId && l.feePaid === true
      );
    },
    [finances, licenses]
  );

  const S03_LICENSE_RESET_TAG = 's03-license-reset-balances-2026-12-21';

  const revertSeasonLicenseBookings = useCallback(
    async (
      seasonId: string | 'ALL' = 'ALL',
      options?: { markResetTagOnS03?: boolean; restoreOfficial02Balances?: boolean }
    ) => {
      const targetTxs = finances.filter(
        (tx) =>
          tx.category === 'Lizenzkosten' &&
          (seasonId === 'ALL' ? true : tx.seasonId === seasonId)
      );

      const completedSeasonIds = new Set(
        races.filter((r) => r.status === 'completed' && r.results.length > 0).map((r) => r.seasonId)
      );

      const affectedSeasonIds = new Set<string>();
      targetTxs.forEach((tx) => affectedSeasonIds.add(tx.seasonId));

      const targetSeasons =
        seasonId === 'ALL'
          ? seasons
          : seasons.filter((s) => s.id === seasonId);

      targetSeasons.forEach((s) => {
        if (s.licenseSettled) affectedSeasonIds.add(s.id);
        const isUnstarted = !completedSeasonIds.has(s.id);
        if (isUnstarted) {
          const hasPaidLic = licenses.some((l) => l.seasonId === s.id && l.feePaid === true);
          const hasLicensedDrivers =
            (s.id === activeSeason.id || s.id === 's03-26') &&
            drivers.some((d) => d.licensed !== false);
          if (hasPaidLic || hasLicensedDrivers || (options?.markResetTagOnS03 && s.id === 's03-26')) {
            affectedSeasonIds.add(s.id);
          }
        }
      });

      if (targetTxs.length === 0 && affectedSeasonIds.size === 0 && !options?.restoreOfficial02Balances) {
        if (!options?.markResetTagOnS03) {
          pushToast('Keine Lizenz-Buchungen zum Rückgängigmachen gefunden', 'cyan');
        }
        return { revertedCount: 0, refundedTotal: 0 };
      }

      const nowIso = new Date().toISOString();
      const refundByDriver = new Map<string, number>();
      let refundedTotal = 0;
      targetTxs.forEach((tx) => {
        const refund = Math.abs(tx.amount);
        refundedTotal += refund;
        refundByDriver.set(tx.driverId, (refundByDriver.get(tx.driverId) ?? 0) + refund);
      });

      const txIdsToDelete = new Set(targetTxs.map((t) => t.id));

      const revertingUnstartedActive =
        (!completedSeasonIds.has(activeSeason.id) &&
          (affectedSeasonIds.has(activeSeason.id) || seasonId === 'ALL')) ||
        (!completedSeasonIds.has('s03-26') && affectedSeasonIds.has('s03-26'));

      // Exact official post-02/26 balances from the league finance sheet (INITIAL_DRIVERS + new S03 rookies at 10M)
      const officialBalancesById = new Map<string, { balance: number; balanceBeforeSeason?: number }>();
      if (options?.restoreOfficial02Balances) {
        INITIAL_DRIVERS.forEach((seedDrv) => {
          officialBalancesById.set(seedDrv.id, {
            balance: seedDrv.balance,
            balanceBeforeSeason: seedDrv.balanceBeforeSeason,
          });
        });
        ['d-ecki15x', 'd-wrl-leon', 'd-sr-martim'].forEach((rookieId) => {
          officialBalancesById.set(rookieId, {
            balance: 10_000_000,
            balanceBeforeSeason: 10_000_000,
          });
        });
      }

      const updatedDrivers: Driver[] = [];
      const nextDrivers = drivers.map((drv) => {
        const refund = refundByDriver.get(drv.id) ?? 0;
        const officialBal = officialBalancesById.get(drv.id);
        const nextBalance = officialBal ? officialBal.balance : drv.balance + refund;
        const nextBalanceBeforeSeason = officialBal?.balanceBeforeSeason ?? drv.balanceBeforeSeason;
        const balanceChanged =
          nextBalance !== drv.balance || nextBalanceBeforeSeason !== drv.balanceBeforeSeason;

        if (!balanceChanged && !revertingUnstartedActive) return drv;
        const nextLicensed = revertingUnstartedActive
          ? false
          : drv.id === 'd-taikudo'
          ? false
          : true;
        const nextDrv: Driver = {
          ...drv,
          balance: nextBalance,
          ...(nextBalanceBeforeSeason !== undefined
            ? { balanceBeforeSeason: nextBalanceBeforeSeason }
            : {}),
          licensed: nextLicensed,
          updatedAt: nowIso,
        };
        if (balanceChanged || drv.licensed !== nextLicensed) {
          updatedDrivers.push(nextDrv);
        }
        return nextDrv;
      });

      const updatedLicenses: License[] = [];
      const nextLicenses = licenses.map((lic) => {
        if (!affectedSeasonIds.has(lic.seasonId)) return lic;
        // Never revoke historical WM points on a season with completed races (e.g. Saison 02/26)
        if (completedSeasonIds.has(lic.seasonId)) {
          const isTaikudo = lic.seasonId === 's02-26' && lic.driverId === 'd-taikudo';
          const nextLic: License = {
            ...lic,
            feePaid: !isTaikudo,
            onlyTeamPoints: isTaikudo,
            status: isTaikudo ? 'Entzogen' : 'Aktiv',
          };
          updatedLicenses.push(nextLic);
          return nextLic;
        }
        const nextLic: License = {
          ...lic,
          feePaid: false,
          onlyTeamPoints: true,
          status: 'Verwarnung',
        };
        updatedLicenses.push(nextLic);
        return nextLic;
      });

      const updatedSeasons: Season[] = [];
      const nextSeasons = seasons.map((s) => {
        const shouldMarkTag = Boolean(options?.markResetTagOnS03 && s.id === 's03-26');
        if (!affectedSeasonIds.has(s.id) && !shouldMarkTag) return s;
        const {
          licenseSettledAt: _removedAt,
          licenseSettledCount: _removedCount,
          ...restSeason
        } = s;
        const unlocked: Season = {
          ...restSeason,
          licenseSettled: false,
          ...(shouldMarkTag ? { licenseResetTag: S03_LICENSE_RESET_TAG } : {}),
          updatedAt: nowIso,
        };
        updatedSeasons.push(unlocked);
        return unlocked;
      });

      setDrivers(nextDrivers);
      setFinances((prev) => prev.filter((tx) => !txIdsToDelete.has(tx.id)));
      setLicenses(nextLicenses);
      setSeasons(nextSeasons);

      const ops: Array<
        | { type: 'set'; col: string; id: string; data: unknown }
        | { type: 'delete'; col: string; id: string }
      > = [
        ...targetTxs.map((t) => ({ type: 'delete' as const, col: 'finances', id: t.id })),
        ...updatedDrivers.map((d) => ({ type: 'set' as const, col: 'drivers', id: d.id, data: d })),
        ...updatedLicenses.map((l) => ({ type: 'set' as const, col: 'licenses', id: l.id, data: l })),
        ...updatedSeasons.map((s) => ({ type: 'set' as const, col: 'seasons', id: s.id, data: s })),
      ];
      await commitFirestoreOps(ops, 'revertSeasonLicenseBookings');

      pushToast(
        options?.restoreOfficial02Balances
          ? 'Lizenzen zurückgesetzt & offizielle Kontostände nach 02/26 wiederhergestellt'
          : targetTxs.length > 0
            ? `Lizenzen zurückgesetzt: ${targetTxs.length} Buchungen entfernt · ${refundedTotal.toLocaleString('de-DE')} € zurückerstattet · Neu-Buchung entsperrt`
            : 'Lizenzen für die neue Saison wurden zurückgesetzt & zur Neu-Buchung entsperrt',
        'gold'
      );
      return { revertedCount: targetTxs.length, refundedTotal };
    },
    [finances, seasons, drivers, licenses, races, activeSeason.id, commitFirestoreOps, pushToast]
  );

  // One-time Cloud Admin license reset + official post-02/26 balance restore (guarded permanently by seasons/s03-26.licenseResetTag)
  useEffect(() => {
    if (!isCloudAdmin || !cloudConnected || !cloudSynced) return;
    if (didAutoResetS03LicensesRef.current) return;
    const s03 = seasons.find((s) => s.id === 's03-26');
    if (!s03 || s03.licenseResetTag === S03_LICENSE_RESET_TAG) return;
    didAutoResetS03LicensesRef.current = true;
    void revertSeasonLicenseBookings('ALL', {
      markResetTagOnS03: true,
      restoreOfficial02Balances: true,
    });
  }, [isCloudAdmin, cloudConnected, cloudSynced, seasons, revertSeasonLicenseBookings]);

  const settleSeasonEndLicenses = useCallback(
    async (
      seasonId: string,
      roleSelection?: Record<string, DriverSeasonRole>,
      feeSelection?: Record<string, number>
    ) => {
      const seasonObj = seasons.find((s) => s.id === seasonId) ?? activeSeason;

      // Hard double-booking protection
      const existingLicenseTxsForSeason = finances.filter(
        (tx) => tx.category === 'Lizenzkosten' && tx.seasonId === seasonObj.id
      );
      if (seasonObj.licenseSettled || existingLicenseTxsForSeason.length > 0) {
        pushToast(
          `Lizenz-Buchung für ${seasonObj.name} ist bereits abgeschlossen und gegen Doppelbuchung gesperrt!`,
          'red'
        );
        return false;
      }

      const nowIso = new Date().toISOString();
      const dateStr = nowIso.slice(0, 10);

      let licensedCount = 0;
      let insufficientCount = 0;
      let unavailableCount = 0;
      let stammCount = 0;
      let efCount = 0;

      const updatedDrivers: Driver[] = [];
      const updatedLicenses: License[] = [];
      const createdTxs: FinanceTransaction[] = [];

      drivers.forEach((drv) => {
        const pickedRole: DriverSeasonRole =
          roleSelection?.[drv.id] ??
          drv.seasonRole ??
          (drv.status === 'Nicht verfügbar' || drv.archived
            ? 'Nicht verfügbar'
            : drv.status === 'Teamfahrer'
            ? 'Stammfahrer'
            : 'Ersatzfahrer');

        const defaultFee =
          seasonObj.divisionCount === 1
            ? seasonObj.licenseCostByDivision?.['1'] ?? 5000000
            : seasonObj.licenseCostByDivision?.[String(drv.division)] ??
              (drv.division === 1 ? 5000000 : 2500000);
        const pickedFee = feeSelection?.[drv.id];
        const fee =
          typeof pickedFee === 'number' && pickedFee >= 0 ? pickedFee : defaultFee;
        const feeTariffLabel =
          fee >= 5000000
            ? 'Div 1 · 5 Mio. €'
            : fee === 2500000
            ? 'Div 2 · 2,5 Mio. €'
            : `${fee.toLocaleString('de-DE')} €`;
        const existingLic = licenses.find(
          (l) => l.driverId === drv.id && l.seasonId === seasonObj.id
        );
        const licenseDocId = existingLic?.id ?? `lic-${seasonObj.id}-${drv.id}`.slice(0, 64);

        // Every driver drops their team & contract so all cockpits are open for new season contracts
        const { contract: _clearedContract, ...drvBase } = drv;

        if (pickedRole === 'Nicht verfügbar') {
          unavailableCount += 1;
          const nextDrv: Driver = {
            ...drvBase,
            teamId: '',
            status: 'Nicht verfügbar',
            seasonRole: 'Nicht verfügbar',
            licensed: false,
            updatedAt: nowIso,
          };
          updatedDrivers.push(nextDrv);
          updatedLicenses.push({
            id: licenseDocId,
            seasonId: seasonObj.id,
            driverId: drv.id,
            tier: 'Gesperrt',
            penaltyPoints: existingLic?.penaltyPoints ?? 0,
            cost: 0,
            feePaid: false,
            onlyTeamPoints: true,
            status: 'Entzogen',
            validUntil: seasonObj.endDate || '2027-04-11',
          });
          return;
        }

        if (pickedRole === 'Stammfahrer') stammCount += 1;
        else efCount += 1;

        const canAfford = drv.balance >= fee;
        if (canAfford) {
          licensedCount += 1;
          const nextDrv: Driver = {
            ...drvBase,
            teamId: '',
            status: 'Free Agent',
            seasonRole: pickedRole,
            archived: false,
            balance: drv.balance - fee,
            licensed: true,
            updatedAt: nowIso,
          };
          updatedDrivers.push(nextDrv);
          createdTxs.push({
            id: `tx-lic-${seasonObj.id}-${drv.id}`.slice(0, 64),
            driverId: drv.id,
            seasonId: seasonObj.id,
            category: 'Lizenzkosten',
            amount: -fee,
            description: `Lizenzgebühr ${seasonObj.name} (${pickedRole} · ${feeTariffLabel})`,
            date: dateStr,
            createdAt: nowIso,
          });
          updatedLicenses.push({
            id: licenseDocId,
            seasonId: seasonObj.id,
            driverId: drv.id,
            tier: fee >= 5000000 ? 'Superlizenz A' : 'Lizenz B',
            penaltyPoints: existingLic?.penaltyPoints ?? 0,
            cost: fee,
            feePaid: true,
            onlyTeamPoints: false,
            status: 'Aktiv',
            validUntil: seasonObj.endDate || '2027-04-11',
          });
        } else {
          insufficientCount += 1;
          const nextDrv: Driver = {
            ...drvBase,
            teamId: '',
            status: 'Free Agent',
            seasonRole: pickedRole,
            archived: false,
            licensed: false,
            updatedAt: nowIso,
          };
          updatedDrivers.push(nextDrv);
          updatedLicenses.push({
            id: licenseDocId,
            seasonId: seasonObj.id,
            driverId: drv.id,
            tier: 'Gesperrt',
            penaltyPoints: existingLic?.penaltyPoints ?? 0,
            cost: fee,
            feePaid: false,
            onlyTeamPoints: true,
            status: 'Entzogen',
            validUntil: seasonObj.endDate || '2027-04-11',
          });
        }
      });

      const lockedSeason: Season = {
        ...seasonObj,
        licenseSettled: true,
        licenseSettledAt: nowIso,
        licenseSettledCount: licensedCount,
        updatedAt: nowIso,
      };

      setSeasons((prev) => prev.map((s) => (s.id === lockedSeason.id ? lockedSeason : s)));
      setDrivers(updatedDrivers);
      setLicenses((prev) => {
        const rest = prev.filter((l) => l.seasonId !== seasonObj.id);
        return [...rest, ...updatedLicenses];
      });
      if (createdTxs.length > 0) {
        setFinances((prev) => [...createdTxs, ...prev]);
      }

      const ops: Array<{ type: 'set'; col: string; id: string; data: unknown }> = [
        { type: 'set', col: 'seasons', id: lockedSeason.id, data: lockedSeason },
        ...updatedDrivers.map((d) => ({ type: 'set' as const, col: 'drivers', id: d.id, data: d })),
        ...updatedLicenses.map((l) => ({ type: 'set' as const, col: 'licenses', id: l.id, data: l })),
        ...createdTxs.map((t) => ({ type: 'set' as const, col: 'finances', id: t.id, data: t })),
      ];
      await commitFirestoreOps(ops, 'settleSeasonEndLicenses');

      pushToast(
        `Lizenz-Buchung ${seasonObj.name} abgeschlossen & gesperrt: ${licensedCount} Lizenzen gebucht (${stammCount} Stamm · ${efCount} EF), ${unavailableCount} nicht verfügbar (0 €)${
          insufficientCount > 0 ? `, ${insufficientCount} zu wenig Guthaben` : ''
        }. Alle Fahrer sind jetzt ohne Team.`,
        insufficientCount > 0 ? 'gold' : 'cyan'
      );
      return true;
    },
    [seasons, activeSeason, finances, drivers, licenses, commitFirestoreOps, pushToast]
  );

  const chargeSingleDriverLicense = useCallback(
    async (
      driverId: string,
      seasonId: string,
      roleOverride?: 'Stammfahrer' | 'Ersatzfahrer',
      feeOverride?: number
    ) => {
      const drv = drivers.find((d) => d.id === driverId);
      if (!drv) return false;
      const seasonObj = seasons.find((s) => s.id === seasonId) ?? activeSeason;

      if (hasPaidLicenseForSeason(driverId, seasonObj.id)) {
        pushToast(`${drv.name} hat bereits eine gebuchte Lizenz für ${seasonObj.name}`, 'cyan');
        return false;
      }

      const defaultFee =
        seasonObj.divisionCount === 1
          ? seasonObj.licenseCostByDivision?.['1'] ?? 5000000
          : seasonObj.licenseCostByDivision?.[String(drv.division)] ??
            (drv.division === 1 ? 5000000 : 2500000);
      const fee =
        typeof feeOverride === 'number' && feeOverride >= 0 ? feeOverride : defaultFee;
      const feeTariffLabel = fee >= 5000000 ? 'Div 1 · 5 Mio. €' : fee === 2500000 ? 'Div 2 · 2,5 Mio. €' : `${fee.toLocaleString('de-DE')} €`;

      if (drv.balance < fee) {
        pushToast(
          `${drv.name}: Kontostand (${drv.balance.toLocaleString('de-DE')} €) reicht nicht für die Lizenz (${fee.toLocaleString('de-DE')} €)`,
          'red'
        );
        return false;
      }

      const nowIso = new Date().toISOString();
      const dateStr = nowIso.slice(0, 10);
      const nextRole: 'Stammfahrer' | 'Ersatzfahrer' =
        roleOverride ??
        (drv.seasonRole === 'Stammfahrer' || drv.seasonRole === 'Ersatzfahrer'
          ? drv.seasonRole
          : drv.status === 'Teamfahrer'
          ? 'Stammfahrer'
          : 'Ersatzfahrer');

      const updatedDriver: Driver = {
        ...drv,
        balance: drv.balance - fee,
        licensed: true,
        archived: false,
        status: drv.status === 'Nicht verfügbar' ? 'Free Agent' : drv.status,
        seasonRole: nextRole,
        updatedAt: nowIso,
      };

      const tx: FinanceTransaction = {
        id: `tx-lic-${seasonObj.id}-${drv.id}`.slice(0, 64),
        driverId: drv.id,
        seasonId: seasonObj.id,
        category: 'Lizenzkosten',
        amount: -fee,
        description: `Lizenzgebühr Nachbuchung ${seasonObj.name} (${nextRole} · ${feeTariffLabel})`,
        date: dateStr,
        createdAt: nowIso,
      };

      const existingLic = licenses.find(
        (l) => l.driverId === drv.id && l.seasonId === seasonObj.id
      );
      const updatedLic: License = {
        id: existingLic?.id ?? `lic-${seasonObj.id}-${drv.id}`.slice(0, 64),
        seasonId: seasonObj.id,
        driverId: drv.id,
        tier: fee >= 5000000 ? 'Superlizenz A' : 'Lizenz B',
        penaltyPoints: existingLic?.penaltyPoints ?? 0,
        cost: fee,
        feePaid: true,
        onlyTeamPoints: false,
        status: 'Aktiv',
        validUntil: seasonObj.endDate || '2027-04-11',
      };

      setDrivers((prev) => prev.map((d) => (d.id === driverId ? updatedDriver : d)));
      setFinances((prev) => [tx, ...prev.filter((t) => t.id !== tx.id)]);
      setLicenses((prev) => {
        const exists = prev.some((l) => l.id === updatedLic.id);
        return exists
          ? prev.map((l) => (l.id === updatedLic.id ? updatedLic : l))
          : [...prev, updatedLic];
      });

      await commitFirestoreOps(
        [
          { type: 'set', col: 'drivers', id: updatedDriver.id, data: updatedDriver },
          { type: 'set', col: 'finances', id: tx.id, data: tx },
          { type: 'set', col: 'licenses', id: updatedLic.id, data: updatedLic },
        ],
        'chargeSingleDriverLicense'
      );

      pushToast(
        `${drv.name}: Lizenz für ${seasonObj.name} nachgebucht (-${fee.toLocaleString('de-DE')} € · ${nextRole})`,
        'cyan'
      );
      return true;
    },
    [drivers, seasons, activeSeason, licenses, hasPaidLicenseForSeason, commitFirestoreOps, pushToast]
  );

  const refundUnusedLicenses = useCallback(
    async (
      seasonId: string,
      driverIds?: string[]
    ): Promise<{ refundedCount: number; refundedTotal: number }> => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Lizenz-Erstattungen buchen.', 'red');
        return { refundedCount: 0, refundedTotal: 0 };
      }
      const seasonObj = seasons.find((s) => s.id === seasonId) ?? activeSeason;
      if (seasonObj.id === 's01-26' || seasonObj.id === 's02-26') {
        pushToast('Automatische Lizenz-Erstattung gilt erst ab Saison 03/26.', 'red');
        return { refundedCount: 0, refundedTotal: 0 };
      }

      const completedSeasonRaces = races.filter(
        (r) => r.seasonId === seasonObj.id && r.status === 'completed' && r.results.length > 0
      );
      const participatedDriverIds = new Set<string>();
      completedSeasonRaces.forEach((race) => {
        race.results.forEach((res) => participatedDriverIds.add(res.driverId));
      });

      const targetFilter = driverIds && driverIds.length > 0 ? new Set(driverIds) : null;
      const nowIso = new Date().toISOString();
      const dateStr = nowIso.slice(0, 10);

      const updatedDriversMap = new Map<string, Driver>();
      const createdTxs: FinanceTransaction[] = [];
      let refundedTotal = 0;

      drivers.forEach((drv) => {
        if (targetFilter && !targetFilter.has(drv.id)) return;
        if (participatedDriverIds.has(drv.id)) return;

        const refundTxId = `tx-lic-ref-${seasonObj.id}-${drv.id}`.slice(0, 64);
        if (finances.some((tx) => tx.id === refundTxId)) return;

        const paidFromTxs = finances
          .filter(
            (tx) =>
              tx.category === 'Lizenzkosten' &&
              tx.seasonId === seasonObj.id &&
              tx.driverId === drv.id &&
              tx.amount < 0
          )
          .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

        const seasonLic = licenses.find(
          (l) => l.driverId === drv.id && l.seasonId === seasonObj.id
        );
        const paidAmount =
          paidFromTxs > 0
            ? paidFromTxs
            : seasonLic?.feePaid && seasonLic.cost > 0
            ? seasonLic.cost
            : 0;

        if (paidAmount <= 0) return;

        refundedTotal += paidAmount;
        updatedDriversMap.set(drv.id, {
          ...drv,
          balance: drv.balance + paidAmount,
          updatedAt: nowIso,
        });
        createdTxs.push({
          id: refundTxId,
          driverId: drv.id,
          seasonId: seasonObj.id,
          category: 'Gutschrift',
          amount: paidAmount,
          description: `Lizenz-Erstattung ${seasonObj.name} (0 Rennteilnahmen)`,
          date: dateStr,
          createdAt: nowIso,
        });
      });

      if (createdTxs.length === 0) {
        pushToast(`Keine offenen Lizenz-Erstattungen für ${seasonObj.name} vorhanden.`, 'cyan');
        return { refundedCount: 0, refundedTotal: 0 };
      }

      setDrivers((prev) => prev.map((d) => updatedDriversMap.get(d.id) ?? d));
      setFinances((prev) => [...createdTxs, ...prev]);

      const ops: Array<{ type: 'set'; col: string; id: string; data: unknown }> = [
        ...Array.from(updatedDriversMap.values()).map((d) => ({
          type: 'set' as const,
          col: 'drivers',
          id: d.id,
          data: d,
        })),
        ...createdTxs.map((tx) => ({
          type: 'set' as const,
          col: 'finances',
          id: tx.id,
          data: tx,
        })),
      ];
      await commitFirestoreOps(ops, 'refundUnusedLicenses');

      pushToast(
        `Lizenz-Erstattung ${seasonObj.name}: ${createdTxs.length} Fahrer erhielten +${refundedTotal.toLocaleString('de-DE')} € als Gutschrift zurück.`,
        'gold'
      );
      return { refundedCount: createdTxs.length, refundedTotal };
    },
    [isAdminMode, seasons, activeSeason, races, drivers, finances, licenses, commitFirestoreOps, pushToast]
  );

  const toggleDriverLicense = useCallback(
    async (driverId: string, seasonId: string) => {
      const drv = drivers.find((d) => d.id === driverId);
      if (!drv) return;
      const seasonObj = seasons.find((s) => s.id === seasonId) ?? activeSeason;
      const fee =
        seasonObj.licenseCostByDivision?.[String(drv.division)] ??
        (drv.division === 1 ? 5000000 : 2500000);
      const nextLicensed = drv.licensed === false ? true : false;
      const nowIso = new Date().toISOString();

      const updatedDriver: Driver = {
        ...drv,
        licensed: nextLicensed,
        updatedAt: nowIso,
      };
      const existingLic = licenses.find((l) => l.driverId === driverId && l.seasonId === seasonObj.id);
      const updatedLic: License = {
        id: existingLic?.id ?? `lic-${driverId}`,
        seasonId: seasonObj.id,
        driverId,
        tier: nextLicensed ? (drv.division === 1 ? 'Superlizenz A' : 'Lizenz B') : 'Gesperrt',
        penaltyPoints: existingLic?.penaltyPoints ?? 0,
        cost: existingLic?.cost ?? fee,
        feePaid: nextLicensed,
        onlyTeamPoints: !nextLicensed,
        status: nextLicensed ? 'Aktiv' : 'Entzogen',
        validUntil: seasonObj.endDate || '2027-04-11',
      };

      setDrivers((prev) => prev.map((d) => (d.id === driverId ? updatedDriver : d)));
      setLicenses((prev) => {
        const exists = prev.some((l) => l.id === updatedLic.id);
        return exists ? prev.map((l) => (l.id === updatedLic.id ? updatedLic : l)) : [...prev, updatedLic];
      });

      await persistAdminDoc('drivers', updatedDriver.id, updatedDriver);
      await persistAdminDoc('licenses', updatedLic.id, updatedLic);
      pushToast(
        nextLicensed
          ? `${drv.name}: Lizenz erteilt (Punkte zählen für Fahrer- & Team-WM)`
          : `${drv.name}: Ohne Lizenz (fährt nur Punkte fürs Team ein)`,
        nextLicensed ? 'cyan' : 'gold'
      );
    },
    [drivers, seasons, activeSeason, licenses, persistAdminDoc, pushToast]
  );

  const updateLeagueIdentity = useCallback(
    async (leagueName: string, logoUrl: string) => {
      const now = new Date().toISOString();
      const nextSettings: LeagueSettings = {
        ...settings,
        leagueName: leagueName.trim() || 'RACEHUB',
        logoUrl: logoUrl || '',
        updatedAt: now,
      };
      setSettings(nextSettings);
      if (isCloudAdmin && cloudConnected) {
        try {
          await setDoc(doc(db, 'settings', 'league'), nextSettings);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'settings/league');
        }
      }
      pushToast('Liga-Identität & Logo gespeichert', 'cyan');
    },
    [settings, isCloudAdmin, cloudConnected, pushToast]
  );

  /**
   * CRITICAL NON-RETROACTIVE LOGIC:
   * Increments settingsVersion and writes an immutable SettingsHistoryEntry.
   * Existing completed races are NEVER recalculated or modified.
   */
  const updateRealisticSettings = useCallback(
    async (
      realisticPerformance: boolean,
      teamFactors: Record<string, number>,
      note: string
    ) => {
      const nextVersion = settings.settingsVersion + 1;
      const now = new Date().toISOString();
      const nextSettings: LeagueSettings = {
        leagueName: settings.leagueName,
        logoUrl: settings.logoUrl ?? '',
        realisticPerformance,
        settingsVersion: nextVersion,
        teamFactors: { ...teamFactors },
        updatedAt: now,
      };
      const histEntry: SettingsHistoryEntry = {
        id: `ver-${nextVersion}`,
        version: nextVersion,
        realisticPerformance,
        teamFactors: { ...teamFactors },
        note:
          note.trim() ||
          `Version ${nextVersion}: Realistische Leistung ${realisticPerformance ? 'JA' : 'NEIN'} (nur für zukünftige Rennen).`,
        changedAt: now,
      };

      setSettings(nextSettings);
      setSettingsHistory((prev) => [histEntry, ...prev]);
      setTeams((prev) =>
        prev.map((t) => ({
          ...t,
          performanceFactor: teamFactors[t.id] ?? t.performanceFactor,
        }))
      );

      if (isCloudAdmin && cloudConnected) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'settings', 'league'), nextSettings);
          batch.set(doc(db, 'settingsHistory', histEntry.id), histEntry);
          teams.forEach((t) => {
            const factor = teamFactors[t.id] ?? t.performanceFactor;
            batch.set(doc(db, 'teams', t.id), { ...t, performanceFactor: factor, updatedAt: now });
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'settings/league');
        }
      }

      pushToast(
        `Snapshot v${nextVersion} aktiv · Realistische Leistung: ${realisticPerformance ? 'JA' : 'NEIN'} (gilt nur ab jetzt)`,
        'gold'
      );
    },
    [settings, teams, isCloudAdmin, cloudConnected, pushToast]
  );

  const seedCloudDatabase = useCallback(async () => {
    if (!isCloudAdmin) {
      pushToast('Bitte zuerst als Admin mit Google anmelden.', 'red');
      return;
    }
    try {
      const ops: Array<{ type: 'set'; col: string; id: string; data: unknown }> = [
        ...seasons.map((s) => ({ type: 'set' as const, col: 'seasons', id: s.id, data: s })),
        ...teams.map((t) => ({ type: 'set' as const, col: 'teams', id: t.id, data: t })),
        ...drivers.map((d) => ({ type: 'set' as const, col: 'drivers', id: d.id, data: d })),
        ...races.map((r) => ({ type: 'set' as const, col: 'races', id: r.id, data: r })),
        ...raceRegistrations.map((reg) => ({
          type: 'set' as const,
          col: 'raceRegistrations',
          id: reg.id,
          data: reg,
        })),
        ...finances.map((f) => ({ type: 'set' as const, col: 'finances', id: f.id, data: f })),
        ...loans.map((l) => ({ type: 'set' as const, col: 'loans', id: l.id, data: l })),
        ...penalties.map((p) => ({ type: 'set' as const, col: 'penalties', id: p.id, data: p })),
        ...licenses.map((l) => ({ type: 'set' as const, col: 'licenses', id: l.id, data: l })),
        { type: 'set', col: 'settings', id: 'league', data: settings },
        ...settingsHistory.map((h) => ({
          type: 'set' as const,
          col: 'settingsHistory',
          id: h.id,
          data: h,
        })),
      ];
      await commitFirestoreOps(ops, 'seed');
      setCloudSynced(true);
      pushToast(`Alle ${ops.length} Liga-Datensätze wurden in Firestore gespeichert!`, 'gold');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed');
    }
  }, [
    isCloudAdmin,
    seasons,
    teams,
    drivers,
    races,
    raceRegistrations,
    finances,
    loans,
    penalties,
    licenses,
    settings,
    settingsHistory,
    commitFirestoreOps,
    pushToast,
  ]);

  const assignUserRole = useCallback(
    async ({
      uid,
      role: nextRole,
      linkedDriverId = '',
      linkedTeamId = '',
    }: {
      uid: string;
      role: UserRole;
      linkedDriverId?: string;
      linkedTeamId?: string;
    }) => {
      if (!isAdminMode) {
        pushToast('Nur Admins dürfen Benutzerrollen vergeben oder ändern.', 'red');
        return;
      }
      const existing = userAccounts.find((u) => u.uid === uid);
      if (!existing) return;

      const now = new Date().toISOString();
      const nextDriverId = nextRole === 'driver' ? linkedDriverId : '';
      const nextTeamId = nextRole === 'team_principal' ? linkedTeamId : '';

      const updated: UserAccount = {
        ...existing,
        role: nextRole,
        status: 'active',
        linkedDriverId: nextDriverId,
        linkedTeamId: nextTeamId,
        updatedAt: now,
      };

      setUserAccounts((prev) => prev.map((u) => (u.uid === uid ? updated : u)));
      if (currentUserAccount?.uid === uid) {
        setCurrentUserAccount(updated);
      }

      // Keep driver.ownerUid synchronized synchronously so Firestore writes always run
      const driverWrites: Driver[] = [];
      const nextDrivers = drivers.map((d) => {
        if (nextRole === 'driver' && d.id === nextDriverId) {
          const nextDrv: Driver = {
            ...d,
            ownerUid: uid,
            eaName: d.eaName || existing.eaName || '',
            psnName: d.psnName || existing.psnName || '',
            discordName: d.discordName || existing.discordName || '',
            updatedAt: now,
          };
          driverWrites.push(nextDrv);
          return nextDrv;
        }
        if (d.ownerUid === uid && d.id !== nextDriverId) {
          const cleared = { ...d, ownerUid: '', updatedAt: now };
          driverWrites.push(cleared);
          return cleared;
        }
        return d;
      });
      if (driverWrites.length > 0) setDrivers(nextDrivers);

      // Keep team.principalUid synchronized synchronously so Firestore writes always run
      const teamWrites: Team[] = [];
      const nextTeams = teams.map((t) => {
        if (nextRole === 'team_principal' && t.id === nextTeamId) {
          const nextTm = {
            ...t,
            principalUid: uid,
            principal: t.principal || existing.displayName,
            updatedAt: now,
          };
          teamWrites.push(nextTm);
          return nextTm;
        }
        if (t.principalUid === uid && t.id !== nextTeamId) {
          const cleared = { ...t, principalUid: '', updatedAt: now };
          teamWrites.push(cleared);
          return cleared;
        }
        return t;
      });
      if (teamWrites.length > 0) setTeams(nextTeams);

      await persistAdminDoc('userAccounts', uid, updated);
      for (const drv of driverWrites) {
        await persistAdminDoc('drivers', drv.id, drv);
      }
      for (const tm of teamWrites) {
        await persistAdminDoc('teams', tm.id, tm);
      }

      const roleName =
        nextRole === 'admin'
          ? 'Admin'
          : nextRole === 'league_director'
            ? 'Ligaleiter'
            : nextRole === 'team_principal'
              ? 'Teamchef'
              : nextRole === 'driver'
                ? 'Fahrer'
                : 'Besucher';
      pushToast(`Rolle für ${existing.displayName} auf „${roleName}“ gespeichert`, 'gold');
    },
    [isAdminMode, userAccounts, currentUserAccount, drivers, teams, persistAdminDoc, pushToast]
  );

  const deleteUserAccount = useCallback(
    async (uid: string) => {
      if (!isAdminMode) return;
      if (user?.uid === uid) {
        pushToast('Das eigene Admin-Konto kann nicht entfernt werden.', 'red');
        return;
      }
      setUserAccounts((prev) => prev.filter((u) => u.uid !== uid));
      await removeAdminDoc('userAccounts', uid);
      pushToast('Benutzerkonto entfernt', 'cyan');
    },
    [isAdminMode, user, removeAdminDoc, pushToast]
  );

  const updateOwnProfileIds = useCallback(
    async ({
      eaName,
      psnName,
      discordName,
    }: {
      eaName: string;
      psnName: string;
      discordName: string;
    }) => {
      if (!user) return;
      const cleanEa = eaName.trim().slice(0, 64);
      const cleanPsn = psnName.trim().slice(0, 64);
      const cleanDc = discordName.trim().slice(0, 64);
      const now = new Date().toISOString();

      const updatedAcc: UserAccount = currentUserAccount
        ? {
            ...currentUserAccount,
            eaName: cleanEa,
            psnName: cleanPsn,
            discordName: cleanDc,
            updatedAt: now,
          }
        : {
            uid: user.uid,
            email: (user.email ?? '').slice(0, 160),
            displayName: (user.displayName ?? user.email?.split('@')[0] ?? 'Benutzer').slice(0, 80),
            role,
            status: 'pending',
            linkedDriverId: '',
            linkedTeamId: '',
            eaName: cleanEa,
            psnName: cleanPsn,
            discordName: cleanDc,
            createdAt: now,
            updatedAt: now,
          };

      setCurrentUserAccount(updatedAcc);
      setUserAccounts((prev) => prev.map((u) => (u.uid === user.uid ? updatedAcc : u)));

      if (cloudConnected && user.emailVerified) {
        try {
          await setDoc(
            doc(db, 'userAccounts', user.uid),
            {
              eaName: cleanEa,
              psnName: cleanPsn,
              discordName: cleanDc,
              updatedAt: now,
            },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `userAccounts/${user.uid}`);
        }
      }

      const linkedDrv = drivers.find((d) => d.ownerUid === user.uid);
      if (linkedDrv) {
        const nextDrv: Driver = {
          ...linkedDrv,
          eaName: cleanEa,
          psnName: cleanPsn,
          discordName: cleanDc,
          updatedAt: now,
        };
        setDrivers((prev) => prev.map((d) => (d.id === linkedDrv.id ? nextDrv : d)));
        if (cloudConnected && user.emailVerified) {
          try {
            await setDoc(
              doc(db, 'drivers', linkedDrv.id),
              {
                eaName: cleanEa,
                psnName: cleanPsn,
                discordName: cleanDc,
                updatedAt: now,
              },
              { merge: true }
            );
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `drivers/${linkedDrv.id}`);
          }
        }
      }
      pushToast('Spieler-IDs (EA / PlayStation / Discord) gespeichert', 'cyan');
    },
    [user, currentUserAccount, role, drivers, cloudConnected, pushToast]
  );

  const resetDemoData = useCallback(() => {
    const def = getDefaultState();
    setSeasons(def.seasons);
    setTeams(def.teams);
    setDrivers(def.drivers);
    setRaces(def.races);
    setRaceRegistrations(def.raceRegistrations);
    setFinances(def.finances);
    setLoans(def.loans);
    setPenalties(def.penalties);
    setLicenses(def.licenses);
    setSettings(def.settings);
    setSettingsHistory(def.settingsHistory);
    setActiveSeasonIdRaw(pickDefaultSeasonId(def.seasons));
    setSelectedDivision('all');
    localStorage.removeItem(STORAGE_KEY);
    pushToast('Beispieldaten wurden zurückgesetzt', 'cyan');
  }, [pushToast]);

  // Live career ratings (REN, TEM, KON, ERF, OVR) & market values from Race 1 of Season 01/26 to today
  const computedDrivers = useMemo(
    () => applyCareerRatingsAndMarketValues(drivers, races, penalties, seasons),
    [drivers, races, penalties, seasons]
  );

  return (
    <LeagueContext.Provider
      value={{
        route,
        setRoute,
        selectedDriverId,
        driverProfileAutoEdit,
        clearDriverProfileAutoEdit,
        openDriverProfile,
        closeDriverProfile,
        activeSeasonId,
        setActiveSeasonId,
        activeSeason,
        hasMultipleDivisions,
        selectedDivision,
        setSelectedDivision,
        seasons,
        teams,
        drivers: computedDrivers,
        races,
        raceRegistrations,
        finances,
        loans,
        penalties,
        licenses,
        settings,
        settingsHistory,
        cloudConnected,
        cloudSynced,
        authReady,
        user,
        isCloudAdmin,
        role,
        activeDriverId,
        activeTeamId,
        isAdminMode,
        isLeagueDirector,
        canManageRacesAndPenalties,
        canEditDriver,
        canManageTeam,
        getEligibleDriversForTeam,
        loginModalOpen,
        setLoginModalOpen,
        toggleAdminMode,
        setDemoRole,
        loginWithGoogle,
        logout,
        upsertSeason,
        deleteSeason,
        upsertTeam,
        setTeamSponsor,
        executeTeamAuction,
        upsertDriver,
        saveDriverContract,
        terminateDriverContract,
        executeReleaseClause,
        deleteDriver,
        saveRace,
        createCalendarRaces,
        updateRaceWeather,
        updateRaceDeadline,
        updateRaceOrganization,
        deleteRace,
        setRaceRegistration,
        loanAndRegisterDriver,
        addTransaction,
        deleteTransaction,
        upsertLoan,
        applySeasonCarryover,
        reactivateDriver,
        adjustDiv2MarketValuesTo60Pct,
        rescaleMarketValuesToSpan,
        upsertPenalty,
        deletePenalty,
        upsertLicense,
        settleSeasonEndLicenses,
        revertSeasonLicenseBookings,
        chargeSingleDriverLicense,
        refundUnusedLicenses,
        hasPaidLicenseForSeason,
        toggleDriverLicense,
        updateLeagueIdentity,
        updateRealisticSettings,
        seedCloudDatabase,
        resetDemoData,
        userAccounts,
        currentUserAccount,
        pendingUsersCount,
        refreshUserAccounts,
        assignUserRole,
        deleteUserAccount,
        updateOwnProfileIds,
        visitDays,
        visitStatsLoading,
        refreshVisitStats,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </LeagueContext.Provider>
  );
};

export function useLeague(): LeagueContextValue {
  const ctx = useContext(LeagueContext);
  if (!ctx) throw new Error('useLeague must be used inside LeagueProvider');
  return ctx;
}
