import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Cake, Calendar, CheckCircle2, ChevronRight, Clock, Crown, MapPin, Sparkles, TrendingUp, Trophy, Users } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  countryCodeToFlag,
  formatCurrency,
  formatDateDE,
  formatDateTimeDE,
  formatMarketValue,
  getConstructorStandings,
  getDriverBirthdayInfo,
  getDriverStandings,
  isDriverActiveInSeason,
  isPastRegistrationDeadline,
  resolvePublicUrl,
} from '../lib/calculations';
import { getTrackLayout } from '../lib/trackLayouts';
import { Race } from '../lib/types';
import { CountryFlag, DivisionSelector, DriverCarVisual, getDriverPortraitUrl, HelmetImage, TeamColorBar } from './SharedUI';

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLiveOrPast: boolean;
}

function getCountdownParts(dateIso: string, timeStr?: string): CountdownParts {
  const cleanTime = (timeStr && /^\d{1,2}:\d{2}$/.test(timeStr.trim()) ? timeStr.trim() : '20:00');
  const [hh, mm] = cleanTime.split(':').map((n) => Number(n));
  const [year, month, day] = dateIso.split('-').map((n) => Number(n));
  if (!year || !month || !day) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isLiveOrPast: true };
  }
  const target = new Date(year, month - 1, day, hh || 20, mm || 0, 0).getTime();
  const diff = target - Date.now();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isLiveOrPast: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, isLiveOrPast: false };
}

