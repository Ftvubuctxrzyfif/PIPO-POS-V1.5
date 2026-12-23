/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import {
  BarChart3,
  Boxes,
  Cpu,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  Wallet,
  Wrench,
  X,
  Banknote,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { type Lang } from './i18n/index.ts';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { POSPage } from './pages/POSPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { AccessoriesPage } from './pages/AccessoriesPage.tsx';
import { SparePartsPage } from './pages/SparePartsPage.tsx';
import { RepairsPage } from './pages/RepairsPage.tsx';
import { PurchasesPage } from './pages/PurchasesPage.tsx';
import { CustomersPage } from './pages/CustomersPage.tsx';
import { SuppliersPage } from './pages/SuppliersPage.tsx';
import { DebtsPage } from './pages/DebtsPage.tsx';
import { ReturnsPage } from './pages/ReturnsPage.tsx';
import { WarrantyPage } from './pages/WarrantyPage.tsx';
import { CashRegisterPage } from './pages/CashRegisterPage.tsx';
import { ExpensesPage } from './pages/ExpensesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { DocumentPrintModal } from './components/DocumentPrintModal.tsx';
import { LabelPrintModal } from './components/BarcodeView.tsx';
import { GlobalSearch } from './components/GlobalSearch.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { SECTION_ACCENTS, type AccentKey } from './lib/accents.ts';

const NAV_ITEMS: Array<{
  id: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: string;
  accent?: AccentKey;
}> = [
  { id: 'dashboard', labelKey: 'nav_dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
  { id: 'pos', labelKey: 'nav_pos', icon: ShoppingCart, perm: 'pos.use', accent: 'pos' },
  { id: 'inventory', labelKey: 'nav_inventory', icon: Boxes, perm: 'inventory.view', accent: 'phones' },
  { id: 'accessories', labelKey: 'nav_accessories', icon: Headphones, perm: 'inventory.view', accent: 'accessories' },
  { id: 'spare_parts', labelKey: 'nav_spare_parts', icon: Cpu, perm: 'spare_parts.view', accent: 'spare_parts' },
  { id: 'repairs', labelKey: 'nav_repairs', icon: Wrench, perm: 'repairs.view', accent: 'repairs' },
  { id: 'purchases', labelKey: 'nav_purchases', icon: ShoppingBag, perm: 'purchases.view', accent: 'purchases' },
  { id: 'customers', labelKey: 'nav_customers', icon: Users, perm: 'customers.view' },
  { id: 'suppliers', labelKey: 'nav_suppliers', icon: Truck, perm: 'suppliers.view' },
  { id: 'debts', labelKey: 'nav_debts', icon: Banknote, perm: 'debts.view' },
  { id: 'returns', labelKey: 'nav_returns', icon: RotateCcw, perm: 'returns.manage', accent: 'returns' },
  { id: 'warranties', labelKey: 'nav_warranties', icon: ShieldCheck, perm: 'warranties.view' },
  { id: 'cash', labelKey: 'nav_cash', icon: Wallet, perm: 'cash.manage' },
  { id: 'expenses', labelKey: 'nav_expenses', icon: Receipt, perm: 'expenses.view', accent: 'expenses' },
  { id: 'reports', labelKey: 'nav_reports', icon: BarChart3, perm: 'reports.view', accent: 'reports' },
  { id: 'users', labelKey: 'nav_users', icon: UserCog, perm: 'users.manage' },
  { id: 'settings', labelKey: 'nav_settings', icon: Settings, perm: 'settings.manage' },
];

const Shell: React.FC = () => {
  const { user, settings, lang, setLanguage, t, can, clearSession, activePage, setActivePage } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return <LoginPage />;

  const visibleNav = NAV_ITEMS.filter((item) => can(item.perm) || item.id === 'settings');

  const renderPage = () => {
    switch (activePage) {
      case 'pos':
        return <POSPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'accessories':
        return <AccessoriesPage />;
      case 'spare_parts':
        return <SparePartsPage />;
      case 'repairs':
        return <RepairsPage />;
      case 'purchases':
        return <PurchasesPage />;
      case 'customers':
        return <CustomersPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'debts':
        return <DebtsPage />;
      case 'returns':
        return <ReturnsPage />;
      case 'warranties':
        return <WarrantyPage />;
      case 'cash':
        return <CashRegisterPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'users':
        return <UsersPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Left/Right (RTL-aware) Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 start-0 z-50 h-screen w-60 bg-slate-950 text-slate-100 flex flex-col shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : 'max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="min-w-0">
            <BrandLogo
              variant="dark"
              size="sm"
              storeName={settings.store_name || 'PIPO mobilePOS'}
              customLogo={settings.store_logo}
            />
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const acc = item.accent ? SECTION_ACCENTS[item.accent] : null;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActivePage(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? acc
                      ? acc.activeBg
                      : 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${acc ? acc.navIcon : active ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 text-xs shrink-0 space-y-2">
          <div className="px-1">
            <div className="font-semibold text-white truncate">{user.full_name}</div>
            <div className="text-slate-400">{t(`role_${user.role}`)}</div>
          </div>
          <button
            onClick={clearSession}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            {(() => {
              const cur = NAV_ITEMS.find((n) => n.id === activePage);
              const CurIcon = cur?.icon;
              const acc = cur?.accent ? SECTION_ACCENTS[cur.accent] : null;
              return (
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 truncate">
                  {CurIcon && <CurIcon className={`w-4 h-4 shrink-0 ${acc ? acc.icon : 'text-slate-500'}`} />}
                  <span className="truncate">{t(`nav_${activePage}`)}</span>
                </span>
              );
            })()}
          </div>

          <GlobalSearch onNavigate={setActivePage} />

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg text-xs">
              {(['en', 'fr', 'ar'] as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLanguage(l)}
                  className={`px-2 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    lang === l ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {l === 'ar' ? 'عربي' : l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden">
          {renderPage()}
        </main>
      </div>

      {/* Global Print Preview & Barcode Label Print Modals */}
      <DocumentPrintModal />
      <LabelPrintModal />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
