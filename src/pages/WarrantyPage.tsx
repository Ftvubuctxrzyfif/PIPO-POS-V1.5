import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { Modal } from '../components/Modal.tsx';

export const WarrantyPage: React.FC = () => {
  const { api, t, toast, can } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [claimTarget, setClaimTarget] = useState<any | null>(null);
  const [issue, setIssue] = useState('');

  const load = useCallback(async (query = q, st = status) => {
    try {
      setItems(await api(`/api/warranties?q=${encodeURIComponent(query)}&status=${encodeURIComponent(st)}`));
    } catch {
      // ignore
    }
  }, [api, q, status]);

  useEffect(() => {
    load('', '');
  }, []);

  const submitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimTarget) return;
    try {
      await api(`/api/warranties/${claimTarget.id}/claims`, {
        method: 'POST',
        body: JSON.stringify({ issue_description: issue }),
      });
      toast('Warranty claim recorded.', 'success');
      setClaimTarget(null);
      setIssue('');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Claim failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-slate-900">{t('nav_warranties')}</h2>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              load(e.target.value, status);
            }}
            placeholder={t('search')}
            className="w-full ps-9 pe-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            load(q, e.target.value);
          }}
          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
        >
          <option value="">{t('status')}: {t('all')}</option>
          <option value="active">{t('active')}</option>
          <option value="expired">{t('expired')}</option>
          <option value="claimed">{t('claimed')}</option>
          <option value="void">{t('void')}</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
              <th className="px-4 py-2.5 text-start">{t('customer')}</th>
              <th className="px-4 py-2.5 text-start">{t('name')}</th>
              <th className="px-4 py-2.5 text-start">{t('date')}</th>
              <th className="px-4 py-2.5 text-start">{t('status')}</th>
              <th className="px-4 py-2.5 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
              </tr>
            ) : (
              items.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-num text-xs">
                    <div className="font-semibold">{w.warranty_no}</div>
                    <div className="text-slate-500">{w.source_no} ({w.type})</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div>{w.customer_name}</div>
                    <div className="text-xs text-slate-500 font-mono-num">{w.customer_phone}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div>{w.item_name}</div>
                    {w.imei && <div className="text-xs text-slate-500 font-mono-num">IMEI: {w.imei}</div>}
                    {w.claims?.length > 0 && (
                      <div className="text-xs text-amber-700 mt-0.5">
                        {w.claims.length} claim(s): {w.claims[0].issue_description}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-xs">
                    {w.start_date} → {w.end_date} ({w.duration_days}d)
                  </td>
                  <td className={`px-4 py-2.5 text-xs font-semibold ${w.status === 'active' ? 'text-emerald-700' : w.status === 'expired' ? 'text-slate-500' : w.status === 'claimed' ? 'text-amber-700' : 'text-red-700'}`}>
                    {t(w.status)}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    {can('warranties.manage') && w.status !== 'void' && (
                      <button
                        onClick={() => setClaimTarget(w)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{t('newClaim')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </div>

      <Modal open={Boolean(claimTarget)} onClose={() => setClaimTarget(null)} title={`${t('newClaim')} — ${claimTarget?.warranty_no || ''}`}>
        <form onSubmit={submitClaim} className="space-y-3 text-sm">
          <textarea
            required
            rows={3}
            value={issue}
            onChange={(e) => setIssue(e.target.value)}
            placeholder={t('reportedProblem')}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setClaimTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('confirm')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
