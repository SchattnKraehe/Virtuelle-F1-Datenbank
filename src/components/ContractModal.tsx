import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, FileText, ShieldAlert } from 'lucide-react';
import { formatCurrency, formatDateDE } from '../lib/calculations';
import {
  CONTRACT_MIN_SALARY,
  CONTRACT_MIN_SEVERANCE,
  CONTRACT_SPONSORS,
  getSponsorById,
} from '../lib/sponsors';
import { ContractObjectiveCondition, Driver, DriverContract, DriverLoan, License, Team } from '../lib/types';
import { ModalShell } from './SharedUI';

interface ContractModalProps {
  open: boolean;
  onClose: () => void;
  driver: Driver;
  team?: Team;
  teams: Team[];
  driverLicense?: License;
  activeLoan?: DriverLoan;
  isAdminMode: boolean;
  onSaveContract: (contract: DriverContract) => Promise<void>;
}

function formatConditions(cond?: ContractObjectiveCondition): string {
  if (!cond) return 'Keine Bedingung festgelegt';
  const parts: string[] = [];
  if (cond.minWmPoints && cond.minWmPoints > 0) parts.push(`≥ ${cond.minWmPoints} WM-Pkt.`);
  if (cond.maxWmPosition && cond.maxWmPosition > 0) parts.push(`Top ${cond.maxWmPosition} WM`);
  if (cond.minRaces && cond.minRaces > 0) parts.push(`≥ ${cond.minRaces} Rennen`);
  return parts.length > 0 ? parts.join(' · ') : 'Keine Bedingung festgelegt';
}

