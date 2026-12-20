import { HELMET_PRESETS } from './seedData';
import { Driver, DriverSeasonRole } from './types';

export const S03_ROSTER_MIGRATION_CUTOFF = '2026-12-19T22:16:00Z';
export const S03_ROSTER_MIGRATION_TS = '2026-12-19T22:17:00Z';

// Follow-up migration for official Discord country codes, racing numbers & Marlon/Toxcay alias merge
export const S03_DRIVER_META_CUTOFF = '2026-12-19T22:57:00Z';
export const S03_DRIVER_META_TS = '2026-12-19T22:58:00Z';

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const STAMMFAHRER_IDS = new Set<string>([
  'd-ollivier-panis',
  'd-dr-geil-egon',
  'd-maxt7gerrang',
  'd-leo',
  'd-tobi-vettel',
  'd-dome28f1',
  'd-ecki15x',
  'd-gianninho46',
  'd-danieliko99',
  'd-xtom-3',
  'd-vietsi-47',
  'd-erion',
  'd-chiara',
  'd-paul-pavitschitz', // @ToXcay = Paul Pavitschitz
  'd-wrl-leon',
  'd-peter-parker',
  'd-cfl-jannis',
  'd-rene',
  'd-energy18wcl',
  'd-joeyleon2000', // @Marlon202525 = Joeyleon2000
  'd-buyfhio',
  'd-aut-of-orda',
  'd-luisa-lh44',
  'd-thoxstar32',
  'd-vwgerd',
]);

const ERSATZFAHRER_IDS = new Set<string>([
  'd-sr-martim',
  'd-heady2106',
  'd-viox-nyrexz',
  'd-ghost-of-peace',
  'd-valentino-campa19',
  'd-kalle-fehling',
  'd-mitch8511',
  'd-dreckigerdan28',
  'd-salamander2110',
  'd-schattnkraehe',
]);

const STAMMFAHRER_ALIASES = [
  'olivierpanis',
  'ollivierpanis',
  'oliverpanis',
  'drgeilegon',
  'maxt7gerrang',
  'leonc1511',
  'f1tobivettel21',
  'dome28f1',
  'ecki15x',
  'ttvgianninho46',
  'gianninho46',
  'danieliko99',
  'xtom3',
  'vietsi47',
  'erion',
  'chiara',
  'toxcay',
  'paulpavitschitz',
  'wrlleon',
  'peterparker',
  'jannis',
  'cfljannis',
  'rene',
  'uchserene',
  'energy18wcl',
  'marlon',
  'marlon202525',
  'joeyleon2000',
  'buyfhio',
  'autoforda',
  'luisa',
  'luisalh44',
  'thoxstar69',
  'thoxstar32',
  'vwgerd',
];

const ERSATZFAHRER_ALIASES = [
  'srmartim',
  'martim',
  'heady2106',
  'vioxnyrexz',
  'ghostofpeace',
  'valentino',
  'valentinocampa19',
  'kallefehling',
  'mitch',
  'mitch8511',
  'dreckiegerdan',
  'dreckigerdan28',
  'dreckiegerdan28',
  'salamander2110',
  'schattnkraehe',
];

interface DriverMetaOverride {
  id: string;
  aliases: string[];
  countryCode: string;
  countryName: string;
  number: number;
  forceStammfahrerIfUnassigned?: boolean;
}

/**
 * Official Discord country codes and racing numbers (31 drivers)
 * from the league registration list.
 */
