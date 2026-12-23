import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, Smartphone, Check } from 'lucide-react';
import { DEFAULT_PHONE_BRANDS, getBrandMeta } from '../lib/brands';

interface BrandBadgeProps {
  brand?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showName?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: { box: 'w-4 h-4 text-[7px] rounded', icon: 'w-2.5 h-2.5' },
  sm: { box: 'w-5 h-5 text-[8px] rounded', icon: 'w-3 h-3' },
  md: { box: 'w-6 h-6 text-[9px] rounded-md', icon: 'w-3.5 h-3.5' },
  lg: { box: 'w-8 h-8 text-[11px] rounded-lg', icon: 'w-4 h-4' },
};

/**
 * Offline local brand logo badge.
 * Renders real bundled SVG logos from /public/assets/brands/ (100% offline, zero CDN dependency)
 * with a clean brand initials fallback if a brand has no bundled logo or fails to load.
 */
export function BrandLogo({
  brand,
  size = 'sm',
  className = '',
}: {
  brand?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const s = SIZE_MAP[size];
  const clean = (brand || '').trim();

  useEffect(() => {
    setImgFailed(false);
  }, [clean]);

  if (!clean || clean.toLowerCase() === 'other') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 bg-slate-200 text-slate-600 font-bold select-none ${s.box} ${className}`}
        title={clean || 'Other'}
      >
        <Smartphone className={s.icon} />
      </span>
    );
  }
  const meta = getBrandMeta(clean);
  if (meta.logoPath && !imgFailed) {
    return (
      <img
        src={meta.logoPath}
        alt={clean}
        title={clean}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 object-contain select-none shadow-xs ${s.box} ${className}`}
      />
    );
  }
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 font-extrabold tracking-tight leading-none select-none shadow-xs ${s.box} ${className}`}
      style={{ backgroundColor: meta.color, color: meta.textColor || '#ffffff' }}
      title={clean}
    >
      <span>{meta.monogram}</span>
    </span>
  );
}

export function BrandBadge({ brand, size = 'sm', showName = true, className = '' }: BrandBadgeProps) {
  if (!brand) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 max-w-full ${className}`}>
      <BrandLogo brand={brand} size={size} />
      {showName && <span className="truncate font-medium text-slate-700">{brand}</span>}
    </span>
  );
}

interface BrandSelectProps {
  value: string;
  onChange: (value: string) => void;
  brands?: Array<{ id?: number; name: string }>;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
}

/**
 * Searchable dropdown with offline local brand logos beside every brand name.
 */
export function BrandSelect({
  value,
  onChange,
  brands,
  placeholder = 'Select brand...',
  allowEmpty = true,
  emptyLabel = 'All Brands',
  className = '',
}: BrandSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Merge DB brands with built-in Algerian-popular default brands (deduplicated case-insensitively)
  const mergedNames: string[] = [];
  const seen = new Set<string>();
  const add = (n: string) => {
    const clean = n.trim();
    if (!clean) return;
    const k = clean.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    mergedNames.push(clean);
  };
  if (brands && brands.length > 0) {
    for (const b of brands) add(b.name);
  }
  for (const b of DEFAULT_PHONE_BRANDS) add(b.name);

  const filtered = search.trim()
    ? mergedNames.filter((n) => n.toLowerCase().includes(search.trim().toLowerCase()))
    : mergedNames;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setSearch('');
        }}
        className="input flex items-center justify-between gap-2 text-start cursor-pointer bg-white min-h-[38px]"
      >
        <span className="flex items-center gap-2 min-w-0">
          {value ? (
            <>
              <BrandLogo brand={value} size="sm" />
              <span className="truncate text-slate-900 font-medium">{value}</span>
            </>
          ) : (
            <span className="truncate text-slate-500">{allowEmpty ? emptyLabel : placeholder}</span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[200px] bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand..."
              className="w-full text-xs bg-transparent outline-none text-slate-800"
            />
          </div>
          <div className="max-h-60 overflow-y-auto py-1">
            {allowEmpty && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className={`w-full px-3 py-1.5 text-xs flex items-center justify-between hover:bg-blue-50 text-start ${
                  !value ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-600'
                }`}
              >
                <span>{emptyLabel}</span>
                {!value && <Check className="w-3.5 h-3.5" />}
              </button>
            )}
            {filtered.map((name) => {
              const selected = value.toLowerCase() === name.toLowerCase();
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 hover:bg-blue-50 text-start ${
                    selected ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <BrandLogo brand={name} size="sm" />
                    <span className="truncate">{name}</span>
                  </span>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-3 py-3 text-xs text-slate-400 text-center">No brands match</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
