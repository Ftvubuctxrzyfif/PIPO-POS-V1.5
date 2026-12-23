/**
 * Subtle section accent color tokens (Sec 2 of PIPO mobilePOS V1.2).
 * Used ONLY for icons, navigation indicators, and small section accents.
 * Works cleanly in light/dark themes and Arabic RTL layouts.
 */
export const SECTION_ACCENTS = {
  phones: {
    icon: 'text-blue-600 dark:text-blue-400',
    navIcon: 'text-blue-400',
    activeBg: 'bg-blue-600/20 text-white border-s-2 border-blue-400',
    softBg: 'bg-blue-50 text-blue-700 border-blue-200',
    tabActive: 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-200/70',
    dot: 'bg-blue-500',
  },
  products: {
    icon: 'text-teal-600 dark:text-teal-400',
    navIcon: 'text-teal-400',
    activeBg: 'bg-teal-600/20 text-white border-s-2 border-teal-400',
    softBg: 'bg-teal-50 text-teal-700 border-teal-200',
    tabActive: 'bg-white text-teal-700 shadow-sm ring-1 ring-teal-200/70',
    dot: 'bg-teal-500',
  },
  spare_parts: {
    icon: 'text-amber-600 dark:text-amber-400',
    navIcon: 'text-amber-400',
    activeBg: 'bg-amber-600/20 text-white border-s-2 border-amber-400',
    softBg: 'bg-amber-50 text-amber-700 border-amber-200',
    tabActive: 'bg-white text-amber-700 shadow-sm ring-1 ring-amber-200/70',
    dot: 'bg-amber-500',
  },
  accessories: {
    icon: 'text-purple-600 dark:text-purple-400',
    navIcon: 'text-purple-400',
    activeBg: 'bg-purple-600/20 text-white border-s-2 border-purple-400',
    softBg: 'bg-purple-50 text-purple-700 border-purple-200',
    tabActive: 'bg-white text-purple-700 shadow-sm ring-1 ring-purple-200/70',
    dot: 'bg-purple-500',
  },
  purchases: {
    icon: 'text-green-600 dark:text-green-400',
    navIcon: 'text-green-400',
    activeBg: 'bg-green-600/20 text-white border-s-2 border-green-400',
    softBg: 'bg-green-50 text-green-700 border-green-200',
    tabActive: 'bg-white text-green-700 shadow-sm ring-1 ring-green-200/70',
    dot: 'bg-green-500',
  },
  pos: {
    icon: 'text-emerald-600 dark:text-emerald-400',
    navIcon: 'text-emerald-400',
    activeBg: 'bg-emerald-600/20 text-white border-s-2 border-emerald-400',
    softBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    tabActive: 'bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-200/70',
    dot: 'bg-emerald-500',
  },
  repairs: {
    icon: 'text-cyan-600 dark:text-cyan-400',
    navIcon: 'text-cyan-400',
    activeBg: 'bg-cyan-600/20 text-white border-s-2 border-cyan-400',
    softBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    tabActive: 'bg-white text-cyan-700 shadow-sm ring-1 ring-cyan-200/70',
    dot: 'bg-cyan-500',
  },
  repair_losses: {
    icon: 'text-red-600 dark:text-red-400',
    navIcon: 'text-red-400',
    activeBg: 'bg-red-600/20 text-white border-s-2 border-red-400',
    softBg: 'bg-red-50 text-red-700 border-red-200',
    tabActive: 'bg-white text-red-700 shadow-sm ring-1 ring-red-200/70',
    dot: 'bg-red-500',
  },
  returns: {
    icon: 'text-orange-600 dark:text-orange-400',
    navIcon: 'text-orange-400',
    activeBg: 'bg-orange-600/20 text-white border-s-2 border-orange-400',
    softBg: 'bg-orange-50 text-orange-700 border-orange-200',
    tabActive: 'bg-white text-orange-700 shadow-sm ring-1 ring-orange-200/70',
    dot: 'bg-orange-500',
  },
  expenses: {
    icon: 'text-rose-600 dark:text-rose-400',
    navIcon: 'text-rose-400',
    activeBg: 'bg-rose-600/20 text-white border-s-2 border-rose-400',
    softBg: 'bg-rose-50 text-rose-700 border-rose-200',
    tabActive: 'bg-white text-rose-700 shadow-sm ring-1 ring-rose-200/70',
    dot: 'bg-rose-500',
  },
  reports: {
    icon: 'text-indigo-600 dark:text-indigo-400',
    navIcon: 'text-indigo-400',
    activeBg: 'bg-indigo-600/20 text-white border-s-2 border-indigo-400',
    softBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    tabActive: 'bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200/70',
    dot: 'bg-indigo-500',
  },
} as const;

export type AccentKey = keyof typeof SECTION_ACCENTS;