const DISCORD_DRIVER_META: DriverMetaOverride[] = [
  { id: 'd-aut-of-orda', aliases: ['autoforda'], countryCode: 'AT', countryName: 'Österreich', number: 33 },
  { id: 'd-buyfhio', aliases: ['buyfhio'], countryCode: 'DE', countryName: 'Deutschland', number: 88 },
  { id: 'd-chiara', aliases: ['chiara'], countryCode: 'AT', countryName: 'Österreich', number: 13 },
  { id: 'd-dome28f1', aliases: ['dome28f1'], countryCode: 'TH', countryName: 'Thailand', number: 32 },
  { id: 'd-dr-geil-egon', aliases: ['drgeilegon'], countryCode: 'IN', countryName: 'Indien', number: 69 },
  { id: 'd-dreckigerdan28', aliases: ['dreckigerdan28', 'dreckiegerdan28'], countryCode: 'DE', countryName: 'Deutschland', number: 35 },
  { id: 'd-energy18wcl', aliases: ['energy18wcl'], countryCode: 'DE', countryName: 'Deutschland', number: 28 },
  { id: 'd-tobi-vettel', aliases: ['f1tobivettel21'], countryCode: 'DE', countryName: 'Deutschland', number: 15 },
  { id: 'd-geistesfrank', aliases: ['geistesfrank'], countryCode: 'JM', countryName: 'Jamaika', number: 84 },
  { id: 'd-ghost-of-peace', aliases: ['ghostofpeace'], countryCode: 'DE', countryName: 'Deutschland', number: 60 },
  { id: 'd-heady2106', aliases: ['heady2106'], countryCode: 'PA', countryName: 'Panama', number: 21 },
  { id: 'd-john-marco', aliases: ['johnmarco'], countryCode: 'DE', countryName: 'Deutschland', number: 61 },
  { id: 'd-luisa-lh44', aliases: ['luisalh44'], countryCode: 'DE', countryName: 'Deutschland', number: 7 },
  {
    id: 'd-joeyleon2000',
    aliases: ['joeyleon2000', 'marlon202525'],
    countryCode: 'BE',
    countryName: 'Belgien',
    number: 2,
    forceStammfahrerIfUnassigned: true,
  },
  { id: 'd-leo', aliases: ['leo', 'leonc1511'], countryCode: 'DE', countryName: 'Deutschland', number: 9 },
  { id: 'd-maxt7gerrang', aliases: ['maxt7gerrang'], countryCode: 'DE', countryName: 'Deutschland', number: 70 },
  { id: 'd-ollivier-panis', aliases: ['ollivierpanis', 'olivierpanis', 'oliverpanis'], countryCode: 'NL', countryName: 'Niederlande', number: 74 },
  {
    id: 'd-paul-pavitschitz',
    aliases: ['paulpavitschitz', 'toxcay'],
    countryCode: 'AT',
    countryName: 'Österreich',
    number: 49,
    forceStammfahrerIfUnassigned: true,
  },
  { id: 'd-peter-parker', aliases: ['peterparker'], countryCode: 'DE', countryName: 'Deutschland', number: 67 },
  { id: 'd-rene', aliases: ['rene', 'uchserene'], countryCode: 'DE', countryName: 'Deutschland', number: 96 },
  { id: 'd-salamander2110', aliases: ['salamander2110'], countryCode: 'DE', countryName: 'Deutschland', number: 92 },
  { id: 'd-sgrlxgottthorx', aliases: ['sgrlxgottthorx'], countryCode: 'IT', countryName: 'Italien', number: 53 },
  { id: 'd-schattnkraehe', aliases: ['schattnkraehe'], countryCode: 'DE', countryName: 'Deutschland', number: 19 },
  { id: 'd-taikudo', aliases: ['taikudo'], countryCode: 'BR', countryName: 'Brasilien', number: 17 },
  { id: 'd-gianninho46', aliases: ['ttvgianninho46', 'gianninho46'], countryCode: 'IT', countryName: 'Italien', number: 46 },
  { id: 'd-thoxstar32', aliases: ['thoxstar32', 'thoxstar69'], countryCode: 'DE', countryName: 'Deutschland', number: 8 },
  { id: 'd-vietsi-47', aliases: ['vietsi47'], countryCode: 'IT', countryName: 'Italien', number: 47 },
  { id: 'd-vwgerd', aliases: ['vwgerd'], countryCode: 'DE', countryName: 'Deutschland', number: 99 },
  { id: 'd-wrl-leon', aliases: ['wrlleon'], countryCode: 'DE', countryName: 'Deutschland', number: 91 },
  { id: 'd-xdamroomx', aliases: ['xdamroomx'], countryCode: 'DE', countryName: 'Deutschland', number: 22 },
  { id: 'd-xtom-3', aliases: ['xtom3'], countryCode: 'DE', countryName: 'Deutschland', number: 98 },
];

