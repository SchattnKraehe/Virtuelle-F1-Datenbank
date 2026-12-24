import React, { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  Award,
  Calendar,
  ClipboardCheck,
  Crown,
  Flag,
  Gauge,
  Landmark,
  LayoutDashboard,
  Menu,
  Pencil,
  Scale,
  Settings,
  Shield,
  SlidersHorizontal,
  Target,
  TrendingUp,
  Trophy,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { resolvePublicUrl } from '../lib/calculations';
import { NavRoute } from '../lib/types';
import { AuthModal } from './AuthModal';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

const CURRENT_SEASON_NAV: Array<{ id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'drivers', label: 'Fahrer', icon: Users },
  { id: 'market', label: 'Marktwerte', icon: TrendingUp },
  { id: 'compare', label: 'Vergleich', icon: Scale },
  { id: 'teams', label: 'Teams', icon: Shield },
  { id: 'registrations', label: 'Fahrer Anmeldungen', icon: ClipboardCheck },
  { id: 'races', label: 'Rennen', icon: Flag },
  { id: 'standings', label: 'Fahrer-WM', icon: Trophy },
  { id: 'constructors', label: 'KWM', icon: Gauge },
  { id: 'loans', label: 'Fahrer-Leihen', icon: ArrowLeftRight },
  { id: 'finances', label: 'Finanzen Fahrer', icon: Wallet },
  { id: 'teamFinances', label: 'Finanzen Teams', icon: Landmark },
  { id: 'sponsors', label: 'Sponsoren-Ziele', icon: Target },
  { id: 'penalties', label: 'Strafen', icon: SlidersHorizontal },
  { id: 'calendar', label: 'Rennkalender', icon: Calendar },
  { id: 'licenses', label: 'Lizenzen', icon: Award },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    setRoute,
    settings,
    seasons,
    activeSeason,
    activeSeasonId,
    setActiveSeasonId,
    teams,
    drivers,
    user,
    currentUserAccount,
    role,
    activeDriverId,
    activeTeamId,
    isAdminMode,
    isCloudAdmin,
    pendingUsersCount,
    toggleAdminMode,
    setLoginModalOpen,
    openDriverProfile,
    toasts,
    dismissToast,
  } = useLeague();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const linkedDriver = user
    ? drivers.find(
        (d) =>
          (activeDriverId && d.id === activeDriverId) ||
          (currentUserAccount?.linkedDriverId && d.id === currentUserAccount.linkedDriverId) ||
          (d.ownerUid && d.ownerUid === user.uid)
      )
    : activeDriverId
      ? drivers.find((d) => d.id === activeDriverId)
      : undefined;

  const handleNav = (id: NavRoute) => {
    setRoute(id);
    setMobileMenuOpen(false);
  };

  const divisionSummary =
    activeSeason.divisionCount === 1
      ? 'Gesamtwertung'
      : activeSeason.divisionNames.join(' & ');

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#080C10] border-r border-white/[0.07]">
      {/* Brand Crest */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="w-full flex items-center gap-3 cursor-pointer text-left"
        >
          {settings.logoUrl ? (
            <img
              src={resolvePublicUrl(settings.logoUrl)}
              alt={settings.leagueName || 'Liga-Logo'}
              className="w-11 h-11 object-contain shrink-0 drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[#0D1318] border border-[#06B6D4]/40 flex items-center justify-center shrink-0">
              <span className="font-display text-lg font-bold text-[#22D3EE] leading-none">R</span>
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display text-2xl font-bold tracking-wider text-white leading-none truncate">
              {settings.leagueName || 'RACEHUB'}
            </div>
            <div className="text-[10px] tracking-[0.16em] text-slate-400 mt-0.5">
              F1 SIM RACING
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
          aria-label="Menü schließen"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {linkedDriver && (
          <div className="rounded-lg bg-[#06B6D4]/10 border border-[#06B6D4]/35 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#22D3EE]">
                Mein Fahrerprofil
              </span>
              <span className="font-mono text-[10px] text-slate-300">#{linkedDriver.number}</span>
            </div>
            <div className="text-xs font-semibold text-white truncate px-1">
              {linkedDriver.name}
            </div>
            <button
              type="button"
              onClick={() => {
                openDriverProfile(linkedDriver.id, { autoEdit: true });
                setMobileMenuOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Profil bearbeiten</span>
            </button>
          </div>
        )}
        <div>
          <div className="px-3 mb-2 flex items-center justify-between text-[11px] font-medium">
            <span className="text-slate-500">Aktuelle Saison</span>
            <span className="font-mono text-[#22D3EE]">{activeSeason.code}</span>
          </div>
          <nav className="space-y-0.5">
            {CURRENT_SEASON_NAV.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer border ${
                    active
                      ? 'bg-[#06B6D4]/12 border-[#06B6D4]/40 text-white font-medium'
                      : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#22D3EE]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div>
          <div className="px-3 mb-2 text-[11px] font-medium text-slate-500">
            Archiv &amp; Liga
          </div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav('hallOfFame')}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer border ${
                route === 'hallOfFame'
                  ? 'bg-[#EAB308]/14 border-[#EAB308]/45 text-[#FDE047] font-medium'
                  : 'border-transparent text-slate-300 hover:text-[#FDE047] hover:bg-white/[0.04]'
              }`}
            >
              <Crown className={`w-4 h-4 shrink-0 ${route === 'hallOfFame' ? 'text-[#FACC15]' : 'text-[#EAB308]/80'}`} />
              <span>Hall of Fame</span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('archive')}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer border ${
                route === 'archive'
                  ? 'bg-[#06B6D4]/12 border-[#06B6D4]/40 text-white font-medium'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Archive className={`w-4 h-4 shrink-0 ${route === 'archive' ? 'text-[#22D3EE]' : ''}`} />
              <span>Saisonarchiv</span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('settings')}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer border ${
                route === 'settings'
                  ? 'bg-[#EAB308]/12 border-[#EAB308]/40 text-[#EAB308] font-medium'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">Liga-Einstellungen</span>
              {isAdminMode && pendingUsersCount > 0 && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EAB308] text-[#0A0D12]">
                  {pendingUsersCount}
                </span>
              )}
            </button>
          </nav>
        </div>
      </div>

      {/* Bottom Season Card + Admin Toggle */}
      <div className="p-3.5 border-t border-white/[0.07] space-y-2.5 shrink-0 bg-[#060A0E]">
        <div className="rounded-lg bg-[#0D1318] border border-[#EAB308]/35 px-3.5 py-2.5">
          <div className="font-mono text-base font-semibold text-white leading-tight">
            {activeSeason.code}
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">
            {divisionSummary}
          </div>
        </div>

        {isCloudAdmin && (
          <button
            type="button"
            onClick={toggleAdminMode}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              isAdminMode
                ? 'bg-[#06B6D4]/16 border-[#06B6D4]/55 text-[#22D3EE]'
                : 'bg-[#0D1318] border-white/12 text-slate-300 hover:text-white hover:border-white/25'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">
              {isAdminMode ? 'Bearbeiten: Admin (Aktiv)' : 'Bearbeiten: Admin'}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  const activeTeam = teams.find((t) => t.id === activeTeamId);
  const roleLabel =
    role === 'admin'
      ? 'Admin'
      : role === 'league_director'
        ? 'Ligaleiter'
        : role === 'team_principal'
          ? `Teamchef · ${activeTeam?.shortName ?? 'Team'}`
          : role === 'driver'
            ? linkedDriver
              ? `Fahrer · ${linkedDriver.name}`
              : 'Fahrer'
            : 'Besucher';

  return (
    <div className="min-h-screen bg-[#060A0E] text-[#F1F5F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#060A0E]/90 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
              aria-label="Menü öffnen"
            >
              <Menu className="w-5 h-5" />
            </button>

            <span className="lg:hidden font-display text-xl font-bold tracking-wider text-white whitespace-nowrap shrink-0">
              RACEHUB
            </span>

            {/* Global Season Switcher */}
            <div className="flex items-center gap-2 min-w-0">
              <select
                id="season-select"
                aria-label="Saison auswählen"
                value={activeSeasonId}
                onChange={(e) => setActiveSeasonId(e.target.value)}
                className="px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg bg-[#0D1318] border border-white/12 text-white focus:outline-none focus:border-[#06B6D4] cursor-pointer max-w-[190px] sm:max-w-[260px]"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.divisionCount === 1 ? '1 Div' : `${s.divisionCount} Div`})
                    {s.status === 'archived'
                      ? ' · Archiv'
                      : s.status === 'preview'
                      ? ' · Vorschau'
                      : ' · Aktiv'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                role === 'admin'
                  ? 'border-[#EAB308]/50 text-[#EAB308] bg-[#EAB308]/10 hover:bg-[#EAB308]/20'
                  : role === 'league_director'
                    ? 'border-[#A855F7]/55 text-[#C084FC] bg-[#A855F7]/12 hover:bg-[#A855F7]/20'
                    : role === 'team_principal'
                      ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10 hover:bg-[#22C55E]/20'
                      : role === 'driver'
                        ? 'border-[#06B6D4]/50 text-[#22D3EE] bg-[#06B6D4]/10 hover:bg-[#06B6D4]/20'
                        : 'border-white/12 text-slate-200 bg-[#0D1318] hover:border-white/25'
              }`}
            >
              <UserCircle2 className="w-4 h-4 shrink-0" />
              <span className="max-w-[130px] sm:max-w-[190px] truncate">{roleLabel}</span>
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => dismissToast(t.id)}
            className={`pointer-events-auto cursor-pointer rounded-lg px-4 py-3 text-xs font-medium bg-[#0D1318] border shadow-xl transition-opacity ${
              t.tone === 'gold'
                ? 'border-[#EAB308]/50 text-[#FDE047]'
                : t.tone === 'red'
                  ? 'border-[#EF4444]/50 text-[#FCA5A5]'
                  : 'border-[#06B6D4]/50 text-[#67E8F9]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      <OfflineIndicator />
      <AuthModal />
    </div>
  );
};
