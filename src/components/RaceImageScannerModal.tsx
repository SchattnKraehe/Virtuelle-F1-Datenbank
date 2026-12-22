import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Flag,
  Loader2,
  ScanLine,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { findNextFreeDriverNumber } from '../lib/calculations';
import { WEATHER_OPTIONS } from '../lib/driverProfileMeta';
import { HELMET_PRESETS } from '../lib/seedData';
import { Driver, RaceWeather } from '../lib/types';
import { ModalShell } from './SharedUI';

interface AnalyzedRow {
  localId: string;
  rawPos: number;
  finishPos: number;
  driverName: string;
  matchedDriverId: string; // "" if not yet matched
  teamName: string;
  matchedTeamId: string;
  gridPos: number;
  computedStartPos: number;
  timeGap: string;
  penaltySec: number;
  gridDropNext: number;
  dnf: boolean;
  dsq: boolean;
  fastestLap: boolean;
  dotd: boolean;
  note: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

function normalizeName(str: string): string {
  return str
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9äöüß]+/g, ' ')
    .trim();
}

function fuzzyMatchDriver(name: string, drivers: Driver[]): string {
  const target = normalizeName(name);
  if (!target) return '';
  const exact = drivers.find((d) => normalizeName(d.name) === target);
  if (exact) return exact.id;
  const contains = drivers.find((d) => {
    const norm = normalizeName(d.name);
    return norm.includes(target) || target.includes(norm);
  });
  if (contains) return contains.id;
  const targetParts = target.split(' ').filter((p) => p.length >= 3);
  const byLastName = drivers.find((d) => {
    const parts = normalizeName(d.name).split(' ');
    return targetParts.some((tp) => parts.includes(tp));
  });
  return byLastName?.id ?? '';
}

function fuzzyMatchTeam(name: string, teams: Array<{ id: string; name: string; shortName: string }>): string {
  const target = normalizeName(name);
  if (!target) return '';
  const exact = teams.find(
    (t) =>
      normalizeName(t.name) === target ||
      normalizeName(t.shortName) === target ||
      normalizeName(t.name).includes(target) ||
      target.includes(normalizeName(t.name).split(' ')[0])
  );
  return exact?.id ?? '';
}

