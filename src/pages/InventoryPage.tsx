import React, { useCallback, useEffect, useState } from 'react';
import { Barcode, Check, DollarSign, Edit, Headphones, Package, PackagePlus, Plus, Printer, Search, SlidersHorizontal, Smartphone, Trash2, Wrench, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.ts';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';
import { BarcodeSvg } from '../components/BarcodeView.tsx';
import { BrandLogo, BrandSelect } from '../components/BrandBadge.tsx';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import { PriceEditModal, type PriceEditTarget } from '../components/PriceEditModal.tsx';
import { OpeningStockModal } from '../components/OpeningStockModal.tsx';
import { SparePartsPage } from './SparePartsPage.tsx';
import { AccessoriesPage } from './AccessoriesPage.tsx';
import { SECTION_ACCENTS } from '../lib/accents.ts';
import {
  PHONE_COLOR_OPTIONS,
  PHONE_RAM_OPTIONS,
  PHONE_STORAGE_OPTIONS,
  classifyCategory,
  formatPhoneSpecs,
  groupCatalogCategories,
  isPhoneCategoryName,
} from '../lib/specs.ts';

export const InventoryPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openLabelPrint } = useApp();
  const [tab, setTab] = useState<'phones' | 'products' | 'spare_parts' | 'accessories' | 'devices' | 'movements' | 'meta'>('phones');
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [priceTarget, setPriceTarget] = useState<PriceEditTarget | null>(null);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);

  // Product modal
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<any | null>(null);
  const [ramCustom, setRamCustom] = useState('');
  const [storageCustom, setStorageCustom] = useState('');
  const [colorCustom, setColorCustom] = useState('');
  const [pForm, setPForm] = useState<any>({
    name: '',
    barcode: '',
    barcode_format: settings.default_barcode_format || 'CODE128',
    product_type: 'phone',
    category_id: '',
    brand: '',
    model: '',
    ram: '',
    storage: '',
    color: '',
    purchase_price: 0,
    selling_price: 0,
    quantity: 0,
    min_stock: settings.low_stock_threshold || 3,
    max_stock: 0,
    supplier_id: '',
    shelf_location: '',
    warranty_months: settings.default_warranty_months || 0,
    description: '',
    image_url: '',
  });

  // Adjust modal
  const [adjProd, setAdjProd] = useState<any | null>(null);
  const [adjForm, setAdjForm] = useState({ movement_type: 'adjustment_in', quantity: 1, new_quantity: 0, reason: '' });

  // IMEI modal
  const [showImeiModal, setShowImeiModal] = useState(false);
  const [dForm, setDForm] = useState<any>({
    product_id: '',
    imei: '',
    imei2: '',
    serial_number: '',
    color: '',
    storage: '',
    ram: '',
    purchase_price: 0,
    selling_price: 0,
    supplier_id: '',
    warranty_months: 12,
  });

  const [newCat, setNewCat] = useState({ name: '', type: 'product' });
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [confirmDelId, setConfirmDelId] = useState<number | null>(null);

  const loadAll = useCallback(async (query = q, categoryId = catFilter, brandVal = brandFilter) => {
    try {
      const catParam = categoryId ? `&category_id=${encodeURIComponent(categoryId)}` : '';
      const brandParam = brandVal ? `&brand=${encodeURIComponent(brandVal)}` : '';
      const [p, c, b, s] = await Promise.all([
        api(`/api/products?q=${encodeURIComponent(query)}${catParam}${brandParam}`),
        api('/api/categories'),
        api('/api/brands'),
        api('/api/suppliers').catch(() => []),
      ]);
      setProducts(p);
      setCategories(c);
      setBrands(b);
      setSuppliers(s);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load inventory', 'error');
    }
  }, [api, q, catFilter, brandFilter, toast]);

  const loadDevices = useCallback(async (query = q) => {
    try {
      setDevices(await api(`/api/devices?q=${encodeURIComponent(query)}`));
    } catch {
      // ignore
    }
  }, [api, q]);

  const loadMovements = useCallback(async () => {
    try {
      setMovements(await api('/api/inventory/movements'));
    } catch {
      // ignore
    }
  }, [api]);

  useEffect(() => {
    loadAll('', '', '');
  }, []);

  useEffect(() => {
    if (tab === 'devices') loadDevices(q);
    if (tab === 'movements') loadMovements();
  }, [tab]);

  // USB scanner filters inventory immediately
  useBarcodeScanner((code) => {
    setQ(code);
    if (tab === 'devices') loadDevices(code);
    else loadAll(code);
    toast(`Scanned: ${code}`, 'info');
  }, !showProdModal && !showImeiModal);

  const openNewProduct = async () => {
    setEditingProd(null);
    setRamCustom('');
    setStorageCustom('');
    setColorCustom('');
    const isPhonesTab = tab === 'phones';
    let gen = { barcode: '', format: settings.default_barcode_format || 'CODE128' };
    try {
      gen = await api('/api/barcode/generate', {
        method: 'POST',
        body: JSON.stringify({ format: settings.default_barcode_format || 'CODE128', prefix: isPhonesTab ? 'PHN' : 'PRD' }),
      });
    } catch {
      // fallback empty
    }
    const defaultCat = categories.find(
      (c) => c.type === 'product' && (isPhonesTab ? isPhoneCategoryName(c.name) : !isPhoneCategoryName(c.name))
    );
    setPForm({
      name: '',
      barcode: gen.barcode,
      barcode_format: gen.format,
      product_type: isPhonesTab ? 'phone' : 'general',
      category_id: defaultCat ? String(defaultCat.id) : '',
      brand: '',
      model: '',
      ram: '',
      storage: '',
      color: '',
      purchase_price: 0,
      selling_price: 0,
      quantity: 0,
      min_stock: settings.low_stock_threshold || 3,
      max_stock: 0,
      supplier_id: '',
      shelf_location: '',
      warranty_months: settings.default_warranty_months || 0,
      description: '',
      image_url: '',
    });
    setShowProdModal(true);
  };

  const openEditProduct = (p: any) => {
    setEditingProd(p);
    const ramVal = String(p.ram || '');
    const storageVal = String(p.storage || '');
    const colorVal = String(p.color || '');
    const isRamPreset = !ramVal || (PHONE_RAM_OPTIONS as readonly string[]).includes(ramVal);
    const isStoragePreset = !storageVal || (PHONE_STORAGE_OPTIONS as readonly string[]).includes(storageVal);
    const isColorPreset = !colorVal || (PHONE_COLOR_OPTIONS as readonly string[]).includes(colorVal);
    setRamCustom(isRamPreset ? '' : ramVal);
    setStorageCustom(isStoragePreset ? '' : storageVal);
    setColorCustom(isColorPreset ? '' : colorVal);
    setPForm({
      ...p,
      ram: isRamPreset ? ramVal : 'Other',
      storage: isStoragePreset ? storageVal : 'Other',
      color: isColorPreset ? colorVal : 'Other',
      category_id: p.category_id || '',
      supplier_id: p.supplier_id || '',
    });
    setShowProdModal(true);
  };

  const groupedCats = groupCatalogCategories(categories);
  const selectedProdCat = categories.find((c) => String(c.id) === String(pForm.category_id));
  const prodClass = selectedProdCat
    ? classifyCategory(selectedProdCat)
    : editingProd
      ? {
          group: editingProd.product_type === 'accessory' ? ('accessory' as const) : ('product' as const),
          productType: (editingProd.product_type || 'general') as 'phone' | 'accessory' | 'general' | 'spare_part',
          isPhone: editingProd.product_type === 'phone',
          isAccessory: editingProd.product_type === 'accessory',
          isSparePart: false,
        }
      : classifyCategory(null);

  const handleGenBarcode = async () => {
    try {
      const prefix = prodClass.isPhone ? 'PHN' : prodClass.isAccessory ? 'ACC' : prodClass.isSparePart ? 'PRT' : 'PRD';
      const res = await api('/api/barcode/generate', {
        method: 'POST',
        body: JSON.stringify({ format: pForm.barcode_format || 'CODE128', prefix }),
      });
      setPForm((f: any) => ({ ...f, barcode: res.barcode, barcode_format: res.format || f.barcode_format }));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to generate barcode', 'error');
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!editingProd && prodClass.isSparePart) {
        await api('/api/spare-parts', {
          method: 'POST',
          body: JSON.stringify({
            name: pForm.name,
            category_id: pForm.category_id ? Number(pForm.category_id) : null,
            compatible_brand: pForm.brand || '',
            compatible_model: '',
            purchase_price: Math.max(0, Number(pForm.purchase_price) || 0),
            selling_price: Math.max(0, Number(pForm.selling_price) || 0),
            available_qty: Math.max(0, Number(pForm.quantity) || 0),
            barcode: pForm.barcode || '',
            barcode_format: pForm.barcode_format || 'CODE128',
          }),
        });
        toast(t('savedSuccessfully'), 'success');
        setShowProdModal(false);
        loadAll(q, catFilter, brandFilter);
        return;
      }

      const isPhone = prodClass.isPhone;
      const isAccessory = prodClass.isAccessory;
      const derivedType = isAccessory ? 'accessory' : isPhone ? 'phone' : 'general';
      if (isPhone && !String(pForm.brand || '').trim()) {
        toast(t('phoneBrandRequired'), 'error');
        return;
      }
      const payload = isAccessory
        ? {
            name: pForm.name,
            category_id: pForm.category_id ? Number(pForm.category_id) : null,
            product_type: 'accessory',
            purchase_price: Math.max(0, Number(pForm.purchase_price) || 0),
            selling_price: Math.max(0, Number(pForm.selling_price) || 0),
            quantity: editingProd ? undefined : Math.max(0, Number(pForm.quantity) || 0),
            barcode: pForm.barcode || '',
            barcode_format: pForm.barcode_format || 'CODE128',
          }
        : {
            ...pForm,
            product_type: derivedType,
            brand: isPhone ? String(pForm.brand || '').trim() : '',
            model: isPhone ? String(pForm.model || '').trim() : '',
            ram: isPhone ? (pForm.ram === 'Other' ? ramCustom.trim() : pForm.ram) : '',
            storage: isPhone ? (pForm.storage === 'Other' ? storageCustom.trim() : pForm.storage) : '',
            color: isPhone ? (pForm.color === 'Other' ? colorCustom.trim() : pForm.color) : '',
          };
      if (editingProd) {
        await api(`/api/products/${editingProd.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      toast(t('savedSuccessfully'), 'success');
      setShowProdModal(false);
      loadAll(q, catFilter, brandFilter);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProd) return;
    try {
      await api(`/api/products/${adjProd.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify(adjForm),
      });
      toast('Stock adjusted.', 'success');
      setAdjProd(null);
      loadAll(q);
      loadMovements();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Adjustment failed', 'error');
    }
  };

  const saveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/devices', { method: 'POST', body: JSON.stringify(dForm) });
      toast('IMEI registered.', 'success');
      setShowImeiModal(false);
      loadDevices(q);
      loadAll(q);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'IMEI error', 'error');
    }
  };

  const isCatalogTab = tab === 'phones' || tab === 'products';
  const filteredCatalog = products.filter((p) =>
    tab === 'phones' ? p.product_type === 'phone' : p.product_type === 'general'
  );
  const productCats = categories.filter((c) =>
    c.type === 'product' && (tab === 'phones' ? isPhoneCategoryName(c.name) : !isPhoneCategoryName(c.name))
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {tab === 'phones' ? (
            <Smartphone className={`w-5 h-5 ${SECTION_ACCENTS.phones.icon}`} />
          ) : tab === 'products' ? (
            <Package className={`w-5 h-5 ${SECTION_ACCENTS.products.icon}`} />
          ) : tab === 'spare_parts' ? (
            <Wrench className={`w-5 h-5 ${SECTION_ACCENTS.spare_parts.icon}`} />
          ) : tab === 'accessories' ? (
            <Headphones className={`w-5 h-5 ${SECTION_ACCENTS.accessories.icon}`} />
          ) : (
            <Package className={`w-5 h-5 ${SECTION_ACCENTS.phones.icon}`} />
          )}
          <h2 className="text-xl font-bold text-slate-900">{t('nav_inventory')}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCatalogTab && selectedIds.size > 0 && (
            <button
              onClick={() => {
                const chosen = filteredCatalog.filter((p) => selectedIds.has(p.id));
                openLabelPrint(
                  chosen.map((p) => ({
                    name: p.name,
                    barcode: p.barcode,
                    format: p.barcode_format || 'CODE128',
                    price: p.selling_price,
                    copies: 1,
                  }))
                );
              }}
              className="btn-secondary text-blue-700 border-blue-200 bg-blue-50"
            >
              <Printer className="w-4 h-4" />
              <span>
                {t('printSelected')} ({selectedIds.size})
              </span>
            </button>
          )}
          {can('inventory.manage') && isCatalogTab && (
            <>
              <button onClick={() => setOpeningOpen(true)} className="btn-secondary">
                <PackagePlus className="w-4 h-4" />
                <span>{t('openingStock')}</span>
              </button>
              <button
                onClick={openNewProduct}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addProduct')}</span>
              </button>
            </>
          )}
          {can('inventory.manage') && tab === 'devices' && (
            <button
              onClick={() => {
                const defaultProd = products.find((p) => p.product_type === 'phone') || products[0];
                setDForm({
                  product_id: defaultProd?.id || '',
                  imei: '',
                  imei2: '',
                  serial_number: '',
                  color: '',
                  storage: '',
                  ram: '',
                  purchase_price: defaultProd ? defaultProd.purchase_price : '',
                  selling_price: defaultProd ? defaultProd.selling_price : '',
                  supplier_id: defaultProd?.supplier_id || '',
                  warranty_months: defaultProd ? defaultProd.warranty_months : 12,
                });
                setShowImeiModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{t('registerImei')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-xs sm:text-sm">
          {([
            ['phones', t('groupPhones'), SECTION_ACCENTS.phones.tabActive, Smartphone, SECTION_ACCENTS.phones.icon],
            ['products', t('groupProducts'), SECTION_ACCENTS.products.tabActive, Package, SECTION_ACCENTS.products.icon],
            ['spare_parts', t('nav_spare_parts'), SECTION_ACCENTS.spare_parts.tabActive, Wrench, SECTION_ACCENTS.spare_parts.icon],
            ['accessories', t('nav_accessories'), SECTION_ACCENTS.accessories.tabActive, Headphones, SECTION_ACCENTS.accessories.icon],
            ['devices', t('phoneDevices'), 'bg-white text-slate-900 shadow-sm', null, ''],
            ['movements', t('stockMovements'), 'bg-white text-slate-900 shadow-sm', null, ''],
            ['meta', t('categoriesBrands'), 'bg-white text-slate-900 shadow-sm', null, ''],
          ] as const).map(([k, label, activeCls, Icon, iconCls]) => (
            <button
              key={k}
              onClick={() => {
                setTab(k);
                setCatFilter('');
                setBrandFilter('');
                setSelectedIds(new Set());
              }}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                tab === k ? activeCls : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {Icon && <Icon className={`w-3.5 h-3.5 ${tab === k ? iconCls : 'text-slate-400'}`} />}
              <span>{label}</span>
            </button>
          ))}
        </div>

        {(isCatalogTab || tab === 'devices') && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {isCatalogTab && (
              <>
                <select
                  aria-label={t('category')}
                  value={catFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCatFilter(val);
                    loadAll(q, val, brandFilter);
                  }}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                >
                  <option value="">{t('allCategories')}</option>
                  {productCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.item_count ?? 0})
                    </option>
                  ))}
                </select>
                {tab === 'phones' && (
                  <div className="w-44">
                    <BrandSelect
                      value={brandFilter}
                      onChange={(val) => {
                        setBrandFilter(val);
                        loadAll(q, catFilter, val);
                      }}
                      brands={brands}
                      allowEmpty
                      emptyLabel={t('allBrands')}
                    />
                  </div>
                )}
              </>
            )}
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  if (tab === 'devices') loadDevices(e.target.value);
                  else loadAll(e.target.value, catFilter, brandFilter);
                }}
                placeholder={t('searchPlaceholder')}
                className="w-full ps-9 pe-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
        )}
      </div>

      {/* Embedded Spare Parts & Accessories groups */}
      {tab === 'spare_parts' && <SparePartsPage />}
      {tab === 'accessories' && <AccessoriesPage />}

      {/* Phones / Products Table */}
      {isCatalogTab && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="w-9 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={filteredCatalog.length > 0 && selectedIds.size === filteredCatalog.length}
                      onChange={() =>
                        setSelectedIds(
                          selectedIds.size === filteredCatalog.length && filteredCatalog.length > 0
                            ? new Set()
                            : new Set(filteredCatalog.map((p) => p.id))
                        )
                      }
                    />
                  </th>
                  <th className="px-4 py-2.5 text-start">{t('name')}</th>
                  <th className="px-4 py-2.5 text-start">{t('barcode')}</th>
                  <th className="px-4 py-2.5 text-start">{t('category')}</th>
                  <th className="px-4 py-2.5 text-end">{t('purchasePrice')}</th>
                  <th className="px-4 py-2.5 text-end">{t('sellingPrice')}</th>
                  <th className="px-4 py-2.5 text-end">{t('qty')}</th>
                  <th className="px-4 py-2.5 text-end">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCatalog.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
                  </tr>
                ) : (
                  filteredCatalog.map((p) => {
                    const specs = formatPhoneSpecs(p);
                    const isAcc = p.product_type === 'accessory';
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(p.id)}
                            onChange={() =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(p.id)) next.delete(p.id);
                                else next.add(p.id);
                                return next;
                              })
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            {isAcc ? (
                              <CategoryIcon name={p.category_name} productType="accessory" className="w-4 h-4 shrink-0" />
                            ) : p.brand ? (
                              <BrandLogo brand={p.brand} size="md" />
                            ) : (
                              <CategoryIcon name={p.category_name} productType={p.product_type} className="w-4 h-4 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                              <div className="text-xs text-slate-500 truncate">
                                {[
                                  isAcc ? '' : p.brand,
                                  isAcc ? '' : p.model,
                                  specs,
                                  p.product_type === 'phone' && p.available_imeis > 0 ? `${p.available_imeis} IMEI` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-xs text-slate-600 whitespace-nowrap">{p.barcode}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <CategoryIcon name={p.category_name} productType={p.product_type} className="w-3.5 h-3.5 shrink-0" />
                            <span>{p.category_name || '-'}</span>
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono-num text-xs whitespace-nowrap">
                          <div>{formatMoney(p.purchase_price, settings.currency, lang)}</div>
                          {(p.batch_count || 0) > 1 && p.batch_min_cost !== p.batch_max_cost && (
                            <div className="text-[10px] text-blue-600" title={`${formatMoney(p.batch_min_cost || 0, settings.currency, lang)} - ${formatMoney(p.batch_max_cost || 0, settings.currency, lang)}`}>
                              {p.batch_count} {t('stockBatch')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono-num font-semibold whitespace-nowrap">
                          {formatMoney(p.selling_price, settings.currency, lang)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-end font-mono-num font-bold ${
                            p.quantity <= 0 ? 'text-red-700' : p.quantity <= p.min_stock ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {p.quantity}
                        </td>
                        <td className="px-4 py-2.5 text-end">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() =>
                                openLabelPrint([
                                  {
                                    name: p.name,
                                    barcode: p.barcode,
                                    format: p.barcode_format || 'CODE128',
                                    price: p.selling_price,
                                    copies: 1,
                                  },
                                ])
                              }
                              title={t('printLabels')}
                              className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                            >
                              <Barcode className="w-4 h-4" />
                            </button>
                            {(can('inventory.edit_cost') || can('inventory.manage')) && (
                              <button
                                onClick={() =>
                                  setPriceTarget({
                                    item_type: 'product',
                                    id: p.id,
                                    name: p.name,
                                    purchase_price: p.purchase_price,
                                    selling_price: p.selling_price,
                                    batch_count: p.batch_count,
                                    batch_min_cost: p.batch_min_cost,
                                    batch_max_cost: p.batch_max_cost,
                                    batch_avg_cost: p.batch_avg_cost,
                                  })
                                }
                                title={t('editPrices')}
                                className="p-1.5 rounded hover:bg-emerald-50 text-emerald-700"
                              >
                                <DollarSign className="w-4 h-4" />
                              </button>
                            )}
                            {can('inventory.adjust_stock') && (
                              <button
                                onClick={() => {
                                  setAdjProd(p);
                                  setAdjForm({ movement_type: 'adjustment_in', quantity: 1, new_quantity: p.quantity, reason: '' });
                                }}
                                title={t('adjustStock')}
                                className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                              >
                                <SlidersHorizontal className="w-4 h-4" />
                              </button>
                            )}
                            {can('inventory.manage') && (
                              <>
                              <button
                                onClick={() => openEditProduct(p)}
                                title={t('edit')}
                                aria-label={t('edit')}
                                className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              {confirmDelId === p.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={async () => {
                                      try {
                                        const res = await api(`/api/products/${p.id}`, { method: 'DELETE' });
                                        toast(res?.deactivated ? 'Product archived (used in sales).' : 'Product deleted.', 'success');
                                        setConfirmDelId(null);
                                        loadAll(q, catFilter);
                                      } catch (err) {
                                        toast(err instanceof Error ? err.message : 'Delete failed', 'error');
                                        setConfirmDelId(null);
                                      }
                                    }}
                                    className="px-2 py-1 text-xs font-medium bg-red-600 text-white rounded hover:bg-red-700"
                                  >
                                    {t('confirm')}
                                  </button>
                                  <button
                                    onClick={() => setConfirmDelId(null)}
                                    className="p-1 rounded hover:bg-slate-200 text-slate-600"
                                    aria-label={t('cancel')}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmDelId(p.id)}
                                  title={t('delete')}
                                  aria-label={t('delete')}
                                  className="p-1.5 rounded hover:bg-red-100 text-red-600"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Phone IMEI Devices */}
      {tab === 'devices' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-start">{t('imei')} / {t('imei2')}</th>
                  <th className="px-4 py-2.5 text-start">{t('name')}</th>
                  <th className="px-4 py-2.5 text-start">{t('color')} / {t('storage')}</th>
                  <th className="px-4 py-2.5 text-start">{t('status')}</th>
                  <th className="px-4 py-2.5 text-start">{t('customer')}</th>
                  <th className="px-4 py-2.5 text-end">{t('sellingPrice')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {devices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
                  </tr>
                ) : (
                  devices.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono-num">
                        <div className="font-semibold">{d.imei}</div>
                        {d.imei2 && <div className="text-xs text-slate-500">{d.imei2}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{d.product_name}</div>
                        {d.serial_number && <div className="text-xs text-slate-500 font-mono-num">SN: {d.serial_number}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {[d.color, d.storage, d.ram].filter(Boolean).join(' · ') || '-'}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">{d.status}</td>
                      <td className="px-4 py-2.5 text-xs">
                        {d.customer_name || '-'} {d.sale_invoice_no ? `(${d.sale_invoice_no})` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num font-semibold">
                        {formatMoney(d.selling_price, settings.currency, lang)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Movements History */}
      {tab === 'movements' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-start">{t('date')}</th>
                  <th className="px-4 py-2.5 text-start">{t('name')}</th>
                  <th className="px-4 py-2.5 text-start">{t('productType')}</th>
                  <th className="px-4 py-2.5 text-end">{t('qty')}</th>
                  <th className="px-4 py-2.5 text-start">{t('reason')}</th>
                  <th className="px-4 py-2.5 text-start">{t('responsible')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono-num text-slate-600">
                        {formatDateTime(m.created_at, lang).date} {formatDateTime(m.created_at, lang).time}
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">{m.item_name}</td>
                      <td className="px-4 py-2 font-mono-num">{m.movement_type}</td>
                      <td className={`px-4 py-2 text-end font-mono-num font-bold ${m.quantity_change > 0 ? 'text-emerald-700' : m.quantity_change < 0 ? 'text-red-700' : 'text-slate-500'}`}>
                        {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change} ({m.previous_qty}→{m.new_qty})
                      </td>
                      <td className="px-4 py-2 text-slate-600">{m.reason}</td>
                      <td className="px-4 py-2 text-slate-600">{m.user_name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories & Brands */}
      {tab === 'meta' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="font-semibold text-sm">{t('category')}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/api/categories', { method: 'POST', body: JSON.stringify(newCat) });
                  setNewCat({ ...newCat, name: '' });
                  toast(t('categoryAdded'), 'success');
                  loadAll(q, catFilter);
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Failed to add category', 'error');
                }
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                required
                value={newCat.name}
                onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                placeholder={t('name')}
                className="flex-1 min-w-[140px] px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
              <select
                value={newCat.type}
                onChange={(e) => setNewCat({ ...newCat, type: e.target.value })}
                className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="product">{t('cat_product')}</option>
                <option value="spare_part">{t('cat_spare_part')}</option>
                <option value="expense">{t('cat_expense')}</option>
              </select>
              <button className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-medium">{t('add')}</button>
            </form>

            {(['product', 'spare_part', 'expense'] as const).map((catType) => {
              const group = categories.filter((c) => c.type === catType);
              return (
                <div key={catType} className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 pb-1">
                    {t(`cat_${catType}`)} ({group.length})
                  </div>
                  {group.length === 0 ? (
                    <div className="py-2 text-xs text-slate-400">{t('noCategories')}</div>
                  ) : (
                    <div className="divide-y divide-slate-100 text-sm">
                      {group.map((c) => (
                        <div key={c.id} className="py-1.5 flex items-center justify-between gap-2">
                          {editingCatId === c.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                try {
                                  await api(`/api/categories/${c.id}`, {
                                    method: 'PUT',
                                    body: JSON.stringify({ name: editingCatName }),
                                  });
                                  setEditingCatId(null);
                                  setEditingCatName('');
                                  toast(t('categoryUpdated'), 'success');
                                  loadAll(q, catFilter);
                                } catch (err) {
                                  toast(err instanceof Error ? err.message : 'Update failed', 'error');
                                }
                              }}
                              className="flex-1 flex items-center gap-1.5"
                            >
                              <input
                                required
                                autoFocus
                                value={editingCatName}
                                onChange={(e) => setEditingCatName(e.target.value)}
                                className="flex-1 px-2 py-1 border border-blue-400 rounded text-sm"
                              />
                              <button
                                type="submit"
                                aria-label={t('save')}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCatId(null)}
                                aria-label={t('cancel')}
                                className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <span className="min-w-0 truncate">
                                <span className="text-slate-900">{c.name}</span>{' '}
                                <span className="text-xs text-slate-400 font-mono-num">({c.item_count ?? 0})</span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={t('edit')}
                                  onClick={() => {
                                    setEditingCatId(c.id);
                                    setEditingCatName(c.name);
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-700 rounded"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={t('delete')}
                                  onClick={async () => {
                                    try {
                                      await api(`/api/categories/${c.id}`, { method: 'DELETE' });
                                      toast(t('categoryDeleted'), 'success');
                                      loadAll(q, catFilter);
                                    } catch (err) {
                                      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
                                    }
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-sm">{t('brand')}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/api/brands', { method: 'POST', body: JSON.stringify({ name: newBrand }) });
                  setNewBrand('');
                  toast(t('brandAdded'), 'success');
                  loadAll(q, catFilter);
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Failed to add brand', 'error');
                }
              }}
              className="flex gap-2"
            >
              <input
                required
                value={newBrand}
                onChange={(e) => setNewBrand(e.target.value)}
                placeholder={t('brand')}
                className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
              <button className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-medium">{t('add')}</button>
            </form>
            {brands.length === 0 ? (
              <div className="py-2 text-xs text-slate-400">{t('noData')}</div>
            ) : (
              <div className="flex flex-wrap gap-2 text-xs text-slate-700">
                {brands.map((b) => (
                  <span key={b.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded">
                    <BrandLogo brand={b.name} size="xs" />
                    <span>{b.name}</span>
                    {can('inventory.manage') && (
                      <button
                        type="button"
                        aria-label={t('delete')}
                        onClick={async () => {
                          try {
                            await api(`/api/brands/${b.id}`, { method: 'DELETE' });
                            loadAll(q, catFilter);
                          } catch (err) {
                            toast(err instanceof Error ? err.message : 'Delete failed', 'error');
                          }
                        }}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      <Modal
        open={showProdModal}
        onClose={() => setShowProdModal(false)}
        title={editingProd ? t('editProduct') : t('addProduct')}
        size="lg"
      >
        <form onSubmit={saveProduct} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('name')} *</label>
              <input required value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center justify-between gap-2">
                <span>{t('category')} *</span>
                {selectedProdCat && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                    <CategoryIcon
                      name={selectedProdCat.name}
                      productType={prodClass.productType}
                      className="w-3 h-3"
                    />
                    <span>
                      {prodClass.isPhone
                        ? t('typePhone')
                        : prodClass.isAccessory
                          ? t('cat_accessory')
                          : prodClass.isSparePart
                            ? t('cat_spare_part')
                            : t('typeGeneral')}
                    </span>
                  </span>
                )}
              </label>
              <select
                required={!editingProd}
                value={pForm.category_id}
                onChange={(e) => {
                  const cid = e.target.value;
                  const cat = categories.find((c) => String(c.id) === String(cid));
                  const cls = classifyCategory(cat);
                  setPForm((f: any) => ({
                    ...f,
                    category_id: cid,
                    product_type: cls.isSparePart ? 'general' : cls.productType,
                  }));
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">{t('selectCategoryFirst')}</option>
                {groupedCats.products.length > 0 && (
                  <optgroup label={t('groupPhonesProducts')}>
                    {groupedCats.products.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </optgroup>
                )}
                {!editingProd && groupedCats.spareParts.length > 0 && (
                  <optgroup label={t('groupSpareParts')}>
                    {groupedCats.spareParts.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </optgroup>
                )}
                {groupedCats.accessories.length > 0 && (
                  <optgroup label={t('groupAccessories')}>
                    {groupedCats.accessories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {prodClass.isAccessory ? t('uniqueBarcode') : t('barcode')}
              </label>
              <div className="flex gap-1.5 min-w-0">
                <input value={pForm.barcode} onChange={(e) => setPForm({ ...pForm, barcode: e.target.value })} className="flex-1 min-w-0 w-0 px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <select value={pForm.barcode_format} onChange={(e) => setPForm({ ...pForm, barcode_format: e.target.value })} className="shrink-0 px-2 py-2 border border-slate-300 rounded-lg bg-white text-xs">
                  <option value="CODE128">128</option>
                  <option value="EAN13">EAN-13</option>
                  <option value="EAN8">EAN-8</option>
                </select>
                {!editingProd && (
                  <button type="button" onClick={handleGenBarcode} className="shrink-0 px-2.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-medium whitespace-nowrap">
                    {t('generateBarcode')}
                  </button>
                )}
              </div>
            </div>
            {pForm.barcode && (
              <div className="sm:col-span-2 flex justify-center py-2 bg-slate-50 border border-slate-200 rounded-lg">
                <BarcodeSvg value={pForm.barcode} format={pForm.barcode_format} height={36} />
              </div>
            )}

            {/* Brand rules: Phones = Brand required + Model; Spare Parts = Manufacturer Brand only; Products & Accessories = NO brand field */}
            {prodClass.isPhone && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('brand')} *</label>
                  <BrandSelect
                    value={pForm.brand || ''}
                    onChange={(val) => setPForm({ ...pForm, brand: val })}
                    brands={brands}
                    allowEmpty
                    emptyLabel="—"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('model')}</label>
                  <input value={pForm.model} onChange={(e) => setPForm({ ...pForm, model: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </>
            )}
            {prodClass.isSparePart && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('manufacturerBrand')}</label>
                <BrandSelect
                  value={pForm.brand || ''}
                  onChange={(val) => setPForm({ ...pForm, brand: val })}
                  brands={brands}
                  allowEmpty
                  emptyLabel="—"
                />
              </div>
            )}

            {/* CONTEXT-AWARE PHONE SPECS: ONLY shown when selected category is a phone category */}
            {prodClass.isPhone && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('ram')}</label>
                  <div className="flex gap-1.5">
                    <select value={pForm.ram || ''} onChange={(e) => setPForm({ ...pForm, ram: e.target.value })} className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">—</option>
                      {PHONE_RAM_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                    {pForm.ram === 'Other' && (
                      <input value={ramCustom} onChange={(e) => setRamCustom(e.target.value)} placeholder={t('customValue')} className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('storage')}</label>
                  <div className="flex gap-1.5">
                    <select value={pForm.storage || ''} onChange={(e) => setPForm({ ...pForm, storage: e.target.value })} className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">—</option>
                      {PHONE_STORAGE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                    {pForm.storage === 'Other' && (
                      <input value={storageCustom} onChange={(e) => setStorageCustom(e.target.value)} placeholder={t('customValue')} className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('color')}</label>
                  <div className="flex gap-1.5">
                    <select value={pForm.color || ''} onChange={(e) => setPForm({ ...pForm, color: e.target.value })} className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">—</option>
                      {PHONE_COLOR_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                    {pForm.color === 'Other' && (
                      <input value={colorCustom} onChange={(e) => setColorCustom(e.target.value)} placeholder={t('customValue')} className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg" />
                    )}
                  </div>
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('purchasePrice')}</label>
              <input type="number" step="0.01" min={0} value={pForm.purchase_price} onChange={(e) => setPForm({ ...pForm, purchase_price: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('sellingPrice')}</label>
              <input type="number" step="0.01" min={0} value={pForm.selling_price} onChange={(e) => setPForm({ ...pForm, selling_price: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
            {!editingProd && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('quantity')}</label>
                <input type="number" min={0} value={pForm.quantity} onChange={(e) => setPForm({ ...pForm, quantity: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
            )}
            {!prodClass.isAccessory && !prodClass.isSparePart && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('minStock')}</label>
                  <input type="number" min={0} value={pForm.min_stock} onChange={(e) => setPForm({ ...pForm, min_stock: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('shelfLocation')}</label>
                  <input value={pForm.shelf_location} onChange={(e) => setPForm({ ...pForm, shelf_location: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('warrantyMonths')}</label>
                  <input type="number" min={0} value={pForm.warranty_months} onChange={(e) => setPForm({ ...pForm, warranty_months: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('supplier')}</label>
                  <select value={pForm.supplier_id} onChange={(e) => setPForm({ ...pForm, supplier_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="">—</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setShowProdModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg font-medium">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal open={Boolean(adjProd)} onClose={() => setAdjProd(null)} title={`${t('adjustStock')} — ${adjProd?.name || ''}`}>
        <form onSubmit={submitAdjust} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('productType')}</label>
            <select value={adjForm.movement_type} onChange={(e) => setAdjForm({ ...adjForm, movement_type: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="adjustment_in">{t('stockIn')}</option>
              <option value="adjustment_out">{t('stockOut')}</option>
              <option value="damaged">{t('damaged')}</option>
              <option value="lost">{t('lost')}</option>
              <option value="stocktake">{t('stocktake')}</option>
            </select>
          </div>
          {adjForm.movement_type === 'stocktake' ? (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('qty')}</label>
              <input type="number" min={0} required value={adjForm.new_quantity} onChange={(e) => setAdjForm({ ...adjForm, new_quantity: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('qty')}</label>
              <input type="number" min={1} required value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('reason')} *</label>
            <input required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjProd(null)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('confirm')}</button>
          </div>
        </form>
      </Modal>

      {/* Register Phone IMEI Modal */}
      <Modal open={showImeiModal} onClose={() => setShowImeiModal(false)} title={t('registerImei')}>
        <form onSubmit={saveDevice} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('products')} *</label>
            <select
              required
              value={dForm.product_id}
              onChange={(e) => {
                const pid = e.target.value;
                const prod = products.find((p) => String(p.id) === String(pid));
                setDForm({
                  ...dForm,
                  product_id: pid,
                  purchase_price: prod ? prod.purchase_price : dForm.purchase_price,
                  selling_price: prod ? prod.selling_price : dForm.selling_price,
                  warranty_months: prod ? prod.warranty_months : dForm.warranty_months,
                });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">—</option>
              {products.filter((p) => p.product_type === 'phone').map((p) => (
                <option key={p.id} value={p.id}>{p.name} {formatPhoneSpecs(p) ? `(${formatPhoneSpecs(p)})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('imei')} *</label>
              <input required value={dForm.imei} onChange={(e) => setDForm({ ...dForm, imei: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('imei2')} ({t('optional')})</label>
              <input value={dForm.imei2 || ''} onChange={(e) => setDForm({ ...dForm, imei2: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('serialNumber')}</label>
              <input value={dForm.serial_number} onChange={(e) => setDForm({ ...dForm, serial_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('color')}</label>
              <input value={dForm.color} onChange={(e) => setDForm({ ...dForm, color: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('storage')}</label>
              <input value={dForm.storage} onChange={(e) => setDForm({ ...dForm, storage: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="128GB" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('ram')}</label>
              <input value={dForm.ram} onChange={(e) => setDForm({ ...dForm, ram: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="8GB" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('warrantyMonths')}</label>
              <input type="number" min={0} value={dForm.warranty_months} onChange={(e) => setDForm({ ...dForm, warranty_months: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowImeiModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>

      <PriceEditModal
        target={priceTarget}
        onClose={() => setPriceTarget(null)}
        onSaved={() => loadAll(q, catFilter, brandFilter)}
      />
      <OpeningStockModal
        open={openingOpen}
        onClose={() => setOpeningOpen(false)}
        onSaved={() => {
          loadAll(q, catFilter, brandFilter);
          loadDevices(q);
          loadMovements();
        }}
        defaultItemType={tab === 'phones' ? 'phone' : 'product'}
      />
    </div>
  );
};
