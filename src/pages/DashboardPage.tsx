import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';

export const DashboardPage: React.FC = () => {
  const { api, settings, lang, t, setActivePage } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/api/dashboard');
      setData(res);
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <div className="p-6 text-sm text-slate-500">{t('loading')}</div>
    );
  }

  const k = data?.kpis || {};
  const chart = data?.chart || [];
  const alerts = data?.alerts || { lowStockProducts: [], outOfStockProducts: [], lowStockParts: [] };

  const primaryKpis = [
    { label: t('todaySales'), value: formatMoney(k.todaySales, settings.currency, lang), accent: 'text-slate-900' },
    { label: t('monthlySales'), value: formatMoney(k.monthlySales, settings.currency, lang), accent: 'text-slate-900' },
    { label: t('totalSales'), value: formatMoney(k.totalSales, settings.currency, lang), accent: 'text-blue-700' },
    { label: t('netProfit'), value: formatMoney(k.netProfit, settings.currency, lang), accent: (k.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-red-700' },
    { label: t('totalProfit'), value: formatMoney(k.totalProfit, settings.currency, lang), accent: 'text-slate-900' },
    { label: t('totalExpenses'), value: formatMoney(k.totalExpenses, settings.currency, lang), accent: 'text-red-700' },
    { label: t('cashBalance'), value: formatMoney(k.cashBalance, settings.currency, lang), accent: 'text-slate-900' },
    { label: t('inventoryValue'), value: formatMoney(k.inventoryValue, settings.currency, lang), accent: 'text-slate-900' },
  ];

  const secondaryKpis = [
    { label: t('customerDebts'), value: formatMoney(k.customerDebts, settings.currency, lang), onClick: () => setActivePage('debts'), tone: (k.customerDebts || 0) > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: t('supplierDebts'), value: formatMoney(k.supplierDebts, settings.currency, lang), onClick: () => setActivePage('debts'), tone: (k.supplierDebts || 0) > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: t('pendingRepairs'), value: String(k.pendingRepairs || 0), onClick: () => setActivePage('repairs'), tone: 'text-blue-700' },
    { label: t('completedRepairs'), value: String(k.completedRepairs || 0), onClick: () => setActivePage('repairs'), tone: 'text-emerald-700' },
    { label: t('lowStock'), value: String((k.lowStockCount || 0) + (k.lowPartsCount || 0)), onClick: () => setActivePage('inventory'), tone: (k.lowStockCount || 0) + (k.lowPartsCount || 0) > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: t('outOfStock'), value: String(k.outOfStockCount || 0), onClick: () => setActivePage('inventory'), tone: (k.outOfStockCount || 0) > 0 ? 'text-red-700' : 'text-slate-900' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo
            variant="light"
            size="sm"
            storeName={settings.store_name || 'PIPO mobilePOS'}
            customLogo={settings.store_logo}
          />
          <span className="text-slate-300 select-none" aria-hidden="true">·</span>
          <h2 className="text-base font-semibold text-slate-800 whitespace-nowrap">{t('nav_dashboard')}</h2>
          <span className="text-xs text-slate-400 font-medium whitespace-nowrap">PIPO-POS V1.2</span>
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('refresh')}</span>
        </button>
      </div>

      {/* Financial KPI Grid — 100% real SQLite aggregates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {primaryKpis.map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">{item.label}</div>
            <div className={`text-lg font-bold mt-1.5 font-mono-num ${item.accent}`}>{item.value}</div>
            {item.label === t('totalExpenses') && (k.repairLosses || 0) > 0 && (
              <div className="text-[11px] text-red-600 mt-1 font-mono-num">
                {t('repairLosses')}: {formatMoney(k.repairLosses, settings.currency, lang)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Operational Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {secondaryKpis.map((item) => (
          <button
            key={item.label}
            onClick={item.onClick}
            className="bg-white border border-slate-200 rounded-xl p-3.5 text-start hover:border-blue-300 transition-colors"
          >
            <div className="text-xs text-slate-500 truncate">{item.label}</div>
            <div className={`text-base font-bold mt-1 font-mono-num ${item.tone}`}>{item.value}</div>
          </button>
        ))}
      </div>

      {/* Sales, Repairs & Profit Chart + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">{t('salesProfitChart')}</h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
                <Tooltip
                  formatter={(v: any) => formatMoney(Number(v) || 0, settings.currency, lang)}
                  contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name={t('nav_pos')} fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="repairs" name={t('nav_repairs')} fill="#0f766e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="profit" name={t('netProfit')} fill="#16a34a" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">{t('alerts')}</h3>
          </div>
          <div className="flex-1 overflow-auto space-y-2.5 text-sm">
            {alerts.outOfStockProducts.length === 0 &&
              alerts.lowStockProducts.length === 0 &&
              alerts.lowStockParts.length === 0 && (
                <div className="text-slate-500 text-xs py-6 text-center">{t('noData')}</div>
              )}
            {alerts.outOfStockProducts.map((p: any) => (
              <div key={`oo-${p.id}`} className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">{p.name}</div>
                  <div className="text-xs text-red-700">{t('outOfStock')}</div>
                </div>
                <span className="font-mono-num text-xs font-semibold text-red-700">0</span>
              </div>
            ))}
            {alerts.lowStockProducts.map((p: any) => (
              <div key={`ls-${p.id}`} className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">{p.name}</div>
                  <div className="text-xs text-amber-700">{t('lowStock')}</div>
                </div>
                <span className="font-mono-num text-xs font-semibold text-amber-700">{p.quantity}</span>
              </div>
            ))}
            {alerts.lowStockParts.map((sp: any) => (
              <div key={`lp-${sp.id}`} className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">{sp.name}</div>
                  <div className="text-xs text-amber-700">{t('nav_spare_parts')}</div>
                </div>
                <span className="font-mono-num text-xs font-semibold text-amber-700">{sp.available_qty}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Sales / Purchases / Repairs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">{t('recentSales')}</h3>
            <button onClick={() => setActivePage('pos')} className="text-xs font-medium text-blue-700 hover:underline">
              {t('nav_pos')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(data?.recentSales || []).length === 0 ? (
              <div className="text-slate-400 py-4 text-center">{t('noData')}</div>
            ) : (
              data.recentSales.map((s: any) => (
                <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-num font-semibold text-slate-800">{s.invoice_no}</div>
                    <div className="text-slate-500 truncate">{s.customer_name} · {formatDateTime(s.created_at, lang).date}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="font-mono-num font-semibold text-slate-900">
                      {formatMoney(s.total, settings.currency, lang)}
                    </div>
                    <div className="text-slate-500">{t(`pay_${s.payment_status}`)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">{t('recentRepairs')}</h3>
            <button onClick={() => setActivePage('repairs')} className="text-xs font-medium text-blue-700 hover:underline">
              {t('nav_repairs')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(data?.recentRepairs || []).length === 0 ? (
              <div className="text-slate-400 py-4 text-center">{t('noData')}</div>
            ) : (
              data.recentRepairs.map((r: any) => (
                <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-num font-semibold text-slate-800">{r.ticket_no}</div>
                    <div className="text-slate-500 truncate">{r.customer_name} · {r.brand} {r.model}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="font-mono-num font-semibold text-slate-900">
                      {formatMoney(r.total_price, settings.currency, lang)}
                    </div>
                    <div className="text-slate-500">{t(`st_${r.status}`)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">{t('recentPurchases')}</h3>
            <button onClick={() => setActivePage('purchases')} className="text-xs font-medium text-blue-700 hover:underline">
              {t('nav_purchases')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(data?.recentPurchases || []).length === 0 ? (
              <div className="text-slate-400 py-4 text-center">{t('noData')}</div>
            ) : (
              data.recentPurchases.map((p: any) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-num font-semibold text-slate-800">{p.invoice_no}</div>
                    <div className="text-slate-500 truncate">{p.supplier_name} · {p.purchase_date}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="font-mono-num font-semibold text-slate-900">
                      {formatMoney(p.total, settings.currency, lang)}
                    </div>
                    <div className="text-slate-500">{t(`pay_${p.payment_status}`)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
