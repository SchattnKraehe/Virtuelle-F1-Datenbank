import React, { useMemo } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import {
  formatCurrency,
  getConstructorStandings,
  getDriverDisplayTeam,
  getDriverStandings,
} from '../lib/calculations';
import {
  CountryFlag,
  DivisionSelector,
  DriverCarVisual,
  EmptyState,
  SectionHeader,
  TeamColorBar,
} from './SharedUI';

export const DriverStandingsView: React.FC = () => {
  const {
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    races,
    drivers,
    teams,
    licenses,
    penalties,
    openDriverProfile,
  } = useLeague();

  const divisionsToRender = useMemo(() => {
    if (!hasMultipleDivisions) return [undefined];
    if (selectedDivision !== 'all') return [selectedDivision];
    return Array.from({ length: activeSeason.divisionCount }, (_, i) => i + 1);
  }, [hasMultipleDivisions, selectedDivision, activeSeason.divisionCount]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fahrer-Weltmeisterschaft"
        subtitle={
          hasMultipleDivisions
            ? `${activeSeason.name} · ${activeSeason.divisionCount} getrennte Divisionen`
            : `${activeSeason.name} · Gesamtwertung`
        }
        right={<DivisionSelector />}
      />

      <div className="space-y-6">
        {divisionsToRender.map((divNum) => {
          const rows = getDriverStandings(
            activeSeason.id,
            races,
            drivers,
            teams,
            divNum,
            licenses,
            penalties,
            { archivedSeason: activeSeason.status === 'archived' }
          );
          const heading =
            divNum === undefined
              ? 'Gesamtwertung'
              : activeSeason.divisionNames[divNum - 1] || `Division ${divNum}`;
          const divKey = String(divNum ?? 1);
          const pv = activeSeason.pointValueByDivision?.[divKey] ?? 0;
          const licCost = activeSeason.licenseCostByDivision?.[divKey] ?? 0;

          return (
            <div
              key={divNum ?? 'overall'}
              className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-white">{heading}</h2>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {rows.length} Fahrer
                  {pv > 0 ? ` · −${formatCurrency(pv)}/Pkt.` : ''}
                  {licCost > 0 ? ` · Lizenz ${formatCurrency(licCost)}` : ''}
                </span>
              </div>
              {rows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="Keine Fahrer in dieser Wertung"
                    description="Es wurden noch keine Ergebnisse für diese Division erfasst."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
                      <tr>
                        <th className="px-4 py-3 font-medium w-14">Pos</th>
                        <th className="px-4 py-3 font-medium">Fahrer</th>
                        <th className="px-4 py-3 font-medium text-center w-40">Fahrzeug</th>
                        <th className="px-4 py-3 font-medium text-right">Rennen</th>
                        <th className="px-4 py-3 font-medium text-right">Siege</th>
                        <th className="px-4 py-3 font-medium text-right">Podien</th>
                        <th className="px-4 py-3 font-medium text-right">Poles</th>
                        <th className="px-4 py-3 font-medium text-right">Ø Platz</th>
                        <th className="px-4 py-3 font-medium text-right">Ø RTG</th>
                        <th className="px-4 py-3 font-medium text-right">Abst.</th>
                        <th className="px-4 py-3 font-medium text-right">WM-Abzug</th>
                        <th className="px-4 py-3 font-medium text-right">Punkte</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6 tabular-nums">
                      {rows.map((row) => (
                        <tr
                          key={row.driver.id}
                          onClick={() => openDriverProfile(row.driver.id)}
                          className="hover:bg-white/[0.03] cursor-pointer transition-colors"
                        >
                          <td
                            className={`px-4 py-3 font-display text-xl font-bold ${
                              row.position === 1
                                ? 'text-[#EAB308]'
                                : row.position === 2
                                  ? 'text-slate-200'
                                  : row.position === 3
                                    ? 'text-[#D97706]'
                                    : 'text-slate-400'
                            }`}
                          >
                            {row.position}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-xs text-slate-500 w-6">
                                #{row.driver.number}
                              </span>
                              <span className="inline-flex items-center gap-2 font-medium text-white">
                                <CountryFlag
                                  code={row.driver.countryCode}
                                  alt={row.driver.countryName}
                                  className="w-6 h-4"
                                />
                                <span>{row.driver.name}</span>
                              </span>
                              {row.onlyTeamPoints ? (
                                <span
                                  title="Ohne Lizenz — fährt nur Punkte fürs Team ein"
                                  className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#EF4444]/15 text-[#FCA5A5] border border-[#EF4444]/30"
                                >
                                  <ShieldOff className="w-3 h-3" />
                                  <span>Nur Team</span>
                                </span>
                              ) : (
                                <span
                                  title="Aktive Lizenz"
                                  className="inline-flex items-center text-[#22D3EE]"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap text-center">
                            {(() => {
                              // Season substitutes (3rd/4th fill-in drivers or Free Agents) show cleanly as Free Agent
                              // with a subtle caption of which team(s) they subbed for — keeping max 2 cars per team!
                              if (row.isSeasonSubstitute) {
                                const subCodes = (row.substituteTeams ?? [])
                                  .map((t) => t.shortName || t.name)
                                  .join(', ');
                                const subNames = (row.substituteTeams ?? [])
                                  .map((t) => t.name)
                                  .join(', ');
                                return (
                                  <div
                                    className="inline-flex flex-col items-center justify-center leading-none"
                                    title={
                                      subNames
                                        ? `Ersatzfahrer / Free Agent (Einsatz für: ${subNames})`
                                        : 'Ersatzfahrer / Free Agent'
                                    }
                                  >
                                    <DriverCarVisual
                                      team={undefined}
                                      status="Free Agent"
                                      variant="table"
                                    />
                                    {subCodes && (
                                      <span className="text-[10px] font-mono text-slate-500 mt-0.5">
                                        Ersatz · {subCodes}
                                      </span>
                                    )}
                                  </div>
                                );
                              }

                              // Regular cockpit drivers who raced in this season always show their season team car
                              const hasSeasonRaceCar = row.races > 0 && Boolean(row.team);
                              const resolved = hasSeasonRaceCar
                                ? { team: row.team, isNonDrivingPrincipal: false }
                                : getDriverDisplayTeam(row.driver, teams);
                              const displayTeam = hasSeasonRaceCar ? row.team : (row.team ?? resolved.team);
                              const forceCar = hasSeasonRaceCar || (!row.team && resolved.isNonDrivingPrincipal);
                              const visualStatus = hasSeasonRaceCar ? 'Teamfahrer' : row.driver.status;
                              return (
                                <div
                                  className="inline-flex items-center justify-center gap-1.5"
                                  title={
                                    displayTeam
                                      ? !hasSeasonRaceCar && resolved.isNonDrivingPrincipal
                                        ? `${displayTeam.name} (Teamchef)`
                                        : displayTeam.name
                                      : row.driver.status === 'Nicht verfügbar'
                                        ? 'Nicht verfügbar'
                                        : 'Free Agent'
                                  }
                                >
                                  <DriverCarVisual
                                    team={displayTeam}
                                    status={visualStatus}
                                    forceShowCar={forceCar}
                                    variant="table"
                                  />
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-400">{row.races}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-200">{row.wins}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-200">{row.podiums}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-300">{row.poles}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-300">
                            {row.avgFinish > 0 ? row.avgFinish.toFixed(1) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[#22D3EE]">
                            {row.avgRating.toFixed(1)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                            {row.position === 1 ? '—' : `-${row.gapToLeader}`}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap">
                            {row.wmDeduction && row.wmDeduction > 0 ? (
                              <span
                                title={`${row.rawPoints ?? row.points} Pkt. − ${row.wmDeduction} WM-Abzug = ${row.points} Pkt.`}
                                className="font-semibold text-[#FCA5A5] bg-[#EF4444]/15 border border-[#EF4444]/30 px-1.5 py-0.5 rounded"
                              >
                                −{row.wmDeduction}
                              </span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-base font-bold text-white whitespace-nowrap">
                            {row.onlyTeamPoints ? (
                              <span className="text-slate-500" title="Keine Lizenz — 0 Fahrer-WM-Punkte">0</span>
                            ) : (
                              <span>{row.points}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ConstructorStandingsView: React.FC = () => {
  const { activeSeason, hasMultipleDivisions, selectedDivision, races, drivers, teams, isAdminMode } = useLeague();

  const divisionsToRender = useMemo(() => {
    if (!hasMultipleDivisions) return [undefined];
    if (selectedDivision !== 'all') return [selectedDivision];
    return Array.from({ length: activeSeason.divisionCount }, (_, i) => i + 1);
  }, [hasMultipleDivisions, selectedDivision, activeSeason.divisionCount]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Konstrukteurs-Weltmeisterschaft"
        subtitle={
          hasMultipleDivisions
            ? `${activeSeason.name} · Teamwertung getrennt nach Divisionen`
            : `${activeSeason.name} · Gesamte Teamwertung`
        }
        right={<DivisionSelector />}
      />

      <div className="space-y-6">
        {divisionsToRender.map((divNum) => {
          const rows = getConstructorStandings(activeSeason.id, races, drivers, teams, divNum);
          const heading =
            divNum === undefined
              ? 'Konstrukteurs-Gesamtwertung'
              : activeSeason.divisionNames[divNum - 1] || `Division ${divNum}`;

          return (
            <div
              key={divNum ?? 'overall'}
              className="rounded-xl bg-[#12161E] border border-white/8 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-white">{heading}</h2>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {rows.length} Teams
                  {(() => {
                    const divKey = String(divNum ?? 1);
                    const pv = activeSeason.pointValueByDivision?.[divKey] ?? 0;
                    return pv > 0 ? ` · ${formatCurrency(pv)}/Pkt.` : '';
                  })()}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#0E1218] text-xs text-slate-400 border-b border-white/8">
                    <tr>
                      <th className="px-4 py-3 font-medium w-14">Pos</th>
                      <th className="px-4 py-3 font-medium">Team</th>
                      <th className="px-4 py-3 font-medium">Fahrer</th>
                      {isAdminMode && <th className="px-4 py-3 font-medium text-right">Faktor</th>}
                      <th className="px-4 py-3 font-medium text-right">Siege</th>
                      <th className="px-4 py-3 font-medium text-right">Podien</th>
                      <th className="px-4 py-3 font-medium text-right">Abst.</th>
                      <th className="px-4 py-3 font-medium text-right">Punkte</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 tabular-nums">
                    {rows.map((row) => (
                      <tr key={row.team.id} className="hover:bg-white/[0.02]">
                        <td
                          className={`px-4 py-3 font-display text-xl font-bold ${
                            row.position === 1 ? 'text-[#EAB308]' : 'text-slate-300'
                          }`}
                        >
                          {row.position}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <TeamColorBar color={row.team.color} className="w-1.5 h-6 rounded-full" />
                            <DriverCarVisual team={row.team} status="Teamfahrer" variant="table" />
                            <div>
                              <div className="font-medium text-white">{row.team.name}</div>
                              {(() => {
                                const seasonPrincipal =
                                  activeSeason.status === 'archived' &&
                                  typeof row.team.principalBySeason?.[activeSeason.id] === 'string'
                                    ? row.team.principalBySeason[activeSeason.id].trim()
                                    : (row.team.principal ?? '').trim();
                                return seasonPrincipal ? (
                                  <div className="text-[11px] text-slate-500">
                                    Teamchef: {seasonPrincipal}
                                  </div>
                                ) : null;
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                          {row.drivers.length > 0 ? (
                            <div className="space-y-0.5">
                              <div>{row.drivers.map((d) => d.name).join(' · ')}</div>
                              {row.substituteDrivers && row.substituteDrivers.length > 0 && (
                                <div className="text-[11px] text-slate-500">
                                  Ersatz: {row.substituteDrivers.map((d) => d.name).join(' · ')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        {isAdminMode && (
                          <td className="px-4 py-3 text-right font-mono text-xs text-slate-300">
                            {row.team.performanceFactor.toFixed(2)}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right font-mono text-slate-200">{row.wins}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-200">{row.podiums}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                          {row.position === 1 ? '—' : `-${row.gapToLeader}`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-base font-bold text-white whitespace-nowrap">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