export const RaceImageScannerModal: React.FC<Props> = ({ open, onClose }) => {
  const {
    activeSeason,
    hasMultipleDivisions,
    selectedDivision,
    drivers,
    teams,
    settings,
    upsertDriver,
    saveRace,
    upsertPenalty,
    pushToast,
  } = useLeague();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'auto' | 'race' | 'qualifying'>('auto');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string>('');

  const [detectedType, setDetectedType] = useState<'race' | 'qualifying' | 'mixed'>('race');
  const [summary, setSummary] = useState<string>('');
  const [rows, setRows] = useState<AnalyzedRow[]>([]);

  // Race metadata for saving
  const [raceName, setRaceName] = useState('Großer Preis (Bild-Import)');
  const [track, setTrack] = useState('');
  const [round, setRound] = useState(6);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [division, setDivision] = useState(
    hasMultipleDivisions && selectedDivision !== 'all' ? selectedDivision : 1
  );
  const [weather, setWeather] = useState<RaceWeather>('Trocken Rennen');
  const [createPenalties, setCreatePenalties] = useState(true);
  const [copiedGrid, setCopiedGrid] = useState(false);

  const computedGridPreview = useMemo(() => {
    const ranked = rows
      .map((r, idx) => ({
        row: r,
        target: r.dsq ? 999 + idx : r.rawPos + r.gridDropNext,
        tie: r.gridDropNext > 0 ? 1 : 0,
      }))
      .sort((a, b) => {
        if (a.target !== b.target) return a.target - b.target;
        if (a.tie !== b.tie) return a.tie - b.tie;
        return a.row.rawPos - b.row.rawPos;
      });
    return ranked.map((item, idx) => ({ ...item.row, startPos: idx + 1 }));
  }, [rows]);

  const handleFileSelected = async (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorText('Bitte ein Bild im Format PNG, JPG oder WebP auswählen.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorText('Das Bild ist größer als 8 MB. Bitte etwas komprimieren.');
      return;
    }

    setErrorText('');
    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setPreviewUrl(dataUrl);
      const base64Part = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setImageBase64(base64Part);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!imageBase64) {
      setErrorText('Bitte zuerst einen Screenshot hochladen.');
      return;
    }
    setLoading(true);
    setErrorText('');

    try {
      const res = await fetch('/api/analyze-race-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          mode,
          knownDrivers: drivers.map((d) => d.name),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorText(data.error || 'Bild konnte nicht ausgewertet werden.');
        setLoading(false);
        return;
      }

      setDetectedType(data.detectedType || 'race');
      setSummary(data.summary || '');
      if (data.trackHint) {
        setTrack(data.trackHint);
        setRaceName(`Großer Preis · ${data.trackHint}`);
      }

      const mapped: AnalyzedRow[] = (data.rows || []).map(
        (r: Record<string, unknown>, idx: number) => {
          const driverName = String(r.driverName || `Fahrer ${idx + 1}`);
          const teamName = String(r.teamName || '');
          const matchedDriverId = fuzzyMatchDriver(driverName, drivers);
          const matchedDrv = drivers.find((d) => d.id === matchedDriverId);
          const matchedTeamId = fuzzyMatchTeam(teamName, teams) || matchedDrv?.teamId || '';
          return {
            localId: `row-${Date.now()}-${idx}`,
            rawPos: Number(r.rawPos || idx + 1),
            finishPos: Number(r.finishPos || idx + 1),
            driverName,
            matchedDriverId,
            teamName,
            matchedTeamId,
            gridPos: Number(r.gridPos || 0),
            computedStartPos: Number(r.computedStartPos || r.gridPos || idx + 1),
            timeGap: String(r.timeGap || ''),
            penaltySec: Number(r.penaltySec || 0),
            gridDropNext: Number(r.gridDropNext || 0),
            dnf: Boolean(r.dnf),
            dsq: Boolean(r.dsq),
            fastestLap: Boolean(r.fastestLap),
            dotd: false,
            note: String(r.note || ''),
          };
        }
      );

      setRows(mapped);
      pushToast(`${mapped.length} Fahrer aus Screenshot erkannt`, 'cyan');
    } catch {
      setErrorText('Verbindung zum Analyse-Server fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const updateRow = (localId: string, patch: Partial<AnalyzedRow>) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const handleQuickCreateDriver = async (row: AnalyzedRow) => {
    const newId = `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const targetDiv = hasMultipleDivisions ? division : 1;
    const nextNum = findNextFreeDriverNumber(drivers, {
      division: targetDiv,
      hasMultipleDivisions,
      preferredStart: 50,
    });
    const created: Driver = {
      id: newId,
      name: row.driverName,
      number: nextNum,
      countryCode: 'DE',
      countryName: 'Deutschland',
      status: row.matchedTeamId ? 'Teamfahrer' : 'Free Agent',
      teamId: row.matchedTeamId,
      division: hasMultipleDivisions ? division : 1,
      helmetUrl: HELMET_PRESETS[0].url,
      displayImageMode: 'helmet',
      isBlankProfile: true,
      ownerUid: '',
      marketValue: 1000000,
      baseOvr: 74,
      pace: 74,
      consistency: 74,
      racecraft: 74,
      experience: 70,
      careerPhase: 'Blanko',
      dna: 'Noch nicht festgelegt',
      strength: 'Noch nicht festgelegt',
      balance: 0,
      marketHistory: [{ roundLabel: `R${round}`, seasonId: activeSeason.id, value: 1000000, delta: 0 }],
    };
    await upsertDriver(created);
    updateRow(row.localId, { matchedDriverId: newId });
  };

  const handleSaveAsRace = async () => {
    if (rows.length === 0) return;

    const validRows = rows.filter((r) => r.matchedDriverId);
    if (validRows.length === 0) {
      setErrorText('Bitte mindestens einen Fahrer zuordnen oder per Klick neu anlegen.');
      return;
    }

    const rawResults = validRows.map((r) => {
      const drv = drivers.find((d) => d.id === r.matchedDriverId);
      const effectiveGrid = r.gridPos > 0 ? r.gridPos : r.computedStartPos || r.finishPos;
      return {
        driverId: r.matchedDriverId,
        teamId: r.matchedTeamId || drv?.teamId || '',
        gridPos: effectiveGrid,
        finishPos: r.finishPos,
        dnf: r.dnf,
        dsq: r.dsq,
        fastestLap: r.fastestLap,
        dotd: r.dotd,
        timeGap: r.dnf ? 'DNF' : r.dsq ? 'DSQ' : r.timeGap || (r.finishPos === 1 ? 'SIEGER' : '—'),
        penaltySec: r.penaltySec,
      };
    });

    await saveRace({
      seasonId: activeSeason.id,
      round,
      name: raceName.trim() || 'Grand Prix (Bild-Import)',
      track: track.trim() || 'Unbekannt',
      countryCode: 'DE',
      date,
      time: '20:00',
      laps: 25,
      distanceKm: 130,
      status: 'completed',
      division: hasMultipleDivisions ? division : 1,
      weather,
      dotdDriverId: rawResults.find((r) => r.dotd)?.driverId,
      fastestLapDriverId: rawResults.find((r) => r.fastestLap)?.driverId,
      rawResults,
    });

    if (createPenalties) {
      const penalized = validRows.filter((r) => r.penaltySec > 0 || r.gridDropNext > 0);
      for (const pRow of penalized) {
        await upsertPenalty({
          id: `pen-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          seasonId: activeSeason.id,
          raceId: `r${round}`,
          driverId: pRow.matchedDriverId,
          division: hasMultipleDivisions ? division : 1,
          reason: pRow.note || `Bild-Import R${round}: Zeit-/Gridstrafe`,
          timePenaltySec: pRow.penaltySec,
          penaltyPoints: pRow.gridDropNext > 0 ? 2 : 1,
          gridDrop: pRow.gridDropNext,
          fineAmount: 0,
          status: 'Bestätigt',
          date,
        });
      }
    }

    onClose();
  };

  const handleCopyGrid = () => {
    const lines = computedGridPreview.map(
      (r) =>
        `P${r.startPos} · ${r.driverName}${r.gridDropNext > 0 ? ` (+${r.gridDropNext} Grid-Strafe)` : ''}${r.penaltySec > 0 ? ` (+${r.penaltySec}s)` : ''}`
    );
    navigator.clipboard?.writeText(`Ermittelte Startaufstellung (${track || raceName}):\n${lines.join('\n')}`).catch(() => {});
    setCopiedGrid(true);
    pushToast('Startaufstellung in die Zwischenablage kopiert', 'cyan');
    window.setTimeout(() => setCopiedGrid(false), 2000);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Ergebnis-Bild auswerten (KI-Scanner)"
      subtitle={`Erkennt Platzierungen, Zeitstrafen & ermittelte Startplätze · Snapshot v${settings.settingsVersion}`}
      maxWidth="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Upload & Mode Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFileSelected(dropped);
            }}
            className="rounded-xl border-2 border-dashed border-[#06B6D4]/40 bg-[#060A0E] hover:border-[#22D3EE] transition-colors p-5 flex flex-col sm:flex-row items-center gap-4 cursor-pointer min-h-[140px]"
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Hochgeladener Ergebnis-Screenshot"
                className="w-full sm:w-48 h-28 object-cover rounded-lg border border-white/10 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-[#06B6D4]/12 border border-[#06B6D4]/30 flex items-center justify-center text-[#22D3EE] shrink-0">
                <Camera className="w-7 h-7" />
              </div>
            )}
            <div className="text-center sm:text-left min-w-0">
              <div className="text-sm font-semibold text-white">
                {previewUrl ? 'Anderes Bild auswählen' : 'Screenshot hochladen oder hierher ziehen'}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                PNG, JPG oder WebP (bis 8 MB) — ideal für F1-Rennergebnis- oder Qualifying-Tabellen inklusive Zeitstrafen.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
                e.target.value = '';
              }}
            />
          </div>

          <div className="rounded-xl bg-[#060A0E] border border-white/10 p-4 flex flex-col justify-between gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Was zeigt das Bild?</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'auto' | 'race' | 'qualifying')}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#0D1318] border border-white/12 text-white"
              >
                <option value="auto">Automatisch erkennen</option>
                <option value="race">Rennergebnis (Ziel &amp; Strafen)</option>
                <option value="qualifying">Qualifying (Startaufstellung berechnen)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={!imageBase64 || loading}
              onClick={handleAnalyze}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] disabled:opacity-45 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
              <span>{loading ? 'Wird analysiert…' : 'Bild jetzt auswerten'}</span>
            </button>
          </div>
        </div>

        {errorText && (
          <div className="rounded-lg bg-[#EF4444]/12 border border-[#EF4444]/35 px-4 py-3 text-xs text-[#FCA5A5] flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorText}</span>
          </div>
        )}

        {/* Extracted Editable Table */}
        {rows.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#22D3EE]">
                  {detectedType === 'qualifying'
                    ? 'Qualifying erkannt · Startaufstellung nach Strafen berechnet'
                    : 'Rennergebnis erkannt · Bitte prüfen & bestätigen'}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{summary}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyGrid}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:bg-white/5 cursor-pointer"
              >
                {copiedGrid ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Startliste kopieren</span>
              </button>
            </div>

            {/* Race Metadata Row */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Grand Prix Name</label>
                <input
                  value={raceName}
                  onChange={(e) => setRaceName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Runde</label>
                <input
                  type="number"
                  min={1}
                  value={round}
                  onChange={(e) => setRound(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Datum</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Wetter</label>
                <select
                  value={weather}
                  onChange={(e) => setWeather(e.target.value as RaceWeather)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white"
                >
                  {WEATHER_OPTIONS.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.emoji} {w.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              {hasMultipleDivisions && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Division</label>
                  <select
                    value={division}
                    onChange={(e) => setDivision(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[#060A0E] border border-white/12 text-white"
                  >
                    {Array.from({ length: activeSeason.divisionCount }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {activeSeason.divisionNames[i] || `Div ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Editable Table */}
            <div className="overflow-x-auto rounded-lg border border-white/10">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#080C10] text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="px-2.5 py-2">Pos</th>
                    <th className="px-2.5 py-2">Erkannt &rarr; Ligafahrer</th>
                    <th className="px-2.5 py-2">Team</th>
                    <th className="px-2.5 py-2 text-center">Startplatz</th>
                    <th className="px-2.5 py-2 text-center">Zeitstrafe</th>
                    <th className="px-2.5 py-2 text-center">Grid-Strafe</th>
                    <th className="px-2.5 py-2 text-right">Abstand</th>
                    <th className="px-2.5 py-2 text-center">FL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] bg-[#060A0E] tabular-nums">
                  {rows.map((r) => {
                    const computedStart = computedGridPreview.find((c) => c.localId === r.localId)?.startPos;
                    return (
                      <tr key={r.localId}>
                        <td className="px-2.5 py-2 font-mono font-bold text-[#EAB308]">
                          {r.dnf ? 'DNF' : r.dsq ? 'DSQ' : `P${r.finishPos}`}
                        </td>
                        <td className="px-2.5 py-2 min-w-[210px]">
                          <div className="text-[11px] text-slate-400 mb-1 truncate">
                            OCR: <span className="text-white">{r.driverName}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={r.matchedDriverId}
                              onChange={(e) => {
                                const id = e.target.value;
                                const d = drivers.find((x) => x.id === id);
                                updateRow(r.localId, {
                                  matchedDriverId: id,
                                  matchedTeamId: d?.teamId || r.matchedTeamId,
                                });
                              }}
                              className={`flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#0D1318] border ${
                                r.matchedDriverId ? 'border-white/12 text-white' : 'border-[#EAB308]/50 text-[#FDE047]'
                              }`}
                            >
                              <option value="">— Fahrer zuordnen —</option>
                              {drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  #{d.number} {d.name}
                                </option>
                              ))}
                            </select>
                            {!r.matchedDriverId && (
                              <button
                                type="button"
                                onClick={() => handleQuickCreateDriver(r)}
                                className="px-2 py-1 rounded bg-[#EAB308]/15 border border-[#EAB308]/40 text-[#FDE047] hover:bg-[#EAB308]/25 cursor-pointer shrink-0"
                                title="Als neues Blanko-Profil anlegen"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 min-w-[140px]">
                          <select
                            value={r.matchedTeamId}
                            onChange={(e) => updateRow(r.localId, { matchedTeamId: e.target.value })}
                            className="w-full px-2 py-1 text-[11px] rounded bg-[#0D1318] border border-white/12 text-white"
                          >
                            <option value="">Kein Team</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.shortName} · {t.name.split(' ')[0]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <div className="inline-flex flex-col items-center">
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={r.gridPos > 0 ? r.gridPos : computedStart || r.finishPos}
                              onChange={(e) => updateRow(r.localId, { gridPos: Number(e.target.value) })}
                              className="w-12 px-1.5 py-1 text-center font-mono rounded bg-[#0D1318] border border-white/12 text-white"
                            />
                            {detectedType === 'qualifying' && r.gridDropNext > 0 && (
                              <span className="text-[10px] font-mono text-[#22D3EE] mt-0.5">
                                &rarr; P{computedStart}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={120}
                            value={r.penaltySec}
                            onChange={(e) => updateRow(r.localId, { penaltySec: Number(e.target.value) })}
                            className={`w-14 px-1.5 py-1 text-center font-mono rounded bg-[#0D1318] border ${
                              r.penaltySec > 0 ? 'border-[#EF4444]/50 text-[#FCA5A5]' : 'border-white/12 text-slate-300'
                            }`}
                          />
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={r.gridDropNext}
                            onChange={(e) => updateRow(r.localId, { gridDropNext: Number(e.target.value) })}
                            className={`w-12 px-1.5 py-1 text-center font-mono rounded bg-[#0D1318] border ${
                              r.gridDropNext > 0 ? 'border-[#EAB308]/50 text-[#FDE047]' : 'border-white/12 text-slate-300'
                            }`}
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-slate-300 whitespace-nowrap">
                          {r.timeGap || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={r.fastestLap}
                            onChange={(e) => updateRow(r.localId, { fastestLap: e.target.checked })}
                            className="accent-[#22D3EE]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createPenalties}
                  onChange={(e) => setCreatePenalties(e.target.checked)}
                  className="accent-[#EF4444]"
                />
                <span>Erkannte Zeit- &amp; Grid-Strafen automatisch im Bereich „Strafen“ eintragen</span>
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-300 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={handleSaveAsRace}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#EAB308] text-[#0A0D12] hover:bg-[#FACC15] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Als Rennergebnis übernehmen</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {!rows.length && !loading && (
          <div className="text-center py-6 text-xs text-slate-500 flex items-center justify-center gap-2">
            <Upload className="w-4 h-4" />
            <span>Tipp: Du kannst direkt die Screenshots der letzten Saison hochladen — wir ordnen Fahrer, Strafen &amp; Startplätze automatisch vor.</span>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
