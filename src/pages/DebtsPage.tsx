import React, { useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';

export const DebtsPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [data, setData] = useState<{ customerDebts: any[]; supplierDebts: any[]; recentPayments: any[] }>({
    customerDebts: [],
    supplierDebts: [],
    recentPayments: [],
  });
  const [tab, setTab] = useState<'customers' | 'suppliers' | 'payments'>('customers');
  const [payTarget, setPayTarget] = useState<any | null>(null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('cash');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api('/api/debts/summary'));
    } catch {
      // ignore
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const submitPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      const payment = await api('/api/debts/pay', {
        method: 'POST',
        body: JSON.stringify({
          source_type: payTarget.source_type,
          source_id: payTarget.source_id,
          amount,
          method,
          notes,
          idempotency_key: `debt-${payTarget.source_type}-${payTarget.source_id}-${Date.now()}`,
        }),
      });
      toast('Payment recorded.', 'success');
      setPayTarget(null);
      load();
      openPrint({
        docType: 'payment',
        title: t('paymentReceipt'),
        docNo: payment.payment_no,
        date: payment.created_at,
        partyLabel: payment.party_type === 'customer' ? t('customer') : t('supplier'),
        partyName: payment.party_name,
        staffName: payment.user_name,
        metaFields: [
          { label: t('invoiceNo'), value: payment.reference_no },
          { label: t('method'), value: t(payment.method) },
        ],
        totals: [{ label: t('paid'), value: formatMoney(payment.amount, settings.currency, lang), bold: true }],
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed', 'error');
    }
  };

  const rows = tab === 'customers' ? data.customerDebts : data.supplierDebts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_debts')}</h2>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-sm">
          <button onClick={() => setTab('customers')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'customers' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('customerDebts')}</button>
          <button onClick={() => setTab('suppliers')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'suppliers' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('supplierDebts')}</button>
          <button onClick={() => setTab('payments')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'payments' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('paid')}</button>
        </div>
      </div>

      {tab !== 'payments' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                <th className="px-4 py-2.5 text-start">{tab === 'customers' ? t('customer') : t('supplier')}</th>
                <th className="px-4 py-2.5 text-end">{t('total')}</th>
                <th className="px-4 py-2.5 text-end">{t('paid')}</th>
                <th className="px-4 py-2.5 text-end">{t('remaining')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={`${r.source_type}-${r.source_id}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-num text-xs font-semibold">{r.doc_no}</td>
                    <td className="px-4 py-2.5">{r.customer_name || r.supplier_name}</td>
                    <td className="px-4 py-2.5 text-end font-mono-num">{formatMoney(r.total, settings.currency, lang)}</td>
                    <td className="px-4 py-2.5 text-end font-mono-num">{formatMoney(r.paid_amount, settings.currency, lang)}</td>
                    <td className="px-4 py-2.5 text-end font-mono-num font-bold text-amber-700">{formatMoney(r.remaining_balance, settings.currency, lang)}</td>
                    <td className="px-4 py-2.5 text-end">
                      {can('debts.manage') && (
                        <button
                          onClick={() => {
                            setPayTarget(r);
                            setAmount(r.remaining_balance);
                            setNotes('');
                          }}
                          className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg"
                        >
                          {t('recordPayment')}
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                <th className="px-4 py-2.5 text-start">{t('date')}</th>
                <th className="px-4 py-2.5 text-start">{t('name')}</th>
                <th className="px-4 py-2.5 text-start">{t('method')}</th>
                <th className="px-4 py-2.5 text-end">{t('amount')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.recentPayments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-num font-semibold">{p.payment_no} · {p.reference_no}</td>
                  <td className="px-4 py-2.5 font-mono-num text-slate-600">{formatDateTime(p.created_at, lang).date}</td>
                  <td className="px-4 py-2.5">{p.party_name}</td>
                  <td className="px-4 py-2.5">{t(p.method === 'store_credit' ? 'storeCredit' : p.method)}</td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-bold">{formatMoney(p.amount, settings.currency, lang)}</td>
                  <td className="px-4 py-2.5 text-end">
                    <button
                      onClick={() =>
                        openPrint({
                          docType: 'payment',
                          title: t('paymentReceipt'),
                          docNo: p.payment_no,
                          date: p.created_at,
                          partyName: p.party_name,
                          staffName: p.user_name,
                          totals: [{ label: t('paid'), value: formatMoney(p.amount, settings.currency, lang), bold: true }],
                        })
                      }
                      className="p-1.5 rounded hover:bg-slate-200"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`${t('recordPayment')} — ${payTarget?.doc_no || ''}`}>
        <form onSubmit={submitPay} className="space-y-3 text-sm">
          <div className="text-xs text-slate-600">
            {payTarget?.customer_name || payTarget?.supplier_name} · {t('remaining')}: <strong>{formatMoney(payTarget?.remaining_balance || 0, settings.currency, lang)}</strong>
          </div>
          <input type="number" step="0.01" min={0.01} max={payTarget?.remaining_balance} required value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          <select value={method} onChange={(e) => setMethod(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="cash">{t('cash')}</option>
            <option value="card">{t('card')}</option>
            <option value="transfer">{t('transfer')}</option>
            <option value="other">{t('other')}</option>
          </select>
          <input placeholder={t('notes')} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-emerald-700 text-white rounded-lg font-medium">{t('confirm')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
