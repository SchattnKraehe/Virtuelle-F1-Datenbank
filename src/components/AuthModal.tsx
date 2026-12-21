import React, { useEffect, useState } from 'react';
import { Eye, Flag, Gamepad2, LogIn, LogOut, Save, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { ADMIN_EMAIL } from '../lib/firebase';
import { ModalShell } from './SharedUI';

export const AuthModal: React.FC = () => {
  const {
    loginModalOpen,
    setLoginModalOpen,
    user,
    currentUserAccount,
    isCloudAdmin,
    role,
    drivers,
    teams,
    activeDriverId,
    activeTeamId,
    setDemoRole,
    loginWithGoogle,
    logout,
    updateOwnProfileIds,
  } = useLeague();

  const [selectedDriver, setSelectedDriver] = useState<string>(
    activeDriverId || drivers[0]?.id || ''
  );
  const [selectedTeam, setSelectedTeam] = useState<string>(
    activeTeamId || teams[0]?.id || ''
  );
  const [eaName, setEaName] = useState<string>('');
  const [psnName, setPsnName] = useState<string>('');
  const [discordName, setDiscordName] = useState<string>('');
  const [savingIds, setSavingIds] = useState(false);

  useEffect(() => {
    setEaName(currentUserAccount?.eaName ?? '');
    setPsnName(currentUserAccount?.psnName ?? '');
    setDiscordName(currentUserAccount?.discordName ?? '');
  }, [currentUserAccount?.eaName, currentUserAccount?.psnName, currentUserAccount?.discordName, loginModalOpen]);

  const handleSaveGamingIds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIds(true);
    try {
      await updateOwnProfileIds({ eaName, psnName, discordName });
    } finally {
      setSavingIds(false);
    }
  };

  const cloudRoleLabel = isCloudAdmin
    ? 'Verifizierter Admin'
    : currentUserAccount?.status === 'pending'
      ? 'Wartet auf Rollenvergabe'
      : currentUserAccount?.role === 'league_director'
        ? 'Ligaleiter'
        : currentUserAccount?.role === 'team_principal'
          ? 'Teamchef'
          : currentUserAccount?.role === 'driver'
            ? 'Fahrer'
            : 'Besucher';

  return (
    <ModalShell
      open={loginModalOpen}
      onClose={() => setLoginModalOpen(false)}
      title={isCloudAdmin ? 'Rolle & Anmeldung' : 'Anmeldung'}
      subtitle={
        isCloudAdmin
          ? 'Google-Konto verwalten oder Rollen-Ansicht testen'
          : 'Melde dich mit deinem Google-Konto an, damit dir der Admin deine Rolle zuweisen kann'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-6">
        {/* Real Firebase Google Login */}
        <div className="pb-5 border-b border-white/8">
          <div className="text-xs font-medium text-slate-400 mb-3">
            Cloud-Konto (Google-Anmeldung via Firebase)
          </div>
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#181E29] p-3 border border-white/10">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {user.email} · {cloudRoleLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Abmelden
                </button>
              </div>
              {currentUserAccount?.status === 'pending' && !isCloudAdmin && (
                <div className="rounded-lg bg-[#EAB308]/10 border border-[#EAB308]/35 px-3 py-2 text-xs text-[#FDE047]">
                  Dein Konto ist registriert. Sobald der Admin deine Rolle (Fahrer, Teamchef, Ligaleiter oder Admin) zuweist, werden deine Rechte automatisch aktiviert.
                </div>
              )}

              {/* Optional EA / PlayStation / Discord Profile IDs */}
              <form
                onSubmit={handleSaveGamingIds}
                className="rounded-lg bg-[#0A0D12] border border-white/10 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                    <Gamepad2 className="w-3.5 h-3.5 text-[#22D3EE]" />
                    <span>Spieler-IDs für die Zuordnung (optional)</span>
                  </div>
                  <span className="text-[10px] text-slate-500">Nur für dich &amp; Admin sichtbar</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">EA Name</label>
                    <input
                      type="text"
                      maxLength={64}
                      value={eaName}
                      onChange={(e) => setEaName(e.target.value)}
                      placeholder="z. B. EA_Name"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[#12161E] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#06B6D4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">PlayStation Name</label>
                    <input
                      type="text"
                      maxLength={64}
                      value={psnName}
                      onChange={(e) => setPsnName(e.target.value)}
                      placeholder="z. B. PSN_ID"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[#12161E] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#06B6D4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Discord Name (DC)</label>
                    <input
                      type="text"
                      maxLength={64}
                      value={discordName}
                      onChange={(e) => setDiscordName(e.target.value)}
                      placeholder="z. B. user#0000"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[#12161E] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#06B6D4]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Hilft dem Admin bei Rollenvergabe &amp; Discord-Abgleich.
                  </span>
                  <button
                    type="submit"
                    disabled={savingIds}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Speichern</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => loginWithGoogle()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Mit Google anmelden
            </button>
          )}
          {isCloudAdmin ? (
            <p className="text-xs text-slate-500 mt-2">
              Admin-Speicherung in Firestore ist für {ADMIN_EMAIL} aktiv.
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-2">
              Nach der Anmeldung prüft der Admin dein Konto und schaltet deine Rolle (Fahrer, Teamchef oder Ligaleiter) frei.
            </p>
          )}
        </div>

        {/* Interactive Role Preview Switcher — strictly Admin-only */}
        {isCloudAdmin && (
        <div className="space-y-3">
          <div className="text-xs font-medium text-slate-400">
            Admin-Vorschau (Ansicht anderer Rollen testen)
          </div>

          <button
            type="button"
            onClick={() => {
              setDemoRole('visitor');
              setLoginModalOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
              role === 'visitor'
                ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40 text-white'
                : 'bg-[#181E29]/60 border-white/8 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-3">
              <Eye className="w-5 h-5 text-slate-300" />
              <div>
                <div className="text-sm font-medium">Besucher-Modus</div>
                <div className="text-xs text-slate-400">
                  Alle Tabellen, Profile und Statistiken öffentlich einsehen
                </div>
              </div>
            </div>
            {role === 'visitor' && (
              <span className="text-xs font-mono text-[#22D3EE]">Aktiv</span>
            )}
          </button>

          <div
            className={`p-3.5 rounded-lg border transition-colors ${
              role === 'driver'
                ? 'bg-[#06B6D4]/10 border-[#06B6D4]/40'
                : 'bg-[#181E29]/60 border-white/8'
            }`}
          >
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-3">
                <UserCheck className="w-5 h-5 text-[#22D3EE]" />
                <div>
                  <div className="text-sm font-medium text-white">Fahrer-Modus</div>
                  <div className="text-xs text-slate-400">
                    Eigenes verknüpftes Profil individuell bearbeiten
                  </div>
                </div>
              </div>
              {role === 'driver' && (
                <span className="text-xs font-mono text-[#22D3EE]">Aktiv</span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={selectedDriver}
                onChange={(e) => setSelectedDriver(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#06B6D4]"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    #{d.number} {d.name} {d.isBlankProfile ? '(Blanko)' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setDemoRole('driver', selectedDriver);
                  setLoginModalOpen(false);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#06B6D4]/40 text-[#22D3EE] hover:bg-[#06B6D4]/15 transition-colors whitespace-nowrap cursor-pointer"
              >
                Als Fahrer testen
              </button>
            </div>
          </div>

          {/* Teamchef-Modus */}
          <div
            className={`p-3.5 rounded-lg border transition-colors ${
              role === 'team_principal'
                ? 'bg-[#22C55E]/10 border-[#22C55E]/40'
                : 'bg-[#181E29]/60 border-white/8'
            }`}
          >
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5 text-[#22C55E]" />
                <div>
                  <div className="text-sm font-medium text-white">Teamchef-Modus</div>
                  <div className="text-xs text-slate-400">
                    Nur eigene Fahrer &amp; Leihfahrer deines Teams für Rennen anmelden
                  </div>
                </div>
              </div>
              {role === 'team_principal' && (
                <span className="text-xs font-mono text-[#4ADE80]">Aktiv</span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#0A0D12] border border-white/10 text-white focus:outline-none focus:border-[#22C55E]"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.principal || 'Ohne Teamchef'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setDemoRole('team_principal', undefined, selectedTeam);
                  setLoginModalOpen(false);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#22C55E]/40 text-[#4ADE80] hover:bg-[#22C55E]/15 transition-colors whitespace-nowrap cursor-pointer"
              >
                Als Teamchef
              </button>
            </div>
          </div>

          {/* Ligaleiter-Modus */}
          <button
            type="button"
            onClick={() => {
              setDemoRole('league_director');
              setLoginModalOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
              role === 'league_director'
                ? 'bg-[#A855F7]/12 border-[#A855F7]/45 text-white'
                : 'bg-[#181E29]/60 border-white/8 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-3">
              <Flag className="w-5 h-5 text-[#C084FC]" />
              <div>
                <div className="text-sm font-medium">Ligaleiter-Modus</div>
                <div className="text-xs text-slate-400">
                  Rennergebnisse hochladen / scannen &amp; Strafen eintragen (ohne Admin-Einstellungen)
                </div>
              </div>
            </div>
            {role === 'league_director' && (
              <span className="text-xs font-mono text-[#C084FC]">Aktiv</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDemoRole('admin');
              setLoginModalOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
              role === 'admin'
                ? 'bg-[#EAB308]/10 border-[#EAB308]/40 text-white'
                : 'bg-[#181E29]/60 border-white/8 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#EAB308]" />
              <div>
                <div className="text-sm font-medium">Admin-Modus</div>
                <div className="text-xs text-slate-400">
                  Vollzugriff: Rollenvergabe, Team-Faktoren, Saisons, Finanzen &amp; Einstellungen
                </div>
              </div>
            </div>
            {role === 'admin' && (
              <span className="text-xs font-mono text-[#EAB308]">Aktiv</span>
            )}
          </button>
        </div>
        )}
      </div>
    </ModalShell>
  );
};
