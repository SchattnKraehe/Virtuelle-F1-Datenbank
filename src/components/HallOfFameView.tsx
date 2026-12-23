import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Crown, Flag, Gauge, Medal, Pencil, Shield, Trophy, X } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  formatDateDE,
  getConstructorStandings,
  getDriverStandings,
  resolvePublicUrl,
} from '../lib/calculations';
import { ConstructorStandingRow, Driver, DriverStandingRow, Season, Team } from '../lib/types';
import { CountryFlag, getDriverPortraitUrl, HelmetImage } from './SharedUI';

function resolveSeasonPrincipal(team: Team, seasonId: string): string {
  const bySeason = team.principalBySeason?.[seasonId];
  if (typeof bySeason === 'string') {
    return bySeason.trim();
  }
  return (team.principal ?? '').trim();
}

interface DivisionHonor {
  season: Season;
  division: number;
  divisionName: string;
  raceCount: number;
  champion: DriverStandingRow;
  podium: DriverStandingRow[];
  constructorChampion: ConstructorStandingRow | null;
  constructorPodium: ConstructorStandingRow[];
}

interface AllTimeRecord {
  label: string;
  unit: string;
  value: number;
  driver: Driver;
  team?: Team;
  detail: string;
}

const ChampionshipTrophyEmblem: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg
    viewBox="0 0 80 80"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="hof-gold-grad" x1="16" y1="10" x2="64" y2="70" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="45%" stopColor="#EAB308" />
        <stop offset="100%" stopColor="#A16207" />
      </linearGradient>
    </defs>
    {/* Subtle outer laurel arcs */}
    <path
      d="M17 56C10.5 47 9.5 34.5 14 23.5"
      stroke="url(#hof-gold-grad)"
      strokeWidth="2"
      strokeLinecap="round"
      opacity="0.7"
    />
    <path
      d="M63 56C69.5 47 70.5 34.5 66 23.5"
      stroke="url(#hof-gold-grad)"
      strokeWidth="2"
      strokeLinecap="round"
      opacity="0.7"
    />
    {/* Left laurel leaves */}
    <path d="M12 29L7 25M11 38L6 36M12.5 47L8 47.5" stroke="#FACC15" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
    {/* Right laurel leaves */}
    <path d="M68 29L73 25M69 38L74 36M67.5 47L72 47.5" stroke="#FACC15" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
    {/* Cup handles */}
    <path
      d="M27 24H21.5C21.5 33.5 24.5 39 30.5 41"
      stroke="url(#hof-gold-grad)"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path
      d="M53 24H58.5C58.5 33.5 55.5 39 49.5 41"
      stroke="url(#hof-gold-grad)"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    {/* Cup chalice */}
    <path
      d="M27 19H53V31C53 39.284 47.18 46 40 46C32.82 46 27 39.284 27 31V19Z"
      fill="url(#hof-gold-grad)"
      fillOpacity="0.18"
      stroke="url(#hof-gold-grad)"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    {/* Stem & pedestal */}
    <path d="M40 46V57" stroke="url(#hof-gold-grad)" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M30 57H50L53 63H27L30 57Z" fill="url(#hof-gold-grad)" fillOpacity="0.25" stroke="url(#hof-gold-grad)" strokeWidth="2" strokeLinejoin="round" />
    {/* Crown star */}
    <path
      d="M40 25L41.8 29.2L46.4 29.6L42.9 32.6L44 37L40 34.6L36 37L37.1 32.6L33.6 29.6L38.2 29.2L40 25Z"
      fill="#FDE047"
    />
  </svg>
);

const LaurelPortraitFrame: React.FC<{
  driver: Driver;
  teamColor?: string;
}> = ({ driver, teamColor = '#EAB308' }) => (
  <div className="relative flex items-center justify-center w-24 h-24 shrink-0">
    {/* Golden SVG Laurel Wreath */}
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`laurel-${driver.id}`} x1="10" y1="10" x2="90" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#EAB308" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
      </defs>
      <path
        d="M36 89C18 82 9 65 11 45C13 28 24 14 40 10"
        stroke={`url(#laurel-${driver.id})`}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M64 89C82 82 91 65 89 45C87 28 76 14 60 10"
        stroke={`url(#laurel-${driver.id})`}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* Left leaf ticks */}
      <path
        d="M25 18L19 13M16 30L9 27M11 45L4 44M13 60L7 62M21 74L16 79"
        stroke="#FACC15"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Right leaf ticks */}
      <path
        d="M75 18L81 13M84 30L91 27M89 45L96 44M87 60L93 62M79 74L84 79"
        stroke="#FACC15"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Bottom ribbon knot */}
      <circle cx="50" cy="89" r="3.2" fill="#EAB308" />
    </svg>
    <div className="relative z-10 rounded-full p-0.5 bg-gradient-to-b from-[#FEF08A] via-[#EAB308] to-[#92400E] shadow-[0_0_24px_rgba(234,179,8,0.22)]">
      <HelmetImage
        src={getDriverPortraitUrl(driver)}
        alt={driver.name}
        teamColor={teamColor}
        className="w-16 h-16 rounded-full"
      />
    </div>
  </div>
);

