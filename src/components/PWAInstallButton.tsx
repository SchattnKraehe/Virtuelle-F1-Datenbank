import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { resolvePublicUrl } from '../lib/calculations';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  // Already running as installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Racehub als App auf Smartphone oder Desktop installieren"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 text-[#22D3EE] hover:bg-[#06B6D4]/22 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="hidden sm:inline">App installieren</span>
        <span className="sm:hidden">App</span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-[#0D1318] border border-white/12 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={resolvePublicUrl('/pwa-192x192.png')}
                  alt="Racehub App-Icon"
                  className="w-11 h-11 rounded-xl border border-white/15 shrink-0"
                />
                <div>
                  <h3 className="font-display text-xl font-bold text-white leading-tight">
                    Racehub als App installieren
                  </h3>
                  <p className="text-xs text-slate-400">
                    Startet im Vollbild wie eine native App auf Handy &amp; PC
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-lg bg-[#060A0E] border border-[#06B6D4]/30 p-3.5 space-y-2 text-xs text-slate-300">
                <div className="font-semibold text-[#22D3EE] flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5" />
                  <span>iPhone / iPad (Safari)</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>
                    Öffne die veröffentlichte Racehub-URL direkt in <strong className="text-white">Safari</strong>.
                  </li>
                  <li>
                    Tippe unten auf das <strong className="text-white">Teilen</strong>-Symbol (Quadrat mit Pfeil nach oben).
                  </li>
                  <li>
                    Scrolle nach unten und tippe auf <strong className="text-white">„Zum Home-Bildschirm“</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-300">
                <div className="rounded-lg bg-[#060A0E] border border-[#06B6D4]/30 p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#22D3EE]">Android (Chrome / Edge)</div>
                  <p>
                    Öffne den veröffentlichten Link im Browser, tippe oben rechts auf das Menü (<strong className="text-white">⋮</strong>) und wähle{' '}
                    <strong className="text-white">„App installieren“</strong> bzw. <strong className="text-white">„Zum Startbildschirm hinzufügen“</strong>.
                  </p>
                </div>
                <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3.5 space-y-1.5">
                  <div className="font-semibold text-white">iPhone / iPad (Safari)</div>
                  <p>
                    In Safari unten auf <strong className="text-white">Teilen</strong> tippen und{' '}
                    <strong className="text-white">„Zum Home-Bildschirm“</strong> wählen.
                  </p>
                </div>
                <div className="rounded-lg bg-[#060A0E] border border-white/10 p-3.5 space-y-1.5">
                  <div className="font-semibold text-white">Windows / Mac (Chrome / Edge)</div>
                  <p>
                    Öffne Racehub in einem eigenen Browser-Tab und klicke rechts in der Adressleiste auf das{' '}
                    <strong className="text-white">Installieren</strong>-Symbol.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2 rounded-lg text-xs font-semibold bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#22D3EE] hover:bg-[#06B6D4]/25 transition-colors cursor-pointer"
            >
              Verstanden
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#0D1318] border border-[#F59E0B]/55 px-3 py-2 text-xs font-medium text-[#FBBF24] shadow-xl">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline-Modus — Zwischengespeicherte Daten aktiv</span>
    </div>
  );
};