export const ContractModal: React.FC<ContractModalProps> = ({
  open,
  onClose,
  driver,
  team,
  teams,
  driverLicense,
  activeLoan,
  isAdminMode,
  onSaveContract,
}) => {
  const existing = driver.contract;
  const detectedPrincipal = Boolean(
    team?.principal &&
      team.principal.trim().toLowerCase() === driver.name.trim().toLowerCase()
  );

  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  const [teamId, setTeamId] = useState(existing?.teamId || driver.teamId || '');
  const [termSeasons, setTermSeasons] = useState<1 | 2>(existing?.termSeasons ?? 1);
  const [extensionIncreasePct, setExtensionIncreasePct] = useState<string>(
    String(existing?.extensionSalaryIncreasePct ?? 10)
  );
  const [autoExtendEnabled, setAutoExtendEnabled] = useState(Boolean(existing?.autoExtendEnabled));
  const [autoMinPts, setAutoMinPts] = useState(existing?.autoExtend?.minWmPoints ? String(existing.autoExtend.minWmPoints) : '');
  const [autoMaxPos, setAutoMaxPos] = useState(existing?.autoExtend?.maxWmPosition ? String(existing.autoExtend.maxWmPosition) : '');
  const [autoMinRaces, setAutoMinRaces] = useState(existing?.autoExtend?.minRaces ? String(existing.autoExtend.minRaces) : '');

  const [salary, setSalary] = useState(String(Math.max(CONTRACT_MIN_SALARY, existing?.salary ?? CONTRACT_MIN_SALARY)));
  const [severance, setSeverance] = useState(String(Math.max(CONTRACT_MIN_SEVERANCE, existing?.severance ?? CONTRACT_MIN_SEVERANCE)));
  const [isTeamPrincipal, setIsTeamPrincipal] = useState(existing?.isTeamPrincipal ?? detectedPrincipal);
  const [releaseClause, setReleaseClause] = useState(
    String(Math.max(driver.marketValue, existing?.releaseClause ?? driver.marketValue))
  );
  const [sponsorId, setSponsorId] = useState(existing?.sponsorId ?? '');

  const [bonusEnabled, setBonusEnabled] = useState(Boolean(existing?.bonusEnabled));
  const [bonusAmount, setBonusAmount] = useState(existing?.bonusAmount ? String(existing.bonusAmount) : '');
  const [bonusMinPts, setBonusMinPts] = useState(existing?.bonusConditions?.minWmPoints ? String(existing.bonusConditions.minWmPoints) : '');
  const [bonusMaxPos, setBonusMaxPos] = useState(existing?.bonusConditions?.maxWmPosition ? String(existing.bonusConditions.maxWmPosition) : '');
  const [bonusMinRaces, setBonusMinRaces] = useState(existing?.bonusConditions?.minRaces ? String(existing.bonusConditions.minRaces) : '');
  const [clauseText, setClauseText] = useState(existing?.clauseText ?? '');

  useEffect(() => {
    if (!open) return;
    const c = driver.contract;
    const tm = teams.find((t) => t.id === (c?.teamId || driver.teamId));
    const isTc =
      c?.isTeamPrincipal ??
      Boolean(tm?.principal && tm.principal.trim().toLowerCase() === driver.name.trim().toLowerCase());

    setTeamId(c?.teamId || driver.teamId || '');
    setTermSeasons(c?.termSeasons ?? 1);
    setExtensionIncreasePct(String(c?.extensionSalaryIncreasePct ?? 10));
    setAutoExtendEnabled(Boolean(c?.autoExtendEnabled));
    setAutoMinPts(c?.autoExtend?.minWmPoints ? String(c.autoExtend.minWmPoints) : '');
    setAutoMaxPos(c?.autoExtend?.maxWmPosition ? String(c.autoExtend.maxWmPosition) : '');
    setAutoMinRaces(c?.autoExtend?.minRaces ? String(c.autoExtend.minRaces) : '');
    setSalary(String(Math.max(CONTRACT_MIN_SALARY, c?.salary ?? CONTRACT_MIN_SALARY)));
    setSeverance(String(Math.max(CONTRACT_MIN_SEVERANCE, c?.severance ?? CONTRACT_MIN_SEVERANCE)));
    setIsTeamPrincipal(isTc);
    setReleaseClause(String(Math.max(driver.marketValue, c?.releaseClause ?? driver.marketValue)));
    setSponsorId(c?.sponsorId ?? '');
    setBonusEnabled(Boolean(c?.bonusEnabled));
    setBonusAmount(c?.bonusAmount ? String(c.bonusAmount) : '');
    setBonusMinPts(c?.bonusConditions?.minWmPoints ? String(c.bonusConditions.minWmPoints) : '');
    setBonusMaxPos(c?.bonusConditions?.maxWmPosition ? String(c.bonusConditions.maxWmPosition) : '');
    setBonusMinRaces(c?.bonusConditions?.minRaces ? String(c.bonusConditions.minRaces) : '');
    setClauseText(c?.clauseText ?? '');
    setError('');
    setEditing(!c && isAdminMode);
  }, [open, driver, teams, isAdminMode]);

  const selectedSponsor = getSponsorById(editing ? sponsorId : existing?.sponsorId);
  const salaryNum = Math.round(Number(salary) || 0);
  const increaseNum = Math.max(0, Number(extensionIncreasePct) || 0);
  const nextSeasonSalary = Math.round(salaryNum * (1 + increaseNum / 100));

  const parseCondition = (pts: string, pos: string, races: string): ContractObjectiveCondition | undefined => {
    const cond: ContractObjectiveCondition = {};
    if (pts.trim() && Number(pts) > 0) cond.minWmPoints = Math.round(Number(pts));
    if (pos.trim() && Number(pos) > 0) cond.maxWmPosition = Math.round(Number(pos));
    if (races.trim() && Number(races) > 0) cond.minRaces = Math.round(Number(races));
    return Object.keys(cond).length > 0 ? cond : undefined;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId) {
      setError('Bitte ein Team auswählen (Pflichtbestandteil).');
      return;
    }
    const cleanSalary = Math.round(Number(salary) || 0);
    if (cleanSalary < CONTRACT_MIN_SALARY) {
      setError(`Das Gehalt muss mindestens ${formatCurrency(CONTRACT_MIN_SALARY)} betragen.`);
      return;
    }
    const cleanSeverance = Math.round(Number(severance) || 0);
    if (cleanSeverance < CONTRACT_MIN_SEVERANCE) {
      setError(`Die Abfindung muss mindestens ${formatCurrency(CONTRACT_MIN_SEVERANCE)} betragen.`);
      return;
    }
    const cleanRelease = Math.round(Number(releaseClause) || 0);
    if (!isTeamPrincipal && cleanRelease < driver.marketValue) {
      setError(
        `Die Ausstiegsklausel muss mindestens dem aktuellen Marktwert (${formatCurrency(driver.marketValue)}) entsprechen.`
      );
      return;
    }
    if (!sponsorId) {
      setError('Bitte einen Sponsor auswählen (Pflichtbestandteil).');
      return;
    }
    const autoExtend = autoExtendEnabled ? parseCondition(autoMinPts, autoMaxPos, autoMinRaces) : undefined;
    if (autoExtendEnabled && !autoExtend) {
      setError('Bitte mindestens eine Bedingung für die automatische Verlängerung angeben.');
      return;
    }
    const cleanBonusAmount = Math.round(Number(bonusAmount) || 0);
    const bonusConditions = bonusEnabled ? parseCondition(bonusMinPts, bonusMaxPos, bonusMinRaces) : undefined;
    if (bonusEnabled && cleanBonusAmount <= 0) {
      setError('Bitte einen gültigen Bonusbetrag größer als 0 € eingeben.');
      return;
    }

    setError('');
    await onSaveContract({
      teamId,
      termSeasons,
      extensionSalaryIncreasePct: Math.max(0, Math.min(100, Number(extensionIncreasePct) || 0)),
      autoExtendEnabled,
      autoExtend,
      salary: cleanSalary,
      severance: cleanSeverance,
      isTeamPrincipal,
      releaseClause: isTeamPrincipal ? undefined : cleanRelease,
      sponsorId,
      bonusEnabled,
      bonusAmount: bonusEnabled ? cleanBonusAmount : undefined,
      bonusConditions: bonusEnabled ? bonusConditions : undefined,
      clauseText: clauseText.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
  };

  const contractTeam = teams.find((t) => t.id === (existing?.teamId || driver.teamId));

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={`Vertrag & Lizenz · ${driver.name}`}
      subtitle={`Marktwert: ${formatCurrency(driver.marketValue)} · Status: ${driver.status}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Top Summary: License & Active Loan */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">Lizenzstufe</div>
            <div className="text-sm font-semibold text-[#EAB308] mt-0.5">{driverLicense?.tier ?? 'Rookie C'}</div>
          </div>
          <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">Strafpunkte (PP)</div>
            <div className="font-mono text-sm font-semibold text-white mt-0.5">{driverLicense?.penaltyPoints ?? 0} / 12</div>
          </div>
          <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">Gültig bis</div>
            <div className="font-mono text-sm font-semibold text-white mt-0.5">
              {formatDateDE(driverLicense?.validUntil ?? '2027-06-30')}
            </div>
          </div>
          <div className="rounded-lg bg-[#090E13] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">Aktive Leihe</div>
            <div className="text-sm font-semibold text-[#22D3EE] mt-0.5 truncate">
              {activeLoan ? `${activeLoan.racesCount} Rd. (${formatCurrency(activeLoan.fee)})` : 'Keine'}
            </div>
          </div>
        </div>

        {/* Toggle Edit / View */}
        {isAdminMode && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setError('');
                setEditing((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/15 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{editing ? 'Vorschau anzeigen' : existing ? 'Vertrag bearbeiten' : 'Vertrag anlegen'}</span>
            </button>
          </div>
        )}

        {!editing ? (
          existing ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#090E13] border border-white/[0.08] p-4 text-sm">
                <div>
                  <div className="text-[11px] text-slate-400">Team</div>
                  <div className="font-semibold text-white mt-0.5">{contractTeam?.name ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Fahrer</div>
                  <div className="font-semibold text-white mt-0.5">
                    {driver.name}
                    {existing.isTeamPrincipal && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#EAB308]/20 text-[#FDE047] border border-[#EAB308]/40">
                        Teamchef (TC)
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Laufzeit</div>
                  <div className="font-medium text-white mt-0.5">
                    {existing.termSeasons === 2 ? 'Aktuelle Saison + 1 weitere Saison' : 'Nur aktuelle Saison'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Gehaltsanstieg bei Verlängerung</div>
                  <div className="font-mono text-white mt-0.5">
                    +{existing.extensionSalaryIncreasePct}% ({formatCurrency(Math.round(existing.salary * (1 + existing.extensionSalaryIncreasePct / 100)))})
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Gehalt</div>
                  <div className="font-mono font-semibold text-[#22D3EE] mt-0.5">{formatCurrency(existing.salary)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Abfindung</div>
                  <div className="font-mono font-semibold text-white mt-0.5">{formatCurrency(existing.severance)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Ausstiegsklausel</div>
                  <div className="font-mono font-semibold text-[#EAB308] mt-0.5">
                    {existing.isTeamPrincipal
                      ? 'Keine (Teamchef)'
                      : existing.releaseClause
                        ? formatCurrency(existing.releaseClause)
                        : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Automatische Verlängerung</div>
                  <div className="text-xs font-medium text-slate-200 mt-0.5">
                    {existing.autoExtendEnabled
                      ? formatConditions(existing.autoExtend)
                      : 'Deaktiviert'}
                  </div>
                </div>
              </div>

              {selectedSponsor && (
                <div className="rounded-xl bg-[#DC2626]/12 border border-[#EF4444]/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3 border-b border-[#EF4444]/25 pb-2">
                    <div className="flex items-center gap-2 text-white font-display text-xl font-bold">
                      <Award className="w-5 h-5 text-[#FCA5A5]" />
                      <span>Sponsor: {selectedSponsor.name}</span>
                    </div>
                    <div className="font-mono text-sm font-bold text-[#FDE047]">
                      Gesamt: {formatCurrency(selectedSponsor.totalValue)}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-slate-400 font-sans">Sofortzahlung</div>
                      <div className="text-white font-semibold">{formatCurrency(selectedSponsor.instantPayment)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400 font-sans">Saisonziel</div>
                      <div className="text-white font-semibold">{formatCurrency(selectedSponsor.seasonBonus)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400 font-sans">Rennziel / Rennen</div>
                      <div className="text-white font-semibold">{formatCurrency(selectedSponsor.raceBonus)}</div>
                    </div>
                  </div>
                  <div className="text-xs text-slate-200 pt-1">
                    <div><span className="text-slate-400">Saisonziel:</span> {selectedSponsor.seasonGoal}</div>
                    <div><span className="text-slate-400">Rennziele:</span> {selectedSponsor.raceGoals.join(' · ')}</div>
                  </div>
                </div>
              )}

              {(existing.bonusEnabled || existing.clauseText) && (
                <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-4 space-y-3 text-sm">
                  {existing.bonusEnabled && existing.bonusAmount && (
                    <div>
                      <div className="text-[11px] text-slate-400">Optionale Bonuszahlung (Sonderzahlung)</div>
                      <div className="font-mono font-semibold text-[#4ADE80] mt-0.5">
                        +{formatCurrency(existing.bonusAmount)}
                        <span className="font-sans text-xs font-normal text-slate-300 ml-2">
                          ({formatConditions(existing.bonusConditions)})
                        </span>
                      </div>
                    </div>
                  )}
                  {existing.clauseText && (
                    <div>
                      <div className="text-[11px] text-slate-400">Zusatzklausel</div>
                      <p className="text-xs text-slate-200 mt-1 whitespace-pre-wrap leading-relaxed">
                        {existing.clauseText}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-6 text-center text-sm text-slate-400">
              Für <strong className="text-white">{driver.name}</strong> ist noch kein detaillierter Vertrag hinterlegt.
              {isAdminMode && ' Klicke oben auf „Vertrag anlegen“, um alle Pflicht- und Bonusbestandteile zu erfassen.'}
            </div>
          )
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Pflichtbestandteile */}
            <div className="space-y-4 rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#22D3EE]">
                Pflichtbestandteile
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Team *</label>
                  <select
                    required
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  >
                    <option value="">— Team wählen —</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Fahrer *</label>
                  <input
                    disabled
                    value={driver.name}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E]/60 border border-white/8 text-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Laufzeit *</label>
                  <select
                    value={termSeasons}
                    onChange={(e) => setTermSeasons(Number(e.target.value) as 1 | 2)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  >
                    <option value={1}>Aktuelle Saison</option>
                    <option value={2}>Aktuelle Saison + 1 weitere Saison</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Gehaltsanstieg bei Verlängerung (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={extensionIncreasePct}
                    onChange={(e) => setExtensionIncreasePct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  />
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    Folgesaison: {formatCurrency(nextSeasonSalary)}
                  </div>
                </div>
              </div>

              {/* Automatische Verlängerung */}
              <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoExtendEnabled}
                    onChange={(e) => setAutoExtendEnabled(e.target.checked)}
                    className="accent-[#06B6D4]"
                  />
                  <span>Automatische Verlängerung aktivieren</span>
                </label>
                {autoExtendEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Min. WM-Punkte</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="z. B. 80"
                        value={autoMinPts}
                        onChange={(e) => setAutoMinPts(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">WM-Platzierung (Top X)</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        placeholder="z. B. 5"
                        value={autoMaxPos}
                        onChange={(e) => setAutoMaxPos(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Min. Anzahl Rennen</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        placeholder="z. B. 8"
                        value={autoMinRaces}
                        onChange={(e) => setAutoMinRaces(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Gehalt, Abfindung, Ausstiegsklausel */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Gehalt € (min. 5.000.000 €) *</label>
                  <input
                    type="number"
                    min={CONTRACT_MIN_SALARY}
                    step={100000}
                    required
                    value={salary}
                    onChange={(e) => setSalary(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Abfindung € (min. 15.000.000 €) *</label>
                  <input
                    type="number"
                    min={CONTRACT_MIN_SEVERANCE}
                    step={100000}
                    required
                    value={severance}
                    onChange={(e) => setSeverance(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isTeamPrincipal}
                    onChange={(e) => setIsTeamPrincipal(e.target.checked)}
                    className="accent-[#EAB308]"
                  />
                  <span>Fahrer ist Teamchef (TC) — keine Ausstiegsklausel</span>
                </label>
                {!isTeamPrincipal ? (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Ausstiegsklausel € (min. MW: {formatCurrency(driver.marketValue)}) *
                    </label>
                    <input
                      type="number"
                      min={driver.marketValue}
                      step={100000}
                      required
                      value={releaseClause}
                      onChange={(e) => setReleaseClause(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0D1318] border border-white/12 text-white"
                    />
                  </div>
                ) : (
                  <div className="text-xs text-[#FDE047]">
                    Teamchefs (TC) haben laut Regelwerk keine Ausstiegsklausel.
                  </div>
                )}
              </div>

              {/* Sponsorwahl */}
              <div className="space-y-2.5">
                <label className="block text-xs text-slate-400">Sponsor auswählen *</label>
                <select
                  required
                  value={sponsorId}
                  onChange={(e) => setSponsorId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white"
                >
                  <option value="">— Sponsor wählen —</option>
                  {CONTRACT_SPONSORS.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} · Gesamt {formatCurrency(sp.totalValue)} (Sofort {formatCurrency(sp.instantPayment)})
                    </option>
                  ))}
                </select>

                {selectedSponsor && (
                  <div className="rounded-lg bg-[#DC2626]/12 border border-[#EF4444]/40 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-semibold text-white">
                      <span>{selectedSponsor.name}</span>
                      <span className="font-mono text-[#FDE047]">Gesamt: {formatCurrency(selectedSponsor.totalValue)}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-400 font-sans block">Sofortzahlung</span>
                        <span className="text-white">{formatCurrency(selectedSponsor.instantPayment)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-sans block">Saisonziel</span>
                        <span className="text-white">{formatCurrency(selectedSponsor.seasonBonus)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-sans block">Rennziel/Rennen</span>
                        <span className="text-white">{formatCurrency(selectedSponsor.raceBonus)}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-200 pt-1 border-t border-[#EF4444]/20">
                      <div><span className="text-slate-400">Saisonziel:</span> {selectedSponsor.seasonGoal}</div>
                      <div><span className="text-slate-400">Rennziele:</span> {selectedSponsor.raceGoals.join(' · ')}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Optionale Bestandteile */}
            <div className="space-y-4 rounded-xl bg-[#090E13] border border-white/[0.08] p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#EAB308]">
                Optional
              </div>

              <div className="rounded-lg bg-[#060A0E] border border-white/[0.08] p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bonusEnabled}
                    onChange={(e) => setBonusEnabled(e.target.checked)}
                    className="accent-[#4ADE80]"
                  />
                  <span>Bonuszahlung (Sonderzahlung) vereinbaren</span>
                </label>
                {bonusEnabled && (
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Bonusbetrag (€)</label>
                      <input
                        type="number"
                        min={1}
                        step={50000}
                        placeholder="z. B. 1000000"
                        value={bonusAmount}
                        onChange={(e) => setBonusAmount(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Min. WM-Punkte</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="z. B. 100"
                          value={bonusMinPts}
                          onChange={(e) => setBonusMinPts(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">WM-Platzierung (Top X)</label>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          placeholder="z. B. 3"
                          value={bonusMaxPos}
                          onChange={(e) => setBonusMaxPos(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Min. Anzahl Rennen</label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          placeholder="z. B. 10"
                          value={bonusMinRaces}
                          onChange={(e) => setBonusMinRaces(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/10 text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Klausel (Freitext)</label>
                <textarea
                  rows={3}
                  value={clauseText}
                  onChange={(e) => setClauseText(e.target.value)}
                  placeholder="Optionale Sondervereinbarungen, Freigaben, Verhaltensregeln …"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white placeholder:text-slate-500 resize-y"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 text-xs rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Vertrag speichern</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalShell>
  );
};
