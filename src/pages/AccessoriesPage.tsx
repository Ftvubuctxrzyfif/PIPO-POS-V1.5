import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DollarSign,
  Edit2,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatMoney } from '../i18n/index.ts';
import { ACCESSORY_CATEGORIES } from '../lib/specs.ts';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import { Modal } from '../components/Modal.tsx';
import { PriceEditModal, type PriceEditTarget } from '../components/PriceEditModal.tsx';
import { OpeningStockModal } from '../components/OpeningStockModal.tsx';

interface AccessoryRow {
  id: number;
  name: string;
  category_id: number | null;
  category_name: string;
  barcode: string;
  barcode_format: 'EAN13' | 'EAN8' | 'CODE128';
  purchase_price: number;
  selling_price: number;
  quantity: number;
  batch_count?: number;
  batch_min_cost?: number | null;
  batch_max_cost?: number | null;
  batch_avg_cost?: number | null;
}

interface CategoryRow {
  id: number;
  name: string;
  type: string;
}

/**
 * STRICT Accessories section:
 * - ONLY the exact 12 accessory categories.
 * - ONLY the exact 6 fields: Name, Category, Purchase Price, Selling Price, Quantity, Unique Barcode.
 */
export const AccessoriesPage: React.FC = () => {
  const { api, settings, lang, t, can, toast, openLabelPrint } = useApp();
  const [rows, setRows] = useState<AccessoryRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Add/Edit modal (ONLY 6 fields!)
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccessoryRow | null>(null);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [barcode, setBarcode] = useState('');
  const [saving, setSaving] = useState(false);

  const [priceTarget, setPriceTarget] = useState<PriceEditTarget | null>(null);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const allowedNames = useMemo(
    () => new Set(ACCESSORY_CATEGORIES.map((c) => c.toLowerCase())),
    []
  );

  const accessoryCategories = useMemo(
    () => categories.filter((c) => c.type === 'accessory' && allowedNames.has(c.name.toLowerCase())),
    [categories, allowedNames]
  );

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ product_type: 'accessory' });
      if (search.trim()) qs.set('q', search.trim());
      if (catFilter) qs.set('category_id', catFilter);
      const [items, cats] = await Promise.all([
        api<AccessoryRow[]>(`/api/products?${qs.toString()}`),
        api<CategoryRow[]>('/api/categories?type=accessory'),
      ]);
      setRows(items);
      setCategories(cats);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load accessories', 'error');
    }
  }, [api, search, catFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryId(accessoryCategories[0] ? String(accessoryCategories[0].id) : '');
    setPurchasePrice('');
    setSellingPrice('');
    setQuantity('0');
    setBarcode('');
    setModalOpen(true);
  };

  const openEdit = (row: AccessoryRow) => {
    setEditing(row);
    setName(row.name);
    setCategoryId(row.category_id ? String(row.category_id) : '');
    setPurchasePrice(String(row.purchase_price ?? 0));
    setSellingPrice(String(row.selling_price ?? 0));
    setQuantity(String(row.quantity ?? 0));
    setBarcode(row.barcode || '');
    setModalOpen(true);
  };

  const generateUniqueBarcode = async () => {
    try {
      const res = await api<{ barcode: string }>('/api/barcode/generate', {
        method: 'POST',
        body: JSON.stringify({ format: 'CODE128', prefix: 'ACC' }),
      });
      setBarcode(res.barcode);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Barcode generation failed', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast('Name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category_id: categoryId ? Number(categoryId) : null,
        product_type: 'accessory',
        purchase_price: Math.max(0, Number(purchasePrice) || 0),
        selling_price: Math.max(0, Number(sellingPrice) || 0),
        quantity: editing ? undefined : Math.max(0, Number(quantity) || 0),
        barcode: barcode.trim(),
      };
      if (editing) {
        await api(`/api/products/${editing.id}`, {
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
      setModalOpen(false);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save accessory', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api(`/api/products/${id}`, { method: 'DELETE' });
      toast(t('savedSuccessfully'), 'success');
      setConfirmDeleteId(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === rows.length && rows.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.id)));
    }
  };

  const handlePrintSelected = () => {
    const chosen = rows.filter((r) => selectedIds.has(r.id));
    if (chosen.length === 0) return;
    openLabelPrint(
      chosen.map((r) => ({
        name: r.name,
        barcode: r.barcode,
        format: r.barcode_format || 'CODE128',
        price: r.selling_price,
        copies: 1,
      }))
    );
  };

  const canManage = can('inventory.manage');
  const canEditCost = can('inventory.edit_cost') || canManage;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="input ps-9"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="input w-auto min-w-[170px]"
          >
            <option value="">{t('allCategories')}</option>
            {accessoryCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.size > 0 && (
            <button onClick={handlePrintSelected} className="btn-secondary text-blue-700 border-blue-200 bg-blue-50">
              <Printer className="w-4 h-4" />
              <span>
                {t('printSelected')} ({selectedIds.size})
              </span>
            </button>
          )}
          {canManage && (
            <>
              <button onClick={() => setOpeningOpen(true)} className="btn-secondary">
                <PackagePlus className="w-4 h-4" />
                <span>{t('openingStock')}</span>
              </button>
              <button onClick={openCreate} className="btn-primary">
                <Plus className="w-4 h-4" />
                <span>{t('addAccessory')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category Quick Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => setCatFilter('')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            !catFilter
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {t('all')} ({rows.length})
        </button>
        {accessoryCategories.map((c) => {
          const active = catFilter === String(c.id);
          return (
            <button
              key={c.id}
              onClick={() => setCatFilter(active ? '' : String(c.id))}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700 border-blue-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <CategoryIcon name={c.name} productType="accessory" className="w-3.5 h-3.5" />
              <span>{c.name}</span>
            </button>
          );
        })}
      </div>

      {/* Accessories Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && selectedIds.size === rows.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-4 py-3 text-start">{t('name')}</th>
                <th className="px-4 py-3 text-start">{t('category')}</th>
                <th className="px-4 py-3 text-start">{t('uniqueBarcode')}</th>
                {canEditCost && <th className="px-4 py-3 text-end">{t('purchasePrice')}</th>}
                <th className="px-4 py-3 text-end">{t('sellingPrice')}</th>
                <th className="px-4 py-3 text-center">{t('quantity')}</th>
                <th className="px-4 py-3 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleSelect(r.id)}
                    />
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{r.name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-100 px-2 py-1 rounded-md">
                      <CategoryIcon name={r.category_name} productType="accessory" className="w-3.5 h-3.5" />
                      <span>{r.category_name || '—'}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs text-slate-600">{r.barcode}</td>
                  {canEditCost && (
                    <td className="px-4 py-3 text-end font-mono-num text-xs text-slate-600">
                      <div>{formatMoney(r.purchase_price, settings.currency, lang)}</div>
                      {(r.batch_count || 0) > 1 && r.batch_min_cost !== r.batch_max_cost && (
                        <div className="text-[10px] text-blue-600">
                          {r.batch_count} {t('stockBatch')}
                        </div>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 text-end font-mono-num font-semibold text-slate-900">
                    {formatMoney(r.selling_price, settings.currency, lang)}
                  </td>
                  <td className="px-4 py-3 text-center font-mono-num">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                        r.quantity <= 0
                          ? 'bg-red-50 text-red-700'
                          : r.quantity <= 3
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {r.quantity}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        title={t('printLabels')}
                        onClick={() =>
                          openLabelPrint([
                            {
                              name: r.name,
                              barcode: r.barcode,
                              format: r.barcode_format || 'CODE128',
                              price: r.selling_price,
                              copies: 1,
                            },
                          ])
                        }
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {canManage && (
                        <>
                          <button
                            title={t('editPrices')}
                            onClick={() =>
                              setPriceTarget({
                                item_type: 'product',
                                id: r.id,
                                name: r.name,
                                purchase_price: r.purchase_price,
                                selling_price: r.selling_price,
                                batch_count: r.batch_count,
                                batch_min_cost: r.batch_min_cost,
                                batch_max_cost: r.batch_max_cost,
                                batch_avg_cost: r.batch_avg_cost,
                              })
                            }
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                          </button>
                          <button
                            title={t('edit')}
                            onClick={() => openEdit(r)}
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === r.id ? (
                            <button
                              onClick={() => handleDelete(r.id)}
                              className="px-2 py-1 text-[11px] bg-red-600 text-white rounded font-medium"
                            >
                              {t('confirm')}
                            </button>
                          ) : (
                            <button
                              title={t('delete')}
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={canEditCost ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                    {t('noData')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Accessory Modal — STRICTLY ONLY 6 FIELDS */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('editAccessory') : t('addAccessory')}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">1. {t('name')} *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input"
              required
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">2. {t('category')} *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="input"
              required
            >
              <option value="">—</option>
              {accessoryCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">3. {t('purchasePrice')}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="input tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">4. {t('sellingPrice')}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="input tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">5. {t('quantity')}</label>
            <input
              type="number"
              min="0"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="input tabular-nums"
              disabled={Boolean(editing)}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">6. {t('uniqueBarcode')}</label>
            <div className="flex gap-2">
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="input font-mono-num"
                placeholder={editing ? '' : 'Auto-generate if empty'}
              />
              {!editing && (
                <button
                  type="button"
                  onClick={generateUniqueBarcode}
                  className="btn-secondary shrink-0"
                  title={t('generateBarcode')}
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              {t('cancel')}
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {t('save')}
            </button>
          </div>
        </form>
      </Modal>

      <PriceEditModal target={priceTarget} onClose={() => setPriceTarget(null)} onSaved={load} />
      <OpeningStockModal
        open={openingOpen}
        onClose={() => setOpeningOpen(false)}
        onSaved={load}
        defaultItemType="accessory"
      />
    </div>
  );
};
