import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, PackagePlus, Plus, Printer, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import {
  ACCESSORY_CATEGORIES,
  PHONE_COLOR_OPTIONS,
  PHONE_RAM_OPTIONS,
  PHONE_STORAGE_OPTIONS,
  classifyCategory,
  formatPhoneSpecs,
  groupCatalogCategories,
  isPhoneCategoryName,
} from '../lib/specs.ts';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.ts';
import { Modal } from '../components/Modal.tsx';
import { BrandLogo, BrandSelect } from '../components/BrandBadge.tsx';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import { SECTION_ACCENTS } from '../lib/accents.ts';

type SourceType = 'phone' | 'product' | 'accessory' | 'spare_part';

interface PurchaseLine {
  line_key: string;
  item_type: 'product' | 'spare_part';
  item_source: SourceType;
  item_id: number;
  is_new?: boolean;
  new_item?: {
    section: SourceType;
    name: string;
    category_id: number | null;
    product_type?: string;
    brand?: string;
    model?: string;
    ram?: string;
    storage?: string;
    color?: string;
    compatible_brand?: string;
    compatible_model?: string;
    quality?: string;
    selling_price: number;
    barcode: string;
  };
  name: string;
  product_type?: string;
  brand?: string;
  category_name?: string;
  ram?: string;
  storage?: string;
  color?: string;
  barcode?: string;
  quantity: number;
  unit_cost: number;
  imeis: string;
}

const EMPTY_NEW_ITEM = {
  name: '',
  category_id: '',
  is_phone: true,
  brand: '',
  model: '',
  ram: '',
  ram_custom: '',
  storage: '',
  storage_custom: '',
  color: '',
  color_custom: '',
  quality: 'original',
  purchase_price: '',
  selling_price: '',
  quantity: '1',
  barcode: '',
};

