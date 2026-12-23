import React, { useCallback, useEffect, useState } from 'react';
import { Edit, Eye, Plus, Printer, Search } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';

export const CustomersPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [customers, setCustomers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', address: '', email: '', notes: '' });
  const [profile, setProfile] = useState<any | null>(null);

  const load = useCallback(async (query = q) => {
    try {
      setCustomers(await api(`/api/customers?q=${encodeURIComponent(query)}`));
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
        await api(`/api/customers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await api('/api/customers', { method: 'POST', body: JSON.stringify(form) });
      }
      toast(t('save') + ' ✓', 'success');
      setShowModal(false);
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const openProfile = async (id: number) => {
    setProfile(await api(`/api/customers/${id}/profile`));
  };

  const printStatement = (p: any) => {
    openPrint({
      docType: 'statement',
      title: t('statement'),
      docNo: `CUST-${p.customer.id}`,
      date: new Date().toISOString(),
      paperSize: 'A4',
      partyLabel: t('customer'),
      partyName: p.customer.name,
      partyPhone: p.customer.phone,
      partyAddress: p.customer.address,
      items: [
        ...p.sales.map((s: any) => ({
          name: `${t('nav_pos')} ${s.invoice_no}`,
          meta: s.created_at.slice(0, 10),
          qty: 1,
          unitPrice: s.total,
          total: s.remaining_balance,
        })),
        ...p.repairs.map((r: any) => ({
          name: `${t('nav_repairs')} ${r.ticket_no}`,
          meta: r.created_at.slice(0, 10),
          qty: 1,
          unitPrice: r.total_price,
          total: r.remaining_balance,
        })),
      ],
      totals: [
        { label: t('storeCredit'), value: formatMoney(p.customer.store_credit || 0, settings.currency, lang) },
        { label: t('remaining'), value: formatMoney(p.debtBalance, settings.currency, lang), bold: true },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_customers')}</h2>
        {can('customers.manage') && (
          <button
            onClick={() => {
              setEditing(null);
              setForm({ name: '', phone: '', address: '', email: '', notes: '' });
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
              <th className="px-4 py-2.5 text-end">{t('totalSales')}</th>
              <th className="px-4 py-2.5 text-end">{t('storeCredit')}</th>
              <th className="px-4 py-2.5 text-end">{t('remaining')}</th>
              <th className="px-4 py-2.5 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td></tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-4 py-2.5 font-mono-num text-xs">{c.phone || '-'}</td>
                  <td className="px-4 py-2.5 text-end font-mono-num">{formatMoney(c.total_sales, settings.currency, lang)}</td>
                  <td className="px-4 py-2.5 text-end font-mono-num text-emerald-700">{formatMoney(c.store_credit, settings.currency, lang)}</td>
                  <td className={`px-4 py-2.5 text-end font-mono-num font-bold ${c.debt_balance > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                    {formatMoney(c.debt_balance, settings.currency, lang)}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openProfile(c.id)} className="p-1.5 rounded hover:bg-slate-200"><Eye className="w-4 h-4" /></button>
                      {can('customers.manage') && (
                        <button
                          onClick={() => {
                            setEditing(c);
                            setForm({ name: c.name, phone: c.phone, address: c.address, email: c.email, notes: c.notes });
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
          <input placeholder={t('phone')} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          <input placeholder={t('address')} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <input placeholder={t('email')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <textarea placeholder={t('notes')} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(profile)} onClose={() => setProfile(null)} title={profile?.customer?.name || ''} size="xl">
        {profile && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="text-xs text-slate-600">{profile.customer.phone} · {profile.customer.address}</div>
              <div className="flex items-center gap-3">
                <span className="font-mono-num font-bold text-amber-700">{t('remaining')}: {formatMoney(profile.debtBalance, settings.currency, lang)}</span>
                <button onClick={() => printStatement(profile)} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-medium">
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('statement')}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 className="font-semibold text-xs text-slate-700 mb-2">{t('recentSales')} ({profile.sales.length})</h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-48 overflow-auto">
                  {profile.sales.map((s: any) => (
                    <div key={s.id} className="p-2 flex justify-between">
                      <span className="font-mono-num">{s.invoice_no}</span>
                      <span className="font-mono-num">{formatMoney(s.total, settings.currency, lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="font-semibold text-xs text-slate-700 mb-2">{t('nav_repairs')} ({profile.repairs.length})</h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-48 overflow-auto">
                  {profile.repairs.map((r: any) => (
                    <div key={r.id} className="p-2 flex justify-between">
                      <span className="font-mono-num">{r.ticket_no} · {r.model}</span>
                      <span className="font-mono-num">{formatMoney(r.total_price, settings.currency, lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
