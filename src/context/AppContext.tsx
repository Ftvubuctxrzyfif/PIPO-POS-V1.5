import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { type Lang, translate, type TranslationKey } from '../i18n/index.ts';

export interface AppUser {
  id: number;
  username: string;
  full_name: string;
  role: 'admin' | 'manager' | 'cashier' | 'technician';
  permissions: string[];
  active: number;
}

export interface ShopSettings {
  store_name: string;
  store_logo: string;
  store_address: string;
  store_phone: string;
  store_email: string;
  store_tax_id: string;
  store_extra_info: string;
  receipt_footer: string;
  return_policy: string;
  warranty_policy: string;
  currency: string;
  language: Lang;
  tax_enabled: boolean;
  tax_rate: number;
  allow_negative_stock: boolean;
  default_warranty_months: number;
  default_repair_warranty_days: number;
  default_barcode_format: 'EAN13' | 'EAN8' | 'CODE128';
  default_label_size: string;
  label_show_price: boolean;
  label_show_sku: boolean;
  label_show_name: boolean;
  default_paper_size: '58mm' | '80mm' | 'A4';
  printer_name: string;
  low_stock_threshold: number;
  auto_backup_enabled: boolean;
  auto_backup_interval_hours: number;
  backup_location: string;
  invoice_prefix: string;
  repair_prefix: string;
  purchase_prefix: string;
}

export interface ToastMsg {
  id: number;
  text: string;
  kind: 'success' | 'error' | 'info';
}

interface AppContextValue {
  token: string | null;
  user: AppUser | null;
  settings: ShopSettings;
  lang: Lang;
  dir: 'ltr' | 'rtl';
  t: (key: TranslationKey | string) => string;
  can: (perm: string) => boolean;
  setSession: (token: string, user: AppUser, settings: ShopSettings) => void;
  clearSession: () => Promise<void>;
  setLanguage: (lang: Lang) => Promise<void>;
  updateSettingsState: (next: ShopSettings) => void;
  api: <T = any>(path: string, init?: RequestInit) => Promise<T>;
  toast: (text: string, kind?: 'success' | 'error' | 'info') => void;
  activePage: string;
  setActivePage: (page: string) => void;
  openPrint: (doc: PrintableDoc) => void;
  printDoc: PrintableDoc | null;
  closePrint: () => void;
  openLabelPrint: (items: LabelItem[]) => void;
  labelItems: LabelItem[] | null;
  closeLabelPrint: () => void;
}

export interface PrintableDoc {
  docType:
    | 'sale'
    | 'purchase'
    | 'repair_intake'
    | 'repair_estimate'
    | 'repair_completion'
    | 'repair_warranty'
    | 'payment'
    | 'return'
    | 'statement'
    | 'expense'
    | 'cash_z';
  title: string;
  docNo: string;
  date: string;
  paperSize?: '58mm' | '80mm' | 'A4';
  partyLabel?: string;
  partyName?: string;
  partyPhone?: string;
  partyAddress?: string;
  staffName?: string;
  items?: Array<{
    name: string;
    meta?: string;
    qty: number;
    unitPrice: number;
    discount?: number;
    total: number;
  }>;
  totals?: Array<{ label: string; value: string; bold?: boolean }>;
  metaFields?: Array<{ label: string; value: string }>;
  notes?: string;
  warrantyText?: string;
}

export interface LabelItem {
  name: string;
  sku?: string;
  barcode: string;
  format: 'EAN13' | 'EAN8' | 'CODE128';
  price: number;
  copies?: number;
}

const DEFAULT_S: ShopSettings = {
  store_name: 'PIPO mobilePOS',
  store_logo: '',
  store_address: '',
  store_phone: '',
  store_email: '',
  store_tax_id: '',
  store_extra_info: '',
  receipt_footer: 'Thank you for your business!',
  return_policy: '',
  warranty_policy: '',
  currency: 'DZD',
  language: 'en',
  tax_enabled: false,
  tax_rate: 0,
  allow_negative_stock: false,
  default_warranty_months: 3,
  default_repair_warranty_days: 30,
  default_barcode_format: 'CODE128',
  default_label_size: '50x25',
  label_show_price: true,
  label_show_sku: false,
  label_show_name: true,
  default_paper_size: '80mm',
  printer_name: '',
  low_stock_threshold: 3,
  auto_backup_enabled: true,
  auto_backup_interval_hours: 24,
  backup_location: '',
  invoice_prefix: 'INV',
  repair_prefix: 'REP',
  purchase_prefix: 'PUR',
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Bearer session token stays strictly in React memory (never persisted in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_S);
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('ar_ui_lang');
    return saved === 'fr' || saved === 'ar' || saved === 'en' ? saved : 'en';
  });
  const [activePage, setActivePage] = useState('dashboard');
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [printDoc, setPrintDoc] = useState<PrintableDoc | null>(null);
  const [labelItems, setLabelItems] = useState<LabelItem[] | null>(null);

  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    localStorage.setItem('ar_ui_lang', lang);
  }, [lang, dir]);

  const toast = useCallback((text: string, kind: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const api = useCallback(
    async <T = any>(path: string, init: RequestInit = {}): Promise<T> => {
      const headers = new Headers(init.headers || {});
      if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(path, { ...init, headers });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { error: text || 'Unexpected server response' };
      }
      if (!res.ok) {
        if (res.status === 401 && path !== '/api/auth/login') {
          setToken(null);
          setUser(null);
        }
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  const setSession = useCallback((newToken: string, newUser: AppUser, newSettings: ShopSettings) => {
    setToken(newToken);
    setUser(newUser);
    if (newSettings) {
      setSettings({ ...DEFAULT_S, ...newSettings });
      if (['en', 'fr', 'ar'].includes(newSettings.language)) {
        setLangState(newSettings.language);
      }
    }
    setActivePage(newUser.role === 'cashier' ? 'pos' : newUser.role === 'technician' ? 'repairs' : 'dashboard');
  }, []);

  const clearSession = useCallback(async () => {
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore
      }
    }
    setToken(null);
    setUser(null);
  }, [token]);

  const setLanguage = useCallback(
    async (next: Lang) => {
      setLangState(next);
      setSettings((s) => ({ ...s, language: next }));
      if (token) {
        try {
          await fetch('/api/settings', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ language: next }),
          });
        } catch {
          // non-fatal
        }
      }
    },
    [token]
  );

  const can = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.role === 'admin') return true;
      return user.permissions.includes(perm);
    },
    [user]
  );

  const t = useCallback((key: TranslationKey | string) => translate(lang, key), [lang]);

  return (
    <AppContext.Provider
      value={{
        token,
        user,
        settings,
        lang,
        dir,
        t,
        can,
        setSession,
        clearSession,
        setLanguage,
        updateSettingsState: (next) => setSettings({ ...DEFAULT_S, ...next }),
        api,
        toast,
        activePage,
        setActivePage,
        openPrint: (doc) => setPrintDoc(doc),
        printDoc,
        closePrint: () => setPrintDoc(null),
        openLabelPrint: (items) => setLabelItems(items),
        labelItems,
        closeLabelPrint: () => setLabelItems(null),
      }}
    >
      {children}
      {/* Clean toast stack */}
      <div className="fixed bottom-4 end-4 z-[90] flex flex-col gap-2 no-print pointer-events-none">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-lg text-sm font-medium border shadow-md transition-all ${
              item.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : item.kind === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-900 border-slate-800 text-white'
            }`}
          >
            {item.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