const DUPLICATE_SYNTHETIC_IDS = new Set<string>(['d-marlon', 'd-toxcay']);

interface NewDriverSeed {
  id: string;
  name: string;
  number: number;
  countryCode: string;
  countryName: string;
  role: 'Stammfahrer' | 'Ersatzfahrer';
  matchTokens: string[];
  helmetIdx: number;
}

const NEW_ROSTER_DRIVERS: NewDriverSeed[] = [
  {
    id: 'd-ecki15x',
    name: 'Ecki15x',
    number: 71,
    countryCode: 'DE',
    countryName: 'Deutschland',
    role: 'Stammfahrer',
    matchTokens: ['ecki15x'],
    helmetIdx: 0,
  },
  {
    id: 'd-wrl-leon',
    name: 'WRL_Leon',
    number: 91,
    countryCode: 'DE',
    countryName: 'Deutschland',
    role: 'Stammfahrer',
    matchTokens: ['wrlleon'],
    helmetIdx: 2,
  },
  {
    id: 'd-sr-martim',
    name: 'Sr. Martim',
    number: 75,
    countryCode: 'DE',
    countryName: 'Deutschland',
    role: 'Ersatzfahrer',
    matchTokens: ['martim', 'srmartim'],
    helmetIdx: 0,
  },
];

function resolveS03RoleForDriver(driver: Driver): DriverSeasonRole {
  if (STAMMFAHRER_IDS.has(driver.id)) return 'Stammfahrer';
  if (ERSATZFAHRER_IDS.has(driver.id)) return 'Ersatzfahrer';

  const key = normalizeKey(driver.name || '');
  if (!key) return 'Nicht verfügbar';

  if (STAMMFAHRER_ALIASES.includes(key)) return 'Stammfahrer';
  if (ERSATZFAHRER_ALIASES.includes(key)) return 'Ersatzfahrer';

  if (
    key.startsWith('marlon') ||
    key.includes('ecki15x') ||
    key.includes('toxcay') ||
    key.includes('wrlleon') ||
    key.includes('leonc1511') ||
    key.includes('thoxstar')
  ) {
    return 'Stammfahrer';
  }
  if (key.includes('martim') || key.includes('srmartim')) {
    return 'Ersatzfahrer';
  }

  return 'Nicht verfügbar';
}

function findDiscordMetaOverride(driver: Driver): DriverMetaOverride | undefined {
  const byId = DISCORD_DRIVER_META.find((m) => m.id === driver.id);
  if (byId) return byId;
  const key = normalizeKey(driver.name || '');
  if (!key) return undefined;
  return DISCORD_DRIVER_META.find((m) => m.aliases.includes(key));
}

function buildNewRookieDriver(spec: NewDriverSeed): Driver {
  return {
    id: spec.id,
    name: spec.name,
    number: spec.number,
    countryCode: spec.countryCode,
    countryName: spec.countryName,
    status: 'Free Agent',
    teamId: '',
    division: 1,
    helmetUrl: HELMET_PRESETS[spec.helmetIdx % HELMET_PRESETS.length].url,
    displayImageMode: 'helmet',
    isBlankProfile: true,
    licensed: false,
    seasonRole: spec.role,
    archived: false,
    ownerUid: '',
    marketValue: 15000000,
    baseOvr: 72,
    pace: 72,
    consistency: 72,
    racecraft: 72,
    experience: 65,
    careerPhase: '🍼 Newcomer',
    dna: '🎯 Konstant',
    strength: 'Noch nicht festgelegt',
    balance: 0,
    balanceBeforeSeason: 0,
    marketHistory: [
      { roundLabel: 'S03 Start', seasonId: 's03-26', value: 15000000, delta: 0 },
    ],
    updatedAt: S03_DRIVER_META_TS,
  };
}

