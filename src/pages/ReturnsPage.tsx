import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Printer, RotateCcw, Trash2, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';
import { BrandLogo } from '../components/BrandBadge.tsx';
import { SECTION_ACCENTS } from '../lib/accents.ts';

type ReturnWorkflow = 'sale_return' | 'exchange' | 'purchase_return';

interface ReplacementLine {
  key: string;
  product_id: number;
  name: string;
  product_type?: string;
  brand?: string;
  device_id: number | null;
  imei: string;
  quantity: number;
  unit_price: number;
  available_qty: number;
}

const makeKey = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const ReturnsPage: React.FC = () => {
  const { api, settings, lang, t, toast, openPrint } = useApp();
  const [returns, setReturns] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [workflow, setWorkflow] = useState<ReturnWorkflow>('sale_return');
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  // Sale detail (for Customer Return & Customer Exchange)
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [saleDetail, setSaleDetail] = useState<{ sale: any; items: any[]; payments: any[] } | null>(null);
  const [saleSelection, setSaleSelection] = useState<Record<number, { qty: number; condition: 'good' | 'damaged' }>>({});

  // Replacement items (Customer Exchange)
  const [repSearch, setRepSearch] = useState('');
  const [repLines, setRepLines] = useState<ReplacementLine[]>([]);
  const [imeiPickerProd, setImeiPickerProd] = useState<any | null>(null);
  const [imeiOptions, setImeiOptions] = useState<any[]>([]);

  // Purchase detail (for Supplier Return)
  const [selectedPurchaseId, setSelectedPurchaseId] = useState('');
  const [purchaseDetail, setPurchaseDetail] = useState<{ purchase: any; items: any[] } | null>(null);
  const [purchaseSelection, setPurchaseSelection] = useState<Record<number, number>>({});
  const [cashReceived, setCashReceived] = useState('0');

  // Shared
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');

  const load = useCallback(async () => {
    try {
      const [r, s, p, pr] = await Promise.all([
        api('/api/returns'),
        api('/api/sales'),
        api('/api/purchases').catch(() => []),
        api('/api/products?active_only=1').catch(() => []),
      ]);
      setReturns(r);
      setSales(s.filter((x: any) => x.status !== 'cancelled'));
      setPurchases(p.filter((x: any) => x.status !== 'cancelled'));
      setProducts(pr);
    } catch {
      // handled
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const openWorkflow = (wf: ReturnWorkflow) => {
    setWorkflow(wf);
    setIdempotencyKey(makeKey(wf === 'sale_return' ? 'ret' : wf === 'exchange' ? 'exc' : 'srt'));
    setSelectedSaleId('');
    setSaleDetail(null);
    setSaleSelection({});
    setRepLines([]);
    setRepSearch('');
    setSelectedPurchaseId('');
    setPurchaseDetail(null);
    setPurchaseSelection({});
    setCashReceived('0');
    setReason('');
    setRefundMethod('cash');
    setSubmitting(false);
    setShowModal(true);
  };

  const loadSaleDetail = async (id: string) => {
    setSelectedSaleId(id);
    if (!id) {
      setSaleDetail(null);
      setSaleSelection({});
      return;
    }
    try {
      const res = await api(`/api/sales/${id}`);
      setSaleDetail(res);
      const sel: Record<number, { qty: number; condition: 'good' | 'damaged' }> = {};
      res.items.forEach((it: any) => {
        sel[it.id] = { qty: 0, condition: 'good' };
      });
      setSaleSelection(sel);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load sale', 'error');
    }
  };

  const loadPurchaseDetail = async (id: string) => {
    setSelectedPurchaseId(id);
    if (!id) {
      setPurchaseDetail(null);
      setPurchaseSelection({});
      return;
    }
    try {
      const res = await api(`/api/purchases/${id}`);
      setPurchaseDetail(res);
      const sel: Record<number, number> = {};
      res.items.forEach((it: any) => {
        sel[it.id] = 0;
      });
      setPurchaseSelection(sel);
      setCashReceived('0');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load purchase', 'error');
    }
  };

  // Net discounted unit price preview (matches server prorated sale_discount formula)
  const saleNetUnitMap = useMemo(() => {
    const map: Record<number, number> = {};
    if (!saleDetail) return map;
    const saleDisc = Number(saleDetail.sale.sale_discount) || 0;
    const totalLineNet = saleDetail.items.reduce(
      (acc: number, it: any) => acc + (Number(it.unit_price) * Number(it.quantity) - (Number(it.discount) || 0)),
      0
    );
    const ratio = totalLineNet > 0 && saleDisc > 0 ? Math.min(1, Math.max(0, saleDisc / totalLineNet)) : 0;
    saleDetail.items.forEach((it: any) => {
      const lineNet = Number(it.unit_price) * Number(it.quantity) - (Number(it.discount) || 0);
      const grossUnit = Number(it.quantity) > 0 ? lineNet / Number(it.quantity) : 0;
      map[it.id] = round2(grossUnit * (1 - ratio));
    });
    return map;
  }, [saleDetail]);

  const saleReturnSummary = useMemo(() => {
    if (!saleDetail) return { totalRefund: 0, actualPaid: 0, priorRefunded: 0, remainingBalance: 0, debtApplied: 0, actualRefundDue: 0 };
    const totalRefund = round2(
      saleDetail.items.reduce((acc: number, it: any) => {
        const qty = saleSelection[it.id]?.qty || 0;
        return acc + qty * (saleNetUnitMap[it.id] ?? 0);
      }, 0)
    );
    const paySum = (saleDetail.payments || []).reduce((acc: number, p: any) => acc + (Number(p.amount) || 0), 0);
    const actualPaid = round2(Math.max(paySum, Number(saleDetail.sale.paid_amount) || 0));
    const priorRefunded = round2(
      returns
        .filter((r) => r.original_sale_id === saleDetail.sale.id && (r.type === 'sale_return' || r.type === 'exchange'))
        .reduce((acc, r) => acc + (Number(r.actual_refunded) || 0), 0)
    );
    const remainingBalance = Math.max(0, round2(Number(saleDetail.sale.remaining_balance) || 0));
    const debtApplied = round2(Math.min(totalRefund, remainingBalance));
    const maxRefundable = Math.max(0, round2(actualPaid - priorRefunded));
    const actualRefundDue = round2(Math.min(Math.max(0, totalRefund - debtApplied), maxRefundable));
    return { totalRefund, actualPaid, priorRefunded, remainingBalance, debtApplied, actualRefundDue };
  }, [saleDetail, saleSelection, saleNetUnitMap, returns]);

  const exchangeSummary = useMemo(() => {
    const returnTotal = saleReturnSummary.totalRefund;
    const exchangeTotal = round2(repLines.reduce((acc, l) => acc + l.unit_price * l.quantity, 0));
    const diff = round2(exchangeTotal - returnTotal);
    return { returnTotal, exchangeTotal, diff };
  }, [saleReturnSummary.totalRefund, repLines]);

  const supplierSummary = useMemo(() => {
    if (!purchaseDetail) return { totalReturnValue: 0, remainingBalance: 0, debtApplied: 0, maxCashRefund: 0 };
    const totalReturnValue = round2(
      purchaseDetail.items.reduce((acc: number, it: any) => {
        const qty = purchaseSelection[it.id] || 0;
        return acc + qty * (Number(it.unit_cost) || 0);
      }, 0)
    );
    const remainingBalance = Math.max(0, round2(Number(purchaseDetail.purchase.remaining_balance) || 0));
    const debtApplied = round2(Math.min(totalReturnValue, remainingBalance));
    const maxCashRefund = Math.max(0, round2(totalReturnValue - debtApplied));
    return { totalReturnValue, remainingBalance, debtApplied, maxCashRefund };
  }, [purchaseDetail, purchaseSelection]);

  const filteredRepProducts = useMemo(() => {
    const q = repSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return [p.name, p.brand, p.barcode, p.category_name].filter(Boolean).join(' ').toLowerCase().includes(q);
      })
      .slice(0, 20);
  }, [products, repSearch]);

  const addReplacement = async (prod: any, device?: any) => {
    if (prod.product_type === 'phone' && !device) {
      try {
        const devs = await api(`/api/devices?product_id=${prod.id}&status=in_stock`);
        if (devs.length > 0) {
          setImeiPickerProd(prod);
          setImeiOptions(devs);
          return;
        }
      } catch {
        // fall through
      }
    }
    const key = device ? `dev-${device.id}` : `prd-${prod.id}`;
    setRepLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        if (device) return prev;
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          product_id: prod.id,
          name: device ? `${prod.name} (${device.imei})` : prod.name,
          product_type: prod.product_type,
          brand: prod.product_type === 'accessory' ? '' : prod.brand || '',
          device_id: device?.id ?? null,
          imei: device?.imei ?? '',
          quantity: 1,
          unit_price: Number(device?.selling_price || prod.selling_price) || 0,
          available_qty: Number(prod.quantity) || 0,
        },
      ];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    try {
      if (workflow === 'sale_return') {
        const items = Object.entries(saleSelection)
          .filter(([, v]) => v.qty > 0)
          .map(([saleItemId, v]) => ({
            sale_item_id: Number(saleItemId),
            quantity: v.qty,
            condition: v.condition,
          }));
        if (!selectedSaleId || items.length === 0) {
          toast('Select a sale and at least one item quantity to return.', 'error');
          return;
        }
        setSubmitting(true);
        const created = await api('/api/returns', {
          method: 'POST',
          body: JSON.stringify({
            original_sale_id: Number(selectedSaleId),
            type: 'sale_return',
            reason: reason.trim(),
            refund_method: refundMethod,
            idempotency_key: idempotencyKey,
            items,
          }),
        });
        toast(`Return ${created.return_no} processed.`, 'success');
      } else if (workflow === 'exchange') {
        const returnItems = Object.entries(saleSelection)
          .filter(([, v]) => v.qty > 0)
          .map(([saleItemId, v]) => ({
            sale_item_id: Number(saleItemId),
            quantity: v.qty,
            condition: v.condition,
          }));
        if (!selectedSaleId || returnItems.length === 0 || repLines.length === 0) {
          toast('Select an original sale, returned item(s), and replacement item(s).', 'error');
          return;
        }
        setSubmitting(true);
        const created = await api('/api/returns/exchange', {
          method: 'POST',
          body: JSON.stringify({
            original_sale_id: Number(selectedSaleId),
            return_items: returnItems,
            replacement_items: repLines.map((l) => ({
              product_id: l.product_id,
              device_id: l.device_id,
              quantity: l.quantity,
              unit_price: l.unit_price,
            })),
            payment_method: refundMethod === 'debt_adjust' ? 'none' : refundMethod,
            reason: reason.trim() || 'Customer exchange',
            idempotency_key: idempotencyKey,
          }),
        });
        toast(`Exchange ${created?.return?.return_no || ''} processed.`, 'success');
      } else {
        const items = Object.entries(purchaseSelection)
          .filter(([, qty]) => qty > 0)
          .map(([purchaseItemId, quantity]) => ({
            purchase_item_id: Number(purchaseItemId),
            quantity,
          }));
        if (!selectedPurchaseId || items.length === 0) {
          toast('Select a purchase invoice and at least one item quantity.', 'error');
          return;
        }
        const cashAmt = Math.min(supplierSummary.maxCashRefund, Math.max(0, Number(cashReceived) || 0));
        setSubmitting(true);
        const created = await api('/api/returns/supplier', {
          method: 'POST',
          body: JSON.stringify({
            original_purchase_id: Number(selectedPurchaseId),
            items,
            cash_received: cashAmt,
            reason: reason.trim() || 'Supplier return',
            idempotency_key: idempotencyKey,
          }),
        });
        toast(`Supplier return ${created.return_no} processed.`, 'success');
      }

      setShowModal(false);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Return failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <RotateCcw className={`w-5 h-5 ${SECTION_ACCENTS.returns.icon}`} />
          <h2 className="text-xl font-bold text-slate-900">{t('nav_returns')}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openWorkflow('sale_return')}
            className="flex items-center gap-1.5 px-3 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-medium rounded-lg"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t('customerReturn')}</span>
          </button>
          <button
            onClick={() => openWorkflow('exchange')}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-medium rounded-lg"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>{t('customerExchange')}</span>
          </button>
          <button
            onClick={() => openWorkflow('purchase_return')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-medium rounded-lg"
          >
            <Truck className="w-4 h-4" />
            <span>{t('supplierReturn')}</span>
          </button>
        </div>
      </div>

      {/* Returns History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('invoiceNo')}</th>
                <th className="px-4 py-2.5 text-start">{t('type')}</th>
                <th className="px-4 py-2.5 text-start">{t('originalInvoice')}</th>
                <th className="px-4 py-2.5 text-start">{t('customer')} / {t('supplier')}</th>
                <th className="px-4 py-2.5 text-start">{t('reason')}</th>
                <th className="px-4 py-2.5 text-end">{t('debtAppliedFirst')}</th>
                <th className="px-4 py-2.5 text-end">{t('amount')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">{t('noData')}</td>
                </tr>
              ) : (
                returns.map((r) => {
                  const isSupplier = r.type === 'purchase_return';
                  const isExchange = r.type === 'exchange';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono-num text-xs">
                        <div className="font-semibold">{r.return_no}</div>
                        <div className="text-slate-500">{formatDateTime(r.created_at, lang).date}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded font-medium ${
                            isSupplier
                              ? 'bg-green-50 text-green-700'
                              : isExchange
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-orange-50 text-orange-700'
                          }`}
                        >
                          {t(`returnType_${r.type}`)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono-num text-xs">{r.original_invoice_no}</td>
                      <td className="px-4 py-2.5">{r.party_name}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        <div>{r.reason}</div>
                        <div className="text-[11px] text-slate-400">
                          {(r.items || []).map((i: any) => `${i.item_name} ×${i.quantity}`).join(' · ')}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num text-xs text-amber-700">
                        {Number(r.debt_applied) > 0 ? formatMoney(r.debt_applied, settings.currency, lang) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num">
                        <div className={`font-bold ${isSupplier ? 'text-green-700' : 'text-red-700'}`}>
                          {formatMoney(r.total_refund, settings.currency, lang)}
                        </div>
                        {Number(r.actual_refunded) > 0 && (
                          <div className="text-[10px] text-slate-500">
                            {r.refund_method}: {formatMoney(r.actual_refunded, settings.currency, lang)}
                          </div>
                        )}
                        {isExchange && Number(r.exchange_diff) !== 0 && (
                          <div className="text-[10px] text-blue-700">
                            Δ {formatMoney(r.exchange_diff, settings.currency, lang)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <button
                          onClick={() =>
                            openPrint({
                              docType: 'return',
                              title: t(`returnType_${r.type}`),
                              docNo: r.return_no,
                              date: r.created_at,
                              partyLabel: isSupplier ? t('supplier') : t('customer'),
                              partyName: r.party_name,
                              metaFields: [
                                { label: isSupplier ? t('originalPurchase') : t('originalInvoice'), value: r.original_invoice_no },
                                { label: t('refundMethod'), value: r.refund_method },
                              ],
                              items: (r.items || []).map((i: any) => ({
                                name: i.item_name,
                                meta: isSupplier ? t('supplierReturn') : i.condition === 'good' ? t('conditionGood') : t('conditionDamaged'),
                                qty: i.quantity,
                                unitPrice: i.unit_price,
                                total: i.quantity * i.unit_price,
                              })),
                              totals: [
                                ...(Number(r.debt_applied) > 0
                                  ? [{ label: t('debtAppliedFirst'), value: formatMoney(r.debt_applied, settings.currency, lang) }]
                                  : []),
                                { label: t('total'), value: formatMoney(r.total_refund, settings.currency, lang), bold: true },
                              ],
                            })
                          }
                          className="p-1.5 rounded hover:bg-slate-200"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unified Modal with 3 Clear Workflows */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={
          workflow === 'sale_return'
            ? t('customerReturn')
            : workflow === 'exchange'
              ? t('customerExchange')
              : t('supplierReturn')
        }
        size="xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {/* Workflow Switcher */}
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
            {([
              ['sale_return', t('customerReturn'), SECTION_ACCENTS.returns.tabActive],
              ['exchange', t('customerExchange'), SECTION_ACCENTS.phones.tabActive],
              ['purchase_return', t('supplierReturn'), SECTION_ACCENTS.purchases.tabActive],
            ] as const).map(([wf, label, activeCls]) => (
              <button
                key={wf}
                type="button"
                onClick={() => openWorkflow(wf)}
                className={`px-3 py-1.5 rounded-md transition-colors ${workflow === wf ? activeCls : 'text-slate-600'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* A & B: Customer Return / Customer Exchange */}
          {(workflow === 'sale_return' || workflow === 'exchange') && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('originalInvoice')} *</label>
                  <select
                    required
                    value={selectedSaleId}
                    onChange={(e) => loadSaleDetail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">—</option>
                    {sales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.invoice_no} — {s.customer_name} ({formatMoney(s.total, settings.currency, lang)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('refundMethod')}</label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="cash">{t('cash')}</option>
                    <option value="card">{t('card')}</option>
                    <option value="transfer">{t('transferMethod')}</option>
                    <option value="store_credit">{t('storeCredit')}</option>
                    {workflow === 'sale_return' && <option value="debt_adjust">{t('debtAdjust')}</option>}
                    <option value="none">{t('noRefund')}</option>
                  </select>
                </div>
              </div>

              {saleDetail && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                  <div>
                    <div className="text-slate-500">{t('saleTotal')}</div>
                    <div className="font-mono-num font-semibold">{formatMoney(saleDetail.sale.total, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('paid')}</div>
                    <div className="font-mono-num font-semibold text-emerald-700">{formatMoney(saleReturnSummary.actualPaid, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('remaining')}</div>
                    <div className="font-mono-num font-semibold text-amber-700">{formatMoney(saleReturnSummary.remainingBalance, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('priorRefunded')}</div>
                    <div className="font-mono-num font-semibold">{formatMoney(saleReturnSummary.priorRefunded, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('discount')}</div>
                    <div className="font-mono-num font-semibold">{formatMoney(saleDetail.sale.sale_discount || 0, settings.currency, lang)}</div>
                  </div>
                </div>
              )}

              {saleDetail && saleDetail.items.length > 0 && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {saleDetail.items.map((it: any) => {
                    const maxRet = Math.max(0, Number(it.quantity) - Number(it.returned_qty || 0));
                    const netUnit = saleNetUnitMap[it.id] ?? 0;
                    return (
                      <div key={it.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {it.product_name} {it.imei ? <span className="font-mono-num text-slate-500">({it.imei})</span> : null}
                          </div>
                          <div className="text-slate-500">
                            {t('qty')}: {it.quantity} · {t('returnedQty')}: {it.returned_qty || 0} · Max: {maxRet} · {t('netUnitPrice')}:{' '}
                            <span className="font-mono-num font-semibold">{formatMoney(netUnit, settings.currency, lang)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={maxRet}
                            disabled={maxRet === 0}
                            value={saleSelection[it.id]?.qty ?? 0}
                            onChange={(e) =>
                              setSaleSelection((prev) => ({
                                ...prev,
                                [it.id]: {
                                  ...prev[it.id],
                                  qty: Math.min(maxRet, Math.max(0, Number(e.target.value) || 0)),
                                },
                              }))
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono-num text-center"
                          />
                          <select
                            value={saleSelection[it.id]?.condition || 'good'}
                            onChange={(e) =>
                              setSaleSelection((prev) => ({
                                ...prev,
                                [it.id]: { ...prev[it.id], condition: e.target.value as 'good' | 'damaged' },
                              }))
                            }
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="good">{t('conditionGood')}</option>
                            <option value="damaged">{t('conditionDamaged')}</option>
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Replacement Items Picker (Exchange workflow ONLY) */}
              {workflow === 'exchange' && (
                <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3 space-y-2.5">
                  <div className="text-xs font-semibold text-blue-900">{t('replacementItems')}</div>
                  <input
                    value={repSearch}
                    onChange={(e) => setRepSearch(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
                    {filteredRepProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addReplacement(p)}
                        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-blue-50 text-start"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {p.product_type !== 'accessory' && p.brand && <BrandLogo brand={p.brand} size="xs" />}
                          <span className="truncate font-medium text-slate-900">{p.name}</span>
                          <span className="text-[10px] text-slate-400">({t('available')}: {p.quantity})</span>
                        </span>
                        <span className="font-mono-num font-semibold text-blue-700 shrink-0">
                          {formatMoney(p.selling_price, settings.currency, lang)}
                        </span>
                      </button>
                    ))}
                  </div>
                  {repLines.length > 0 && (
                    <div className="border border-blue-200 bg-white rounded-lg divide-y divide-slate-100">
                      {repLines.map((l) => (
                        <div key={l.key} className="p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-900 truncate flex-1">{l.name}</span>
                          <input
                            type="number"
                            min={1}
                            disabled={Boolean(l.device_id)}
                            value={l.quantity}
                            onChange={(e) =>
                              setRepLines((prev) =>
                                prev.map((x) => (x.key === l.key ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                              )
                            }
                            className="w-14 px-1.5 py-1 border border-slate-300 rounded text-center font-mono-num"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={l.unit_price}
                            onChange={(e) =>
                              setRepLines((prev) =>
                                prev.map((x) => (x.key === l.key ? { ...x, unit_price: Math.max(0, Number(e.target.value) || 0) } : x))
                              )
                            }
                            className="w-24 px-1.5 py-1 border border-slate-300 rounded text-end font-mono-num"
                          />
                          <button
                            type="button"
                            onClick={() => setRepLines((prev) => prev.filter((x) => x.key !== l.key))}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Live Breakdown */}
              {saleDetail && workflow === 'sale_return' && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-orange-700">{t('total')}</div>
                    <div className="font-mono-num font-bold text-sm">{formatMoney(saleReturnSummary.totalRefund, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-amber-700">{t('debtAppliedFirst')}</div>
                    <div className="font-mono-num font-bold text-sm text-amber-800">{formatMoney(saleReturnSummary.debtApplied, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-orange-800">{t('actualRefundDue')}</div>
                    <div className="font-mono-num font-bold text-sm text-red-700">{formatMoney(saleReturnSummary.actualRefundDue, settings.currency, lang)}</div>
                  </div>
                </div>
              )}

              {saleDetail && workflow === 'exchange' && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-600">{t('customerReturn')}</div>
                    <div className="font-mono-num font-bold text-sm">{formatMoney(exchangeSummary.returnTotal, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-600">{t('replacementItems')}</div>
                    <div className="font-mono-num font-bold text-sm">{formatMoney(exchangeSummary.exchangeTotal, settings.currency, lang)}</div>
                  </div>
                  <div>
                    <div className="text-blue-800">
                      {exchangeSummary.diff > 0
                        ? t('customerPays')
                        : exchangeSummary.diff < 0
                          ? t('shopRefunds')
                          : t('evenExchange')}
                    </div>
                    <div className={`font-mono-num font-bold text-sm ${exchangeSummary.diff > 0 ? 'text-emerald-700' : exchangeSummary.diff < 0 ? 'text-red-700' : 'text-slate-800'}`}>
                      {formatMoney(Math.abs(exchangeSummary.diff), settings.currency, lang)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* C: Supplier Return */}
          {workflow === 'purchase_return' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t('originalPurchase')} *</label>
                <select
                  required
                  value={selectedPurchaseId}
                  onChange={(e) => loadPurchaseDetail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">—</option>
                  {purchases.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.invoice_no} — {p.supplier_name || '—'} ({formatMoney(p.total, settings.currency, lang)})
                    </option>
                  ))}
                </select>
              </div>

              {purchaseDetail && (
                <>
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                    <div>
                      <div className="text-slate-500">{t('total')}</div>
                      <div className="font-mono-num font-semibold">{formatMoney(purchaseDetail.purchase.total, settings.currency, lang)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('paid')}</div>
                      <div className="font-mono-num font-semibold text-emerald-700">{formatMoney(purchaseDetail.purchase.paid_amount, settings.currency, lang)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('remaining')}</div>
                      <div className="font-mono-num font-semibold text-amber-700">{formatMoney(purchaseDetail.purchase.remaining_balance, settings.currency, lang)}</div>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {purchaseDetail.items.map((it: any) => {
                      const leftOnBill = Math.max(0, Number(it.quantity) - Number(it.returned_qty || 0));
                      const avail = Math.max(0, Number(it.available_qty ?? leftOnBill));
                      const maxRet = Math.min(leftOnBill, avail);
                      return (
                        <div key={it.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-semibold text-slate-900">{it.item_name}</div>
                            <div className="text-slate-500">
                              {t('qty')}: {it.quantity} · {t('returnedQty')}: {it.returned_qty || 0} · {t('available')}: {avail} · Max: {maxRet} ·{' '}
                              <span className="font-mono-num">{formatMoney(it.unit_cost, settings.currency, lang)}</span>
                            </div>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={maxRet}
                            disabled={maxRet === 0}
                            value={purchaseSelection[it.id] ?? 0}
                            onChange={(e) =>
                              setPurchaseSelection((prev) => ({
                                ...prev,
                                [it.id]: Math.min(maxRet, Math.max(0, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-20 px-2 py-1 border border-slate-300 rounded font-mono-num text-center"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-green-50 border border-green-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
                    <div>
                      <div className="text-green-800">{t('supplierBalanceApplied')}</div>
                      <div className="font-mono-num font-bold text-sm text-amber-800">
                        {formatMoney(supplierSummary.debtApplied, settings.currency, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="text-green-800">{t('maxCashRefund')}</div>
                      <div className="font-mono-num font-bold text-sm text-green-900">
                        {formatMoney(supplierSummary.maxCashRefund, settings.currency, lang)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-green-900 mb-1">
                        {t('cashReceivedFromSupplier')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={supplierSummary.maxCashRefund}
                        step="0.01"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-green-300 rounded-lg bg-white font-mono-num"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('reason')} *</label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 text-white rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t('confirm')}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* IMEI Picker for Phone Replacement */}
      <Modal
        open={Boolean(imeiPickerProd)}
        onClose={() => setImeiPickerProd(null)}
        title={`${t('selectImei')} — ${imeiPickerProd?.name || ''}`}
      >
        <div className="divide-y divide-slate-100">
          {imeiOptions.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                addReplacement(imeiPickerProd, d);
                setImeiPickerProd(null);
              }}
              className="w-full py-2.5 px-2 flex items-center justify-between hover:bg-blue-50 rounded-lg text-start text-sm"
            >
              <div>
                <div className="font-mono-num font-semibold">{d.imei}</div>
                {d.imei2 && <div className="font-mono-num text-xs text-slate-500">{d.imei2}</div>}
              </div>
              <span className="font-mono-num font-bold text-blue-700">
                {formatMoney(d.selling_price || imeiPickerProd?.selling_price || 0, settings.currency, lang)}
              </span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
};
