/**
 * Pure domain constants for phone specs, exact 12 accessory categories, and spare-part categories.
 */

export const PHONE_STORAGE_OPTIONS = ['32GB', '64GB', '128GB', '256GB', '512GB', '1TB', 'Other'] as const;

export const PHONE_RAM_OPTIONS = ['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB', '24GB', 'Other'] as const;

export const PHONE_COLOR_OPTIONS = [
  'Black',
  'White',
  'Silver',
  'Gray',
  'Blue',
  'Light Blue',
  'Green',
  'Dark Green',
  'Purple',
  'Pink',
  'Gold',
  'Red',
  'Orange',
  'Yellow',
  'Titanium',
  'Other',
] as const;

/**
 * STRICTLY these exact 12 accessory categories — do not add others.
 */
export const ACCESSORY_CATEGORIES = [
  'Phone Cases',
  'Screen Protectors',
  'Chargers',
  'USB-C Cables',
  'Lightning Cables',
  'Micro-USB Cables',
  'Wireless Chargers',
  'Car Chargers',
  'Power Banks',
  'Earphones',
  'Wired Headphones',
  'Wireless Earbuds',
] as const;

export type AccessoryCategory = (typeof ACCESSORY_CATEGORIES)[number];

/**
 * Standard spare part categories (used for icons and category filtering).
 */
export const SPARE_PART_CATEGORIES = [
  'Screens & Displays',
  'Batteries',
  'Charging Ports',
  'Charging Flex',
  'Power Buttons',
  'Volume Buttons',
  'Cameras',
  'Speakers',
  'Earpieces',
  'Microphones',
  'Motherboards & ICs',
  'SIM Trays',
  'Back Covers',
  'Frames & Back Glass',
  'Fingerprint Sensors',
  'Flex Cables',
  'Other',
] as const;

/**
 * Format phone specs cleanly only when item is a phone.
 */
export function formatPhoneSpecs(item: {
  product_type?: string;
  ram?: string;
  storage?: string;
  color?: string;
}): string {
  if (item.product_type && item.product_type !== 'phone') return '';
  const parts = [
    item.ram ? `${item.ram} RAM` : '',
    item.storage || '',
    item.color || '',
  ].filter(Boolean);
  return parts.join(' · ');
}

export function buildPhoneLabel(item: {
  name?: string;
  ram?: string;
  storage?: string;
  color?: string;
}): string {
  const specs = [item.ram, item.storage, item.color].filter(Boolean).join(' · ');
  return specs ? `${item.name || ''} (${specs})` : item.name || '';
}

export type ItemGroup = 'product' | 'accessory' | 'spare_part';

export interface CategoryLike {
  id: number;
  name: string;
  type: string;
}

const ALLOWED_ACCESSORY_SET = new Set(ACCESSORY_CATEGORIES.map((c) => c.toLowerCase()));

export function isAllowedAccessoryCategory(name?: string | null): boolean {
  return ALLOWED_ACCESSORY_SET.has(String(name || '').trim().toLowerCase());
}

/**
 * Determines whether a product category represents mobile phones (enabling RAM/Storage/Color/IMEI).
 * Only checks categories in the 'product' group — never accessories or spare parts.
 */
export function isPhoneCategoryName(name?: string | null): boolean {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return false;
  return /\b(smartphone|smartphones|feature phone|feature phones|mobile phone|mobile phones|iphone|iphones)\b|^phones?$/i.test(n);
}

/**
 * Single source of truth for smart category classification across Inventory, Purchases, and Opening Stock.
 */
export function classifyCategory(cat?: { name?: string | null; type?: string | null } | null): {
  group: ItemGroup;
  productType: 'phone' | 'accessory' | 'general' | 'spare_part';
  isPhone: boolean;
  isAccessory: boolean;
  isSparePart: boolean;
} {
  if (!cat) {
    return {
      group: 'product',
      productType: 'general',
      isPhone: false,
      isAccessory: false,
      isSparePart: false,
    };
  }
  const type = String(cat.type || '').toLowerCase();
  if (type === 'spare_part') {
    return {
      group: 'spare_part',
      productType: 'spare_part',
      isPhone: false,
      isAccessory: false,
      isSparePart: true,
    };
  }
  if (type === 'accessory') {
    return {
      group: 'accessory',
      productType: 'accessory',
      isPhone: false,
      isAccessory: true,
      isSparePart: false,
    };
  }
  const isPhone = isPhoneCategoryName(cat.name);
  return {
    group: 'product',
    productType: isPhone ? 'phone' : 'general',
    isPhone,
    isAccessory: false,
    isSparePart: false,
  };
}

/**
 * Groups catalog categories into the 3 logical user-facing sections (strictly enforcing the 12 accessory categories).
 */
export function groupCatalogCategories<T extends CategoryLike>(categories: T[]): {
  products: T[];
  spareParts: T[];
  accessories: T[];
} {
  return {
    products: categories.filter((c) => c.type === 'product'),
    spareParts: categories.filter((c) => c.type === 'spare_part'),
    accessories: categories.filter((c) => c.type === 'accessory' && isAllowedAccessoryCategory(c.name)),
  };
}

