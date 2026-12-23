import React, { useEffect, useState } from 'react';
import { Layers, Save } from 'lucide-react';
import { Modal } from './Modal';
import { useApp } from '../context/AppContext';
import { formatMoney } from '../i18n';

export interface PriceEditTarget {
  item_type: 'product' | 'spare_part';
  id: number;
  name: string;
  purchase_price: number;
  selling_price: number;
  batch_count?: number;
  batch_min_cost?: number | null;
  batch_max_cost?: number | null;
  batch_avg_cost?: number | null;
}

export const PriceEditModal: React.FC<{
  target: PriceEditTarget | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ target, onClose, onSaved }) => {
  const { api, settings, lang, t, toast } = useApp();
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (target) {
      setPurchasePrice(String(target.purchase_price ?? 0));
      setSellingPrice(String(target.selling_price ?? 0));
    }
  }, [target]);

  if (!target) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const endpoint =
        target.item_type === 'spare_part'
          ? `/api/spare-parts/${target.id}/price`
          : `/api/products/${target.id}/price`;
      await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          purchase_price: Math.max(0, Number(purchasePrice) || 0),
          selling_price: Math.max(0, Number(sellingPrice) || 0),
        }),
      });
      toast(t('savedSuccessfully'), 'success');
      onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update price', 'error');
    } finally {
      setSaving(false);
    }
  };

  const hasMultiBatches = (target.batch_count || 0) > 1;
  const diffCosts =
    target.batch_min_cost != null &&
    target.batch_max_cost != null &&
    target.batch_min_cost !== target.batch_max_cost;

  return (
    <Modal open={Boolean(target)} onClose={onClose} title={`${t('editPrices')} — ${target.name}`} size="sm">
      <form onSubmit={handleSave} className="space-y-4">
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 space-y-1">
          <p className="font-medium">{t('priceEditNote')}</p>
          {(target.batch_count || 0) > 0 && (
            <div className="flex items-center gap-1.5 text-blue-700 pt-1">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>
                {target.batch_count} {t('stockBatch')}
                {hasMultiBatches && diffCosts
                  ? ` · ${formatMoney(target.batch_min_cost || 0, settings.currency, lang)} – ${formatMoney(target.batch_max_cost || 0, settings.currency, lang)}`
                  : target.batch_avg_cost != null
                    ? ` · ${formatMoney(target.batch_avg_cost, settings.currency, lang)}`
                    : ''}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('purchasePrice')}</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input tabular-nums"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('sellingPrice')}</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input tabular-nums font-semibold"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('cancel')}
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="w-4 h-4" />
            <span>{t('save')}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
