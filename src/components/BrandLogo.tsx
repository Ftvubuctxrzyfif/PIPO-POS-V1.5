import React, { useId } from 'react';

interface BrandIconProps {
  className?: string;
  customSrc?: string;
  alt?: string;
}

/**
 * Standalone geometric PIPO mobilePOS vector emblem.
 * Sharp at every size (16px favicon up to 512px desktop icon) on light and dark surfaces.
 */
export const BrandIcon: React.FC<BrandIconProps> = ({
  className = 'w-8 h-8',
  customSrc,
  alt = 'PIPO mobilePOS',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `pipo-bg-${uid}`;
  const accId = `pipo-acc-${uid}`;

  if (customSrc) {
    return (
      <img
        src={customSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`${className} rounded-lg object-cover shrink-0`}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      role="img"
      aria-label={alt}
      className={`${className} shrink-0`}
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="50%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#0B1220" />
        </linearGradient>
        <linearGradient id={accId} x1="32" y1="39" x2="44" y2="47" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="64" height="64" rx="15" fill={`url(#${bgId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="14.25"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.2"
        strokeWidth="1.5"
      />
      <rect
        x="16"
        y="10"
        width="32"
        height="44"
        rx="6.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <rect x="27" y="15" width="10" height="2.2" rx="1.1" fill="#FFFFFF" fillOpacity="0.9" />
      <path
        d="M24 22.5 H34.5 C39.2 22.5 42.5 25.4 42.5 29.7 C42.5 34 39.2 36.9 34.5 36.9 H29 V44 H24 Z M29 26.8 V32.6 H34 C36.1 32.6 37.5 31.4 37.5 29.7 C37.5 28 36.1 26.8 34 26.8 Z"
        fill="#FFFFFF"
        fillRule="evenodd"
      />
      <rect x="32.5" y="39.8" width="10.2" height="2.7" rx="1.35" fill={`url(#${accId})`} />
      <rect x="32.5" y="44" width="6.5" height="2.1" rx="1.05" fill="#7DD3FC" fillOpacity="0.85" />
      <rect x="27" y="48.2" width="10" height="1.6" rx="0.8" fill="#FFFFFF" fillOpacity="0.75" />
    </svg>
  );
};

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  storeName?: string;
  customLogo?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 'w-8 h-8', title: 'text-sm', sub: 'text-sm' },
  md: { icon: 'w-10 h-10', title: 'text-lg', sub: 'text-lg' },
  lg: { icon: 'w-14 h-14', title: 'text-2xl', sub: 'text-2xl' },
};

/**
 * Full PIPO mobilePOS brand lockup (icon + balanced wordmark).
 * Falls back cleanly to a custom store name/logo when configured in Settings.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  size = 'md',
  storeName,
  customLogo,
  className = '',
}) => {
  const s = SIZE_MAP[size];
  const isCustomName = Boolean(storeName && storeName.trim() && storeName.trim() !== 'PIPO mobilePOS');
  const primaryColor = variant === 'dark' ? 'text-white' : 'text-slate-900';
  const accentColor = variant === 'dark' ? 'text-sky-400' : 'text-blue-700';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 select-none ${className}`}>
      <BrandIcon className={s.icon} customSrc={customLogo} alt={storeName || 'PIPO mobilePOS'} />
      {isCustomName ? (
        <span className={`font-bold tracking-tight truncate whitespace-nowrap ${s.title} ${primaryColor}`}>
          {storeName}
        </span>
      ) : (
        <span className={`inline-flex items-baseline gap-1 leading-none tracking-tight whitespace-nowrap ${s.title}`}>
          <span className={`font-extrabold ${primaryColor}`}>PIPO</span>
          <span className={`font-medium ${accentColor}`}>mobilePOS</span>
        </span>
      )}
    </div>
  );
};
