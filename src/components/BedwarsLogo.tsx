import React from 'react';

interface BedwarsLogoProps {
  compact?: boolean;
}

export const BedwarsLogo: React.FC<BedwarsLogoProps> = ({ compact = false }) => {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${compact ? '' : 'flex-col gap-4'}`}>
      {/* Original geometric voxel shield + bed crown emblem */}
      <svg
        width={compact ? 36 : 84}
        height={compact ? 36 : 84}
        viewBox="0 0 84 84"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_12px_28px_rgba(14,165,233,0.4)]"
        aria-hidden="true"
      >
        <polygon points="42,4 76,20 76,56 42,80 8,56 8,20" fill="#0f172a" stroke="#38bdf8" strokeWidth="3.5" />
        <polygon points="42,10 68,23 68,52 42,72 16,52 16,23" fill="#1e293b" />
        {/* Stylized crossed blades */}
        <path d="M24 26L60 58" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="square" />
        <path d="M60 26L24 58" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="square" />
        <path d="M20 50L30 60" stroke="#f59e0b" strokeWidth="4" />
        <path d="M64 50L54 60" stroke="#f59e0b" strokeWidth="4" />
        {/* Center red bed voxel icon */}
        <rect x="26" y="36" width="32" height="14" rx="2" fill="#ef4444" stroke="#0f172a" strokeWidth="2.5" />
        <rect x="28" y="32" width="11" height="8" rx="1" fill="#f8fafc" />
        <rect x="24" y="48" width="6" height="6" fill="#7c4d25" />
        <rect x="54" y="48" width="6" height="6" fill="#7c4d25" />
      </svg>

      <div className={compact ? 'leading-none' : 'text-center'}>
        <span
          className={`font-display font-bold tracking-[0.12em] text-white block ${
            compact
              ? 'text-xl'
              : 'text-5xl sm:text-7xl drop-shadow-[0_6px_24px_rgba(15,23,42,0.85)]'
          }`}
        >
          BED<span className="text-sky-400">WARS</span>
        </span>
        {!compact && (
          <span className="block mt-1.5 text-xs sm:text-sm font-medium tracking-[0.28em] text-slate-200/90 uppercase">
            3D Online Sky Archipelago
          </span>
        )}
      </div>
    </div>
  );
};