function normalizeTrackKey(str?: string): string {
  return (str ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSameTrack(a: Race, b: Race): boolean {
  const ta = normalizeTrackKey(a.track);
  const tb = normalizeTrackKey(b.track);
  if (ta && tb && ta === tb) return true;
  const na = normalizeTrackKey(a.name);
  const nb = normalizeTrackKey(b.name);
  if (na && nb && na === nb) return true;
  const layoutA = getTrackLayout(a.track, a.name, a.countryCode);
  const layoutB = getTrackLayout(b.track, b.name, b.countryCode);
  return layoutA.id !== 'generic' && layoutA.id === layoutB.id;
}

export const DashboardView: React.FC = () => {
  const {
    activeSeason,
    seasons,
    hasMultipleDivisions,
    selectedDivision,
    races,
    raceRegistrations,
    drivers,
    teams,
    licenses,
    penalties,
    setRoute,
    openDriverProfile,
  } = useLeague();

  const [trackImgFailed, setTrackImgFailed] = useState(false);

  const seasonRaces = useMemo(
    () => races.filter((r) => r.seasonId === activeSeason.id),
    [races, activeSeason.id]
  );

  // Next upcoming race in active season (earliest date)
  const nextRace = useMemo(() => {
    const upcoming = seasonRaces
      .filter((r) => r.status === 'upcoming')
      .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round);
    return upcoming[0] ?? null;
  }, [seasonRaces]);

  const completedRoundsCount = useMemo(() => {
    const completed = seasonRaces.filter((r) => r.status === 'completed');
    return new Set(completed.map((r) => r.round)).size;
  }, [seasonRaces]);

  // Active season is finished when it has completed races and no upcoming races left
  const isActiveSeasonFinished = nextRace === null && completedRoundsCount > 0;

  // Hero race only shown when the active season has an upcoming race
  const heroRaceInfo = useMemo(() => {
    if (nextRace) {
      return { race: nextRace, sourceLabel: `Nächstes Rennen · Runde ${nextRace.round}` };
    }
    return null;
  }, [nextRace]);

  const heroRace = heroRaceInfo?.race ?? null;

  const heroTrackLayout = useMemo(
    () => (heroRace ? getTrackLayout(heroRace.track, heroRace.name, heroRace.countryCode) : null),
    [heroRace]
  );

  const heroTrackImageSrc = heroRace?.trackImageUrl || heroTrackLayout?.imageUrl || '';

  useEffect(() => {
    setTrackImgFailed(false);
  }, [heroRace?.id, heroTrackImageSrc]);

  // Live countdown timer (ticks every second for upcoming races)
  const [countdown, setCountdown] = useState<CountdownParts>(() =>
    heroRace ? getCountdownParts(heroRace.date, heroRace.time) : { days: 0, hours: 0, minutes: 0, seconds: 0, isLiveOrPast: true }
  );

  useEffect(() => {
    if (!heroRace || heroRace.status !== 'upcoming') return;
    const update = () => setCountdown(getCountdownParts(heroRace.date, heroRace.time));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [heroRace]);

  // Automatic lookup: Last winner(s) on this track across all seasons
  const lastTrackWinners = useMemo(() => {
    if (!heroRace) return [];
    const matchingCompleted = races
      .filter(
        (r) =>
          r.status === 'completed' &&
          r.results.length > 0 &&
          (heroRace.status === 'upcoming' || r.id !== heroRace.id) &&
          isSameTrack(r, heroRace)
      )
      .sort((a, b) => b.date.localeCompare(a.date) || a.division - b.division);

    if (matchingCompleted.length === 0) return [];
    const latestDate = matchingCompleted[0].date;
    const latestOnTrack = matchingCompleted.filter((r) => r.date === latestDate);

    return latestOnTrack
      .map((r) => {
        const winnerEntry = r.results.find((res) => !res.dnf && !res.dsq && res.finishPos === 1) ?? r.results[0];
        if (!winnerEntry) return null;
        const drv = drivers.find((d) => d.id === winnerEntry.driverId);
        const tm = teams.find((t) => t.id === winnerEntry.teamId);
        const sObj = seasons.find((s) => s.id === r.seasonId);
        return {
          race: r,
          seasonCode: sObj?.code ?? r.seasonId,
          division: r.division,
          driverId: winnerEntry.driverId,
          driverName: drv?.name ?? winnerEntry.driverId,
          driverCountry: drv?.countryCode,
          teamName: tm?.shortName ?? tm?.name ?? 'Free Agent',
          teamColor: tm?.color ?? '#22D3EE',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [heroRace, races, drivers, teams, seasons]);

  // Next upcoming race per division for registration overview
  const upcomingByDivision = useMemo(() => {
    const divisions = Array.from({ length: activeSeason.divisionCount }, (_, i) => i + 1);
    return divisions
      .map((div) => {
        const upcoming = seasonRaces
          .filter((r) => r.status === 'upcoming' && (!hasMultipleDivisions || r.division === div))
          .sort((a, b) => a.date.localeCompare(b.date) || a.round - b.round);
        const targetRace = upcoming[0] ?? null;
        if (!targetRace) return null;
        const regs = raceRegistrations.filter(
          (reg) => reg.raceId === targetRace.id && reg.status === 'Angemeldet'
        );
        return {
          division: div,
          divisionName: activeSeason.divisionNames[div - 1] || `Division ${div}`,
          race: targetRace,
          registrations: regs,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [seasonRaces, raceRegistrations, activeSeason, hasMultipleDivisions]);

  // Latest completed race per division (dynamically adapts to divisionCount)
  const lastRacesByDivision = useMemo(() => {
    const divisions = Array.from({ length: activeSeason.divisionCount }, (_, i) => i + 1);
    return divisions
      .map((div) => {
        const completed = seasonRaces
          .filter((r) => r.status === 'completed' && (!hasMultipleDivisions || r.division === div))
          .sort((a, b) => b.round - a.round || b.date.localeCompare(a.date));
        return {
          division: div,
          divisionName: activeSeason.divisionNames[div - 1] || `Division ${div}`,
          race: completed[0] ?? null,
        };
      })
      .filter((item) => item.race !== null);
  }, [seasonRaces, activeSeason, hasMultipleDivisions]);

  const effectiveDivision =
    hasMultipleDivisions && selectedDivision !== 'all' ? selectedDivision : hasMultipleDivisions ? 1 : undefined;

  const driverStandings = useMemo(
    () =>
      getDriverStandings(activeSeason.id, races, drivers, teams, effectiveDivision, licenses, penalties, {
        archivedSeason: activeSeason.status === 'archived',
      }).slice(0, 6),
    [activeSeason.id, activeSeason.status, races, drivers, teams, effectiveDivision, licenses, penalties]
  );

  const constructorStandings = useMemo(
    () => getConstructorStandings(activeSeason.id, races, drivers, teams, effectiveDivision).slice(0, 6),
    [activeSeason.id, races, drivers, teams, effectiveDivision]
  );

  const topGainers = useMemo(() => {
    return drivers
      .filter((d) => !d.isBlankProfile && isDriverActiveInSeason(d))
      .map((d) => {
        const hist = d.marketHistory.filter((h) => h.seasonId === activeSeason.id);
        const gain =
          hist.length >= 2
            ? hist[hist.length - 1].value - hist[0].value
            : d.marketHistory[d.marketHistory.length - 1]?.delta ?? 0;
        return { driver: d, gain };
      })
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 5);
  }, [drivers, activeSeason.id]);

  const heroTop3Drivers = useMemo(() => driverStandings.slice(0, 3), [driverStandings]);
  const heroTop3Constructors = useMemo(() => constructorStandings.slice(0, 3), [constructorStandings]);

  const activeDivisionLabel = hasMultipleDivisions
    ? activeSeason.divisionNames[(effectiveDivision ?? 1) - 1] ?? `Division ${effectiveDivision ?? 1}`
    : 'Gesamtwertung';

  // Automatic Birthday Celebrations & 7-Day Reminders (strictly opt-in via showBirthdayOnProfile)
  const { todayBirthdays, upcomingBirthdays } = useMemo(() => {
    const todayList: Array<{ driver: (typeof drivers)[number]; info: NonNullable<ReturnType<typeof getDriverBirthdayInfo>> }> = [];
    const upcomingList: Array<{ driver: (typeof drivers)[number]; info: NonNullable<ReturnType<typeof getDriverBirthdayInfo>> }> = [];
    drivers.forEach((drv) => {
      if (drv.archived || !drv.showBirthdayOnProfile || !drv.birthDate) return;
      const info = getDriverBirthdayInfo(drv.birthDate);
      if (!info) return;
      if (info.isToday) {
        todayList.push({ driver: drv, info });
      } else if (info.daysUntil >= 1 && info.daysUntil <= 7) {
        upcomingList.push({ driver: drv, info });
      }
    });
    upcomingList.sort((a, b) => a.info.daysUntil - b.info.daysUntil || a.driver.name.localeCompare(b.driver.name));
    return { todayBirthdays: todayList, upcomingBirthdays: upcomingList };
  }, [drivers]);

  return (
    <div className="space-y-8">
      {/* 0. Automatic Birthday Celebration Banner & Upcoming Reminders */}
      {todayBirthdays.length > 0 && (
        <section className="relative overflow-hidden rounded-xl border border-[#EAB308]/45 bg-gradient-to-r from-[#1A1508] via-[#12161E] to-[#081A20] p-5 sm:p-6">
          <div
            className="absolute -left-16 -top-16 w-64 h-64 rounded-full bg-[#EAB308]/12 blur-3xl pointer-events-none"
            aria-hidden="true"
          />
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EAB308]/18 border border-[#EAB308]/45 flex items-center justify-center shrink-0">
                  <Cake className="w-5 h-5 text-[#FACC15]" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDE047]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Geburtstag im Fahrerfeld</span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                    {todayBirthdays.length === 1
                      ? `Happy Birthday, ${todayBirthdays[0].driver.name}!`
                      : `Happy Birthday an unsere Geburtstagskinder!`}
                  </h2>
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl">
              Das gesamte Fahrerfeld gratuliert herzlich zum Geburtstag und wünscht alles Gute, Gesundheit und immer eine schnelle Runde auf der Strecke!
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {todayBirthdays.map(({ driver: bDriver, info }) => {
                const bTeam = teams.find((t) => t.id === bDriver.teamId);
                return (
                  <button
                    key={bDriver.id}
                    type="button"
                    onClick={() => openDriverProfile(bDriver.id)}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[#080C10]/85 border border-[#EAB308]/35 hover:border-[#FACC15] transition-colors text-left cursor-pointer"
                  >
                    <HelmetImage
                      src={getDriverPortraitUrl(bDriver)}
                      alt={bDriver.name}
                      className="w-11 h-11 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <CountryFlag code={bDriver.countryCode} alt={bDriver.countryName} className="w-4 h-3" />
                        <span className="font-semibold text-sm text-white truncate">{bDriver.name}</span>
                        <span className="font-mono text-xs text-[#FDE047]">#{bDriver.number}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {bTeam ? bTeam.name : 'Free Agent'}
                        {info.turningAge ? ` · wird heute ${info.turningAge} Jahre` : ` · ${info.formattedShort}`}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#FACC15] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {upcomingBirthdays.length > 0 && (
        <section className="rounded-xl bg-[#0D1318] border border-white/[0.08] px-4 py-3 flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FACC15] shrink-0">
            <Cake className="w-4 h-4" />
            <span>Geburtstags-Erinnerung:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {upcomingBirthdays.map(({ driver: uDriver, info }) => (
              <button
                key={uDriver.id}
                type="button"
                onClick={() => openDriverProfile(uDriver.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#080C10] border border-white/10 hover:border-[#EAB308]/50 text-xs text-slate-200 transition-colors cursor-pointer"
              >
                <CountryFlag code={uDriver.countryCode} alt={uDriver.countryName} className="w-4 h-2.5" />
                <span className="font-medium text-white">{uDriver.name}</span>
                <span className="text-slate-400 font-mono text-[11px]">
                  {info.formattedShort} ({info.daysUntil === 1 ? 'morgen' : `in ${info.daysUntil} Tagen`})
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 1. Hero Banner: Finished Season Top 3 FWM & KWM OR Next Upcoming Race with Track Layout & Countdown */}
      {isActiveSeasonFinished ? (
        <section className="relative overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#0F141D] via-[#0B1018] to-[#080B10]">
          <div
            className="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-[#EAB308]/8 blur-3xl pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative z-10 p-6 sm:p-8 space-y-6">
            {/* Hero Header Row */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#EAB308]">
                  <span>{activeSeason.name} · Saisonabschluss</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-300 font-mono tabular-nums">
                    {completedRoundsCount} Runden absolviert
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-[#22D3EE]">{activeDivisionLabel}</span>
                </div>
                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white mt-1.5 [text-wrap:balance]">
                  Top 3 Meisterschaft · {activeSeason.code}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {hasMultipleDivisions && (
                  <DivisionSelector
                    allowAll={false}
                    value={selectedDivision === 'all' ? 1 : selectedDivision}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setRoute('standings')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-white/15 bg-[#0A0D12]/70 text-white hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Gesamttabelle</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Side-by-Side Top 3 Fahrer-WM & Top 3 Konstrukteurs-WM */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Top 3 Fahrer-WM */}
              <div className="rounded-xl bg-[#090D13]/90 border border-white/[0.08] p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 pb-3.5 mb-3 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#EAB308]" />
                    <h2 className="font-display text-xl font-bold text-white">
                      Top 3 Fahrer-WM
                    </h2>
                    <span className="text-xs text-slate-400">· {activeDivisionLabel}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoute('standings')}
                    className="text-xs font-medium text-[#22D3EE] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Alle Plätze
                  </button>
                </div>

                <div className="divide-y divide-white/[0.06] flex-1 flex flex-col justify-between">
                  {heroTop3Drivers.map((row, idx) => {
                    const rankColor =
                      idx === 0
                        ? 'text-[#EAB308]'
                        : idx === 1
                          ? 'text-slate-200'
                          : 'text-[#D97706]';
                    return (
                      <button
                        key={row.driver.id}
                        type="button"
                        onClick={() => openDriverProfile(row.driver.id)}
                        className="w-full py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4 hover:bg-white/[0.025] -mx-2 px-2 rounded-lg transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className={`font-display text-3xl font-bold w-9 tabular-nums shrink-0 ${rankColor}`}>
                            P{row.position}
                          </span>
                          <HelmetImage
                            src={getDriverPortraitUrl(row.driver)}
                            alt={`Profil von ${row.driver.name}`}
                            teamColor={row.team?.color}
                            className="w-11 h-11 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-base font-semibold text-white truncate">
                              <CountryFlag
                                code={row.driver.countryCode}
                                alt={row.driver.countryName}
                                className="w-5 h-3.5 shrink-0"
                              />
                              <span className="truncate">{row.driver.name}</span>
                              {idx === 0 && (
                                <span className="text-[11px] font-medium text-[#EAB308] shrink-0">
                                  Champion
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 truncate tabular-nums">
                              <TeamColorBar color={row.team?.color ?? '#64748B'} className="w-1 h-3 rounded-full shrink-0" />
                              <span className="truncate">{row.team?.name ?? 'Free Agent'}</span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{row.wins} Siege</span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{row.podiums} Podien</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className={`text-xl font-bold ${idx === 0 ? 'text-[#EAB308]' : 'text-white'}`}>
                            {row.points}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {idx === 0 ? 'Punkte' : `−${row.gapToLeader} Pkt`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Top 3 Konstrukteurs-WM */}
              <div className="rounded-xl bg-[#090D13]/90 border border-white/[0.08] p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 pb-3.5 mb-3 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#22D3EE]" />
                    <h2 className="font-display text-xl font-bold text-white">
                      Top 3 Konstrukteurs-WM
                    </h2>
                    <span className="text-xs text-slate-400">· {activeDivisionLabel}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoute('constructors')}
                    className="text-xs font-medium text-[#22D3EE] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Alle Teams
                  </button>
                </div>

                <div className="divide-y divide-white/[0.06] flex-1 flex flex-col justify-between">
                  {heroTop3Constructors.map((row, idx) => {
                    const rankColor =
                      idx === 0
                        ? 'text-[#EAB308]'
                        : idx === 1
                          ? 'text-slate-200'
                          : 'text-[#D97706]';
                    return (
                      <button
                        key={row.team.id}
                        type="button"
                        onClick={() => setRoute('constructors')}
                        className="w-full py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4 hover:bg-white/[0.025] -mx-2 px-2 rounded-lg transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className={`font-display text-3xl font-bold w-9 tabular-nums shrink-0 ${rankColor}`}>
                            P{row.position}
                          </span>
                          <TeamColorBar color={row.team.color} className="w-1 h-9 rounded-full shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-base font-semibold text-white truncate">
                              <span className="truncate">{row.team.name}</span>
                              {idx === 0 && (
                                <span className="text-[11px] font-medium text-[#EAB308] shrink-0">
                                  KWM-Sieger
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 truncate tabular-nums">
                              {row.team.principal && (
                                <>
                                  <span className="truncate">TC: {row.team.principal}</span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span className="shrink-0">{row.wins} Siege</span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{row.podiums} Podien</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="hidden sm:block w-24">
                            <DriverCarVisual team={row.team} status="Teamfahrer" variant="table" />
                          </div>
                          <div className="text-right font-mono tabular-nums min-w-[56px]">
                            <div className={`text-xl font-bold ${idx === 0 ? 'text-[#EAB308]' : 'text-white'}`}>
                              {row.points}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {idx === 0 ? 'Punkte' : `−${row.gapToLeader} Pkt`}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#0D131D] via-[#0B1018] to-[#080B10]">
        {/* Subtle technical grid texture */}
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #22D3EE 1px, transparent 1px), linear-gradient(to bottom, #22D3EE 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
          aria-hidden="true"
        />
        <div
          className="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-[#06B6D4]/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-6 lg:gap-8 items-center">
          {/* Left: Race Header, Countdown & Last Track Winner */}
          <div className="space-y-5 min-w-0">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#22D3EE] font-medium mb-2">
                <span>{heroRaceInfo?.sourceLabel ?? activeSeason.name}</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-slate-300">
                  {activeSeason.divisionCount === 1
                    ? 'Gesamtwertung'
                    : `${activeSeason.divisionCount} Divisionen`}
                </span>
              </div>

              {heroRace ? (
                <>
                  <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white [text-wrap:balance] flex flex-wrap items-center gap-3">
                    <CountryFlag code={heroRace.countryCode} alt={heroRace.countryCode} className="w-9 h-6 rounded-xs shrink-0" />
                    <span>{heroRace.name}</span>
                  </h1>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-slate-200">
                      <MapPin className="w-3.5 h-3.5 text-[#22D3EE]" />
                      {heroRace.track}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-white">
                      {formatDateDE(heroRace.date)} · {heroRace.time ?? '20:00'} Uhr
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-slate-400">
                      {heroRace.laps} Rd. ({heroRace.distanceKm} km)
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white">
                    {activeSeason.name}
                  </h1>
                  <p className="mt-2 text-sm text-slate-300">
                    {activeSeason.description || 'Noch keine Rennen im Kalender eingetragen.'}
                  </p>
                </>
              )}
            </div>

            {/* Live Countdown Timer (when upcoming) */}
            {heroRace && heroRace.status === 'upcoming' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-slate-400 font-medium">
                  <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>{countdown.isLiveOrPast ? 'Rennstart erreicht' : 'Countdown bis Rennstart'}</span>
                </div>
                {countdown.isLiveOrPast ? (
                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-xs font-semibold text-[#4ADE80]">
                    <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-pulse" />
                    <span>Rennwochenende läuft / Ergebnisse ausstehend</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2 sm:gap-3 max-w-md tabular-nums">
                    {[
                      { label: 'Tage', value: String(countdown.days).padStart(2, '0') },
                      { label: 'Std', value: String(countdown.hours).padStart(2, '0') },
                      { label: 'Min', value: String(countdown.minutes).padStart(2, '0') },
                      { label: 'Sek', value: String(countdown.seconds).padStart(2, '0') },
                    ].map((unit) => (
                      <div
                        key={unit.label}
                        className="rounded-lg bg-[#070A0F]/90 border border-white/10 px-3 py-2.5 text-center"
                      >
                        <div className="font-mono text-2xl sm:text-3xl font-bold text-white leading-none">
                          {unit.value}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">
                          {unit.label}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Last Winner on this Track */}
            {heroRace && (
              <div className="rounded-lg bg-[#070A0F]/80 border border-white/10 px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.12em] text-[#EAB308] font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Letzter Sieger auf dieser Strecke</span>
                  </span>
                  {lastTrackWinners[0] && (
                    <span className="font-mono text-slate-400 normal-case tracking-normal font-normal">
                      Saison {lastTrackWinners[0].seasonCode} · {formatDateDE(lastTrackWinners[0].race.date)}
                    </span>
                  )}
                </div>
                {lastTrackWinners.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {lastTrackWinners.map((w) => (
                      <button
                        key={`${w.race.id}-${w.driverId}`}
                        type="button"
                        onClick={() => openDriverProfile(w.driverId)}
                        className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#12161E] border border-white/10 hover:border-[#EAB308]/45 transition-colors text-left cursor-pointer"
                      >
                        <TeamColorBar color={w.teamColor} className="w-1 h-5 rounded-full shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                            {lastTrackWinners.length > 1 && (
                              <span className="font-mono text-[10px] text-[#22D3EE]">Div {w.division}</span>
                            )}
                            {w.driverCountry && (
                              <CountryFlag code={w.driverCountry} alt={w.driverCountry} className="w-4 h-3" />
                            )}
                            <span className="truncate">{w.driverName}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">{w.teamName}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">
                    Für diese Strecke liegt noch kein früheres Rennergebnis im Archiv vor.
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setRoute(nextRace ? 'calendar' : 'archive')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>{nextRace ? 'Zum Rennkalender' : 'Zum Saisonarchiv'}</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('races')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-white/15 bg-[#0A0D12]/60 text-white hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Alle Ergebnisse</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right: Track Layout Visual Card */}
          {heroRace && heroTrackLayout && (
            <div className="rounded-xl bg-[#070A0F]/85 border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono uppercase tracking-wider text-[#22D3EE]">
                  Streckenlayout
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {heroTrackLayout.turns} Kurven · {heroTrackLayout.lengthKm.toFixed(3)} km
                </span>
              </div>

              {heroTrackImageSrc && !trackImgFailed ? (
                <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#05070B]">
                  <img
                    src={resolvePublicUrl(heroTrackImageSrc)}
                    alt={`Streckenlayout ${heroRace.track}`}
                    onError={() => setTrackImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="relative h-44 sm:h-52 w-full flex items-center justify-center">
                  <svg
                    viewBox={heroTrackLayout.viewBox}
                    role="img"
                    aria-label={`Streckenlayout ${heroRace.track}`}
                    className="w-full h-full max-h-52 overflow-visible"
                  >
                    <defs>
                      <filter id="trackGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                    </defs>
                    {/* Outer asphalt halo */}
                    <path
                      d={heroTrackLayout.path}
                      fill="none"
                      stroke="rgba(34,211,238,0.20)"
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Main racing line */}
                    <path
                      d={heroTrackLayout.path}
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#trackGlow)"
                    />
                    {/* Crisp inner white centerline */}
                    <path
                      d={heroTrackLayout.path}
                      fill="none"
                      stroke="#F8FAFC"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.85"
                    />
                    {/* Start / Finish marker */}
                    <circle
                      cx={heroTrackLayout.startPoint[0]}
                      cy={heroTrackLayout.startPoint[1]}
                      r="5.5"
                      fill="#EF4444"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                  </svg>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/8 text-[11px]">
                <span className="text-slate-300 font-medium truncate">{heroRace.track}</span>
                {!(heroTrackImageSrc && !trackImgFailed) && (
                  <span className="inline-flex items-center gap-1.5 text-slate-400 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-[#EF4444] inline-block" />
                    Start / Ziel
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        </section>
      )}

      {/* 1b. Registered Drivers for Next Upcoming Race */}
      {upcomingByDivision.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-[#22C55E]" />
                <span>Angemeldete Fahrer · Nächstes Rennen</span>
              </h2>
              <p className="text-xs text-slate-400">
                Anmeldungen durch die jeweiligen Teamchefs (eigene Fahrer &amp; Leihfahrer)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setRoute('registrations')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#06B6D4]/12 border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/22 transition-colors cursor-pointer"
              >
                <span>Zur Anmelde-Übersicht</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRoute('teams')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0D1318] border border-[#22C55E]/40 text-[#4ADE80] hover:bg-[#22C55E]/10 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Fahrer bei Teams anmelden</span>
              </button>
            </div>
          </div>

          <div
            className={`grid gap-5 ${
              upcomingByDivision.length > 1 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {upcomingByDivision.map(({ division, divisionName, race, registrations }) => {
              const deadlinePassed = isPastRegistrationDeadline(race.registrationDeadline);
              return (
                <div
                  key={`reg-${division}-${race.id}`}
                  className="rounded-xl bg-[#0D1318] border border-white/[0.08] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        {hasMultipleDivisions && (
                          <>
                            <span className="text-[#22D3EE] font-medium">{divisionName}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-mono">Runde {race.round}</span>
                        <span aria-hidden="true">·</span>
                        <span>{race.name}</span>
                      </div>
                      {race.registrationDeadline && (
                        <div
                          className={`inline-flex items-center gap-1.5 text-[11px] font-mono ${
                            deadlinePassed ? 'text-[#F59E0B]' : 'text-slate-400'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>
                            An-/Abmeldeschluss: {formatDateTimeDE(race.registrationDeadline)}
                            {deadlinePassed ? ' (abgelaufen)' : ''}
                          </span>
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#4ADE80]">
                      {registrations.length} angemeldet
                    </span>
                  </div>

                  {registrations.length === 0 ? (
                    <div className="text-xs text-slate-500 py-3">
                      Noch keine Fahrer für dieses Rennen angemeldet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {registrations.map((reg) => {
                        const drv = drivers.find((d) => d.id === reg.driverId);
                        const tm = teams.find((t) => t.id === reg.teamId);
                        if (!drv) return null;
                        const isLate = Boolean(
                          reg.isLate || isPastRegistrationDeadline(race.registrationDeadline, reg.updatedAt)
                        );
                        return (
                          <button
                            key={reg.id}
                            type="button"
                            onClick={() => openDriverProfile(drv.id)}
                            className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#090D12] border hover:border-[#06B6D4]/45 transition-colors text-left cursor-pointer ${
                              isLate ? 'border-[#F59E0B]/40' : 'border-white/[0.07]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <TeamColorBar color={tm?.color ?? '#64748B'} className="w-1 h-7 rounded-full shrink-0" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
                                  <span className="font-mono text-slate-400">#{drv.number}</span>
                                  <CountryFlag code={drv.countryCode} alt={drv.countryName} className="w-5 h-3.5" />
                                  <span className="truncate">{drv.name}</span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {tm?.shortName ?? 'Team'}
                                  {tm?.principal ? ` · ${tm.principal}` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              {reg.isLoan ? (
                                <div className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#EAB308]/15 border border-[#EAB308]/35 text-[#FDE047]">
                                  Leihfahrer
                                </div>
                              ) : (
                                <div className="text-[10px] font-mono text-[#4ADE80]">
                                  Startklar
                                </div>
                              )}
                              {isLate && (
                                <div
                                  title="Nach An-/Abmeldeschluss gemeldet"
                                  className="inline-flex items-center justify-end gap-1 text-[10px] font-mono text-[#F59E0B]"
                                >
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>Spät</span>
                                </div>
                              )}
                              {reg.paymentAmount && reg.paymentAmount > 0 ? (
                                <div className="text-[10px] font-mono text-slate-400">
                                  {formatCurrency(reg.paymentAmount)}
                                </div>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Last Completed Race Podiums (Dynamic per Division Count) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Letztes Rennen
            </h2>
            <p className="text-xs text-slate-400">
              {hasMultipleDivisions
                ? `Automatische Aufteilung für ${activeSeason.divisionCount} aktive Divisionen`
                : 'Einzelne Gesamtwertung ohne Divisions-Aufteilung'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('races')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#22D3EE] hover:text-white transition-colors self-start sm:self-auto cursor-pointer"
          >
            <span>Detaillierte Rennergebnisse</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {lastRacesByDivision.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#12161E] p-8 text-center text-sm text-slate-400">
            Für {activeSeason.name} wurden noch keine abgeschlossenen Rennen eingetragen.
          </div>
        ) : (
          <div
            className={`grid gap-6 ${
              lastRacesByDivision.length > 1 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {lastRacesByDivision.map(({ division, divisionName, race }) => {
              if (!race) return null;
              const podium = race.results.slice(0, 3);
              const dotdEntry =
                race.results.find((r) => r.driverId === race.dotdDriverId) ??
                race.results.find((r) => r.dotd) ??
                podium[0];
              const dotdDriver = drivers.find((d) => d.id === dotdEntry?.driverId);
              const dotdTeam = teams.find((t) => t.id === dotdDriver?.teamId);

              return (
                <div
                  key={`${division}-${race.id}`}
                  className="rounded-xl bg-[#12161E] border border-white/8 p-5 sm:p-6 flex flex-col gap-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/8">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                        {hasMultipleDivisions && (
                          <>
                            <span className="text-[#22D3EE] font-medium">{divisionName}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-mono">Runde {race.round}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatDateDE(race.date)}</span>
                      </div>
                      <h3 className="font-display text-2xl font-bold text-white mt-0.5">
                        {countryCodeToFlag(race.countryCode)} {race.name}
                      </h3>
                    </div>
                    {race.settingsSnapshot && (
                      <div className="text-right text-[11px] font-mono text-slate-400">
                        <div>Snapshot v{race.settingsSnapshot.version}</div>
                        <div className={race.settingsSnapshot.realisticPerformance ? 'text-[#EAB308]' : 'text-slate-400'}>
                          Realistisch: {race.settingsSnapshot.realisticPerformance ? 'JA' : 'NEIN'}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Podium P1 / P2 / P3 */}
                  <div className="divide-y divide-white/6">
                    {podium.map((entry, idx) => {
                      const drv = drivers.find((d) => d.id === entry.driverId);
                      const tm = teams.find((t) => t.id === entry.teamId);
                      const posColor =
                        idx === 0
                          ? 'text-[#EAB308]'
                          : idx === 1
                            ? 'text-slate-200'
                            : 'text-[#D97706]';
                      return (
                        <button
                          key={entry.driverId}
                          type="button"
                          onClick={() => drv && openDriverProfile(drv.id)}
                          className="w-full py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4 hover:bg-white/[0.02] -mx-2 px-2 rounded-lg transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`font-display text-2xl font-bold w-8 tabular-nums shrink-0 ${posColor}`}>
                              P{entry.finishPos}
                            </span>
                            <TeamColorBar color={tm?.color ?? '#64748B'} className="w-1 h-7 rounded-full" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-sm font-medium text-white truncate">
                                {drv ? (
                                  <>
                                    <CountryFlag code={drv.countryCode} alt={drv.countryName} className="w-5 h-3.5" />
                                    <span className="truncate">{drv.name}</span>
                                  </>
                                ) : (
                                  entry.driverId
                                )}
                              </div>
                              <div className="text-xs text-slate-400 truncate">
                                {tm?.name ?? 'Free Agent'} · Grid P{entry.gridPos}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className="text-sm font-semibold text-white">{entry.points} Pkt</div>
                            <div className="text-[11px] text-slate-400">
                              {entry.timeGap} · {entry.performanceScore.toFixed(1)} RTG
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Fahrer des Tages Tile */}
                  {dotdDriver && dotdEntry && (
                    <button
                      type="button"
                      onClick={() => openDriverProfile(dotdDriver.id)}
                      className="pt-4 border-t border-white/8 flex items-center justify-between gap-4 text-left hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <HelmetImage
                          src={getDriverPortraitUrl(dotdDriver)}
                          alt={`Profil von ${dotdDriver.name}`}
                          teamColor={dotdTeam?.color}
                          className="w-12 h-12"
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#EAB308]">
                            Fahrer des Tages
                          </div>
                          <div className="text-sm font-semibold text-white truncate">
                            #{dotdDriver.number} {dotdDriver.name}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {dotdTeam?.name ?? 'Free Agent'} · P{dotdEntry.gridPos} → P{dotdEntry.finishPos}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs text-slate-400">Rating</div>
                        <div className="text-lg font-semibold text-[#22D3EE]">
                          {dotdEntry.performanceScore.toFixed(1)}
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Compact Standings & Market Gainers */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Meisterschaft &amp; Markttrend
          </h2>
          {hasMultipleDivisions && (
            <DivisionSelector
              allowAll={false}
              value={selectedDivision === 'all' ? 1 : selectedDivision}
            />
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Fahrer-WM compact */}
          <div className="rounded-xl bg-[#12161E] border border-white/8 p-5 flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/8">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#EAB308]" />
                <h3 className="font-display text-xl font-semibold text-white">
                  Fahrer-WM
                  {hasMultipleDivisions && (
                    <span className="text-sm font-sans font-normal text-slate-400 ml-2">
                      {activeSeason.divisionNames[(effectiveDivision ?? 1) - 1] ?? `Div ${effectiveDivision ?? 1}`}
                    </span>
                  )}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRoute('standings')}
                className="text-xs text-[#22D3EE] hover:text-white cursor-pointer"
              >
                Alle
              </button>
            </div>
            <div className="divide-y divide-white/6 flex-1">
              {driverStandings.map((row) => (
                <button
                  key={row.driver.id}
                  type="button"
                  onClick={() => openDriverProfile(row.driver.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] -mx-2 px-2 rounded transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`font-mono text-xs w-5 tabular-nums ${row.position === 1 ? 'text-[#EAB308] font-semibold' : 'text-slate-400'}`}>
                      {row.position}
                    </span>
                    <TeamColorBar color={row.team?.color ?? '#64748B'} className="w-1 h-4 rounded-full" />
                    <span className="text-sm text-white truncate">{row.driver.name}</span>
                  </div>
                  <span className="font-mono text-sm font-medium text-white tabular-nums shrink-0">
                    {row.points}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* KWM compact */}
          <div className="rounded-xl bg-[#12161E] border border-white/8 p-5 flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/8">
              <h3 className="font-display text-xl font-semibold text-white">
                Konstrukteurs-WM
              </h3>
              <button
                type="button"
                onClick={() => setRoute('constructors')}
                className="text-xs text-[#22D3EE] hover:text-white cursor-pointer"
              >
                Alle
              </button>
            </div>
            <div className="divide-y divide-white/6 flex-1">
              {constructorStandings.map((row) => (
                <div
                  key={row.team.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`font-mono text-xs w-5 tabular-nums ${row.position === 1 ? 'text-[#EAB308] font-semibold' : 'text-slate-400'}`}>
                      {row.position}
                    </span>
                    <TeamColorBar color={row.team.color} className="w-1 h-6 rounded-full" />
                    <div className="min-w-0">
                      <div className="text-sm text-white truncate">{row.team.name}</div>
                      {row.team.principal && (
                        <div className="text-[10px] text-slate-500 truncate">
                          Teamchef: {row.team.principal}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-medium text-white tabular-nums shrink-0">
                    {row.points}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top Marktwert-Gewinner */}
          <div className="rounded-xl bg-[#12161E] border border-white/8 p-5 flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/8">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#22D3EE]" />
                <h3 className="font-display text-xl font-semibold text-white">
                  Marktwert-Gewinner
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRoute('market')}
                className="text-xs text-[#22D3EE] hover:text-white cursor-pointer"
              >
                Alle
              </button>
            </div>
            <div className="divide-y divide-white/6 flex-1">
              {topGainers.map(({ driver, gain }) => {
                const tm = teams.find((t) => t.id === driver.teamId);
                return (
                  <button
                    key={driver.id}
                    type="button"
                    onClick={() => openDriverProfile(driver.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] -mx-2 px-2 rounded transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TeamColorBar color={tm?.color ?? '#64748B'} className="w-1 h-4 rounded-full" />
                      <div className="min-w-0">
                        <div className="text-sm text-white truncate">{driver.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {formatMarketValue(driver.marketValue)}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        gain >= 0 ? 'text-[#22D3EE]' : 'text-[#EF4444]'
                      }`}
                    >
                      {gain >= 0 ? '+' : ''}
                      {formatCurrency(gain)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
