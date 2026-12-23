/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DashboardView } from './components/DashboardView';
import { DriverFinancesView } from './components/DriverFinancesView';
import { DriverRegistrationsView } from './components/DriverRegistrationsView';
import { DriversView } from './components/DriversView';
import { HallOfFameView } from './components/HallOfFameView';
import { Layout } from './components/Layout';
import {
  ArchiveView,
  CompareDriversView,
  LicensesView,
  LoansView,
  MarketValuesView,
  PenaltiesView,
  TeamsView,
} from './components/LeagueModulesView';
import { RacesView } from './components/RacesAndCalendarView';
import { SettingsAndSeasonsView } from './components/SettingsAndSeasonsView';
import { AppErrorBoundary } from './components/SharedUI';
import { SponsorTrackerView } from './components/SponsorTrackerView';
import { ConstructorStandingsView, DriverStandingsView } from './components/StandingsView';
import { TeamFinancesView } from './components/TeamFinancesView';
import { LeagueProvider, useLeague } from './context/LeagueContext';

const RouteContent: React.FC = () => {
  const { route } = useLeague();

  switch (route) {
    case 'dashboard':
      return <DashboardView />;
    case 'drivers':
      return <DriversView />;
    case 'market':
      return <MarketValuesView />;
    case 'compare':
      return <CompareDriversView />;
    case 'teams':
      return <TeamsView />;
    case 'registrations':
      return <DriverRegistrationsView />;
    case 'races':
      return <RacesView calendarOnly={false} />;
    case 'calendar':
      return <RacesView calendarOnly />;
    case 'standings':
      return <DriverStandingsView />;
    case 'constructors':
      return <ConstructorStandingsView />;
    case 'loans':
      return <LoansView />;
    case 'finances':
      return <DriverFinancesView />;
    case 'teamFinances':
      return <TeamFinancesView />;
    case 'sponsors':
      return <SponsorTrackerView />;
    case 'penalties':
      return <PenaltiesView />;
    case 'licenses':
      return <LicensesView />;
    case 'hallOfFame':
      return <HallOfFameView />;
    case 'archive':
      return <ArchiveView />;
    case 'settings':
      return <SettingsAndSeasonsView />;
    default:
      return <DashboardView />;
  }
};

export default function App() {
  return (
    <AppErrorBoundary>
      <LeagueProvider>
        <Layout>
          <RouteContent />
        </Layout>
      </LeagueProvider>
    </AppErrorBoundary>
  );
}
