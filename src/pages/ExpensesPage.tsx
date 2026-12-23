import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Printer, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';

export const ExpensesPage: React.FC = () => {
  const { api, settings, lang, t, toast, can, openPrint } = useApp();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState<number | null>(null);
  const [form, setForm] = useState({
    category: 'Other',
    description: '',
    amount: 0,
    payment_method: 'cash',
    expense_date: new Date().toISOString().slice(0, 10),
    responsible_name: '',
    notes: '',
  });

  const load = useCallback(async () => {
    const [e, c] = await Promise.all([api('/api/expenses'), api('/api/categories?type=expense')]);
    setExpenses(e);
    setCategories(c);
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const operatingExpenses = useMemo(
    () => expenses.filter((x) => x.category !== 'Repair Loss').reduce((a, x) => a + (Number(x.amount) || 0), 0),
    [expenses]
  );
  const repairLosses = useMemo(
    () => expenses.filter((x) => x.category === 'Repair Loss').reduce((a, x) => a + (Number(x.amount) || 0), 0),
    [expenses]
  );
  const total = operatingExpenses + repairLosses;

  const filtered = useMemo(
    () => (categoryFilter ? expenses.filter((x) => x.category === categoryFilter) : expenses),
    [expenses, categoryFilter]
  );

  const filterCategories = useMemo(() => {
    const names = new Set<string>(categories.map((c) => String(c.name)));
    names.add('Repair Loss');
    return Array.from(names);
  }, [categories]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_expenses')}</h2>
        <div className="flex items-center gap-2">
          <select
            aria-label={t('category')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
          >
            <option value="">{t('allCategories')}</option>
            {filterCategories.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          {can('expenses.manage') && (
            <button onClick={() => setShowModal(true)} className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>{t('newExpense')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Operating vs Repair Losses vs Total Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">{t('operatingExpenses')}</div>
          <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">
            {formatMoney(operatingExpenses, settings.currency, lang)}
          </div>
        </div>
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs text-red-700 font-medium">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{t('repairLosses')}</span>
          </div>
          <div className="text-lg font-bold font-mono-num text-red-700 mt-1">
            {formatMoney(repairLosses, settings.currency, lang)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">{t('totalExpenses')}</div>
          <div className="text-lg font-bold font-mono-num text-red-800 mt-1">
            {formatMoney(total, settings.currency, lang)}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                <th className="px-4 py-2.5 text-start">{t('date')}</th>
                <th className="px-4 py-2.5 text-start">{t('category')}</th>
                <th className="px-4 py-2.5 text-start">{t('reason')}</th>
                <th className="px-4 py-2.5 text-start">{t('method')}</th>
                <th className="px-4 py-2.5 text-end">{t('amount')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td></tr>
              ) : (
                filtered.map((ex) => {
                  const isRepairLoss = ex.category === 'Repair Loss';
                  return (
                    <tr key={ex.id} className={isRepairLoss ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-2.5 font-mono-num text-xs font-semibold">{ex.expense_no}</td>
                      <td className="px-4 py-2.5 font-mono-num text-xs">{ex.expense_date}</td>
                      <td className="px-4 py-2.5 text-xs">
                        {isRepairLoss ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {t('repairLoss')}
                          </span>
                        ) : (
                          ex.category
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{ex.description}</div>
                        {ex.repair_ticket_no && (
                          <div className="text-[11px] text-red-700 font-mono-num mt-0.5">
                            {t('linkedRepair')}: {ex.repair_ticket_no}
                            {ex.repair_brand || ex.repair_model ? ` · ${[ex.repair_brand, ex.repair_model].filter(Boolean).join(' ')}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {ex.payment_method === 'non_cash' ? (
                          <span className="text-red-700 font-medium">{t('nonCash')}</span>
                        ) : (
                          t(ex.payment_method)
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num font-bold text-red-700">
                        {formatMoney(ex.amount, settings.currency, lang)}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() =>
                              openPrint({
                                docType: 'expense',
                                title: t('nav_expenses'),
                                docNo: ex.expense_no,
                                date: ex.created_at,
                                staffName: ex.responsible_name,
                                metaFields: [
                                  { label: t('category'), value: ex.category },
                                  { label: t('method'), value: ex.payment_method === 'non_cash' ? t('nonCash') : t(ex.payment_method) },
                                  ...(ex.repair_ticket_no ? [{ label: t('linkedRepair'), value: ex.repair_ticket_no }] : []),
                                ],
                                items: [{ name: ex.description, qty: 1, unitPrice: ex.amount, total: ex.amount }],
                                totals: [{ label: t('total'), value: formatMoney(ex.amount, settings.currency, lang), bold: true }],
                              })
                            }
                            title={t('print')}
                            aria-label={t('print')}
                            className="p-1.5 rounded hover:bg-slate-200"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {can('expenses.manage') && (
                            confirmDelId === ex.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={async () => {
                                    try {
                                      await api(`/api/expenses/${ex.id}`, { method: 'DELETE' });
                                      toast('Expense deleted.', 'success');
                                      setConfirmDelId(null);
                                      load();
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
                                  className="px-2 py-1 text-xs bg-slate-100 rounded hover:bg-slate-200"
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setConfirmDelId(ex.id)}
                                title={t('delete')}
                                aria-label={t('delete')}
                                className="p-1.5 rounded hover:bg-red-100 text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )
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

      <Modal open={showModal} onClose={() => setShowModal(false)} title={t('newExpense')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('/api/expenses', { method: 'POST', body: JSON.stringify(form) });
              toast('Expense recorded.', 'success');
              setShowModal(false);
              setForm({ ...form, description: '', amount: 0, notes: '' });
              load();
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Failed', 'error');
            }
          }}
          className="space-y-3 text-sm"
        >
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
            {categories.filter((c) => c.name !== 'Repair Loss').map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
          <input required placeholder={t('reason')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <input required type="number" step="0.01" min={0.01} placeholder={t('amount')} value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
            <input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          </div>
          <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="cash">{t('cash')}</option>
            <option value="card">{t('card')}</option>
            <option value="transfer">{t('transfer')}</option>
            <option value="other">{t('other')}</option>
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