/**
 * 1. Applies the official Saison 03/26 Stammfahrer (25) / Ersatzfahrer (10) roster
 *    and clears pre-S03 team assignments/contracts (only for drivers untouched since 22:16Z).
 * 2. Removes duplicate synthetic rookie entries (`d-marlon` -> `d-joeyleon2000`, `d-toxcay` -> `d-paul-pavitschitz`)
 *    if they haven't been assigned to a team.
 * 3. Applies official Discord country codes and racing numbers (31 drivers) for any driver
 *    not manually updated after 22:57Z — without touching any teams or contracts.
 */
export function applyS03RosterMigration(list: Driver[]): {
  drivers: Driver[];
  changed: Driver[];
  removedIds: string[];
} {
  const changedMap = new Map<string, Driver>();
  const removedIds: string[] = [];

  // Filter out duplicate synthetic rookies (Marlon = joeyleon2000, Toxcay = Paul Pavitschitz)
  const deduplicated = list.filter((drv) => {
    if (DUPLICATE_SYNTHETIC_IDS.has(drv.id) && !drv.teamId) {
      removedIds.push(drv.id);
      return false;
    }
    return true;
  });

  const nextDrivers: Driver[] = deduplicated.map((origDrv) => {
    let drv = origDrv;
    let wasModified = false;

    // Step 1: Pre-22:16Z full S03 roster & teamless reset
    const isPreRosterCutoff = !drv.updatedAt || drv.updatedAt < S03_ROSTER_MIGRATION_CUTOFF;
    if (isPreRosterCutoff) {
      const targetRole = resolveS03RoleForDriver(drv);
      const targetStatus: Driver['status'] =
        targetRole === 'Nicht verfügbar' ? 'Nicht verfügbar' : 'Free Agent';
      const { contract: _clearedContract, ...base } = drv;
      drv = {
        ...base,
        teamId: '',
        status: targetStatus,
        seasonRole: targetRole,
        archived: false,
        updatedAt: S03_ROSTER_MIGRATION_TS,
      };
      wasModified = true;
    }

    // Step 2: Pre-22:57Z Discord country, racing number & Marlon/Toxcay Stammfahrer alias fix
    // Preserves any teamId / contract / status assigned since 22:17Z.
    const isPreMetaCutoff = !drv.updatedAt || drv.updatedAt < S03_DRIVER_META_CUTOFF;
    if (isPreMetaCutoff) {
      const meta = findDiscordMetaOverride(drv);
      if (meta) {
        const needsMetaUpdate =
          drv.countryCode !== meta.countryCode ||
          drv.countryName !== meta.countryName ||
          drv.number !== meta.number;
        const needsRoleFix =
          Boolean(meta.forceStammfahrerIfUnassigned) &&
          drv.seasonRole !== 'Stammfahrer';

        if (needsMetaUpdate || needsRoleFix) {
          const nextStatus: Driver['status'] =
            needsRoleFix && !drv.teamId && drv.status === 'Nicht verfügbar'
              ? 'Free Agent'
              : drv.status;
          drv = {
            ...drv,
            countryCode: meta.countryCode,
            countryName: meta.countryName,
            number: meta.number,
            ...(needsRoleFix ? { seasonRole: 'Stammfahrer' as const, status: nextStatus } : {}),
            updatedAt: S03_DRIVER_META_TS,
          };
          wasModified = true;
        }
      }
    }

    if (wasModified) {
      changedMap.set(drv.id, drv);
    }
    return drv;
  });

  // Ensure the 3 genuine new S03 list drivers exist if not already created in Firestore
  const existingKeys = new Set(nextDrivers.map((d) => normalizeKey(d.name || '')));
  const existingIds = new Set(nextDrivers.map((d) => d.id));

  NEW_ROSTER_DRIVERS.forEach((spec) => {
    const alreadyExists =
      existingIds.has(spec.id) ||
      spec.matchTokens.some((tok) => {
        for (const key of existingKeys) {
          if (key === tok || key.startsWith(tok) || key.includes(tok)) {
            return true;
          }
        }
        return false;
      });

    if (!alreadyExists) {
      const created = buildNewRookieDriver(spec);
      nextDrivers.push(created);
      changedMap.set(created.id, created);
    }
  });

  return {
    drivers: nextDrivers,
    changed: Array.from(changedMap.values()),
    removedIds,
  };
}
