import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Shield, Trophy, X } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { countryCodeToFlag, getCountryFlagUrl, resolvePublicUrl } from '../lib/calculations';

export function getDriverPortraitUrl(driver: {
  helmetUrl: string;
  avatarUrl?: string;
  displayImageMode?: 'helmet' | 'avatar';
}): string {
  if (driver.displayImageMode === 'avatar' && driver.avatarUrl) {
    return driver.avatarUrl;
  }
  return driver.helmetUrl;
}

export const HelmetImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  teamColor?: string;
}> = ({ src, alt, className = 'w-16 h-16', teamColor = '#06B6D4' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-lg flex items-center justify-center bg-[#181E29] border border-white/10 shrink-0`}
        style={{
          backgroundImage: `radial-gradient(circle at 30% 30%, ${teamColor}33, transparent 70%)`,
        }}
      >
        <Shield className="w-1/2 h-1/2 text-slate-400" />
      </div>
    );
  }

  return (
    <img
      src={resolvePublicUrl(src)}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover rounded-lg border border-white/10 bg-[#0E1218] shrink-0`}
    />
  );
};

export const CountryFlag: React.FC<{
  code?: string;
  alt?: string;
  className?: string;
}> = ({ code, alt, className = 'w-6 h-4' }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = getCountryFlagUrl(code);
  const failed = Boolean(src && failedSrc === src);

  if (!src || failed) {
    return (
      <span
        className="inline-flex items-center justify-center leading-none shrink-0"
        title={alt || code || ''}
        aria-label={alt || code || 'Flagge'}
      >
        {countryCodeToFlag(code || '')}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt || code || 'Flagge'}
      title={alt || code || ''}
      onError={() => setFailedSrc(src)}
      className={`${className} inline-block object-contain shrink-0 select-none pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]`}
    />
  );
};

export const DriverCarVisual: React.FC<{
  team?: { name: string; color?: string; carImageUrl?: string; carSideImageUrl?: string };
  status?: 'Teamfahrer' | 'Free Agent' | 'Nicht verfügbar';
  variant?: 'banner' | 'card' | 'table';
  forceShowCar?: boolean;
}> = ({ team, status, variant = 'table', forceShowCar = false }) => {
  const activeImgUrl =
    variant === 'table'
      ? team?.carSideImageUrl || team?.carImageUrl
      : team?.carImageUrl || team?.carSideImageUrl;
  const showForcedCar = Boolean(forceShowCar && team && activeImgUrl);
  const isNotAvailable = status === 'Nicht verfügbar' && !showForcedCar;
  const isFreeAgent = !showForcedCar && (!team || status === 'Free Agent' || !activeImgUrl);

  if (isNotAvailable) {
    if (variant === 'banner') {
      return (
        <div className="flex items-center justify-center w-full h-full pointer-events-none select-none px-4">
          <div className="border-4 border-[#EF4444]/85 bg-[#EF4444]/10 px-6 sm:px-10 py-3 sm:py-4 -rotate-3 shadow-[0_0_40px_rgba(239,68,68,0.22)]">
            <span className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[0.14em] text-[#EF4444] leading-none whitespace-nowrap">
              Nicht verfügbar
            </span>
          </div>
        </div>
      );
    }
    if (variant === 'card') {
      return (
        <div className="flex items-center justify-center h-11 w-full pointer-events-none select-none">
          <span className="border-2 border-[#EF4444]/80 bg-[#EF4444]/10 px-2.5 py-0.5 -rotate-3 font-display text-xs font-extrabold uppercase tracking-[0.12em] text-[#F87171] whitespace-nowrap">
            Nicht verfügbar
          </span>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center justify-center h-8 w-36 pointer-events-none select-none">
        <span className="border border-[#EF4444]/80 bg-[#EF4444]/10 px-1.5 py-0.5 -rotate-3 font-display text-[10px] font-extrabold uppercase tracking-[0.09em] text-[#F87171] leading-none whitespace-nowrap">
          Nicht verfügbar
        </span>
      </div>
    );
  }

  if (isFreeAgent) {
    if (variant === 'banner') {
      return (
        <div className="flex items-center justify-center w-full h-full pointer-events-none select-none px-4">
          <div className="text-center -rotate-2">
            <div className="font-display italic text-5xl sm:text-7xl font-black uppercase leading-[0.86] tracking-[0.04em] text-transparent bg-clip-text bg-gradient-to-r from-[#22D3EE] via-[#60A5FA] to-[#E879F9] drop-shadow-[0_0_32px_rgba(34,211,238,0.35)]">
              Free
              <br />
              Agent
            </div>
          </div>
        </div>
      );
    }
    if (variant === 'card') {
      return (
        <div className="flex items-center justify-center h-11 w-full pointer-events-none select-none">
          <span className="font-display italic text-base font-black uppercase tracking-[0.08em] text-transparent bg-clip-text bg-gradient-to-r from-[#22D3EE] via-[#60A5FA] to-[#E879F9] drop-shadow-[0_0_12px_rgba(34,211,238,0.3)] leading-none">
            Free Agent
          </span>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center justify-center h-8 w-36 pointer-events-none select-none">
        <span className="font-display italic text-xs font-black uppercase tracking-[0.06em] text-transparent bg-clip-text bg-gradient-to-r from-[#22D3EE] via-[#60A5FA] to-[#E879F9] leading-[0.92] text-center">
          Free
          <br />
          Agent
        </span>
      </div>
    );
  }

  if (!team || !activeImgUrl) return null;

  const resolvedImgUrl = resolvePublicUrl(activeImgUrl);

  if (variant === 'banner') {
    return (
      <img
        src={resolvedImgUrl}
        alt={`Fahrzeug ${team.name}`}
        className="w-[90%] max-w-[680px] h-auto max-h-[210px] sm:max-h-[255px] object-contain object-center drop-shadow-[0_18px_28px_rgba(0,0,0,0.8)] pointer-events-none select-none"
      />
    );
  }

  if (variant === 'card') {
    return (
      <div className="flex items-center justify-center h-12 w-full">
        <img
          src={resolvedImgUrl}
          alt={`Fahrzeug ${team.name}`}
          className="h-11 max-w-[160px] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] pointer-events-none select-none"
        />
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-center h-8 w-36">
      <img
        src={resolvedImgUrl}
        alt={`Fahrzeug ${team.name}`}
        className="h-8 max-w-[138px] object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)] pointer-events-none select-none"
      />
    </div>
  );
};

export const DivisionSelector: React.FC<{
  allowAll?: boolean;
  value?: 'all' | number;
  onChange?: (val: 'all' | number) => void;
}> = ({ allowAll = true, value, onChange }) => {
  const { activeSeason, hasMultipleDivisions, selectedDivision, setSelectedDivision } = useLeague();

  // Strictly hide unnecessary division filters when season has only 1 division!
  if (!hasMultipleDivisions) return null;

  const currentVal = value ?? selectedDivision;
  const handleChange = onChange ?? setSelectedDivision;

  return (
    <div className="inline-flex items-center gap-1 p-1 bg-[#12161E] border border-white/10 rounded-lg overflow-x-auto max-w-full">
      {allowAll && (
        <button
          type="button"
          onClick={() => handleChange('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            currentVal === 'all'
              ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          Alle Divisionen
        </button>
      )}
      {Array.from({ length: activeSeason.divisionCount }, (_, idx) => {
        const divNum = idx + 1;
        const label = activeSeason.divisionNames[idx] || `Division ${divNum}`;
        const active = currentVal === divNum;
        return (
          <button
            key={divNum}
            type="button"
            onClick={() => handleChange(divNum)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#06B6D4]/20 text-[#22D3EE] border border-[#06B6D4]/40'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};

export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-xl bg-[#12161E] border border-white/10 shadow-2xl`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-6 py-4 bg-[#12161E]/95 backdrop-blur border-b border-white/8">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Schließen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-xl border border-white/8 bg-[#12161E] p-10 text-center">
    <Trophy className="w-8 h-8 text-slate-500 mx-auto mb-3" />
    <h3 className="font-display text-xl font-semibold text-white">{title}</h3>
    <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 px-4 py-2 text-sm font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}> = ({ title, subtitle, right }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
    <div>
      <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
        {title}
      </h1>
      {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
    </div>
    {right && <div className="flex flex-wrap items-center gap-3">{right}</div>}
  </div>
);

export const TeamColorBar: React.FC<{ color: string; className?: string }> = ({
  color,
  className = 'w-1 h-4 rounded-full',
}) => <span className={`inline-block shrink-0 ${className}`} style={{ backgroundColor: color }} />;

export const CollapsibleDriverSection: React.FC<{
  title: string;
  subtitle?: string;
  count: number;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: () => void;
  tone?: 'active' | 'muted';
  children: React.ReactNode;
}> = ({
  title,
  subtitle,
  count,
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
  tone = 'active',
  children,
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleToggle = () => {
    if (onToggle) onToggle();
    else setInternalOpen((prev) => !prev);
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-colors text-left cursor-pointer ${
          tone === 'active'
            ? 'bg-[#12161E] border-white/10 hover:border-[#06B6D4]/45'
            : 'bg-[#0D1118] border-white/[0.07] hover:border-white/20'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isOpen ? (
            <ChevronDown
              className={`w-4 h-4 shrink-0 ${
                tone === 'active' ? 'text-[#22D3EE]' : 'text-slate-400'
              }`}
            />
          ) : (
            <ChevronRight
              className={`w-4 h-4 shrink-0 ${
                tone === 'active' ? 'text-[#22D3EE]' : 'text-slate-400'
              }`}
            />
          )}
          <span
            className={`font-display text-lg font-bold tracking-tight truncate ${
              tone === 'active' ? 'text-white' : 'text-slate-300'
            }`}
          >
            {title}
          </span>
          <span
            className={`font-mono text-xs px-2 py-0.5 rounded border tabular-nums shrink-0 ${
              tone === 'active'
                ? 'bg-[#06B6D4]/12 border-[#06B6D4]/35 text-[#22D3EE]'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            {count}
          </span>
          {subtitle && (
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              · {subtitle}
            </span>
          )}
        </div>
        <span className="text-[11px] font-medium text-slate-400 shrink-0">
          {isOpen ? 'Einklappen' : 'Aufklappen'}
        </span>
      </button>

      {isOpen && <div>{children}</div>}
    </div>
  );
};

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0D12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl bg-[#12161E] border border-[#EF4444]/40 p-6">
            <h2 className="font-display text-2xl font-bold text-[#EF4444]">
              Ein Fehler ist aufgetreten
            </h2>
            <p className="text-sm text-slate-300 mt-2 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 text-sm font-medium rounded-lg bg-[#06B6D4] text-[#041218] hover:bg-[#22D3EE] cursor-pointer"
            >
              Neu laden
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
