import React, { useCallback, useEffect, useState } from 'react';
import { Edit, Eye, Plus, Printer, Search } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';

export const SuppliersPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ name: '', company: '', phone: '', address: '', email: '', notes: '' });
  const [profile, setProfile] = useState<any | null>(null);

  const load = useCallback(async (query = q) => {
    try {
      setSuppliers(await api(`/api/suppliers?q=${encodeURIComponent(query)}`));
    } catch {
      // ignore
    }
  }, [api, q]);

  useEffect(() => {
    load('');
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api(`/api/suppliers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await api('/api/suppliers', { method: 'POST', body: JSON.stringify(form) });
      }
      toast(t('save') + ' ✓', 'success');
      setShowModal(false);
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_suppliers')}</h2>
        {can('suppliers.manage') && (
          <button
            onClick={() => {
              setEditing(null);
              setForm({ name: '', company: '', phone: '', address: '', email: '', notes: '' });
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            <span>{t('add')}</span>
          </button>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
        <input value={q} onChange={(e) => { setQ(e.target.value); load(e.target.value); }} placeholder={t('search')} className="w-full ps-9 pe-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-2.5 text-start">{t('name')}</th>
              <th className="px-4 py-2.5 text-start">{t('phone')}</th>
              <th className="px-4 py-2.5 text-end">{t('nav_purchases')}</th>
              <th className="px-4 py-2.5 text-end">{t('supplierDebts')}</th>
              <th className="px-4 py-2.5 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {suppliers.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td></tr>
            ) : (
              suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    {s.company && <div className="text-xs text-slate-500">{s.company}</div>}
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-xs">{s.phone || '-'}</td>
                  <td className="px-4 py-2.5 text-end font-mono-num">{formatMoney(s.total_purchases, settings.currency, lang)}</td>
                  <td className={`px-4 py-2.5 text-end font-mono-num font-bold ${s.debt_balance > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                    {formatMoney(s.debt_balance, settings.currency, lang)}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={async () => setProfile(await api(`/api/suppliers/${s.id}/profile`))} className="p-1.5 rounded hover:bg-slate-200"><Eye className="w-4 h-4" /></button>
                      {can('suppliers.manage') && (
                        <button
                          onClick={() => {
                            setEditing(s);
                            setForm({ name: s.name, company: s.company, phone: s.phone, address: s.address, email: s.email, notes: s.notes });
                            setShowModal(true);
                          }}
                          className="p-1.5 rounded hover:bg-slate-200"
                        >
                          <Edit className="w-4 h-4" />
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

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? t('edit') : t('add')}>
        <form onSubmit={save} className="space-y-3 text-sm">
          <input required placeholder={t('name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <input placeholder="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <input placeholder={t('phone')} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          <input placeholder={t('address')} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <textarea placeholder={t('notes')} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(profile)} onClose={() => setProfile(null)} title={profile?.supplier?.name || ''} size="lg">
        {profile && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="font-mono-num font-bold text-amber-700">{t('supplierDebts')}: {formatMoney(profile.debtBalance, settings.currency, lang)}</div>
              <button
                onClick={() =>
                  openPrint({
                    docType: 'statement',
                    title: t('statement'),
                    docNo: `SUP-${profile.supplier.id}`,
                    date: new Date().toISOString(),
                    paperSize: 'A4',
                    partyLabel: t('supplier'),
                    partyName: profile.supplier.name,
                    partyPhone: profile.supplier.phone,
                    items: profile.purchases.map((p: any) => ({
                      name: `${t('nav_purchases')} ${p.invoice_no}`,
                      meta: p.purchase_date,
                      qty: 1,
                      unitPrice: p.total,
                      total: p.remaining_balance,
                    })),
                    totals: [{ label: t('remaining'), value: formatMoney(profile.debtBalance, settings.currency, lang), bold: true }],
                  })
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('statement')}</span>
              </button>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-60 overflow-auto">
              {profile.purchases.map((p: any) => (
                <div key={p.id} className="p-2.5 flex justify-between">
                  <span className="font-mono-num">{p.invoice_no} · {p.purchase_date}</span>
                  <span className="font-mono-num font-semibold">{formatMoney(p.total, settings.currency, lang)} (rem: {formatMoney(p.remaining_balance, settings.currency, lang)})</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
