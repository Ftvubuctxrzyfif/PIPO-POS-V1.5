import React, { useEffect, useMemo, useState } from 'react';
import { PackagePlus, RefreshCw, Info } from 'lucide-react';
import { Modal } from './Modal';
import { BrandLogo, BrandSelect } from './BrandBadge';
import { CategoryIcon } from './CategoryIcon';
import { useApp } from '../context/AppContext';
import {
  PHONE_COLOR_OPTIONS,
  PHONE_RAM_OPTIONS,
  PHONE_STORAGE_OPTIONS,
  classifyCategory,
  formatPhoneSpecs,
  groupCatalogCategories,
} from '../lib/specs';

interface OpeningStockModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultItemType?: 'phone' | 'product' | 'accessory' | 'spare_part';
  presetExisting?: { item_type: 'product' | 'spare_part'; id: number; name: string; product_type?: string } | null;
}

type CategoryRow = { id: number; name: string; type: string };
type BrandRow = { id: number; name: string };
type ExistingItem = {
  id: number;
  name: string;
  brand?: string;
  compatible_brand?: string;
  ram?: string;
  storage?: string;
  color?: string;
  barcode?: string;
  product_type?: string;
  category_name?: string;
  purchase_price: number;
  selling_price: number;
  quantity?: number;
  available_qty?: number;
};

