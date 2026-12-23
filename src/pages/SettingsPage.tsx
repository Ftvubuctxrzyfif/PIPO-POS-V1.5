import React, { useCallback, useEffect, useState } from 'react';
import { DatabaseBackup, RotateCcw, ShieldAlert, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime } from '../i18n/index.ts';

export const SettingsPage: React.FC = () => {
  const { api, settings, updateSettingsState, lang, t, toast, can } = useApp();
  const [tab, setTab] = useState<'store' | 'invoice' | 'backup'>('store');
  const [form, setForm] = useState<any>({ ...settings });
  const [backups, setBackups] = useState<any[]>([]);
  const [dataDir, setDataDir] = useState('');
  const [resetText, setResetText] = useState('');

  useEffect(() => {
    setForm({ ...settings });
  }, [settings]);

  const loadBackups = useCallback(async () => {
    if (!can('backup.manage')) return;
    try {
      const res = await api('/api/backups');
      setBackups(res.backups || []);
      setDataDir(res.dataDir || '');
    } catch {
      // ignore
    }
  }, [api, can]);

  useEffect(() => {
    if (tab === 'backup') loadBackups();
  }, [tab, loadBackups]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      updateSettingsState(updated);
      toast(t('save') + ' ✓', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((f: any) => ({ ...f, store_logo: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const createBackup = async () => {
    try {
      await api('/api/backups', { method: 'POST', body: JSON.stringify({ type: 'manual' }) });
      toast('Backup created safely via SQLite VACUUM INTO.', 'success');
      loadBackups();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Backup failed', 'error');
    }
  };

  const restoreBackup = async (id: number) => {
    try {
      await api(`/api/backups/${id}/restore`, { method: 'POST' });
      toast('Database restored successfully! Reloading...', 'success');
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  };

  const resetShopData = async () => {
    try {
      await api('/api/system/reset', { method: 'POST', body: JSON.stringify({ confirm: resetText }) });
      setResetText('');
      toast('Shop data reset. A safety backup was saved first.', 'success');
      loadBackups();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Reset failed', 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_settings')}</h2>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-sm">
          <button onClick={() => setTab('store')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'store' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('storeInfo')}</button>
          <button onClick={() => setTab('invoice')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'invoice' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('invoiceSettings')}</button>
          {can('backup.manage') && (
            <button onClick={() => setTab('backup')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'backup' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('backupRestore')}</button>
          )}
        </div>
      </div>

      {(tab === 'store' || tab === 'invoice') && (
        <form onSubmit={saveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
          {tab === 'store' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 flex items-center gap-4">
                {form.store_logo ? (
                  <img src={form.store_logo} alt="Logo" className="w-16 h-16 rounded-lg object-contain border border-slate-200 bg-slate-50" />
                ) : (
                  <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">Logo</div>
                )}
                <label className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer text-xs font-medium">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Logo</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('storeNameLabel')}</label>
                <input value={form.store_name || ''} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('phone')}</label>
                <input value={form.store_phone || ''} onChange={(e) => setForm({ ...form, store_phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('address')}</label>
                <input value={form.store_address || ''} onChange={(e) => setForm({ ...form, store_address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('email')}</label>
                <input value={form.store_email || ''} onChange={(e) => setForm({ ...form, store_email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tax / RC / NIF</label>
                <input value={form.store_tax_id || ''} onChange={(e) => setForm({ ...form, store_tax_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('currency')}</label>
                <input value={form.currency || 'DZD'} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('language')}</label>
                <select value={form.language || 'en'} onChange={(e) => setForm({ ...form, language: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="en">English (LTR)</option>
                  <option value="fr">Français (LTR)</option>
                  <option value="ar">العربية (RTL)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('minStock')}</label>
                <input type="number" min={0} value={form.low_stock_threshold ?? 3} onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={Boolean(form.tax_enabled)} onChange={(e) => setForm({ ...form, tax_enabled: e.target.checked })} />
                <span>{t('taxEnabled')}</span>
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('taxRate')}</label>
                <input type="number" min={0} step="0.01" value={form.tax_rate ?? 0} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <label className="flex items-center gap-2 text-xs sm:col-span-2">
                <input type="checkbox" checked={Boolean(form.allow_negative_stock)} onChange={(e) => setForm({ ...form, allow_negative_stock: e.target.checked })} />
                <span>{t('allowNegativeStock')}</span>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('paperSize')}</label>
                <select value={form.default_paper_size || '80mm'} onChange={(e) => setForm({ ...form, default_paper_size: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="58mm">58mm Thermal</option>
                  <option value="80mm">80mm Thermal</option>
                  <option value="A4">A4</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('barcodeFormat')}</label>
                <select value={form.default_barcode_format || 'CODE128'} onChange={(e) => setForm({ ...form, default_barcode_format: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="CODE128">Code 128</option>
                  <option value="EAN13">EAN-13</option>
                  <option value="EAN8">EAN-8</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('labelSize')}</label>
                <select value={form.default_label_size || '50x25'} onChange={(e) => setForm({ ...form, default_label_size: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="40x30">40 × 30 mm</option>
                  <option value="50x25">50 × 25 mm</option>
                  <option value="58x40">58 × 40 mm</option>
                  <option value="A4">A4 Sheet Grid</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('warrantyDays')} (Repair Default)</label>
                <input type="number" min={0} value={form.default_repair_warranty_days ?? 30} onChange={(e) => setForm({ ...form, default_repair_warranty_days: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('receiptFooter')}</label>
                <input value={form.receipt_footer || ''} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('returnPolicy')}</label>
                <textarea rows={2} value={form.return_policy || ''} onChange={(e) => setForm({ ...form, return_policy: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('warrantyPolicy')}</label>
                <textarea rows={2} value={form.warranty_policy || ''} onChange={(e) => setForm({ ...form, warranty_policy: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>
          )}

          {can('settings.manage') && (
            <div className="flex justify-end pt-3 border-t border-slate-200">
              <button type="submit" className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-medium">
                {t('save')}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'backup' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">{t('backupRestore')}</h3>
                {dataDir && <div className="text-xs text-slate-500 font-mono-num mt-0.5">{dataDir}</div>}
              </div>
              <button onClick={createBackup} className="flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-medium">
                <DatabaseBackup className="w-4 h-4" />
                <span>{t('createBackup')}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-start">File</th>
                  <th className="px-3 py-2 text-start">{t('date')}</th>
                  <th className="px-3 py-2 text-end">Size</th>
                  <th className="px-3 py-2 text-end">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {backups.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">{t('noData')}</td></tr>
                ) : (
                  backups.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2 font-mono-num">{b.filename} <span className="text-slate-400">({b.type})</span></td>
                      <td className="px-3 py-2 font-mono-num">{formatDateTime(b.created_at, lang).date} {formatDateTime(b.created_at, lang).time}</td>
                      <td className="px-3 py-2 text-end font-mono-num">{(b.size_bytes / 1024).toFixed(1)} KB</td>
                      <td className="px-3 py-2 text-end">
                        <button
                          onClick={() => restoreBackup(b.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-medium"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{t('restoreBackup')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>

          {can('data.reset') && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-red-800 font-semibold text-sm">
                <ShieldAlert className="w-4 h-4" />
                <span>{t('dangerZone')}</span>
              </div>
              <p className="text-xs text-red-700">{t('resetConfirmHint')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={resetText}
                  onChange={(e) => setResetText(e.target.value)}
                  placeholder="RESET"
                  className="px-3 py-1.5 border border-red-300 rounded-lg text-sm bg-white font-mono-num w-40"
                />
                <button
                  disabled={resetText !== 'RESET'}
                  onClick={resetShopData}
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white rounded-lg text-sm font-medium"
                >
                  {t('resetDataBtn')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