const ChampionCarRender: React.FC<{ team: Team }> = ({ team }) => {
  const [failed, setFailed] = useState(false);
  const imgUrl = team.carSideImageUrl || team.carImageUrl;

  if (!imgUrl || failed) {
    return (
      <div
        className="h-24 rounded-lg bg-[#090D13] border border-white/[0.06] flex items-center justify-center px-4"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 60%, ${team.color}22, transparent 70%)`,
        }}
      >
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Shield className="w-4 h-4" style={{ color: team.color }} />
          <span className="font-display text-base tracking-wide text-slate-200">{team.name}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-24 rounded-lg bg-[#090D13] border border-white/[0.06] flex items-center justify-center px-4 overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(ellipse at 50% 80%, ${team.color}24, transparent 72%)`,
      }}
    >
      <img
        src={resolvePublicUrl(imgUrl)}
        alt={team.name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-20 w-auto object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.8)]"
      />
    </div>
  );
};

export const HallOfFameView: React.FC = () => {
  const {
    seasons,
    races,
    drivers,
    teams,
    licenses,
    penalties,
    openDriverProfile,
    setActiveSeasonId,
    setSelectedDivision,
    setRoute,
    isAdminMode,
    upsertTeam,
  } = useLeague();

  const [selectedSeasonFilter, setSelectedSeasonFilter] = useState<'all' | string>('all');
  const [editingPrincipalKey, setEditingPrincipalKey] = useState<string | null>(null);
  const [principalDraft, setPrincipalDraft] = useState('');
  const [savingPrincipal, setSavingPrincipal] = useState(false);

  const findDriverByName = (name: string): Driver | undefined => {
    const norm = name.trim().toLowerCase();
    if (!norm) return undefined;
    return drivers.find((d) => d.name.trim().toLowerCase() === norm);
  };

  const handleSaveSeasonPrincipal = async (team: Team, seasonId: string) => {
    if (!isAdminMode || savingPrincipal) return;
    setSavingPrincipal(true);
    try {
      const cleaned = principalDraft.trim();
      await upsertTeam({
        ...team,
        principalBySeason: {
          ...(team.principalBySeason ?? {}),
          [seasonId]: cleaned,
        },
      });
      setEditingPrincipalKey(null);
      setPrincipalDraft('');
    } finally {
      setSavingPrincipal(false);
    }
  };

  // Build all honors from archived seasons (newest first) that actually have completed races
  const { archivedSeasonsWithData, allHonors, activeSeasons, totalCompletedRaces } = useMemo(() => {
    const completedRaces = races.filter((r) => r.status === 'completed');

    const sortedArchived = [...seasons]
      .filter((s) => s.status === 'archived')
      .sort((a, b) => b.endDate.localeCompare(a.endDate) || b.code.localeCompare(a.code));

    const honors: DivisionHonor[] = [];
    const seasonsWithData: Season[] = [];

    sortedArchived.forEach((season) => {
      let seasonHasAnyHonor = false;
      const divCount = Math.max(1, season.divisionCount);

      for (let div = 1; div <= divCount; div += 1) {
        const divArg = divCount === 1 ? undefined : div;
        const divRaces = completedRaces.filter(
          (r) => r.seasonId === season.id && (divArg === undefined || r.division === divArg)
        );
        if (divRaces.length === 0) continue;

        const driverRows = getDriverStandings(
          season.id,
          races,
          drivers,
          teams,
          divArg,
          licenses,
          penalties
        ).filter((r) => r.races > 0);

        if (driverRows.length === 0) continue;

        const constructorRows = getConstructorStandings(
          season.id,
          races,
          drivers,
          teams,
          divArg
        ).filter((r) => r.points > 0 || r.wins > 0 || r.podiums > 0);

        seasonHasAnyHonor = true;
        honors.push({
          season,
          division: div,
          divisionName: season.divisionNames[div - 1] || (divCount === 1 ? 'Gesamtwertung' : `Division ${div}`),
          raceCount: divRaces.length,
          champion: driverRows[0],
          podium: driverRows.slice(0, 3),
          constructorChampion: constructorRows[0] ?? null,
          constructorPodium: constructorRows.slice(0, 3),
        });
      }

      if (seasonHasAnyHonor) {
        seasonsWithData.push(season);
      }
    });

    return {
      archivedSeasonsWithData: seasonsWithData,
      allHonors: honors,
      activeSeasons: seasons.filter((s) => s.status === 'active'),
      totalCompletedRaces: completedRaces.length,
    };
  }, [seasons, races, drivers, teams, licenses, penalties]);

  const visibleHonors = useMemo(() => {
    if (selectedSeasonFilter === 'all') return allHonors;
    return allHonors.filter((h) => h.season.id === selectedSeasonFilter);
  }, [allHonors, selectedSeasonFilter]);

  // Group visible honors by season so multi-division seasons read like chapters
  const honorsBySeason = useMemo(() => {
    const groups: Array<{ season: Season; items: DivisionHonor[] }> = [];
    visibleHonors.forEach((honor) => {
      const existing = groups.find((g) => g.season.id === honor.season.id);
      if (existing) {
        existing.items.push(honor);
      } else {
        groups.push({ season: honor.season, items: [honor] });
      }
    });
    return groups;
  }, [visibleHonors]);

  // All-time driver, constructor & Teamchef title leaderboards + career records across all completed races
  const { driverTitleBoard, teamTitleBoard, principalTitleBoard, allTimeRecords } = useMemo(() => {
    const dTitleMap = new Map<
      string,
      { driver: Driver; team?: Team; titles: number; seasonsWon: string[] }
    >();
    const tTitleMap = new Map<
      string,
      { team: Team; titles: number; seasonsWon: string[] }
    >();
    const pTitleMap = new Map<
      string,
      { name: string; titles: number; details: string[] }
    >();

    allHonors.forEach((h) => {
      const champ = h.champion.driver;
      const label =
        h.season.divisionCount > 1 ? `${h.season.code} (${h.divisionName})` : h.season.code;
      const existingDriver = dTitleMap.get(champ.id);
      if (existingDriver) {
        existingDriver.titles += 1;
        existingDriver.seasonsWon.push(label);
      } else {
        dTitleMap.set(champ.id, {
          driver: champ,
          team: h.champion.team,
          titles: 1,
          seasonsWon: [label],
        });
      }

      if (h.constructorChampion) {
        const tm = h.constructorChampion.team;
        const existingTeam = tTitleMap.get(tm.id);
        if (existingTeam) {
          existingTeam.titles += 1;
          existingTeam.seasonsWon.push(label);
        } else {
          tTitleMap.set(tm.id, {
            team: tm,
            titles: 1,
            seasonsWon: [label],
          });
        }

        const principalName = resolveSeasonPrincipal(tm, h.season.id);
        if (principalName) {
          const pKey = principalName.toLowerCase();
          const detail = `${tm.shortName || tm.name} · ${label}`;
          const existingPrincipal = pTitleMap.get(pKey);
          if (existingPrincipal) {
            existingPrincipal.titles += 1;
            existingPrincipal.details.push(detail);
          } else {
            pTitleMap.set(pKey, {
              name: principalName,
              titles: 1,
              details: [detail],
            });
          }
        }
      }
    });

    const driverBoard = [...dTitleMap.values()].sort(
      (a, b) => b.titles - a.titles || a.driver.name.localeCompare(b.driver.name, 'de')
    );
    const teamBoard = [...tTitleMap.values()].sort(
      (a, b) => b.titles - a.titles || a.team.name.localeCompare(b.team.name, 'de')
    );
    const principalBoard = [...pTitleMap.values()].sort(
      (a, b) => b.titles - a.titles || a.name.localeCompare(b.name, 'de')
    );

    // Aggregate career stats across every completed race
    const careerMap = new Map<
      string,
      { points: number; wins: number; podiums: number; poles: number; fastestLaps: number; races: number; lastTeamId: string }
    >();

    races
      .filter((r) => r.status === 'completed')
      .forEach((race) => {
        race.results.forEach((res) => {
          const cur = careerMap.get(res.driverId) ?? {
            points: 0,
            wins: 0,
            podiums: 0,
            poles: 0,
            fastestLaps: 0,
            races: 0,
            lastTeamId: '',
          };
          cur.points += res.points;
          cur.races += 1;
          if (res.teamId) cur.lastTeamId = res.teamId;
          if (!res.dnf && !res.dsq && res.finishPos === 1) cur.wins += 1;
          if (!res.dnf && !res.dsq && res.finishPos <= 3) cur.podiums += 1;
          if (res.gridPos === 1) cur.poles += 1;
          if (res.fastestLap) cur.fastestLaps += 1;
          careerMap.set(res.driverId, cur);
        });
      });

    const entries = [...careerMap.entries()]
      .map(([driverId, stat]) => {
        const driver = drivers.find((d) => d.id === driverId);
        if (!driver) return null;
        const team = teams.find((t) => t.id === (driver.teamId || stat.lastTeamId));
        return { driver, team, stat };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const pickTop = (
      selector: (s: (typeof entries)[number]['stat']) => number,
      label: string,
      unit: string,
      detailFn: (s: (typeof entries)[number]['stat']) => string
    ): AllTimeRecord | null => {
      const sorted = [...entries]
        .filter((e) => selector(e.stat) > 0)
        .sort((a, b) => selector(b.stat) - selector(a.stat) || b.stat.points - a.stat.points);
      const top = sorted[0];
      if (!top) return null;
      return {
        label,
        unit,
        value: selector(top.stat),
        driver: top.driver,
        team: top.team,
        detail: detailFn(top.stat),
      };
    };

    const records = [
      pickTop((s) => s.wins, 'Rekord-Sieger', 'Siege', (s) => `${s.races} Starts gesamt`),
      pickTop((s) => s.podiums, 'Meiste Podien', 'Podien', (s) => `${s.wins} Siege · ${s.races} Starts`),
      pickTop((s) => s.poles, 'Qualifying-König', 'Poles', (s) => `${s.races} Starts gesamt`),
      pickTop((s) => s.fastestLaps, 'Schnellste Runden', 'SR', (s) => `${s.races} Starts gesamt`),
      pickTop((s) => s.points, 'Ewiger Punkte-Spitzenreiter', 'Pkt.', (s) => `${s.wins} Siege · ${s.podiums} Podien`),
    ].filter((r): r is AllTimeRecord => r !== null);

    return {
      driverTitleBoard: driverBoard,
      teamTitleBoard: teamBoard,
      principalTitleBoard: principalBoard,
      allTimeRecords: records,
    };
  }, [allHonors, races, drivers, teams]);

  const openSeasonStandings = (season: Season, division: number) => {
    setActiveSeasonId(season.id);
    setSelectedDivision(season.divisionCount > 1 ? division : 'all');
    setRoute('standings');
  };

  return (
    <div className="space-y-8">
      {/* 1. Editorial Championship Hero Banner */}
      <section className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#161209] via-[#0E131B] to-[#080C12] border border-[#EAB308]/28">
        <div
          className="h-1 w-full bg-gradient-to-r from-[#92400E] via-[#FACC15] to-[#92400E]"
          aria-hidden="true"
        />
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-5">
            <div className="rounded-xl bg-[#0A0D12]/90 border border-[#EAB308]/30 p-3 shrink-0">
              <ChampionshipTrophyEmblem className="w-12 h-12 sm:w-14 sm:h-14" />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium tracking-wider text-[#EAB308]">
                Ehrentafel der Liga
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-none text-balance">
                Hall of Fame
              </h1>
              <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
                Weltmeister, Vize-Weltmeister, Konstrukteurs-Champions und ewige Rekorde aller abgeschlossenen Saisons.
              </p>
            </div>
          </div>

          {archivedSeasonsWithData.length > 1 && (
            <div
              role="tablist"
              aria-label="Saison filtern"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#090C11] border border-white/10 self-start lg:self-center shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedSeasonFilter === 'all'}
                onClick={() => setSelectedSeasonFilter('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedSeasonFilter === 'all'
                    ? 'bg-[#EAB308] text-[#0A0D12] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Alle Saisons
              </button>
              {archivedSeasonsWithData.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedSeasonFilter === s.id}
                  onClick={() => setSelectedSeasonFilter(s.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    selectedSeasonFilter === s.id
                      ? 'bg-[#EAB308] text-[#0A0D12] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {s.code}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Full-width 4-Column Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-white/[0.07] divide-y lg:divide-y-0 divide-x divide-white/[0.07] bg-[#090C11]/70">
          <div className="px-6 py-4">
            <div className="text-xs text-slate-400">Archivierte Saisons</div>
            <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
              {archivedSeasonsWithData.length}
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs text-slate-400">Vergebene Fahrer-Titel</div>
            <div className="font-mono text-2xl font-bold text-[#FACC15] mt-1 tabular-nums">
              {allHonors.length}
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs text-slate-400">Konstrukteurs-Titel</div>
            <div className="font-mono text-2xl font-bold text-[#22D3EE] mt-1 tabular-nums">
              {allHonors.filter((h) => Boolean(h.constructorChampion)).length}
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs text-slate-400">Gewertete Rennen gesamt</div>
            <div className="font-mono text-2xl font-bold text-slate-200 mt-1 tabular-nums">
              {totalCompletedRaces}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Season Champions Chapters */}
      {honorsBySeason.length === 0 ? (
        <section className="rounded-xl bg-[#12161E] border border-white/8 p-10 text-center space-y-4">
          <Trophy className="w-10 h-10 text-[#EAB308] mx-auto" />
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-white">
              Noch keine abgeschlossene Saison eingetragen
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Sobald eine Saison im Archiv abgeschlossen ist, erscheinen hier automatisch alle Weltmeister, Podiumsplätze und Konstrukteurs-Champions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('standings')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
          >
            <span>Aktuelle Fahrer-WM ansehen</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      ) : (
        <div className="space-y-10">
          {honorsBySeason.map(({ season, items }) => (
            <section key={season.id} className="space-y-5">
              {/* Season Chapter Heading */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-white/[0.08]">
                <div>
                  <div className="text-xs text-[#EAB308] font-medium">
                    Meisterschaft {season.code} · {formatDateDE(season.startDate)} – {formatDateDE(season.endDate)}
                  </div>
                  <h2 className="font-display text-3xl font-bold text-white mt-0.5">
                    {season.name}
                  </h2>
                </div>
                <div className="text-xs text-slate-400">
                  {items.length === 1 ? items[0].divisionName : `${items.length} Divisionen gewertet`}
                </div>
              </div>

              {/* Division Honor Cards */}
              <div className="space-y-6">
                {items.map((honor) => {
                  const champ = honor.champion;
                  const champTeam = champ.team;
                  const runnerUps = honor.podium.slice(1);
                  const kwm = honor.constructorChampion;
                  const kwmRunners = honor.constructorPodium.slice(1);

                  return (
                    <div
                      key={`${honor.season.id}-div-${honor.division}`}
                      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
                    >
                      {/* Left 7 cols: Driver World Champion + P2/P3 Podium */}
                      <div className="lg:col-span-7 rounded-xl overflow-hidden bg-gradient-to-b from-[#17140C] via-[#12161E] to-[#10141C] border border-[#EAB308]/30 flex flex-col justify-between">
                        <div>
                          <div className="h-1 w-full bg-gradient-to-r from-[#A16207] via-[#FACC15] to-[#A16207]" />

                          {/* Champion Header */}
                          <div className="p-6 space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FACC15]">
                                <Crown className="w-4 h-4" />
                                <span>Fahrer-Weltmeister · {honor.divisionName}</span>
                              </span>
                              <span className="font-mono text-slate-400 tabular-nums">
                                {honor.raceCount} {honor.raceCount === 1 ? 'Rennen' : 'Rennen'}
                              </span>
                            </div>

                            {/* Portrait with Laurel Wreath + Identity */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                              <button
                                type="button"
                                onClick={() => openDriverProfile(champ.driver.id)}
                                className="cursor-pointer self-start sm:self-center group"
                                aria-label={`Profil von ${champ.driver.name} öffnen`}
                              >
                                <LaurelPortraitFrame
                                  driver={champ.driver}
                                  teamColor={champTeam?.color || '#EAB308'}
                                />
                              </button>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-2.5 text-xs text-slate-400">
                                  <CountryFlag
                                    code={champ.driver.countryCode}
                                    alt={champ.driver.countryName}
                                    className="w-5 h-3.5"
                                  />
                                  <span className="font-mono text-[#FDE047] font-semibold">
                                    #{champ.driver.number}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate text-slate-300">
                                    {champTeam?.name ?? 'Free Agent'}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => openDriverProfile(champ.driver.id)}
                                  className="block text-left font-display text-3xl sm:text-4xl font-bold tracking-tight text-white hover:text-[#FDE047] transition-colors truncate max-w-full cursor-pointer"
                                >
                                  {champ.driver.name}
                                </button>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 pt-0.5">
                                  <span>
                                    Ø Platz{' '}
                                    <span className="font-mono text-slate-200 tabular-nums">
                                      P{champ.avgFinish.toFixed(1)}
                                    </span>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Ø Wertung{' '}
                                    <span className="font-mono text-slate-200 tabular-nums">
                                      {champ.avgRating.toFixed(1)}
                                    </span>
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Champion Telemetry Strip */}
                            <div className="grid grid-cols-4 gap-3 pt-4 border-t border-white/[0.08] tabular-nums">
                              <div>
                                <div className="text-[11px] text-slate-400">WM-Punkte</div>
                                <div className="font-mono text-xl sm:text-2xl font-bold text-[#FACC15] mt-0.5">
                                  {champ.points}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Rennsiege</div>
                                <div className="font-mono text-xl sm:text-2xl font-bold text-white mt-0.5">
                                  {champ.wins}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Podien</div>
                                <div className="font-mono text-xl sm:text-2xl font-bold text-slate-200 mt-0.5">
                                  {champ.podiums}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Poles / SR</div>
                                <div className="font-mono text-xl sm:text-2xl font-bold text-[#22D3EE] mt-0.5">
                                  {champ.poles} / {champ.fastestLaps}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* P2 Silver & P3 Bronze Runner-Up Rows */}
                        {runnerUps.length > 0 && (
                          <div className="border-t border-white/[0.08] bg-[#0A0D12]/65 divide-y divide-white/[0.06]">
                            {runnerUps.map((row, idx) => {
                              const rank = idx + 2;
                              const isSilver = rank === 2;
                              return (
                                <button
                                  key={row.driver.id}
                                  type="button"
                                  onClick={() => openDriverProfile(row.driver.id)}
                                  className="w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors text-left cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span
                                      className={`font-mono text-sm font-bold w-6 shrink-0 tabular-nums ${
                                        isSilver ? 'text-slate-200' : 'text-[#D97706]'
                                      }`}
                                    >
                                      P{rank}
                                    </span>
                                    <HelmetImage
                                      src={getDriverPortraitUrl(row.driver)}
                                      alt={row.driver.name}
                                      teamColor={row.team?.color}
                                      className="w-8 h-8 rounded-full"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <CountryFlag
                                          code={row.driver.countryCode}
                                          alt={row.driver.countryName}
                                          className="w-4 h-3"
                                        />
                                        <span className="text-sm font-medium text-white truncate">
                                          {row.driver.name}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-400 truncate">
                                        {isSilver ? 'Vize-Weltmeister' : 'WM-Dritter'}
                                        {row.team ? ` · ${row.team.name}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 tabular-nums">
                                    <div className="font-mono text-sm font-semibold text-white">
                                      {row.points} Pkt.
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400">
                                      {row.wins}S · {row.podiums}P
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Right 5 cols: Constructor World Champion (KWM) */}
                      <div className="lg:col-span-5 rounded-xl overflow-hidden bg-[#12161E] border border-white/10 flex flex-col justify-between">
                        <div>
                          <div
                            className="h-1 w-full"
                            style={{ backgroundColor: kwm?.team.color ?? '#06B6D4' }}
                          />

                          {kwm ? (
                            <div className="p-6 space-y-5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#22D3EE]">
                                  <Gauge className="w-4 h-4" />
                                  <span>Konstrukteurs-Weltmeister</span>
                                </span>
                                <span className="font-mono text-slate-400">{honor.divisionName}</span>
                              </div>

                              <div className="space-y-3">
                                <div>
                                  <h3 className="font-display text-3xl font-bold text-white leading-tight">
                                    {kwm.team.name}
                                  </h3>
                                  {kwm.drivers.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-400">
                                      {kwm.drivers.map((drv, dIdx) => (
                                        <React.Fragment key={drv.id}>
                                          {dIdx > 0 && <span aria-hidden="true">·</span>}
                                          <button
                                            type="button"
                                            onClick={() => openDriverProfile(drv.id)}
                                            className="hover:text-white transition-colors cursor-pointer"
                                          >
                                            {drv.name}
                                          </button>
                                        </React.Fragment>
                                      ))}
                                    </div>
                                  )}

                                  {/* Subtle, understated Teamchef credit for statistics */}
                                  {(() => {
                                    const editKey = `${honor.season.id}-${honor.division}-${kwm.team.id}`;
                                    const principalName = resolveSeasonPrincipal(kwm.team, honor.season.id);
                                    const matchedDriver = principalName ? findDriverByName(principalName) : undefined;
                                    const isEditing = editingPrincipalKey === editKey;

                                    if (!principalName && !isAdminMode) return null;

                                    return (
                                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                                        {isEditing ? (
                                          <form
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              void handleSaveSeasonPrincipal(kwm.team, honor.season.id);
                                            }}
                                            className="flex items-center gap-1.5 w-full max-w-[260px]"
                                          >
                                            <span className="shrink-0 text-slate-500">TC:</span>
                                            <input
                                              type="text"
                                              value={principalDraft}
                                              onChange={(e) => setPrincipalDraft(e.target.value)}
                                              placeholder="Teamchef-Name"
                                              autoFocus
                                              className="min-w-0 flex-1 bg-[#090C11] border border-white/15 rounded px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-[#22D3EE]"
                                            />
                                            <button
                                              type="submit"
                                              disabled={savingPrincipal}
                                              className="p-1 rounded text-emerald-400 hover:bg-white/5 cursor-pointer disabled:opacity-40"
                                              title="Speichern"
                                              aria-label="Teamchef speichern"
                                            >
                                              <Check className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingPrincipalKey(null);
                                                setPrincipalDraft('');
                                              }}
                                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                                              title="Abbrechen"
                                              aria-label="Abbrechen"
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          </form>
                                        ) : (
                                          <>
                                            <span>Teamchef:</span>
                                            {principalName ? (
                                              matchedDriver ? (
                                                <button
                                                  type="button"
                                                  onClick={() => openDriverProfile(matchedDriver.id)}
                                                  className="text-slate-300 hover:text-white transition-colors cursor-pointer truncate"
                                                >
                                                  {principalName}
                                                </button>
                                              ) : (
                                                <span className="text-slate-300 truncate">{principalName}</span>
                                              )
                                            ) : (
                                              <span className="text-slate-500 italic">nicht hinterlegt</span>
                                            )}
                                            {isAdminMode && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEditingPrincipalKey(editKey);
                                                  setPrincipalDraft(principalName);
                                                }}
                                                className="ml-0.5 p-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-white/5 transition-colors cursor-pointer"
                                                title={`Teamchef für ${honor.season.code} anpassen`}
                                                aria-label={`Teamchef für ${honor.season.code} anpassen`}
                                              >
                                                <Pencil className="w-2.5 h-2.5" />
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>

                                <ChampionCarRender team={kwm.team} />
                              </div>

                              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/[0.08] tabular-nums">
                                <div>
                                  <div className="text-[11px] text-slate-400">KWM-Punkte</div>
                                  <div className="font-mono text-xl font-bold text-white mt-0.5">
                                    {kwm.points}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[11px] text-slate-400">Siege</div>
                                  <div className="font-mono text-xl font-bold text-[#FACC15] mt-0.5">
                                    {kwm.wins}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[11px] text-slate-400">Podien</div>
                                  <div className="font-mono text-xl font-bold text-slate-200 mt-0.5">
                                    {kwm.podiums}
                                  </div>
                                </div>
                              </div>

                              {kwmRunners.length > 0 && (
                                <div className="pt-3 border-t border-white/[0.06] space-y-2">
                                  {kwmRunners.map((tRow, rIdx) => (
                                    <div
                                      key={tRow.team.id}
                                      className="flex items-center justify-between gap-2 text-xs tabular-nums"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className={`font-mono font-semibold w-5 shrink-0 ${
                                            rIdx === 0 ? 'text-slate-300' : 'text-[#D97706]'
                                          }`}
                                        >
                                          P{rIdx + 2}
                                        </span>
                                        <span className="text-slate-200 truncate">{tRow.team.name}</span>
                                      </div>
                                      <span className="font-mono text-slate-400 shrink-0">
                                        {tRow.points} Pkt.
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="p-6 text-xs text-slate-400">
                              Keine Konstrukteurswertung für diese Division hinterlegt.
                            </div>
                          )}
                        </div>

                        <div className="px-6 py-3.5 border-t border-white/[0.07] bg-[#0A0D12]/60 flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-400">
                            Vollständige Endtabelle {honor.season.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => openSeasonStandings(honor.season, honor.division)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22D3EE] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <span>WM-Tabelle öffnen</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 3. Ewiger Titel-Spiegel & All-Time Liga-Rekorde */}
      {(driverTitleBoard.length > 0 || allTimeRecords.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Titel-Spiegel */}
          <div className="lg:col-span-6 rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-6">
            <div className="pb-3 border-b border-white/[0.07]">
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
                <Medal className="w-5 h-5 text-[#EAB308]" />
                <span>Ewiger Titel-Spiegel</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Alle Weltmeistertitel nach Fahrern und Konstrukteuren über sämtliche archivierten Saisons.
              </p>
            </div>

            {driverTitleBoard.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">Fahrer-Weltmeister</div>
                <div className="divide-y divide-white/[0.06]">
                  {driverTitleBoard.map((entry, idx) => (
                    <button
                      key={entry.driver.id}
                      type="button"
                      onClick={() => openDriverProfile(entry.driver.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.025] rounded-lg px-2 -mx-2 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-slate-500 w-5 shrink-0 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <HelmetImage
                          src={getDriverPortraitUrl(entry.driver)}
                          alt={entry.driver.name}
                          teamColor={entry.team?.color}
                          className="w-8 h-8 rounded-full"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <CountryFlag
                              code={entry.driver.countryCode}
                              alt={entry.driver.countryName}
                              className="w-4 h-3"
                            />
                            <span className="text-sm font-semibold text-white truncate">
                              {entry.driver.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {entry.seasonsWon.join(' · ')}
                          </div>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#FACC15] shrink-0 tabular-nums">
                        <Crown className="w-3.5 h-3.5" />
                        <span>{entry.titles}×</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {teamTitleBoard.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                <div className="text-xs font-medium text-slate-400">Konstrukteurs-Weltmeister</div>
                <div className="divide-y divide-white/[0.06]">
                  {teamTitleBoard.map((entry, idx) => (
                    <div
                      key={entry.team.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-slate-500 w-5 shrink-0 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{entry.team.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {entry.seasonsWon.join(' · ')}
                          </div>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#22D3EE] shrink-0 tabular-nums">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>{entry.titles}×</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {principalTitleBoard.length > 0 && (
              <div className="space-y-1.5 pt-3 border-t border-white/[0.06]">
                <div className="text-[11px] font-medium text-slate-500">
                  Teamchef-Statistik (KWM-Titel)
                </div>
                <div className="divide-y divide-white/[0.04]">
                  {principalTitleBoard.map((entry) => {
                    const matchedDriver = findDriverByName(entry.name);
                    return (
                      <div
                        key={entry.name}
                        className="py-1.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          {matchedDriver ? (
                            <button
                              type="button"
                              onClick={() => openDriverProfile(matchedDriver.id)}
                              className="text-slate-300 hover:text-white transition-colors font-medium truncate block text-left cursor-pointer"
                            >
                              {entry.name}
                            </button>
                          ) : (
                            <div className="text-slate-300 font-medium truncate">{entry.name}</div>
                          )}
                          <div className="text-[11px] text-slate-500 truncate">
                            {entry.details.join(' · ')}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-slate-400 shrink-0 tabular-nums">
                          {entry.titles}×
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* All-Time Rekorde */}
          <div className="lg:col-span-6 rounded-xl bg-[#12161E] border border-white/8 p-6 space-y-5">
            <div className="pb-3 border-b border-white/[0.07]">
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
                <Flag className="w-5 h-5 text-[#22D3EE]" />
                <span>Ewige Liga-Rekorde</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Saisonübergreifende Bestmarken aus allen gewerteten Rennen der Ligageschichte.
              </p>
            </div>

            {allTimeRecords.length === 0 ? (
              <div className="py-6 text-xs text-slate-400">
                Noch keine gewerteten Rennergebnisse vorhanden.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {allTimeRecords.map((rec) => (
                  <button
                    key={rec.label}
                    type="button"
                    onClick={() => openDriverProfile(rec.driver.id)}
                    className="w-full py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.025] rounded-lg px-2 -mx-2 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <HelmetImage
                        src={getDriverPortraitUrl(rec.driver)}
                        alt={rec.driver.name}
                        teamColor={rec.team?.color}
                        className="w-10 h-10 rounded-full"
                      />
                      <div className="min-w-0">
                        <div className="text-xs text-slate-400">{rec.label}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <CountryFlag
                            code={rec.driver.countryCode}
                            alt={rec.driver.countryName}
                            className="w-4 h-3"
                          />
                          <span className="text-sm font-semibold text-white truncate">
                            {rec.driver.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{rec.detail}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-mono text-2xl font-bold text-[#FACC15] leading-none">
                        {rec.value}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 mt-1">{rec.unit}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Active Season Callout */}
      {activeSeasons.length > 0 && (
        <section className="rounded-xl bg-[#0D1318] border border-white/8 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-slate-300">
            <span className="font-semibold text-white">
              {activeSeasons.map((s) => s.name).join(', ')}
            </span>{' '}
            läuft aktuell — sobald die Saison abgeschlossen und archiviert wird, ziehen die neuen Weltmeister automatisch hier in die Hall of Fame ein.
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveSeasonId(activeSeasons[0].id);
              setRoute('standings');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Zur laufenden Fahrer-WM</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}
    </div>
  );
};