export const PurchasesPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [purchases, setPurchases] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [spareParts, setSpareParts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);

  // Bill detail view modal
  const [viewBill, setViewBill] = useState<{ purchase: any; items: any[] } | null>(null);

  // Purchase header state
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLine[]>([]);

  // Picker filter state
  const [pickerSource, setPickerSource] = useState<SourceType>('phone');
  const [pickerCategoryId, setPickerCategoryId] = useState('');
  const [pickerBrand, setPickerBrand] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedItemKey, setSelectedItemKey] = useState<string>('');

  // Inline "Add New Item" form state (creates item directly in inventory on confirm)
  const [showNewItem, setShowNewItem] = useState(false);
  const [newItemForm, setNewItemForm] = useState({ ...EMPTY_NEW_ITEM });

  const load = useCallback(async () => {
    try {
      const [pu, su, pr, sp, cat, br] = await Promise.all([
        api('/api/purchases'),
        api('/api/suppliers').catch(() => []),
        api('/api/products?active_only=1').catch(() => []),
        api('/api/spare-parts').catch(() => []),
        api('/api/categories').catch(() => []),
        api('/api/brands').catch(() => []),
      ]);
      setPurchases(pu);
      setSuppliers(su);
      setAllProducts(pr);
      setSpareParts(sp);
      setCategories(cat);
      setBrands(br);
    } catch {
      // ignore
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const pickerCategories = useMemo(() => {
    if (pickerSource === 'accessory') {
      const allowed = new Set(ACCESSORY_CATEGORIES.map((c) => c.toLowerCase()));
      return categories.filter((c) => c.type === 'accessory' && allowed.has(String(c.name || '').toLowerCase()));
    }
    if (pickerSource === 'spare_part') return categories.filter((c) => c.type === 'spare_part');
    if (pickerSource === 'phone') return categories.filter((c) => c.type === 'product' && isPhoneCategoryName(c.name));
    return categories.filter((c) => c.type === 'product' && !isPhoneCategoryName(c.name));
  }, [categories, pickerSource]);

  const pickerPool = useMemo(() => {
    if (pickerSource === 'accessory') {
      return allProducts.filter((p) => p.product_type === 'accessory');
    }
    if (pickerSource === 'spare_part') {
      return spareParts;
    }
    if (pickerSource === 'phone') {
      return allProducts.filter((p) => p.product_type === 'phone');
    }
    return allProducts.filter((p) => p.product_type === 'general');
  }, [allProducts, spareParts, pickerSource]);

  const pickerSupportsBrand = pickerSource === 'phone' || pickerSource === 'spare_part';

  const filteredItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return pickerPool.filter((item) => {
      if (pickerCategoryId && String(item.category_id || '') !== String(pickerCategoryId)) {
        return false;
      }
      if (pickerSupportsBrand && pickerBrand) {
        const itemBrand = String(pickerSource === 'spare_part' ? item.compatible_brand || '' : item.brand || '');
        if (itemBrand.toLowerCase() !== pickerBrand.toLowerCase()) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        item.name,
        item.brand,
        item.compatible_brand,
        item.model,
        item.category_name,
        item.barcode,
        item.ram,
        item.storage,
        item.color,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [pickerPool, pickerCategoryId, pickerBrand, pickerSearch, pickerSource, pickerSupportsBrand]);

  // Clear incompatible selected item when filters change
  useEffect(() => {
    if (!selectedItemKey) return;
    const stillVisible = filteredItems.some((it) => `${pickerSource}-${it.id}` === selectedItemKey);
    if (!stillVisible) {
      setSelectedItemKey('');
    }
  }, [filteredItems, pickerSource, selectedItemKey]);

  const addItemToLines = useCallback(
    (source: SourceType, item: any) => {
      const apiType: 'product' | 'spare_part' = source === 'spare_part' ? 'spare_part' : 'product';
      setLines((prev) => {
        const idx = prev.findIndex((l) => !l.is_new && l.item_type === apiType && l.item_id === item.id);
        if (idx >= 0) {
          return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
        }
        return [
          ...prev,
          {
            line_key: `${apiType}-${item.id}`,
            item_type: apiType,
            item_source: source,
            item_id: item.id,
            name: item.name,
            product_type: item.product_type,
            brand: source === 'accessory' ? '' : item.brand || item.compatible_brand || '',
            category_name: item.category_name || '',
            ram: item.ram || '',
            storage: item.storage || '',
            color: item.color || '',
            barcode: item.barcode || '',
            quantity: 1,
            unit_cost: Number(item.purchase_price) || 0,
            imeis: '',
          },
        ];
      });
      setSelectedItemKey('');
    },
    []
  );

  const groupedNewCats = useMemo(() => groupCatalogCategories(categories), [categories]);
  const selectedNewCat = useMemo(
    () => categories.find((c) => String(c.id) === String(newItemForm.category_id)),
    [categories, newItemForm.category_id]
  );
  const newItemClass = useMemo(() => classifyCategory(selectedNewCat), [selectedNewCat]);

  const possibleMatches = useMemo(() => {
    if (!showNewItem) return [];
    const nameQ = newItemForm.name.trim().toLowerCase();
    const barcodeQ = newItemForm.barcode.trim().toLowerCase();
    if (nameQ.length < 2 && barcodeQ.length < 2) return [];
    const combined: Array<{ source: SourceType; item: any }> = [
      ...allProducts.map((p) => ({
        source: (p.product_type === 'accessory' ? 'accessory' : p.product_type === 'phone' ? 'phone' : 'product') as SourceType,
        item: p,
      })),
      ...spareParts.map((sp) => ({ source: 'spare_part' as SourceType, item: sp })),
    ];
    return combined
      .filter(({ item }) => {
        const nm = String(item.name || '').toLowerCase();
        const mdl = String(item.model || item.compatible_model || '').toLowerCase();
        const bc = String(item.barcode || '').toLowerCase();
        const matchName = nameQ.length >= 2 && (nm.includes(nameQ) || mdl.includes(nameQ));
        const matchBc = barcodeQ.length >= 2 && bc.includes(barcodeQ);
        return matchName || matchBc;
      })
      .slice(0, 5);
  }, [showNewItem, newItemForm.name, newItemForm.barcode, allProducts, spareParts]);

  const addNewItemLine = () => {
    const cleanName = newItemForm.name.trim();
    if (!cleanName) {
      toast(`${t('name')} is required.`, 'error');
      return;
    }
    if (!selectedNewCat) {
      toast(t('selectCategoryFirst'), 'error');
      return;
    }
    const qty = Math.max(1, Number(newItemForm.quantity) || 1);
    const unitCost = Math.max(0, Number(newItemForm.purchase_price) || 0);
    const sellingPrice = Math.max(0, Number(newItemForm.selling_price) || 0);
    const cleanBarcode = newItemForm.barcode.trim();

    if (cleanBarcode) {
      const lc = cleanBarcode.toLowerCase();
      const dupExisting =
        allProducts.some((p) => String(p.barcode || '').toLowerCase() === lc) ||
        spareParts.some((sp) => String(sp.barcode || '').toLowerCase() === lc) ||
        lines.some((l) => String(l.barcode || '').toLowerCase() === lc);
      if (dupExisting) {
        toast(`Barcode "${cleanBarcode}" is already used by another item.`, 'error');
        return;
      }
    }

    const cls = classifyCategory(selectedNewCat);
    const categoryId = Number(selectedNewCat.id);
    const isAccessory = cls.isAccessory;
    const isSpare = cls.isSparePart;
    const isPhone = cls.isPhone;
    const apiType: 'product' | 'spare_part' = isSpare ? 'spare_part' : 'product';

    const ram = isPhone ? (newItemForm.ram === 'Other' ? newItemForm.ram_custom.trim() : newItemForm.ram) : '';
    const storage = isPhone
      ? newItemForm.storage === 'Other'
        ? newItemForm.storage_custom.trim()
        : newItemForm.storage
      : '';
    const color = isPhone
      ? newItemForm.color === 'Other'
        ? newItemForm.color_custom.trim()
        : newItemForm.color
      : '';

    const brand = isPhone || isSpare ? newItemForm.brand.trim() : '';
    const model = isPhone ? newItemForm.model.trim() : '';
    if (isPhone && !brand) {
      toast(t('phoneBrandRequired'), 'error');
      return;
    }
    const lineKey = `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const lineSource: SourceType = isAccessory ? 'accessory' : isSpare ? 'spare_part' : isPhone ? 'phone' : 'product';

    setLines((prev) => [
      ...prev,
      {
        line_key: lineKey,
        item_type: apiType,
        item_source: lineSource,
        item_id: 0,
        is_new: true,
        new_item: {
          section: lineSource,
          name: cleanName,
          category_id: categoryId,
          product_type: isAccessory ? 'accessory' : isSpare ? undefined : isPhone ? 'phone' : 'general',
          brand: isPhone ? brand : undefined,
          model: isPhone ? model : undefined,
          ram,
          storage,
          color,
          compatible_brand: isSpare ? brand : undefined,
          compatible_model: isSpare ? '' : undefined,
          quality: isSpare ? newItemForm.quality : undefined,
          selling_price: sellingPrice,
          barcode: cleanBarcode,
        },
        name: cleanName,
        product_type: isAccessory ? 'accessory' : isSpare ? undefined : isPhone ? 'phone' : 'general',
        brand,
        category_name: selectedNewCat.name || '',
        ram,
        storage,
        color,
        barcode: cleanBarcode,
        quantity: qty,
        unit_cost: unitCost,
        imeis: '',
      },
    ]);

    setNewItemForm({ ...EMPTY_NEW_ITEM });
    setShowNewItem(false);
    toast(`${cleanName} added to purchase (will be created in inventory on confirm).`, 'success');
  };

  // USB barcode scanner support inside Purchase modal
  useBarcodeScanner(async (code) => {
    try {
      const res = await api(`/api/barcode/lookup?code=${encodeURIComponent(code)}`);
      if (res.matchType === 'spare_part') {
        addItemToLines('spare_part', res.item);
        toast(`Added: ${res.item.name}`, 'success');
      } else if (res.matchType === 'product') {
        const src: SourceType =
          res.item.product_type === 'accessory' ? 'accessory' : res.item.product_type === 'phone' ? 'phone' : 'product';
        addItemToLines(src, res.item);
        toast(`Added: ${res.item.name}`, 'success');
      } else if (res.matchType === 'phone_device') {
        const prod = allProducts.find((p) => p.id === res.item.product_id);
        if (prod) {
          addItemToLines('phone', prod);
          toast(`Added: ${prod.name}`, 'success');
        }
      }
      setPickerSearch('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Barcode not found', 'error');
    }
  }, showModal);

  const subtotal = lines.reduce((acc, l) => acc + (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0), 0);
  const total = Math.max(0, subtotal - (Number(discount) || 0));

  useEffect(() => {
    setPaidAmount(total);
  }, [total]);

  const resetModal = () => {
    setLines([]);
    setSupplierId('');
    setInvoiceNo('');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setDiscount(0);
    setPaidAmount(0);
    setPaymentMethod('cash');
    setNotes('');
    setPickerSource('phone');
    setPickerCategoryId('');
    setPickerBrand('');
    setPickerSearch('');
    setSelectedItemKey('');
    setShowNewItem(false);
    setNewItemForm({ ...EMPTY_NEW_ITEM });
  };

  const savePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (lines.length === 0) {
        toast('Select or add at least one item.', 'error');
        return;
      }
      const validLines = lines.map((l) => {
        const imeiList = l.imeis
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (l.is_new && l.new_item) {
          return {
            is_new: true,
            new_item: l.new_item,
            item_type: l.item_type,
            quantity: Number(l.quantity) || 1,
            unit_cost: Number(l.unit_cost) || 0,
            imei_list: imeiList,
          };
        }
        return {
          item_type: l.item_type,
          item_id: l.item_id,
          quantity: Number(l.quantity) || 1,
          unit_cost: Number(l.unit_cost) || 0,
          imei_list: imeiList,
        };
      });
      const newCount = lines.filter((l) => l.is_new).length;
      await api('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: supplierId ? Number(supplierId) : null,
          invoice_no: invoiceNo,
          purchase_date: purchaseDate,
          discount: Number(discount) || 0,
          paid_amount: Number(paidAmount) || 0,
          payment_method: paymentMethod,
          notes,
          items: validLines,
        }),
      });
      toast(
        newCount > 0
          ? `Purchase confirmed, ${newCount} new item(s) added to inventory, and FIFO stock batches created.`
          : 'Purchase confirmed and FIFO stock batch created.',
        'success'
      );
      setShowModal(false);
      resetModal();
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Purchase failed', 'error');
    }
  };

  const openBillDetail = async (id: number) => {
    try {
      const res = await api(`/api/purchases/${id}`);
      setViewBill(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load purchase bill', 'error');
    }
  };

  const printPurchaseData = (purchase: any, items: any[]) => {
    openPrint({
      docType: 'purchase',
      title: t('nav_purchases'),
      docNo: purchase.invoice_no,
      date: purchase.purchase_date || purchase.created_at,
      partyLabel: t('supplier'),
      partyName: purchase.supplier_name,
      staffName: purchase.user_name,
      items: items.map((i: any) => {
        const specs =
          i.product_type === 'phone'
            ? formatPhoneSpecs({ product_type: i.product_type, ram: i.ram, storage: i.storage, color: i.color })
            : '';
        const metaParts = [
          i.product_type !== 'accessory' ? i.brand : '',
          i.category_name,
          specs,
          i.barcode ? `#${i.barcode}` : '',
        ].filter(Boolean);
        return {
          name: i.item_name,
          meta: metaParts.join(' · '),
          qty: i.quantity,
          unitPrice: i.unit_cost,
          total: i.total,
        };
      }),
      totals: [
        { label: t('subtotal'), value: formatMoney(purchase.subtotal, settings.currency, lang) },
        ...(Number(purchase.discount) > 0
          ? [{ label: t('discount'), value: `-${formatMoney(purchase.discount, settings.currency, lang)}` }]
          : []),
        { label: t('total'), value: formatMoney(purchase.total, settings.currency, lang), bold: true },
        { label: t('paid'), value: formatMoney(purchase.paid_amount, settings.currency, lang) },
        { label: t('remaining'), value: formatMoney(purchase.remaining_balance, settings.currency, lang) },
      ],
      notes: purchase.notes || undefined,
    });
  };

  const printPurchase = async (id: number) => {
    try {
      const res = await api(`/api/purchases/${id}`);
      printPurchaseData(res.purchase, res.items);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load purchase', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className={`w-5 h-5 ${SECTION_ACCENTS.purchases.icon}`} />
          <h2 className="text-xl font-bold text-slate-900">{t('nav_purchases')}</h2>
        </div>
        {can('purchases.manage') && (
          <button
            onClick={() => {
              resetModal();
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            <span>{t('newPurchase')}</span>
          </button>
        )}
      </div>

      {/* Saved Purchase Bills Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                <th className="px-4 py-2.5 text-start">{t('date')}</th>
                <th className="px-4 py-2.5 text-start">{t('supplier')}</th>
                <th className="px-4 py-2.5 text-end">{t('total')}</th>
                <th className="px-4 py-2.5 text-end">{t('paid')}</th>
                <th className="px-4 py-2.5 text-end">{t('remaining')}</th>
                <th className="px-4 py-2.5 text-start">{t('status')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => openBillDetail(p.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-2.5 font-mono-num font-semibold text-blue-700">{p.invoice_no}</td>
                    <td className="px-4 py-2.5 font-mono-num text-xs text-slate-600">{p.purchase_date}</td>
                    <td className="px-4 py-2.5">{p.supplier_name}</td>
                    <td className="px-4 py-2.5 text-end font-mono-num font-semibold">
                      {formatMoney(p.total, settings.currency, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono-num">
                      {formatMoney(p.paid_amount, settings.currency, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono-num text-amber-700">
                      {formatMoney(p.remaining_balance, settings.currency, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-xs">{t(`pay_${p.payment_status}`)}</td>
                    <td className="px-4 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openBillDetail(p.id)}
                          title={t('viewPrintBill')}
                          className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => printPurchase(p.id)}
                          title={t('print')}
                          className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Purchase Modal */}
      <Modal open={showModal} onClose={() => setShowModal(false)} title={t('newPurchase')} size="xl">
        <form onSubmit={savePurchase} className="space-y-4 text-sm">
          {/* Header fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('supplier')}</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('invoiceNo')}</label>
              <input
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="Auto"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('date')}</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>

          {/* Filterable Item Picker */}
          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap rounded-lg bg-slate-200/80 p-0.5 text-xs font-medium">
                {([
                  ['phone', t('groupPhones')],
                  ['product', t('groupProducts')],
                  ['spare_part', t('nav_spare_parts')],
                  ['accessory', t('nav_accessories')],
                ] as const).map(([src, label]) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => {
                      setPickerSource(src);
                      setPickerCategoryId('');
                      if (src !== 'phone' && src !== 'spare_part') setPickerBrand('');
                      setSelectedItemKey('');
                    }}
                    className={`px-3 py-1.5 rounded-md transition-colors ${
                      pickerSource === src ? 'bg-white text-green-700 shadow-sm font-semibold' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">
                  {filteredItems.length} {t('itemCount')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewItem((prev) => {
                      const next = !prev;
                      if (next) {
                        setNewItemForm((f) => ({
                          ...f,
                          name: f.name || pickerSearch.trim(),
                          category_id: f.category_id || pickerCategoryId,
                          brand: f.brand || (pickerSupportsBrand ? pickerBrand : ''),
                        }));
                      }
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    showNewItem
                      ? 'bg-slate-200 text-slate-800 border-slate-300'
                      : 'bg-blue-700 text-white border-blue-700 hover:bg-blue-800'
                  }`}
                >
                  {showNewItem ? <X className="w-3.5 h-3.5" /> : <PackagePlus className="w-3.5 h-3.5" />}
                  <span>{showNewItem ? t('cancel') : t('createNewItem')}</span>
                </button>
              </div>
            </div>

            {/* Inline Create New Item Form — ONE smart grouped Category drives all fields */}
            {showNewItem && (
              <div className="bg-white border border-blue-200 rounded-xl p-3.5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-blue-900 flex items-center gap-2">
                    <PackagePlus className="w-4 h-4 text-blue-700" />
                    <span>{t('createNewItem')}</span>
                    {selectedNewCat && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        <CategoryIcon
                          name={selectedNewCat.name}
                          productType={newItemClass.productType}
                          className="w-3 h-3"
                        />
                        <span>
                          {newItemClass.isPhone
                            ? t('typePhone')
                            : newItemClass.isAccessory
                              ? t('cat_accessory')
                              : newItemClass.isSparePart
                                ? t('cat_spare_part')
                                : t('typeGeneral')}
                        </span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">{t('newItemNotice')}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('category')} *</label>
                    <select
                      value={newItemForm.category_id}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, category_id: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">{t('selectCategoryFirst')}</option>
                      {groupedNewCats.products.length > 0 && (
                        <optgroup label={t('groupPhonesProducts')}>
                          {groupedNewCats.products.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {groupedNewCats.spareParts.length > 0 && (
                        <optgroup label={t('groupSpareParts')}>
                          {groupedNewCats.spareParts.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {groupedNewCats.accessories.length > 0 && (
                        <optgroup label={t('groupAccessories')}>
                          {groupedNewCats.accessories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('name')} *</label>
                    <input
                      value={newItemForm.name}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder={
                        newItemClass.isAccessory
                          ? 'e.g. Fast Charger 25W'
                          : newItemClass.isSparePart
                            ? 'e.g. Galaxy A54 OLED Screen'
                            : 'e.g. Samsung Galaxy A55'
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>

                  {/* Duplicate-prevention suggestions */}
                  {possibleMatches.length > 0 && (
                    <div className="sm:col-span-12 bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-amber-900">{t('possibleMatches')}</div>
                      <div className="divide-y divide-amber-200/70">
                        {possibleMatches.map(({ source, item }) => {
                          const specs =
                            source === 'product' && item.product_type === 'phone'
                              ? formatPhoneSpecs({
                                  product_type: item.product_type,
                                  ram: item.ram,
                                  storage: item.storage,
                                  color: item.color,
                                })
                              : '';
                          return (
                            <div
                              key={`match-${source}-${item.id}`}
                              className="py-1.5 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <CategoryIcon
                                  name={item.category_name}
                                  productType={source === 'spare_part' ? 'spare_part' : item.product_type}
                                  className="w-3.5 h-3.5 shrink-0"
                                />
                                {source !== 'accessory' && (item.brand || item.compatible_brand) && (
                                  <BrandLogo brand={item.brand || item.compatible_brand} size="xs" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 truncate">{item.name}</div>
                                  <div className="text-[10px] text-slate-600 truncate">
                                    {[
                                      item.category_name,
                                      specs,
                                      item.barcode,
                                      `${t('stock')}: ${source === 'spare_part' ? item.available_qty : item.quantity}`,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  addItemToLines(source, item);
                                  setShowNewItem(false);
                                  setNewItemForm({ ...EMPTY_NEW_ITEM });
                                }}
                                className="shrink-0 px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px] font-semibold"
                              >
                                {t('useExisting')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Brand rules: Phones = Brand required + Model; Spare Parts = Manufacturer Brand only; Products & Accessories = NO brand field */}
                  {selectedNewCat && newItemClass.isPhone && (
                    <>
                      <div className="sm:col-span-6">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('brand')} *</label>
                        <BrandSelect
                          value={newItemForm.brand}
                          onChange={(v) => setNewItemForm((f) => ({ ...f, brand: v }))}
                          brands={brands}
                          emptyLabel="—"
                        />
                      </div>

                      <div className="sm:col-span-6">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('model')}</label>
                        <input
                          value={newItemForm.model}
                          onChange={(e) => setNewItemForm((f) => ({ ...f, model: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </>
                  )}
                  {selectedNewCat && newItemClass.isSparePart && (
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('manufacturerBrand')}</label>
                      <BrandSelect
                        value={newItemForm.brand}
                        onChange={(v) => setNewItemForm((f) => ({ ...f, brand: v }))}
                        brands={brands}
                        emptyLabel="—"
                      />
                    </div>
                  )}

                  {selectedNewCat && newItemClass.isSparePart && (
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('quality')}</label>
                      <select
                        value={newItemForm.quality}
                        onChange={(e) => setNewItemForm((f) => ({ ...f, quality: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="original">{t('q_original')}</option>
                        <option value="oem">{t('q_oem')}</option>
                        <option value="compatible">{t('q_compatible')}</option>
                        <option value="refurbished">{t('q_refurbished')}</option>
                        <option value="used">{t('q_used')}</option>
                      </select>
                    </div>
                  )}

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('purchasePrice')}</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={newItemForm.purchase_price}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, purchase_price: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('sellingPrice')}</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={newItemForm.selling_price}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, selling_price: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('quantity')}</label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={newItemForm.quantity}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, quantity: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('uniqueBarcode')}</label>
                    <input
                      value={newItemForm.barcode}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, barcode: e.target.value }))}
                      placeholder={t('autoIfEmpty')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  {/* Phone specs ONLY when selected category is a phone category */}
                  {selectedNewCat && newItemClass.isPhone && (
                    <>
                      <div className="sm:col-span-4 space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">{t('ram')}</label>
                        <select
                          value={newItemForm.ram}
                          onChange={(e) => setNewItemForm((f) => ({ ...f, ram: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">—</option>
                          {PHONE_RAM_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                        {newItemForm.ram === 'Other' && (
                          <input
                            value={newItemForm.ram_custom}
                            onChange={(e) => setNewItemForm((f) => ({ ...f, ram_custom: e.target.value }))}
                            placeholder={t('customValue')}
                            className="w-full px-2.5 py-1 border border-slate-300 rounded-lg"
                          />
                        )}
                      </div>

                      <div className="sm:col-span-4 space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">{t('storage')}</label>
                        <select
                          value={newItemForm.storage}
                          onChange={(e) => setNewItemForm((f) => ({ ...f, storage: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">—</option>
                          {PHONE_STORAGE_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                        {newItemForm.storage === 'Other' && (
                          <input
                            value={newItemForm.storage_custom}
                            onChange={(e) => setNewItemForm((f) => ({ ...f, storage_custom: e.target.value }))}
                            placeholder={t('customValue')}
                            className="w-full px-2.5 py-1 border border-slate-300 rounded-lg"
                          />
                        )}
                      </div>

                      <div className="sm:col-span-4 space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">{t('color')}</label>
                        <select
                          value={newItemForm.color}
                          onChange={(e) => setNewItemForm((f) => ({ ...f, color: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">—</option>
                          {PHONE_COLOR_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                        {newItemForm.color === 'Other' && (
                          <input
                            value={newItemForm.color_custom}
                            onChange={(e) => setNewItemForm((f) => ({ ...f, color_custom: e.target.value }))}
                            placeholder={t('customValue')}
                            className="w-full px-2.5 py-1 border border-slate-300 rounded-lg"
                          />
                        )}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewItem(false)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-medium"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={addNewItemLine}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addToPurchase')}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className={!pickerSupportsBrand ? 'sm:col-span-5' : 'sm:col-span-4'}>
                <select
                  aria-label={t('category')}
                  value={pickerCategoryId}
                  onChange={(e) => {
                    setPickerCategoryId(e.target.value);
                    setSelectedItemKey('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs min-h-[38px]"
                >
                  <option value="">{t('allCategories')}</option>
                  {pickerCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {pickerSupportsBrand && (
                <div className="sm:col-span-3">
                  <BrandSelect
                    value={pickerBrand}
                    onChange={(v) => {
                      setPickerBrand(v);
                      setSelectedItemKey('');
                    }}
                    brands={brands}
                    emptyLabel={t('allBrands')}
                  />
                </div>
              )}

              <div className={!pickerSupportsBrand ? 'sm:col-span-7 relative' : 'sm:col-span-5 relative'}>
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && pickerSearch.trim()) {
                      e.preventDefault();
                      const q = pickerSearch.trim().toLowerCase();
                      const exactBarcode = filteredItems.find((it) => String(it.barcode || '').toLowerCase() === q);
                      if (exactBarcode) {
                        addItemToLines(pickerSource, exactBarcode);
                        setPickerSearch('');
                      }
                    }
                  }}
                  placeholder={t('searchPlaceholder')}
                  className="w-full ps-8 pe-3 py-2 border border-slate-300 rounded-lg bg-white text-xs min-h-[38px]"
                />
              </div>
            </div>

            {/* Filtered item results */}
            <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <div className="py-5 px-3 text-center space-y-2">
                  <div className="text-xs text-slate-400">{t('noRecords')}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewItemForm((f) => ({
                        ...f,
                        name: pickerSearch.trim(),
                        category_id: pickerCategoryId || '',
                        brand: pickerSource !== 'accessory' ? pickerBrand : '',
                      }));
                      setShowNewItem(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>{t('createNewItem')}</span>
                  </button>
                </div>
              ) : (
                filteredItems.slice(0, 60).map((item) => {
                  const specs =
                    pickerSource === 'phone'
                      ? formatPhoneSpecs({
                          product_type: item.product_type,
                          ram: item.ram,
                          storage: item.storage,
                          color: item.color,
                        })
                      : '';
                  const itemBrand = pickerSource === 'spare_part' ? item.compatible_brand : item.brand;
                  const key = `${pickerSource}-${item.id}`;
                  const isSelected = selectedItemKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => addItemToLines(pickerSource, item)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-start hover:bg-blue-50 transition-colors ${
                        isSelected ? 'bg-blue-50' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="p-1.5 rounded-lg bg-slate-100 shrink-0">
                          <CategoryIcon
                            name={item.category_name}
                            productType={pickerSource === 'spare_part' ? 'spare_part' : item.product_type}
                            className="w-4 h-4"
                          />
                        </span>
                        {pickerSupportsBrand && itemBrand && (
                          <BrandLogo brand={itemBrand} size="sm" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{item.name}</div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            {item.category_name && <span>{item.category_name}</span>}
                            {pickerSupportsBrand && itemBrand && (
                              <span className="text-slate-600 font-medium">{itemBrand}</span>
                            )}
                            {specs && <span className="text-blue-700 font-medium">{specs}</span>}
                            {item.barcode && <span className="font-mono-num">{item.barcode}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="text-xs font-mono-num font-bold text-slate-900">
                          {formatMoney(item.purchase_price || 0, settings.currency, lang)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {t('stock')}: {pickerSource === 'spare_part' ? item.available_qty : item.quantity}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Selected Purchase Lines */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{t('purchaseItems')} ({lines.length})</span>
              <span className="text-[11px] font-normal text-slate-500">
                Each line creates a new FIFO stock batch (previous costs preserved)
              </span>
            </div>
            {lines.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">{t('emptyPurchaseItems')}</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {lines.map((line, idx) => {
                  const specs =
                    line.product_type === 'phone'
                      ? formatPhoneSpecs({
                          product_type: line.product_type,
                          ram: line.ram,
                          storage: line.storage,
                          color: line.color,
                        })
                      : '';
                  return (
                    <div key={line.line_key} className="p-3 space-y-2">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-12 sm:col-span-5 flex items-center gap-2 min-w-0">
                          <CategoryIcon
                            name={line.category_name}
                            productType={line.item_type === 'spare_part' ? 'spare_part' : line.product_type}
                            className="w-4 h-4 shrink-0"
                          />
                          {line.item_source !== 'accessory' && line.brand && (
                            <BrandLogo brand={line.brand} size="xs" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                              <span className="truncate">{line.name}</span>
                              {line.is_new && (
                                <span className="shrink-0 px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800">
                                  {t('newBadge')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {[
                                line.item_source !== 'accessory' ? line.brand : '',
                                line.category_name,
                                specs,
                                line.barcode || (line.is_new ? t('autoIfEmpty') : ''),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-slate-400 sm:hidden">{t('qty')}</label>
                          <input
                            type="number"
                            min={1}
                            value={line.quantity}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                              )
                            }
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono-num text-xs text-center"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-slate-400 sm:hidden">{t('purchasePrice')}</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unit_cost}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) => (i === idx ? { ...x, unit_cost: Math.max(0, Number(e.target.value) || 0) } : x))
                              )
                            }
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono-num text-xs text-end"
                          />
                        </div>

                        <div className="col-span-3 sm:col-span-2 text-end font-mono-num text-xs font-bold text-slate-900">
                          {formatMoney((Number(line.quantity) || 0) * (Number(line.unit_cost) || 0), settings.currency, lang)}
                        </div>

                        <div className="col-span-1 text-end">
                          <button
                            type="button"
                            onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {line.item_type === 'product' && line.product_type === 'phone' && (
                        <input
                          value={line.imeis}
                          onChange={(e) =>
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, imeis: e.target.value } : x)))
                          }
                          placeholder={t('imeiDualHint')}
                          className="w-full px-2.5 py-1 border border-slate-200 rounded text-xs font-mono-num bg-slate-50"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Totals & Payment */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('discount')}</label>
              <input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('total')}</label>
              <div className="px-3 py-1.5 bg-slate-100 rounded-lg font-mono-num font-bold">
                {formatMoney(total, settings.currency, lang)}
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('paid')}</label>
              <input
                type="number"
                min={0}
                value={paidAmount}
                onChange={(e) => setPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('method')}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="cash">{t('cash')}</option>
                <option value="card">{t('card')}</option>
                <option value="transfer">{t('transfer')}</option>
                <option value="other">{t('other')}</option>
              </select>
            </div>
          </div>

          <div>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={`${t('notes')} (${t('optional')})`}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={lines.length === 0}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white rounded-lg font-medium"
            >
              {t('confirm')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Saved Purchase Bill Details Modal */}
      <Modal
        open={Boolean(viewBill)}
        onClose={() => setViewBill(null)}
        title={`${t('nav_purchases')} — ${viewBill?.purchase.invoice_no || ''}`}
        size="lg"
      >
        {viewBill && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
              <div>
                <div className="text-slate-500">{t('supplier')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{viewBill.purchase.supplier_name || '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">{t('invoiceNo')}</div>
                <div className="font-mono-num font-semibold text-slate-900 mt-0.5">{viewBill.purchase.invoice_no}</div>
              </div>
              <div>
                <div className="text-slate-500">{t('date')}</div>
                <div className="font-mono-num font-semibold text-slate-900 mt-0.5">
                  {viewBill.purchase.purchase_date || formatDateTime(viewBill.purchase.created_at, lang).date}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t('status')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{t(`pay_${viewBill.purchase.payment_status}`)}</div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-start">{t('name')}</th>
                    <th className="px-3 py-2 text-end">{t('qty')}</th>
                    <th className="px-3 py-2 text-end">{t('purchasePrice')}</th>
                    <th className="px-3 py-2 text-end">{t('total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewBill.items.map((item: any) => {
                    const specs =
                      item.product_type === 'phone'
                        ? formatPhoneSpecs({
                            product_type: item.product_type,
                            ram: item.ram,
                            storage: item.storage,
                            color: item.color,
                          })
                        : '';
                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <CategoryIcon
                              name={item.category_name}
                              productType={item.item_type === 'spare_part' ? 'spare_part' : item.product_type}
                              className="w-4 h-4 shrink-0"
                            />
                            {item.product_type !== 'accessory' && item.brand && (
                              <BrandLogo brand={item.brand} size="xs" />
                            )}
                            <div>
                              <div className="font-semibold text-slate-900">{item.item_name}</div>
                              <div className="text-[11px] text-slate-500">
                                {[
                                  item.product_type !== 'accessory' ? item.brand : '',
                                  item.category_name,
                                  specs,
                                  item.barcode,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num">
                          {item.quantity}
                          {Number(item.returned_qty) > 0 && (
                            <div className="text-[10px] text-orange-700 font-medium">
                              -{item.returned_qty} {t('returnedQty')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num">
                          {formatMoney(item.unit_cost, settings.currency, lang)}
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num font-bold">
                          {formatMoney(item.total, settings.currency, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">{t('subtotal')}</span>
                <span className="font-mono-num">{formatMoney(viewBill.purchase.subtotal, settings.currency, lang)}</span>
              </div>
              {Number(viewBill.purchase.discount) > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('discount')}</span>
                  <span className="font-mono-num">-{formatMoney(viewBill.purchase.discount, settings.currency, lang)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm border-t border-slate-200 pt-1.5">
                <span>{t('total')}</span>
                <span className="font-mono-num text-blue-700">
                  {formatMoney(viewBill.purchase.total, settings.currency, lang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t('paid')}</span>
                <span className="font-mono-num text-emerald-700">
                  {formatMoney(viewBill.purchase.paid_amount, settings.currency, lang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t('remaining')}</span>
                <span className="font-mono-num text-amber-700 font-semibold">
                  {formatMoney(viewBill.purchase.remaining_balance, settings.currency, lang)}
                </span>
              </div>
            </div>

            {viewBill.purchase.notes && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                {viewBill.purchase.notes}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                onClick={() => setViewBill(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-medium"
              >
                {t('close')}
              </button>
              <button
                onClick={() => printPurchaseData(viewBill.purchase, viewBill.items)}
                className="flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-medium"
              >
                <Printer className="w-4 h-4" />
                <span>{t('print')}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
