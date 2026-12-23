import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus, Printer, Search, ShoppingCart, Trash2, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.ts';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { formatPhoneSpecs } from '../lib/specs.ts';
import { Modal } from '../components/Modal.tsx';
import { BrandLogo, BrandSelect } from '../components/BrandBadge.tsx';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import { SECTION_ACCENTS } from '../lib/accents.ts';

interface CartLine {
  key: string;
  product_id: number;
  device_id?: number | null;
  imei?: string;
  name: string;
  product_type?: string;
  brand?: string;
  category_name?: string;
  specs?: string;
  barcode: string;
  unit_price: number;
  quantity: number;
  discount: number;
  available_qty: number;
  warranty_months: number;
}

interface PayLine {
  method: 'cash' | 'card' | 'transfer' | 'store_credit' | 'other';
  amount: number;
}

export const POSPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [categories, setCategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [tab, setTab] = useState<'register' | 'history'>('register');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [saleDiscount, setSaleDiscount] = useState(0);
  const [taxRate, setTaxRate] = useState(settings.tax_enabled ? Number(settings.tax_rate) || 0 : 0);
  const [payments, setPayments] = useState<PayLine[]>([{ method: 'cash', amount: 0 }]);
  const [notes, setNotes] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);

  // IMEI Picker Modal for phone products
  const [imeiProduct, setImeiProduct] = useState<any | null>(null);
  const [imeiList, setImeiList] = useState<any[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const customerSelectRef = useRef<HTMLSelectElement>(null);

  const loadProducts = useCallback(
    async (q = '', categoryId = catFilter, brand = brandFilter) => {
      try {
        const params = new URLSearchParams({ active_only: '1' });
        if (q) params.set('q', q);
        if (categoryId) params.set('category_id', categoryId);
        if (brand) params.set('brand', brand);
        const list = await api(`/api/products?${params.toString()}`);
        setProducts(list);
      } catch {
        // handled
      }
    },
    [api, catFilter, brandFilter]
  );

  const loadCustomers = useCallback(async () => {
    try {
      const list = await api('/api/customers');
      setCustomers(list);
    } catch {
      // ignore if restricted
    }
  }, [api]);

  const loadSales = useCallback(async () => {
    try {
      const list = await api('/api/sales');
      setSales(list);
    } catch {
      // ignore
    }
  }, [api]);

  useEffect(() => {
    loadProducts('', '', '');
    loadCustomers();
    loadSales();
    api('/api/categories')
      .then((all: any[]) => setCategories(all.filter((c) => c.type === 'product' || c.type === 'accessory')))
      .catch(() => {});
    api('/api/brands').then(setBrands).catch(() => {});
  }, []);

  const addProductToCart = useCallback(
    async (product: any, specificDevice?: any) => {
      if (product.product_type === 'phone' && !specificDevice) {
        const devices = await api(`/api/devices?product_id=${product.id}&status=in_stock`);
        if (devices.length > 0) {
          setImeiProduct(product);
          setImeiList(devices);
          return;
        }
      }

      const deviceId = specificDevice?.id ?? null;
      const imei = specificDevice?.imei ?? '';
      const key = deviceId ? `dev-${deviceId}` : `prd-${product.id}`;
      const isPhone = product.product_type === 'phone';
      const specs = isPhone
        ? formatPhoneSpecs({
            product_type: product.product_type,
            ram: specificDevice?.ram || product.ram,
            storage: specificDevice?.storage || product.storage,
            color: specificDevice?.color || product.color,
          })
        : '';

      setCart((prev) => {
        const existing = prev.find((l) => l.key === key);
        if (existing) {
          if (deviceId) {
            toast(`IMEI ${imei} is already in cart.`, 'error');
            return prev; // unique phone cannot be sold twice
          }
          if (!settings.allow_negative_stock && existing.quantity + 1 > product.quantity) {
            toast(`${t('outOfStock')}: ${product.name}`, 'error');
            return prev;
          }
          return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
        }
        if (!settings.allow_negative_stock && product.quantity <= 0) {
          toast(`${t('outOfStock')}: ${product.name}`, 'error');
          return prev;
        }
        return [
          ...prev,
          {
            key,
            product_id: product.id,
            device_id: deviceId,
            imei,
            name: imei ? `${product.name} (${imei})` : product.name,
            product_type: product.product_type,
            brand: product.product_type === 'accessory' ? '' : product.brand || '',
            category_name: product.category_name || '',
            specs,
            barcode: product.barcode || '',
            unit_price: Number(specificDevice?.selling_price || product.selling_price) || 0,
            quantity: 1,
            discount: 0,
            available_qty: Number(product.quantity) || 0,
            warranty_months: Number(specificDevice?.warranty_months || product.warranty_months) || 0,
          },
        ];
      });
    },
    [api, settings.allow_negative_stock, toast, t]
  );

  // USB Barcode Scanner support — auto-lookup and add to cart!
  const handleBarcodeLookup = useCallback(
    async (code: string) => {
      try {
        const res = await api(`/api/barcode/lookup?code=${encodeURIComponent(code)}`);
        if (res.matchType === 'phone_device') {
          if (res.item.status !== 'in_stock') {
            toast(`IMEI ${res.item.imei} is not in stock (${res.item.status})`, 'error');
            return;
          }
          await addProductToCart(
            {
              id: res.item.product_id,
              name: res.item.product_name,
              brand: res.item.brand,
              category_name: res.item.category_name,
              ram: res.item.ram,
              storage: res.item.storage,
              color: res.item.color,
              barcode: res.item.barcode,
              selling_price: res.item.product_selling_price,
              quantity: 1,
              warranty_months: res.item.warranty_months,
              product_type: 'phone',
            },
            res.item
          );
          toast(`Added IMEI: ${res.item.imei}`, 'success');
          setSearch('');
        } else if (res.matchType === 'product') {
          await addProductToCart(res.item);
          toast(`Added: ${res.item.name}`, 'success');
          setSearch('');
        } else {
          toast(`Barcode belongs to a spare part: ${res.item.name}`, 'info');
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Unknown barcode', 'error');
      }
    },
    [api, toast, addProductToCart]
  );

  useBarcodeScanner(handleBarcodeLookup, tab === 'register' && !imeiProduct);

  // Totals
  const subtotal = cart.reduce((acc, l) => acc + l.unit_price * l.quantity, 0);
  const itemDiscounts = cart.reduce((acc, l) => acc + (Number(l.discount) || 0), 0);
  const taxable = Math.max(0, subtotal - itemDiscounts - (Number(saleDiscount) || 0));
  const taxAmount = Math.round(((taxable * (Number(taxRate) || 0)) / 100) * 100) / 100;
  const grandTotal = Math.round((taxable + taxAmount) * 100) / 100;
  const paidSum = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const remaining = Math.max(0, Math.round((grandTotal - paidSum) * 100) / 100);
  const changeDue = Math.max(0, Math.round((paidSum - grandTotal) * 100) / 100);

  // Auto-fill single payment amount when cart changes and user hasn't split
  useEffect(() => {
    if (payments.length === 1 && payments[0].method === 'cash') {
      setPayments([{ method: 'cash', amount: grandTotal }]);
    }
  }, [grandTotal]);

  const handleCheckout = useCallback(async () => {
    if (cart.length === 0 || checkingOut) return;
    if (remaining > 0 && !customerId) {
      toast('Please select a customer for partial or credit sales.', 'error');
      return;
    }
    setCheckingOut(true);
    try {
      const res = await api('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId || null,
          sale_discount: Number(saleDiscount) || 0,
          tax_rate: Number(taxRate) || 0,
          notes,
          items: cart.map((l) => ({
            product_id: l.product_id,
            device_id: l.device_id || null,
            imei: l.imei || '',
            quantity: l.quantity,
            unit_price: l.unit_price,
            discount: l.discount || 0,
            warranty_months: l.warranty_months || 0,
          })),
          payments: payments.filter((p) => Number(p.amount) > 0),
        }),
      });

      toast(t('saleCompleted'), 'success');
      printSaleDoc(res.sale, res.items, res.payments);
      setCart([]);
      setSaleDiscount(0);
      setNotes('');
      setCustomerId('');
      setPayments([{ method: 'cash', amount: 0 }]);
      loadProducts(search, catFilter, brandFilter);
      loadSales();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setCheckingOut(false);
    }
  }, [api, cart, checkingOut, remaining, customerId, saleDiscount, taxRate, notes, payments, search, catFilter, brandFilter, toast, t, loadProducts, loadSales]);

  // Safe keyboard shortcuts (F2 search, F4 customer, F8 complete sale, Esc close modal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (imeiProduct) setImeiProduct(null);
        return;
      }
      if (tab !== 'register') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isEditable) return;

      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        customerSelectRef.current?.focus();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (cart.length > 0 && !checkingOut && !imeiProduct) {
          handleCheckout();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, imeiProduct, cart.length, checkingOut, handleCheckout]);

  const printSaleDoc = (sale: any, items: any[], salePayments: any[]) => {
    const warrantyLines = items
      .filter((i) => i.warranty_months > 0)
      .map((i) => `${i.product_name}: ${i.warranty_months} ${t('warrantyMonths')}`)
      .join(' · ');

    openPrint({
      docType: 'sale',
      title: t('nav_pos'),
      docNo: sale.invoice_no,
      date: sale.created_at,
      partyLabel: t('customer'),
      partyName: sale.customer_name,
      partyPhone: sale.customer_phone,
      staffName: sale.cashier_name,
      items: items.map((i) => {
        const specs =
          i.product_type === 'phone'
            ? formatPhoneSpecs({ product_type: i.product_type, ram: i.ram, storage: i.storage, color: i.color })
            : '';
        return {
          name: i.product_name,
          meta: [
            i.product_type !== 'accessory' ? i.brand : '',
            i.category_name,
            specs,
            i.imei ? `IMEI: ${i.imei}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          qty: i.quantity,
          unitPrice: i.unit_price,
          discount: i.discount,
          total: i.total,
        };
      }),
      totals: [
        { label: t('subtotal'), value: formatMoney(sale.subtotal, settings.currency, lang) },
        ...(sale.item_discount_total + sale.sale_discount > 0
          ? [{ label: t('discount'), value: `-${formatMoney(sale.item_discount_total + sale.sale_discount, settings.currency, lang)}` }]
          : []),
        ...(sale.tax_amount > 0
          ? [{ label: `${t('tax')} (${sale.tax_rate}%)`, value: formatMoney(sale.tax_amount, settings.currency, lang) }]
          : []),
        { label: t('total'), value: formatMoney(sale.total, settings.currency, lang), bold: true },
        { label: t('paid'), value: formatMoney(sale.paid_amount, settings.currency, lang) },
        { label: t('remaining'), value: formatMoney(sale.remaining_balance, settings.currency, lang) },
      ],
      metaFields: [
        { label: t('status'), value: t(`pay_${sale.payment_status}`) },
        ...(salePayments?.length
          ? [{ label: t('method'), value: salePayments.map((p: any) => t(p.method === 'store_credit' ? 'storeCredit' : p.method)).join(' + ') }]
          : []),
      ],
      warrantyText: warrantyLines || undefined,
      notes: sale.notes || undefined,
    });
  };

  const handleReprint = async (saleId: number) => {
    try {
      const res = await api(`/api/sales/${saleId}`);
      printSaleDoc(res.sale, res.items, res.payments);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load sale', 'error');
    }
  };

  const handleCancelSale = async (saleId: number) => {
    try {
      await api(`/api/sales/${saleId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled from POS history' }),
      });
      toast('Sale cancelled and stock restored.', 'success');
      loadSales();
      loadProducts(search, catFilter, brandFilter);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Cannot cancel sale', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShoppingCart className={`w-5 h-5 ${SECTION_ACCENTS.pos.icon}`} />
            <h2 className="text-xl font-bold text-slate-900">{t('nav_pos')}</h2>
          </div>
          {tab === 'register' && (
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">{t('shortcuts')}</div>
          )}
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-sm">
          <button
            onClick={() => setTab('register')}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            {t('nav_pos')}
          </button>
          <button
            onClick={() => {
              setTab('history');
              loadSales();
            }}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            {t('recentSales')}
          </button>
        </div>
      </div>

      {tab === 'register' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Search + Filters + Product Grid */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (search.trim()) handleBarcodeLookup(search.trim());
                }}
                className="relative sm:col-span-5"
              >
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    loadProducts(e.target.value, catFilter, brandFilter);
                  }}
                  placeholder={t('posScanPlaceholder')}
                  className="w-full ps-9 pe-3 py-2 bg-white border border-slate-300 rounded-xl text-sm min-h-[38px] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </form>
              <div className="sm:col-span-4">
                <select
                  aria-label={t('category')}
                  value={catFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCatFilter(val);
                    loadProducts(search, val, brandFilter);
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm min-h-[38px]"
                >
                  <option value="">{t('allCategories')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <BrandSelect
                  value={brandFilter}
                  onChange={(val) => {
                    setBrandFilter(val);
                    loadProducts(search, catFilter, val);
                  }}
                  brands={brands}
                  emptyLabel={t('allBrands')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[calc(100vh-240px)] overflow-auto pe-1">
              {products.length === 0 ? (
                <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  {t('noData')}
                </div>
              ) : (
                products.map((p) => {
                  const oos = !settings.allow_negative_stock && p.quantity <= 0;
                  const isPhone = p.product_type === 'phone';
                  const isAccessory = p.product_type === 'accessory';
                  const specs = isPhone
                    ? formatPhoneSpecs({
                        product_type: p.product_type,
                        ram: p.ram,
                        storage: p.storage,
                        color: p.color,
                      })
                    : '';
                  return (
                    <button
                      key={p.id}
                      disabled={oos}
                      onClick={() => addProductToCart(p)}
                      className={`bg-white border rounded-xl p-3 text-start transition-colors flex flex-col justify-between gap-2 ${
                        oos
                          ? 'border-slate-200 opacity-55 cursor-not-allowed'
                          : 'border-slate-200 hover:border-blue-500 hover:bg-blue-50/30'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1 min-w-0 text-[11px] text-slate-500">
                            <CategoryIcon name={p.category_name} productType={p.product_type} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{p.category_name || (isAccessory ? t('cat_accessory') : p.product_type)}</span>
                          </span>
                          {!isAccessory && p.brand && <BrandLogo brand={p.brand} size="xs" />}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {p.name}
                        </div>
                        {specs && (
                          <div className="text-[11px] text-blue-700 font-medium truncate">
                            {specs}
                          </div>
                        )}
                        {p.barcode && (
                          <div className="text-[10px] text-slate-400 font-mono-num truncate">
                            {p.barcode}
                          </div>
                        )}
                      </div>
                      <div className="flex items-end justify-between gap-1 pt-1.5 border-t border-slate-100">
                        <span className="font-mono-num text-sm font-bold text-blue-700">
                          {formatMoney(p.selling_price, settings.currency, lang)}
                        </span>
                        <span
                          className={`font-mono-num text-[11px] font-semibold ${
                            p.quantity <= 0
                              ? 'text-red-700'
                              : p.quantity <= p.min_stock
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {p.quantity <= 0 ? t('outOfStock') : `${p.quantity}`}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Cart & Payment Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <ShoppingCart className="w-4 h-4 text-blue-700" />
                <span>{t('cart')}</span>
                <span className="font-mono-num text-xs text-slate-500">({cart.length})</span>
              </div>
              {cart.length > 0 && (
                <button
                  onClick={() => setCart([])}
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  {t('clearCart')}
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('customer')}</label>
              <select
                ref={customerSelectRef}
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="">{t('walkIn')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-60 overflow-auto divide-y divide-slate-100">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">{t('emptyCart')}</div>
              ) : (
                cart.map((line) => (
                  <div key={line.key} className="py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <CategoryIcon name={line.category_name} productType={line.product_type} className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        {line.product_type !== 'accessory' && line.brand && (
                          <BrandLogo brand={line.brand} size="xs" className="mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 leading-tight truncate">{line.name}</div>
                          {(line.specs || line.category_name) && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {[line.category_name, line.specs].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => setCart((p) => p.filter((x) => x.key !== line.key))}
                        className="text-slate-400 hover:text-red-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1">
                        <button
                          disabled={Boolean(line.device_id)}
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x) =>
                                x.key === line.key ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x
                              )
                            )
                          }
                          className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-8 text-center font-mono-num font-semibold">{line.quantity}</span>
                        <button
                          disabled={Boolean(line.device_id)}
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x) => {
                                if (x.key !== line.key) return x;
                                if (!settings.allow_negative_stock && x.quantity + 1 > x.available_qty) return x;
                                return { ...x, quantity: x.quantity + 1 };
                              })
                            )
                          }
                          className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      {can('sales.discount') && (
                        <input
                          type="number"
                          min={0}
                          placeholder={t('discount')}
                          value={line.discount || ''}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((x) =>
                                x.key === line.key ? { ...x, discount: Math.max(0, Number(e.target.value) || 0) } : x
                              )
                            )
                          }
                          className="w-20 px-1.5 py-0.5 border border-slate-300 rounded text-end font-mono-num"
                        />
                      )}
                      <span className="font-mono-num font-bold text-slate-900">
                        {formatMoney(line.unit_price * line.quantity - (line.discount || 0), settings.currency, lang)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-200 pt-3">
              <div>
                <label className="block text-slate-600 mb-1">{t('saleDiscount')}</label>
                <input
                  type="number"
                  min={0}
                  disabled={!can('sales.discount')}
                  value={saleDiscount || ''}
                  onChange={(e) => setSaleDiscount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('taxRate')}</label>
                <input
                  type="number"
                  min={0}
                  value={taxRate}
                  onChange={(e) => setTaxRate(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-1 text-sm bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="flex justify-between text-slate-600">
                <span>{t('subtotal')}</span>
                <span className="font-mono-num">{formatMoney(subtotal, settings.currency, lang)}</span>
              </div>
              {taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{t('tax')}</span>
                  <span className="font-mono-num">{formatMoney(taxAmount, settings.currency, lang)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base text-slate-900 border-t border-slate-200 pt-1.5">
                <span>{t('total')}</span>
                <span className="font-mono-num text-blue-700">{formatMoney(grandTotal, settings.currency, lang)}</span>
              </div>
            </div>

            {/* Split / Partial / Credit Payments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">{t('splitPayment')}</span>
                <button
                  type="button"
                  onClick={() => setPayments((p) => [...p, { method: 'card', amount: 0 }])}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  + {t('addPaymentLine')}
                </button>
              </div>
              {payments.map((p, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={p.method}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, method: e.target.value as PayLine['method'] } : x))
                      )
                    }
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="cash">{t('cash')}</option>
                    <option value="card">{t('card')}</option>
                    <option value="transfer">{t('transfer')}</option>
                    <option value="store_credit">{t('storeCredit')}</option>
                    <option value="other">{t('other')}</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={p.amount}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x))
                      )
                    }
                    className="w-32 px-2.5 py-1.5 border border-slate-300 rounded-lg text-sm font-mono-num text-end"
                  />
                  {payments.length > 1 && (
                    <button
                      onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex justify-between text-xs pt-1">
                <span className="text-slate-600">
                  {remaining > 0 ? t('remaining') : t('changeDue')}:
                </span>
                <span className={`font-mono-num font-bold ${remaining > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {formatMoney(remaining > 0 ? remaining : changeDue, settings.currency, lang)}
                </span>
              </div>
            </div>

            <button
              disabled={cart.length === 0 || checkingOut}
              onClick={handleCheckout}
              className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white font-semibold rounded-lg text-sm transition-colors"
            >
              {checkingOut ? t('loading') : t('completeSale')}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                  <th className="px-4 py-2.5 text-start">{t('date')}</th>
                  <th className="px-4 py-2.5 text-start">{t('customer')}</th>
                  <th className="px-4 py-2.5 text-end">{t('total')}</th>
                  <th className="px-4 py-2.5 text-end">{t('paid')}</th>
                  <th className="px-4 py-2.5 text-end">{t('remaining')}</th>
                  <th className="px-4 py-2.5 text-start">{t('status')}</th>
                  <th className="px-4 py-2.5 text-end">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      {t('noData')}
                    </td>
                  </tr>
                ) : (
                  sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono-num font-semibold">{s.invoice_no}</td>
                      <td className="px-4 py-2.5 font-mono-num text-xs text-slate-600">
                        {formatDateTime(s.created_at, lang).date} {formatDateTime(s.created_at, lang).time}
                      </td>
                      <td className="px-4 py-2.5">{s.customer_name}</td>
                      <td className="px-4 py-2.5 text-end font-mono-num font-semibold">
                        {formatMoney(s.total, settings.currency, lang)}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num">
                        {formatMoney(s.paid_amount, settings.currency, lang)}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num text-amber-700">
                        {formatMoney(s.remaining_balance, settings.currency, lang)}
                      </td>
                      <td className="px-4 py-2.5 text-xs">{t(`pay_${s.payment_status}`)}</td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleReprint(s.id)}
                            title={t('printReceipt')}
                            className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {can('sales.cancel') && s.status !== 'cancelled' && (
                            <button
                              onClick={() => handleCancelSale(s.id)}
                              title={t('cancelSale')}
                              className="p-1.5 rounded hover:bg-red-100 text-red-600"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* IMEI Selector Modal */}
      <Modal
        open={Boolean(imeiProduct)}
        onClose={() => setImeiProduct(null)}
        title={`${t('selectImei')} — ${imeiProduct?.name || ''}`}
      >
        <div className="divide-y divide-slate-100">
          {imeiList.map((d) => {
            const alreadyInCart = cart.some((l) => l.device_id === d.id);
            return (
              <button
                key={d.id}
                disabled={alreadyInCart}
                onClick={() => {
                  addProductToCart(imeiProduct, d);
                  setImeiProduct(null);
                }}
                className="w-full py-2.5 px-2 flex items-center justify-between hover:bg-blue-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg text-start"
              >
                <div>
                  <div className="font-mono-num text-sm font-semibold text-slate-900">
                    {d.imei}
                    {alreadyInCart && <span className="ms-2 text-[11px] font-sans text-amber-700">(In cart)</span>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {[d.color, d.storage, d.ram].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <span className="font-mono-num text-sm font-bold text-blue-700">
                  {formatMoney(d.selling_price || imeiProduct?.selling_price || 0, settings.currency, lang)}
                </span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
};
