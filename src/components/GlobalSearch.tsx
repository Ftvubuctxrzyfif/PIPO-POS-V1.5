import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { BrandLogo } from './BrandBadge';
import { CategoryIcon } from './CategoryIcon';
import { useApp } from '../context/AppContext';
import { formatMoney } from '../i18n';
import { formatPhoneSpecs } from '../lib/specs';

interface SearchResult {
  products: Array<{
    id: number;
    name: string;
    product_type: string;
    brand: string;
    model: string;
    ram: string;
    storage: string;
    color: string;
    barcode: string;
    category_name: string;
    selling_price: number;
    quantity: number;
  }>;
  accessories?: Array<{
    id: number;
    name: string;
    product_type: string;
    barcode: string;
    category_name: string;
    selling_price: number;
    quantity: number;
  }>;
  spare_parts?: Array<{
    id: number;
    name: string;
    compatible_brand: string;
    compatible_model: string;
    barcode: string;
    category_name: string;
    selling_price: number;
    available_qty: number;
  }>;
  devices: Array<{
    id: number;
    imei: string;
    status: string;
    product_id: number;
    product_name: string;
    brand: string;
    ram: string;
    storage: string;
    color: string;
    selling_price: number;
  }>;
}

export const GlobalSearch: React.FC<{ onNavigate: (page: string) => void }> = ({ onNavigate }) => {
  const { api, settings, lang, t } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SearchResult | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setData(null);
      return;
    }
    const timer = setTimeout(() => {
      api<SearchResult>(`/api/search?q=${encodeURIComponent(term)}`)
        .then((res) => {
          setData(res);
          setOpen(true);
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [q, api]);

  const accessories = data?.accessories || [];
  const spareParts = data?.spare_parts || [];
  const totalCount =
    (data?.products?.length || 0) + accessories.length + spareParts.length + (data?.devices?.length || 0);

  return (
    <div ref={ref} className="relative flex-1 max-w-sm hidden sm:block">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => q.trim().length >= 2 && setOpen(true)}
          placeholder={t('globalSearch')}
          className="w-full ps-9 pe-8 py-1.5 text-xs bg-slate-100 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 outline-none transition-colors"
        />
        {q && (
          <button
            type="button"
            onClick={() => {
              setQ('');
              setData(null);
              setOpen(false);
            }}
            className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && data && (
        <div className="absolute z-[60] mt-1.5 w-[min(420px,90vw)] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[70vh] overflow-y-auto">
          {totalCount === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">{t('noRecords')}</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.products.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {t('products')} & {t('nav_accessories')}
                  </div>
                  {data.products.map((p) => {
                    const specs = formatPhoneSpecs(p);
                    const isAcc = p.product_type === 'accessory';
                    return (
                      <button
                        key={`p-${p.id}`}
                        type="button"
                        onClick={() => {
                          onNavigate(isAcc ? 'accessories' : 'inventory');
                          setOpen(false);
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-blue-50 text-xs"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {isAcc ? (
                            <CategoryIcon name={p.category_name} productType="accessory" className="w-4 h-4 shrink-0" />
                          ) : p.brand ? (
                            <BrandLogo brand={p.brand} size="sm" />
                          ) : (
                            <CategoryIcon name={p.category_name} productType={p.product_type} className="w-4 h-4 shrink-0" />
                          )}
                          <span className="min-w-0">
                            <span className="block font-medium text-slate-900 truncate">{p.name}</span>
                            <span className="block text-[11px] text-slate-500 truncate">
                              {[p.category_name, specs, p.barcode].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-end">
                          <span className="block font-mono-num font-semibold text-slate-900">
                            {formatMoney(p.selling_price, settings.currency, lang)}
                          </span>
                          <span className={`block text-[10px] font-mono-num ${p.quantity <= 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                            {t('stock')}: {p.quantity}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {data.devices.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    IMEI Devices
                  </div>
                  {data.devices.map((d) => (
                    <button
                      key={`d-${d.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate('inventory');
                        setOpen(false);
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-blue-50 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <BrandLogo brand={d.brand} size="sm" />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 truncate">{d.product_name}</span>
                          <span className="block text-[11px] font-mono-num text-slate-500 truncate">
                            IMEI: {d.imei} {d.ram || d.storage ? `· ${[d.ram, d.storage, d.color].filter(Boolean).join(' ')}` : ''}
                          </span>
                        </span>
                      </span>
                      <span className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${d.status === 'in_stock' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {d.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {accessories.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {t('nav_accessories')}
                  </div>
                  {accessories.map((a) => (
                    <button
                      key={`a-${a.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate('accessories');
                        setOpen(false);
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-blue-50 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CategoryIcon name={a.category_name} productType="accessory" className="w-4 h-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 truncate">{a.name}</span>
                          <span className="block text-[11px] text-slate-500 truncate">
                            {[a.category_name, a.barcode].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="block font-mono-num font-semibold text-slate-900">
                          {formatMoney(a.selling_price, settings.currency, lang)}
                        </span>
                        <span className={`block text-[10px] font-mono-num ${a.quantity <= 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                          {t('stock')}: {a.quantity}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {spareParts.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {t('nav_spareParts')}
                  </div>
                  {spareParts.map((sp) => (
                    <button
                      key={`sp-${sp.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate('spare_parts');
                        setOpen(false);
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-blue-50 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CategoryIcon name={sp.category_name} productType="spare_part" className="w-4 h-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 truncate">{sp.name}</span>
                          <span className="block text-[11px] text-slate-500 truncate">
                            {[sp.category_name, sp.compatible_brand, sp.barcode].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="block font-mono-num font-semibold text-slate-900">
                          {formatMoney(sp.selling_price, settings.currency, lang)}
                        </span>
                        <span className={`block text-[10px] font-mono-num ${sp.available_qty <= 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                          {t('stock')}: {sp.available_qty}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
