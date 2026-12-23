import React, { useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';

export const CashRegisterPage: React.FC = () => {
  const { api, settings, lang, t, toast, openPrint } = useApp();
  const [data, setData] = useState<{ activeSession: any; sessions: any[]; movements: any[] }>({
    activeSession: null,
    sessions: [],
    movements: [],
  });
  const [openingBal, setOpeningBal] = useState(0);
  const [actualCash, setActualCash] = useState(0);
  const [movType, setMovType] = useState<'addition' | 'withdrawal'>('addition');
  const [movAmount, setMovAmount] = useState(0);
  const [movDesc, setMovDesc] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api('/api/cash/status');
      setData(res);
      if (res.activeSession) setActualCash(res.activeSession.expected_cash);
    } catch {
      // ignore
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const printZReport = (s: any) => {
    openPrint({
      docType: 'cash_z',
      title: t('zReport'),
      docNo: s.session_no,
      date: s.closed_at || s.opened_at,
      staffName: s.closed_by_name || s.opened_by_name,
      totals: [
        { label: t('openingBalance'), value: formatMoney(s.opening_balance, settings.currency, lang) },
        { label: t('expectedCash'), value: formatMoney(s.expected_cash, settings.currency, lang) },
        ...(s.actual_cash !== null && s.actual_cash !== undefined
          ? [
              { label: t('actualCash'), value: formatMoney(s.actual_cash, settings.currency, lang), bold: true },
              { label: t('variance'), value: formatMoney(s.variance || 0, settings.currency, lang) },
            ]
          : []),
      ],
    });
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-slate-900">{t('nav_cash')}</h2>

      {!data.activeSession ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('/api/cash/open', { method: 'POST', body: JSON.stringify({ opening_balance: openingBal }) });
              toast('Cash register opened.', 'success');
              load();
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Failed', 'error');
            }
          }}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-md space-y-3"
        >
          <h3 className="font-semibold text-slate-900">{t('openRegister')}</h3>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('openingBalance')}</label>
            <input type="number" min={0} step="0.01" value={openingBal} onChange={(e) => setOpeningBal(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          </div>
          <button type="submit" className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">{t('openRegister')}</button>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="text-xs text-slate-500 font-mono-num">{data.activeSession.session_no}</div>
            <div className="text-sm text-slate-600">{t('openingBalance')}: <strong className="font-mono-num">{formatMoney(data.activeSession.opening_balance, settings.currency, lang)}</strong></div>
            <div className="text-2xl font-bold font-mono-num text-blue-700">{formatMoney(data.activeSession.expected_cash, settings.currency, lang)}</div>
            <div className="text-xs text-slate-500">{t('expectedCash')}</div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/api/cash/movement', { method: 'POST', body: JSON.stringify({ type: movType, amount: movAmount, description: movDesc }) });
                setMovAmount(0);
                setMovDesc('');
                toast('Cash movement recorded.', 'success');
                load();
              } catch (err) {
                toast(err instanceof Error ? err.message : 'Failed', 'error');
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-sm"
          >
            <h3 className="font-semibold text-xs text-slate-700">{t('cashAddition')} / {t('cashWithdrawal')}</h3>
            <div className="flex gap-2">
              <select value={movType} onChange={(e) => setMovType(e.target.value as any)} className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs">
                <option value="addition">{t('cashAddition')}</option>
                <option value="withdrawal">{t('cashWithdrawal')}</option>
              </select>
              <input type="number" required min={0.01} step="0.01" value={movAmount || ''} onChange={(e) => setMovAmount(Number(e.target.value))} placeholder={t('amount')} className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num text-xs" />
            </div>
            <input required value={movDesc} onChange={(e) => setMovDesc(e.target.value)} placeholder={t('reason')} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs" />
            <button type="submit" className="w-full py-1.5 bg-slate-900 text-white rounded-lg text-xs font-medium">{t('save')}</button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const closed = await api('/api/cash/close', { method: 'POST', body: JSON.stringify({ actual_cash: actualCash }) });
                toast('Session closed.', 'success');
                printZReport(closed);
                load();
              } catch (err) {
                toast(err instanceof Error ? err.message : 'Failed', 'error');
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-sm"
          >
            <h3 className="font-semibold text-xs text-slate-700">{t('closeRegister')}</h3>
            <input type="number" required min={0} step="0.01" value={actualCash} onChange={(e) => setActualCash(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num text-sm" />
            <div className="text-xs text-slate-600">{t('variance')}: <strong className="font-mono-num">{formatMoney(actualCash - data.activeSession.expected_cash, settings.currency, lang)}</strong></div>
            <button type="submit" className="w-full py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium">{t('closeRegister')}</button>
          </form>
        </div>
      )}

      {/* Cash Movements */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">{t('stockMovements')} / {t('nav_cash')}</div>
        <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-2 text-start">{t('date')}</th>
              <th className="px-4 py-2 text-start">{t('productType')}</th>
              <th className="px-4 py-2 text-start">{t('reason')}</th>
              <th className="px-4 py-2 text-start">{t('responsible')}</th>
              <th className="px-4 py-2 text-end">{t('amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.movements.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">{t('noData')}</td></tr>
            ) : (
              data.movements.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2 font-mono-num">{formatDateTime(m.created_at, lang).date} {formatDateTime(m.created_at, lang).time}</td>
                  <td className="px-4 py-2 font-mono-num">{m.type}</td>
                  <td className="px-4 py-2">{m.description}</td>
                  <td className="px-4 py-2">{m.user_name}</td>
                  <td className={`px-4 py-2 text-end font-mono-num font-bold ${m.direction === 'in' ? 'text-emerald-700' : 'text-red-700'}`}>
                    {m.direction === 'in' ? '+' : '-'}{formatMoney(m.amount, settings.currency, lang)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* Previous Sessions */}
      {data.sessions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-start">Session</th>
                <th className="px-4 py-2 text-end">{t('openingBalance')}</th>
                <th className="px-4 py-2 text-end">{t('expectedCash')}</th>
                <th className="px-4 py-2 text-end">{t('actualCash')}</th>
                <th className="px-4 py-2 text-end">{t('variance')}</th>
                <th className="px-4 py-2 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.sessions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2 font-mono-num font-semibold">{s.session_no} ({s.status})</td>
                  <td className="px-4 py-2 text-end font-mono-num">{formatMoney(s.opening_balance, settings.currency, lang)}</td>
                  <td className="px-4 py-2 text-end font-mono-num">{formatMoney(s.expected_cash, settings.currency, lang)}</td>
                  <td className="px-4 py-2 text-end font-mono-num">{s.actual_cash !== null ? formatMoney(s.actual_cash, settings.currency, lang) : '-'}</td>
                  <td className="px-4 py-2 text-end font-mono-num">{s.variance !== null ? formatMoney(s.variance, settings.currency, lang) : '-'}</td>
                  <td className="px-4 py-2 text-end">
                    <button onClick={() => printZReport(s)} className="p-1 rounded hover:bg-slate-200"><Printer className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};
