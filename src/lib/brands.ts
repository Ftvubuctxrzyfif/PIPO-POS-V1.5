/**
 * Centralized offline phone brand catalog (especially brands popular in Algeria).
 * Used across Inventory, Purchases, POS, Repairs, Spare Parts, and Global Search.
 */

export interface BrandMeta {
  name: string;
  color: string;
  textColor?: string;
  monogram: string;
  logoPath?: string;
}

export const DEFAULT_PHONE_BRANDS: BrandMeta[] = [
  { name: 'Samsung', color: '#1428A0', monogram: 'SA', logoPath: '/assets/brands/samsung.svg' },
  { name: 'Apple', color: '#111827', monogram: 'AP', logoPath: '/assets/brands/apple.svg' },
  { name: 'Xiaomi', color: '#FF6900', monogram: 'MI', logoPath: '/assets/brands/xiaomi.svg' },
  { name: 'Redmi', color: '#F97316', monogram: 'RM', logoPath: '/assets/brands/xiaomi.svg' },
  { name: 'POCO', color: '#EAB308', textColor: '#111827', monogram: 'PC' },
  { name: 'Huawei', color: '#CF0A2C', monogram: 'HW', logoPath: '/assets/brands/huawei.svg' },
  { name: 'Honor', color: '#0F172A', monogram: 'HN', logoPath: '/assets/brands/honor.svg' },
  { name: 'OPPO', color: '#046A38', monogram: 'OP', logoPath: '/assets/brands/oppo.svg' },
  { name: 'Realme', color: '#FFC915', textColor: '#111827', monogram: 'RL' },
  { name: 'Vivo', color: '#415FFF', monogram: 'VV', logoPath: '/assets/brands/vivo.svg' },
  { name: 'OnePlus', color: '#EB0028', monogram: '1+', logoPath: '/assets/brands/oneplus.svg' },
  { name: 'Motorola', color: '#005EB8', monogram: 'MT', logoPath: '/assets/brands/motorola.svg' },
  { name: 'Nokia', color: '#005AFF', monogram: 'NK', logoPath: '/assets/brands/nokia.svg' },
  { name: 'Tecno', color: '#0066CC', monogram: 'TC' },
  { name: 'Infinix', color: '#00A859', monogram: 'IX' },
  { name: 'itel', color: '#E60012', monogram: 'IT' },
  { name: 'Google Pixel', color: '#4285F4', monogram: 'GP', logoPath: '/assets/brands/google.svg' },
  { name: 'Sony', color: '#0F172A', monogram: 'SN', logoPath: '/assets/brands/sony.svg' },
  { name: 'Nothing', color: '#18181B', monogram: 'NT' },
  { name: 'Lenovo', color: '#E2231A', monogram: 'LN', logoPath: '/assets/brands/lenovo.svg' },
  { name: 'ZTE', color: '#0078D4', monogram: 'ZT' },
  { name: 'TCL', color: '#D71920', monogram: 'TC' },
  { name: 'Asus', color: '#00539B', monogram: 'AS', logoPath: '/assets/brands/asus.svg' },
  { name: 'Meizu', color: '#008CFF', monogram: 'MZ', logoPath: '/assets/brands/meizu.svg' },
  { name: 'Blackview', color: '#1E293B', monogram: 'BV' },
  { name: 'Ulefone', color: '#DC2626', monogram: 'UF' },
  { name: 'Doogee', color: '#EA580C', monogram: 'DG' },
  { name: 'Condor', color: '#0055A4', monogram: 'CD' },
  { name: 'Iris', color: '#0EA5E9', monogram: 'IR' },
  { name: 'Alcatel', color: '#009EE0', monogram: 'AL' },
  { name: 'Wiko', color: '#00A69C', monogram: 'WK' },
  { name: 'Other', color: '#64748B', monogram: '•' },
];

export const DEFAULT_BRAND_NAMES = DEFAULT_PHONE_BRANDS.map((b) => b.name);

const BRAND_MAP = new Map<string, BrandMeta>(
  DEFAULT_PHONE_BRANDS.map((b) => [b.name.toLowerCase(), b])
);

const ALIAS_LOGOS: Record<string, string> = {
  google: '/assets/brands/google.svg',
  pixel: '/assets/brands/google.svg',
  iphone: '/assets/brands/apple.svg',
  galaxy: '/assets/brands/samsung.svg',
  lg: '/assets/brands/lg.svg',
  htc: '/assets/brands/htc.svg',
};

export function getBrandMeta(brandName: string): BrandMeta {
  const key = (brandName || '').trim().toLowerCase();
  const hit = BRAND_MAP.get(key);
  if (hit) return hit;
  const clean = (brandName || '').trim();
  const aliasLogo = ALIAS_LOGOS[key];
  return {
    name: clean || 'Other',
    color: '#475569',
    textColor: '#ffffff',
    monogram: clean ? clean.slice(0, 2).toUpperCase() : '•',
    logoPath: aliasLogo,
  };
}