export const OpeningStockModal: React.FC<OpeningStockModalProps> = ({
  open,
  onClose,
  onSaved,
  defaultItemType = 'product',
  presetExisting = null,
}) => {
  const { api, t, toast } = useApp();
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [section, setSection] = useState<'phone' | 'product' | 'accessory' | 'spare_part'>(defaultItemType);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [existingItems, setExistingItems] = useState<ExistingItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | ''>('');

  // New item fields
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productType, setProductType] = useState('phone');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [ram, setRam] = useState('');
  const [ramCustom, setRamCustom] = useState('');
  const [storage, setStorage] = useState('');
  const [storageCustom, setStorageCustom] = useState('');
  const [color, setColor] = useState('');
  const [colorCustom, setColorCustom] = useState('');
  const [barcode, setBarcode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [imeiText, setImeiText] = useState('');
  const [notes, setNotes] = useState('Opening stock');
  const [saving, setSaving] = useState(false);

  const idempotencyKey = useMemo(
    () => (open ? `os-${Date.now()}-${Math.random().toString(36).slice(2, 9)}` : ''),
    [open]
  );

  useEffect(() => {
    if (!open) return;
    setSaving(false);
    setNotes('Opening stock');
    setImeiText('');
    setSearch('');
    setBarcode('');
    setQuantity('1');
    setPurchasePrice('');
    setSellingPrice('');
    setName('');
    setCategoryId('');
    setBrand('');
    setModel('');
    setRam('');
    setRamCustom('');
    setStorage('');
    setStorageCustom('');
    setColor('');
    setColorCustom('');

    if (presetExisting) {
      setMode('existing');
      if (presetExisting.item_type === 'spare_part') setSection('spare_part');
      else if (presetExisting.product_type === 'accessory') setSection('accessory');
      else if (presetExisting.product_type === 'phone') setSection('phone');
      else setSection('product');
      setSelectedId(presetExisting.id);
    } else {
      setMode('existing');
      setSection(defaultItemType);
      setSelectedId('');
    }
    setProductType(defaultItemType === 'accessory' ? 'accessory' : defaultItemType === 'phone' ? 'phone' : 'general');

    Promise.all([api<CategoryRow[]>('/api/categories'), api<BrandRow[]>('/api/brands')])
      .then(([cats, brs]) => {
        setCategories(cats);
        setBrands(brs);
      })
      .catch(() => {});
  }, [open, defaultItemType, presetExisting, api]);

  useEffect(() => {
    if (!open) return;
    const url =
      section === 'spare_part'
        ? '/api/spare-parts'
        : section === 'accessory'
          ? '/api/products?product_type=accessory'
          : section === 'phone'
            ? '/api/products?product_type=phone'
            : '/api/products?product_type=general';
    api<ExistingItem[]>(url)
      .then((rows) => {
        setExistingItems(rows);
        if (presetExisting && selectedId === presetExisting.id) {
          const hit = rows.find((r) => r.id === presetExisting.id);
          if (hit) {
            setPurchasePrice(String(hit.purchase_price ?? ''));
            setSellingPrice(String(hit.selling_price ?? ''));
          }
        }
      })
      .catch(() => setExistingItems([]));
  }, [open, section, presetExisting, selectedId, api]);

  const groupedCats = useMemo(() => groupCatalogCategories(categories), [categories]);
  const selectedNewCat = categories.find((c) => String(c.id) === String(categoryId));
  const newCatClass = useMemo(() => classifyCategory(selectedNewCat), [selectedNewCat]);

  const filteredExisting = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return existingItems.slice(0, 60);
    return existingItems
      .filter((it) =>
        [it.name, it.brand, it.compatible_brand, it.barcode, it.category_name, it.ram, it.storage, it.color]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [existingItems, search]);

  const selectedExisting = existingItems.find((it) => it.id === Number(selectedId));
  const isPhoneNew = mode === 'new' && (selectedNewCat ? newCatClass.isPhone : section === 'phone');
  const isPhoneExisting = (section === 'phone' || section === 'product') && selectedExisting?.product_type === 'phone';
  const showImei = isPhoneNew || (mode === 'existing' && isPhoneExisting);

  const handleGenerateBarcode = async () => {
    try {
      const r = await api<{ barcode: string }>('/api/barcode/generate', {
        method: 'POST',
        body: JSON.stringify({ format: 'CODE128' }),
      });
      setBarcode(r.barcode);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to generate barcode', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(quantity) || 0;
    if (qtyNum <= 0 && mode === 'existing') {
      toast('Enter a quantity greater than 0.', 'error');
      return;
    }
    const imeis = imeiText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (imeis.length > 0 && imeis.length !== qtyNum) {
      toast(`IMEI count (${imeis.length}) must match quantity (${qtyNum}).`, 'error');
      return;
    }

    setSaving(true);
    try {
      const finalRam = ram === 'Other' ? ramCustom.trim() : ram;
      const finalStorage = storage === 'Other' ? storageCustom.trim() : storage;
      const finalColor = color === 'Other' ? colorCustom.trim() : color;

      const derivedSection = mode === 'new' && selectedNewCat ? newCatClass.group : section;
      const derivedItemType = derivedSection === 'spare_part' ? 'spare_part' : 'product';

      const payload: Record<string, unknown> = {
        mode,
        item_type: derivedItemType,
        quantity: qtyNum,
        purchase_price: purchasePrice === '' ? undefined : Math.max(0, Number(purchasePrice) || 0),
        selling_price: sellingPrice === '' ? undefined : Math.max(0, Number(sellingPrice) || 0),
        notes: notes.trim() || 'Opening stock',
        imei_list: showImei ? imeis : [],
        idempotency_key: idempotencyKey,
      };

      if (mode === 'existing') {
        if (!selectedId) {
          toast('Select an item first.', 'error');
          setSaving(false);
          return;
        }
        payload.item_id = Number(selectedId);
      } else {
        if (!name.trim()) {
          toast('Item name is required.', 'error');
          setSaving(false);
          return;
        }
        if (newCatClass.isPhone && !brand.trim()) {
          toast(t('phoneBrandRequired'), 'error');
          setSaving(false);
          return;
        }
        payload.name = name.trim();
        payload.category_id = categoryId ? Number(categoryId) : null;
        payload.barcode = barcode.trim();
        payload.product_type =
          derivedSection === 'accessory'
            ? 'accessory'
            : derivedSection === 'spare_part'
              ? undefined
              : newCatClass.isPhone
                ? 'phone'
                : 'general';
        if (newCatClass.isPhone) {
          payload.brand = brand;
          payload.model = model.trim();
          payload.ram = finalRam;
          payload.storage = finalStorage;
          payload.color = finalColor;
        } else if (derivedSection === 'spare_part') {
          payload.brand = brand;
        }
      }

      await api('/api/opening-stock', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast(t('openingStockSaved'), 'success');
      onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save opening stock', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('openingStock')} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t('openingStockNotice')}</span>
        </div>

        {/* Mode & Item Type */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${mode === 'existing' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
            >
              {t('addToExistingItem')}
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${mode === 'new' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
            >
              {t('createNewItem')}
            </button>
          </div>

          {mode === 'existing' && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              {(['phone', 'product', 'spare_part', 'accessory'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSection(s);
                    setSelectedId('');
                    setCategoryId('');
                    setProductType(s === 'spare_part' ? 'general' : s);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md ${section === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  {s === 'phone'
                    ? t('groupPhones')
                    : s === 'product'
                      ? t('groupProducts')
                      : s === 'spare_part'
                        ? t('nav_spareParts')
                        : t('nav_accessories')}
                </button>
              ))}
            </div>
          )}
        </div>

        {mode === 'existing' ? (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('selectItem')}</label>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="input mb-2"
              />
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {filteredExisting.map((it) => {
                  const active = Number(selectedId) === it.id;
                  const bName = it.brand || it.compatible_brand || '';
                  const specs = formatPhoneSpecs(it);
                  const qtyStock = it.quantity ?? it.available_qty ?? 0;
                  return (
                    <button
                      type="button"
                      key={it.id}
                      onClick={() => {
                        setSelectedId(it.id);
                        setPurchasePrice(String(it.purchase_price ?? ''));
                        setSellingPrice(String(it.selling_price ?? ''));
                      }}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-start text-xs hover:bg-blue-50 ${
                        active ? 'bg-blue-50 ring-1 ring-inset ring-blue-300' : 'bg-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {section === 'accessory' || section === 'spare_part' ? (
                          <CategoryIcon name={it.category_name} productType={it.product_type} className="w-4 h-4 shrink-0" />
                        ) : bName ? (
                          <BrandLogo brand={bName} size="sm" />
                        ) : (
                          <CategoryIcon name={it.category_name} productType={it.product_type} className="w-4 h-4 shrink-0" />
                        )}
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 truncate">{it.name}</span>
                          <span className="block text-[11px] text-slate-500 truncate">
                            {[it.category_name, specs, it.barcode].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 font-mono-num text-slate-600">
                        {t('stock')}: <strong>{qtyStock}</strong>
                      </span>
                    </button>
                  );
                })}
                {filteredExisting.length === 0 && (
                  <div className="p-4 text-xs text-slate-400 text-center">{t('noRecords')}</div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('name')} *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="input" required />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('category')} *</label>
              <select
                required
                value={categoryId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setCategoryId(cid);
                  const cat = categories.find((c) => String(c.id) === String(cid));
                  if (cat) {
                    const cls = classifyCategory(cat);
                    setSection(cls.group);
                    setProductType(cls.isSparePart ? 'general' : cls.productType);
                  }
                }}
                className="input"
              >
                <option value="">{t('selectCategoryFirst')}</option>
                {groupedCats.products.length > 0 && (
                  <optgroup label={t('groupPhonesProducts')}>
                    {groupedCats.products.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </optgroup>
                )}
                {groupedCats.spareParts.length > 0 && (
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

            {selectedNewCat && newCatClass.isPhone && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('brand')} *</label>
                  <BrandSelect value={brand} onChange={setBrand} brands={brands} allowEmpty emptyLabel="—" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('model')}</label>
                  <input value={model} onChange={(e) => setModel(e.target.value)} className="input" />
                </div>
              </>
            )}
            {selectedNewCat && newCatClass.isSparePart && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('manufacturerBrand')}</label>
                <BrandSelect value={brand} onChange={setBrand} brands={brands} allowEmpty emptyLabel="—" />
              </div>
            )}

            {/* Context-aware phone specs: ONLY for phones! */}
            {isPhoneNew && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">RAM</label>
                  <div className="flex gap-1.5">
                    <select value={ram} onChange={(e) => setRam(e.target.value)} className="input">
                      <option value="">—</option>
                      {PHONE_RAM_OPTIONS.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                    {ram === 'Other' && (
                      <input value={ramCustom} onChange={(e) => setRamCustom(e.target.value)} placeholder={t('customValue')} className="input" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Storage</label>
                  <div className="flex gap-1.5">
                    <select value={storage} onChange={(e) => setStorage(e.target.value)} className="input">
                      <option value="">—</option>
                      {PHONE_STORAGE_OPTIONS.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                    {storage === 'Other' && (
                      <input value={storageCustom} onChange={(e) => setStorageCustom(e.target.value)} placeholder={t('customValue')} className="input" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('color')}</label>
                  <div className="flex gap-1.5">
                    <select value={color} onChange={(e) => setColor(e.target.value)} className="input">
                      <option value="">—</option>
                      {PHONE_COLOR_OPTIONS.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                    {color === 'Other' && (
                      <input value={colorCustom} onChange={(e) => setColorCustom(e.target.value)} placeholder={t('customValue')} className="input" />
                    )}
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('barcode')}</label>
              <div className="flex gap-1.5">
                <input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Auto-generate if blank"
                  className="input font-mono-num"
                />
                <button type="button" onClick={handleGenerateBarcode} className="btn-secondary shrink-0" title="Generate">
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quantity, optional purchase cost, selling price */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('quantity')} *</label>
            <input
              type="number"
              min="0"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="input tabular-nums font-semibold"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {t('purchasePrice')} ({t('optional')})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="input tabular-nums"
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('sellingPrice')}</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="input tabular-nums"
              placeholder="0"
            />
          </div>
        </div>

        {showImei && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              IMEI ({t('optional')} — {t('imeiDualHint')})
            </label>
            <textarea
              rows={2}
              value={imeiText}
              onChange={(e) => setImeiText(e.target.value)}
              className="input font-mono-num text-xs"
              placeholder="351234567890123 | 351234567890124"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('notes')}</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="input" />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('cancel')}
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            <PackagePlus className="w-4 h-4" />
            <span>{t('saveOpeningStock')}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
