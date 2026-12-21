import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Award, CheckCircle2, FileText, ShieldAlert, UserX } from 'lucide-react';
import {
  formatCurrency,
  getTeamDivisionDrivers,
  MAX_DRIVERS_PER_TEAM_PER_DIVISION,
} from '../lib/calculations';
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
  drivers: Driver[];
  team?: Team;
  teams: Team[];
  driverLicense?: License;
  activeLoan?: DriverLoan;
  activeSeasonId?: string;
  activeSeasonCode?: string;
  activeSeasonName?: string;
  isAdminMode: boolean;
  onSaveContract: (contract: DriverContract) => Promise<boolean>;
  onTerminateContract: (params: {
    nextRole: 'Ersatzfahrer' | 'Nicht verfügbar';
    paySeverance?: boolean;
    severanceAmount?: number;
  }) => Promise<void>;
  onExecuteReleaseClause: (params: {
    direction: 'team_to_team' | 'driver_to_team' | 'team_to_driver';
    amount: number;
    buyerTeamId?: string;
    moveToBuyerTeam?: boolean;
    nextRole?: 'Ersatzfahrer' | 'Nicht verfügbar';
  }) => Promise<void>;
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
  drivers,
  team,
  teams,
  driverLicense,
  activeLoan,
  activeSeasonId,
  activeSeasonCode,
  activeSeasonName,
  isAdminMode,
  onSaveContract,
  onTerminateContract,
  onExecuteReleaseClause,
}) => {
  const existing = driver.contract;
  const isPaidForActiveSeason = Boolean(
    existing && activeSeasonId && existing.payoutSeasonId === activeSeasonId
  );
  const detectedPrincipal = Boolean(
    driver.principalTeamId ||
      (team?.principal &&
        team.principal.trim().toLowerCase() === driver.name.trim().toLowerCase()) ||
      (Boolean(driver.ownerUid) && Boolean(team?.principalUid) && team?.principalUid === driver.ownerUid)
  );

  const [editing, setEditing] = useState(false);
  const [actionPanel, setActionPanel] = useState<'none' | 'terminate' | 'clause'>('none');
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');

  // Terminate contract state
  const [termNextRole, setTermNextRole] = useState<'Ersatzfahrer' | 'Nicht verfügbar'>('Ersatzfahrer');
  const [termPaySeverance, setTermPaySeverance] = useState(false);
  const [termSeveranceAmount, setTermSeveranceAmount] = useState(
    String(existing?.severance ?? CONTRACT_MIN_SEVERANCE)
  );

  // Release clause state
  const [clauseDirection, setClauseDirection] = useState<
    'team_to_team' | 'driver_to_team' | 'team_to_driver'
  >('team_to_team');
  const [clauseBuyerTeamId, setClauseBuyerTeamId] = useState('');
  const [clauseMoveToBuyer, setClauseMoveToBuyer] = useState(true);
  const [clauseAmount, setClauseAmount] = useState(
    String(existing?.releaseClause ?? existing?.severance ?? driver.marketValue)
  );
  const [clauseNextRole, setClauseNextRole] = useState<'Ersatzfahrer' | 'Nicht verfügbar'>('Ersatzfahrer');

  const [teamId, setTeamId] = useState(existing?.teamId || driver.teamId || driver.principalTeamId || team?.id || '');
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
    const fallbackTeamId = c?.teamId || driver.teamId || driver.principalTeamId || team?.id || '';
    const tm = teams.find((t) => t.id === fallbackTeamId);
    const isTc =
      c?.isTeamPrincipal ??
      Boolean(
        driver.principalTeamId ||
          (tm?.principal && tm.principal.trim().toLowerCase() === driver.name.trim().toLowerCase()) ||
          (Boolean(driver.ownerUid) && Boolean(tm?.principalUid) && tm?.principalUid === driver.ownerUid)
      );

    setTeamId(fallbackTeamId);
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
    setActionPanel('none');
    setActionBusy(false);
    setTermNextRole('Ersatzfahrer');
    setTermPaySeverance(false);
    setTermSeveranceAmount(String(c?.severance ?? CONTRACT_MIN_SEVERANCE));
    const otherTeams = teams.filter((t) => t.id !== (c?.teamId || driver.teamId));
    setClauseDirection('team_to_team');
    setClauseBuyerTeamId(otherTeams[0]?.id ?? '');
    setClauseMoveToBuyer(true);
    setClauseAmount(String(c?.releaseClause ?? c?.severance ?? driver.marketValue));
    setClauseNextRole('Ersatzfahrer');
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
    const saved = await onSaveContract({
      teamId,
      termSeasons,
      extensionSalaryIncreasePct: Math.max(0, Math.min(100, Number(extensionIncreasePct) || 0)),
      autoExtendEnabled,
      autoExtend,
      salary: cleanSalary,
      severance: cleanSeverance,
      isTeamPrincipal,
      releaseClause: isTeamPrincipal ? undefined : cleanRelease,
      sponsorId: sponsorId || undefined,
      bonusEnabled,
      bonusAmount: bonusEnabled ? cleanBonusAmount : undefined,
      bonusConditions: bonusEnabled ? bonusConditions : undefined,
      clauseText: clauseText.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
    if (saved) {
      setEditing(false);
    }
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
            <div className="text-sm font-semibold text-white mt-0.5">
              Saisonende {activeSeasonCode ?? '03/26'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono">12 Rennen</div>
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
                setActionPanel('none');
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
              {isPaidForActiveSeason ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#4ADE80]/10 border border-[#4ADE80]/30 px-3.5 py-2.5 text-xs text-[#86EFAC]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-[#4ADE80]" />
                    <span>
                      Sofortauszahlung ({activeSeasonName ?? 'aktuelle Saison'}) verbucht:{' '}
                      <strong className="font-mono text-white">
                        +{formatCurrency((existing.paidSalaryAmount ?? existing.salary) + (existing.paidSponsorAmount ?? 0))}
                      </strong>{' '}
                      aufs Fahrerkonto
                    </span>
                  </div>
                </div>
              ) : (
                isAdminMode && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#EAB308]/10 border border-[#EAB308]/35 px-3.5 py-2.5 text-xs text-[#FDE68A]">
                    <span>
                      Gehalt ({formatCurrency(existing.salary)})
                      {selectedSponsor && selectedSponsor.instantPayment > 0
                        ? ` + Sponsor-Sofortzahlung (${formatCurrency(selectedSponsor.instantPayment)})`
                        : ''}{' '}
                      wurden für {activeSeasonName ?? 'diese Saison'} noch nicht aufs Konto gebucht.
                    </span>
                    <button
                      type="button"
                      onClick={() => onSaveContract(existing)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAB308] text-[#090D12] font-semibold hover:bg-[#FACC15] transition-colors cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Jetzt aufs Konto buchen</span>
                    </button>
                  </div>
                )
              )}

              {isAdminMode &&
                existing.teamId &&
                (driver.teamId !== existing.teamId ||
                  driver.status !== 'Teamfahrer' ||
                  driver.seasonRole !== 'Stammfahrer') && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#06B6D4]/10 border border-[#06B6D4]/35 px-3.5 py-2.5 text-xs text-slate-200">
                    <span>
                      Team (<strong className="text-white">{contractTeam?.name ?? existing.teamId}</strong>) &amp; Status{' '}
                      <strong className="text-[#22D3EE]">Stammfahrer</strong> wurden im Fahrerprofil noch nicht übernommen.
                    </span>
                    <button
                      type="button"
                      onClick={() => onSaveContract(existing)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#06B6D4] text-[#041218] font-semibold hover:bg-[#22D3EE] transition-colors cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Jetzt ins Team übernehmen</span>
                    </button>
                  </div>
                )}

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
                    {existing.termSeasons === 2
                      ? `Saison ${activeSeasonCode ?? '03/26'} + 1 weitere Saison (24 Rennen)`
                      : `Nur Saison ${activeSeasonCode ?? '03/26'} (12 Rennen)`}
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

              {selectedSponsor ? (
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
              ) : (
                <div className="rounded-xl bg-[#090E13] border border-white/[0.08] px-4 py-3 text-xs text-slate-400 flex items-center justify-between gap-2">
                  <span>Kein Fahrersponsor hinterlegt — kann jederzeit vor dem Rennen nachgetragen werden.</span>
                  {isAdminMode && (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="text-[#22D3EE] hover:underline font-medium shrink-0 cursor-pointer"
                    >
                      Sponsor nachtragen
                    </button>
                  )}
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
              {isAdminMode && (
                <div className="pt-2 border-t border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setActionPanel((p) => (p === 'terminate' ? 'none' : 'terminate'));
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        actionPanel === 'terminate'
                          ? 'bg-[#EF4444]/20 border-[#EF4444]/60 text-white'
                          : 'bg-[#EF4444]/10 border-[#EF4444]/35 text-[#FCA5A5] hover:bg-[#EF4444]/20'
                      }`}
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Vertrag auflösen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setActionPanel((p) => (p === 'clause' ? 'none' : 'clause'));
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        actionPanel === 'clause'
                          ? 'bg-[#EAB308]/20 border-[#EAB308]/60 text-white'
                          : 'bg-[#EAB308]/10 border-[#EAB308]/35 text-[#FDE047] hover:bg-[#EAB308]/20'
                      }`}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Ausstiegsklausel ziehen</span>
                    </button>
                  </div>

                  {error && actionPanel !== 'none' && (
                    <div className="flex items-start gap-2 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 px-3.5 py-2 text-xs text-[#FCA5A5]">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {/* PANEL 1: VERTRAG AUFLÖSEN */}
                  {actionPanel === 'terminate' && (
                    <div className="rounded-xl bg-[#090E13] border border-[#EF4444]/40 p-4 space-y-4">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#FCA5A5]">
                          Vertrag auflösen · {driver.name}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Das Cockpit bei <strong className="text-white">{contractTeam?.name ?? 'Team'}</strong> wird freigegeben und der Vertrag entfernt.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-xs text-slate-300 font-medium">
                          Neuer Status für {driver.name} (per Klick wählen):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setTermNextRole('Ersatzfahrer')}
                            className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                              termNextRole === 'Ersatzfahrer'
                                ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-white'
                                : 'bg-[#060A0E] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-xs font-semibold">Ersatzfahrer (Free Agent)</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Bleibt als Free Agent / Ersatzfahrer aktiv
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTermNextRole('Nicht verfügbar')}
                            className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                              termNextRole === 'Nicht verfügbar'
                                ? 'bg-[#EF4444]/15 border-[#EF4444] text-white'
                                : 'bg-[#060A0E] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-xs font-semibold">Nicht verfügbar</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Fahrer hört auf · wechselt in „Sonstige Fahrer“
                            </div>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2 rounded-lg bg-[#060A0E] border border-white/[0.08] p-3">
                        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={termPaySeverance}
                            onChange={(e) => setTermPaySeverance(e.target.checked)}
                            className="accent-[#EF4444]"
                          />
                          <span>
                            Abfindung auszahlen ({contractTeam?.shortName ?? 'Team'} → {driver.name})
                          </span>
                        </label>
                        {termPaySeverance && (
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Abfindungsbetrag (€)</label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={termSeveranceAmount}
                              onChange={(e) => setTermSeveranceAmount(e.target.value)}
                              className="w-full sm:max-w-xs px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0D1318] border border-white/12 text-white"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanel('none')}
                          disabled={actionBusy}
                          className="px-3.5 py-1.5 text-xs rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            try {
                              await onTerminateContract({
                                nextRole: termNextRole,
                                paySeverance: termPaySeverance,
                                severanceAmount: termPaySeverance
                                  ? Math.max(0, Math.round(Number(termSeveranceAmount) || 0))
                                  : 0,
                              });
                              setActionPanel('none');
                              onClose();
                            } finally {
                              setActionBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#DC2626] text-white hover:bg-[#EF4444] disabled:opacity-50 cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>{actionBusy ? 'Wird aufgelöst …' : 'Vertrag endgültig auflösen'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* PANEL 2: AUSSTIEGSKLAUSEL ZIEHEN */}
                  {actionPanel === 'clause' && (() => {
                    const otherTeams = teams.filter((t) => t.id !== contractTeam?.id);
                    const buyerTeam = otherTeams.find((t) => t.id === clauseBuyerTeamId);
                    const buyerTaken = buyerTeam
                      ? getTeamDivisionDrivers(drivers, buyerTeam.id, driver.division, driver.id).length
                      : 0;
                    const buyerHasSlot = Boolean(buyerTeam && buyerTaken < MAX_DRIVERS_PER_TEAM_PER_DIVISION);
                    const amountNum = Math.max(0, Math.round(Number(clauseAmount) || 0));

                    return (
                      <div className="rounded-xl bg-[#090E13] border border-[#EAB308]/45 p-4 space-y-4">
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#FDE047]">
                            Ausstiegsklausel ziehen · {driver.name}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Wähle per Klick, wer wen auszahlt. Der Betrag wird sofort verbucht und der alte Vertrag beendet.
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-xs text-slate-300 font-medium">Wer zahlt wen aus?</div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => setClauseDirection('team_to_team')}
                              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                                clauseDirection === 'team_to_team'
                                  ? 'bg-[#EAB308]/15 border-[#EAB308] text-white'
                                  : 'bg-[#060A0E] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <div className="text-xs font-semibold">Neues Team → {contractTeam?.shortName ?? 'Team'}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Anderes Team kauft Fahrer heraus
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setClauseDirection('driver_to_team')}
                              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                                clauseDirection === 'driver_to_team'
                                  ? 'bg-[#EAB308]/15 border-[#EAB308] text-white'
                                  : 'bg-[#060A0E] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <div className="text-xs font-semibold">{driver.name} → {contractTeam?.shortName ?? 'Team'}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Fahrer kauft sich selbst frei
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setClauseDirection('team_to_driver')}
                              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                                clauseDirection === 'team_to_driver'
                                  ? 'bg-[#EAB308]/15 border-[#EAB308] text-white'
                                  : 'bg-[#060A0E] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <div className="text-xs font-semibold">{contractTeam?.shortName ?? 'Team'} → {driver.name}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Team zahlt Fahrer aus
                              </div>
                            </button>
                          </div>
                        </div>

                        {clauseDirection === 'team_to_team' && (
                          <div className="space-y-2 rounded-lg bg-[#060A0E] border border-white/[0.08] p-3">
                            <label className="block text-xs text-slate-400">Zahlendes (neues) Team *</label>
                            <select
                              value={clauseBuyerTeamId}
                              onChange={(e) => setClauseBuyerTeamId(e.target.value)}
                              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
                            >
                              <option value="">— Team wählen —</option>
                              {otherTeams.map((t) => {
                                const taken = getTeamDivisionDrivers(
                                  drivers,
                                  t.id,
                                  driver.division,
                                  driver.id
                                ).length;
                                return (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({taken}/{MAX_DRIVERS_PER_TEAM_PER_DIVISION} Cockpits)
                                  </option>
                                );
                              })}
                            </select>
                            {buyerTeam && (
                              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-1">
                                <input
                                  type="checkbox"
                                  disabled={!buyerHasSlot}
                                  checked={buyerHasSlot && clauseMoveToBuyer}
                                  onChange={(e) => setClauseMoveToBuyer(e.target.checked)}
                                  className="accent-[#EAB308]"
                                />
                                <span>
                                  {buyerHasSlot
                                    ? `Fahrer direkt zu ${buyerTeam.name} verschieben (als Stammfahrer)`
                                    : `${buyerTeam.name} hat aktuell 2/2 Cockpits belegt – Fahrer wird erst als Free Agent frei`}
                                </span>
                              </label>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Auszahlungsbetrag (€) *</label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={clauseAmount}
                              onChange={(e) => setClauseAmount(e.target.value)}
                              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#060A0E] border border-white/12 text-white"
                            />
                          </div>
                          {!(clauseDirection === 'team_to_team' && buyerHasSlot && clauseMoveToBuyer) && (
                            <div>
                              <label className="block text-xs text-slate-400 mb-1">Status danach</label>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setClauseNextRole('Ersatzfahrer')}
                                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                                    clauseNextRole === 'Ersatzfahrer'
                                      ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-white'
                                      : 'bg-[#060A0E] border-white/10 text-slate-400'
                                  }`}
                                >
                                  Ersatzfahrer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setClauseNextRole('Nicht verfügbar')}
                                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                                    clauseNextRole === 'Nicht verfügbar'
                                      ? 'bg-[#EF4444]/15 border-[#EF4444] text-white'
                                      : 'bg-[#060A0E] border-white/10 text-slate-400'
                                  }`}
                                >
                                  Nicht verf.
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="rounded-lg bg-[#EAB308]/10 border border-[#EAB308]/30 px-3 py-2 text-xs text-[#FDE68A] font-mono">
                          {clauseDirection === 'team_to_team'
                            ? `${buyerTeam?.shortName ?? 'Neues Team'} (−${formatCurrency(amountNum)}) → ${contractTeam?.shortName ?? 'Altes Team'} (+${formatCurrency(amountNum)})`
                            : clauseDirection === 'driver_to_team'
                              ? `${driver.name} (−${formatCurrency(amountNum)}) → ${contractTeam?.shortName ?? 'Team'} (+${formatCurrency(amountNum)})`
                              : `${contractTeam?.shortName ?? 'Team'} (−${formatCurrency(amountNum)}) → ${driver.name} (+${formatCurrency(amountNum)})`}
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setActionPanel('none')}
                            disabled={actionBusy}
                            className="px-3.5 py-1.5 text-xs rounded-lg border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                          >
                            Abbrechen
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              if (clauseDirection === 'team_to_team' && !clauseBuyerTeamId) {
                                setError('Bitte das zahlende Team auswählen.');
                                return;
                              }
                              setError('');
                              setActionBusy(true);
                              try {
                                await onExecuteReleaseClause({
                                  direction: clauseDirection,
                                  amount: amountNum,
                                  buyerTeamId: clauseDirection === 'team_to_team' ? clauseBuyerTeamId : undefined,
                                  moveToBuyerTeam: clauseDirection === 'team_to_team' && buyerHasSlot && clauseMoveToBuyer,
                                  nextRole: clauseNextRole,
                                });
                                setActionPanel('none');
                                onClose();
                              } finally {
                                setActionBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#090D12] hover:bg-[#FACC15] disabled:opacity-50 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span>{actionBusy ? 'Wird verbucht …' : 'Ausstiegsklausel jetzt ausführen'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#090E13] border border-white/[0.08] p-6 text-center text-sm text-slate-400">
                Für <strong className="text-white">{driver.name}</strong> ist noch kein detaillierter Vertrag hinterlegt.
                {isAdminMode && ' Klicke oben auf „Vertrag anlegen“, um alle Pflicht- und Bonusbestandteile zu erfassen.'}
              </div>
              {isAdminMode && driver.status === 'Teamfahrer' && driver.teamId && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onTerminateContract({ nextRole: 'Ersatzfahrer' });
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/35 text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>Cockpit freigeben → Ersatzfahrer</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onTerminateContract({ nextRole: 'Nicht verfügbar' });
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/35 text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>Cockpit freigeben → Nicht verfügbar</span>
                  </button>
                </div>
              )}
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
                    {teams.map((t) => {
                      const taken = getTeamDivisionDrivers(
                        drivers,
                        t.id,
                        driver.division,
                        driver.id
                      ).length;
                      const full = taken >= MAX_DRIVERS_PER_TEAM_PER_DIVISION;
                      return (
                        <option key={t.id} value={t.id}>
                          {t.name} ({taken}/{MAX_DRIVERS_PER_TEAM_PER_DIVISION}
                          {full ? ' · Voll' : ''})
                        </option>
                      );
                    })}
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
                    <option value={1}>Aktuelle Saison ({activeSeasonCode ?? '03/26'} · 12 Rennen)</option>
                    <option value={2}>Aktuelle Saison + 1 weitere Saison (24 Rennen)</option>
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
                    step={1}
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
                    step={1}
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
                      step={1}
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

              {/* Sponsorwahl (optional) */}
              <div className="space-y-2.5">
                <label className="block text-xs text-slate-400">
                  Sponsor auswählen (optional — kann auch später vor dem Rennen nachgetragen werden)
                </label>
                <select
                  value={sponsorId}
                  onChange={(e) => setSponsorId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#060A0E] border border-white/12 text-white"
                >
                  <option value="">— Kein Sponsor (noch offen / ohne Sponsor) —</option>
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
                        step={1}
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

            <div className="rounded-xl bg-[#06B6D4]/8 border border-[#06B6D4]/25 px-3.5 py-2.5 text-xs text-slate-200">
              {isPaidForActiveSeason ? (
                <span>
                  Bereits für {activeSeasonName ?? 'diese Saison'} ausgezahlt. Änderungen an Gehalt oder Sponsor werden beim Speichern automatisch als Differenz auf dem Konto verrechnet.
                </span>
              ) : (
                <span>
                  Beim Speichern werden <strong className="font-mono text-[#22D3EE]">+{formatCurrency(salaryNum)}</strong> Gehalt
                  {selectedSponsor && selectedSponsor.instantPayment > 0 ? (
                    <>
                      {' '}und <strong className="font-mono text-[#FDE047]">+{formatCurrency(selectedSponsor.instantPayment)}</strong> Sponsor-Sofortzahlung
                    </>
                  ) : null}{' '}
                  <strong>sofort</strong> dem Fahrerkonto gutgeschrieben (Gehalt wird dem Teamkonto belastet).
                </span>
              )}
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
