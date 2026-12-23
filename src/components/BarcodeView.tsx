import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer, X } from 'lucide-react';
import { type LabelItem, useApp } from '../context/AppContext.tsx';
import { formatMoney } from '../i18n/index.ts';

export const BarcodeSvg: React.FC<{
  value: string;
  format?: 'EAN13' | 'EAN8' | 'CODE128';
  height?: number;
  width?: number;
  displayValue?: boolean;
  fontSize?: number;
  className?: string;
}> = ({ value, format = 'CODE128', height = 38, width = 1.5, displayValue = true, fontSize = 11, className }) => {
  const ref = useRef<SVGSVGElement | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!ref.current || !value) return;
    setError(false);
    try {
      const safeFormat =
        format === 'EAN13' && /^\d{12,13}$/.test(value)
          ? 'EAN13'
          : format === 'EAN8' && /^\d{7,8}$/.test(value)
            ? 'EAN8'
            : 'CODE128';
      JsBarcode(ref.current, value, {
        format: safeFormat,
        height,
        width,
        displayValue,
        fontSize,
        margin: 2,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      try {
        JsBarcode(ref.current, value, {
          format: 'CODE128',
          height,
          width,
          displayValue,
          fontSize,
          margin: 2,
          background: '#ffffff',
          lineColor: '#000000',
        });
      } catch {
        setError(true);
      }
    }
  }, [value, format, height, width, displayValue, fontSize]);

  if (!value || error) {
    return <span className="font-mono-num text-xs text-slate-500">{value || '-'}</span>;
  }

  return <svg ref={ref} className={className || 'max-w-full h-auto'} />;
};

const LABEL_SIZES: Record<string, { label: string; widthMm: number; heightMm: number }> = {
  '40x30': { label: '40 × 30 mm', widthMm: 40, heightMm: 30 },
  '50x25': { label: '50 × 25 mm', widthMm: 50, heightMm: 25 },
  '58x40': { label: '58 × 40 mm', widthMm: 58, heightMm: 40 },
  A4: { label: 'A4 Sheet Grid', widthMm: 63, heightMm: 32 },
};

export const LabelPrintModal: React.FC = () => {
  const { labelItems, closeLabelPrint, settings, lang, t } = useApp();
  const [labelSize, setLabelSize] = useState(settings.default_label_size || '50x25');
  const [showName, setShowName] = useState(Boolean(settings.label_show_name ?? true));
  const [showPrice, setShowPrice] = useState(Boolean(settings.label_show_price ?? true));
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (labelItems) {
      setLabelSize(settings.default_label_size || '50x25');
      setShowName(Boolean(settings.label_show_name ?? true));
      setShowPrice(Boolean(settings.label_show_price ?? true));
      const m: Record<string, number> = {};
      labelItems.forEach((it) => {
        m[it.barcode] = it.copies || 1;
      });
      setCopiesMap(m);
    }
  }, [labelItems, settings.default_label_size, settings.label_show_name, settings.label_show_price]);

  if (!labelItems || labelItems.length === 0) return null;

  const size = LABEL_SIZES[labelSize] || LABEL_SIZES['50x25'];
  const expanded: LabelItem[] = [];
  for (const item of labelItems) {
    const count = Math.max(1, Math.min(200, copiesMap[item.barcode] ?? item.copies ?? 1));
    for (let i = 0; i < count; i++) expanded.push(item);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4 no-print-bg">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 no-print">
          <h3 className="text-base font-semibold text-slate-900">{t('printLabels')}</h3>
          <button
            onClick={closeLabelPrint}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-4 text-sm no-print">
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">{t('labelSize')}:</label>
            <select
              value={labelSize}
              onChange={(e) => setLabelSize(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {Object.entries(LABEL_SIZES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
            <span>{t('name')}</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
            <span>{t('sellingPrice')}</span>
          </label>
        </div>

        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap gap-3 no-print">
          {labelItems.map((it) => (
            <div key={it.barcode} className="flex items-center gap-2 text-xs bg-slate-100 px-3 py-1.5 rounded-lg">
              <span className="font-medium text-slate-800 max-w-[160px] truncate">{it.name}</span>
              <input
                type="number"
                min={1}
                max={200}
                value={copiesMap[it.barcode] ?? 1}
                onChange={(e) =>
                  setCopiesMap((prev) => ({
                    ...prev,
                    [it.barcode]: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className="w-16 px-2 py-0.5 border border-slate-300 rounded bg-white text-center tabular-nums"
              />
            </div>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-6 bg-slate-100">
          <div
            id="ar-print-root"
            className={
              labelSize === 'A4'
                ? 'grid grid-cols-3 gap-2 bg-white p-4 mx-auto max-w-[210mm]'
                : 'flex flex-wrap gap-2 justify-center'
            }
          >
            {expanded.map((item, idx) => (
              <div
                key={`${item.barcode}-${idx}`}
                style={{
                  width: `${size.widthMm}mm`,
                  minHeight: `${size.heightMm}mm`,
                  pageBreakInside: 'avoid',
                }}
                className="bg-white border border-dashed border-slate-300 print:border-transparent p-1.5 flex flex-col items-center justify-center text-center overflow-hidden"
              >
                <div className="text-[8px] font-bold text-slate-700 leading-tight truncate w-full">
                  {settings.store_name || 'PIPO mobilePOS'}
                </div>
                {showName && (
                  <div className="text-[9px] font-semibold text-slate-900 leading-tight truncate w-full mt-0.5">
                    {item.name}
                  </div>
                )}
                <BarcodeSvg
                  value={item.barcode}
                  format={item.format}
                  height={labelSize === '40x30' ? 26 : 32}
                  width={1.15}
                  fontSize={9}
                />
                {showPrice && (
                  <div className="w-full text-center text-[9px] font-mono-num font-bold text-slate-900 mt-0.5">
                    {formatMoney(item.price, settings.currency, lang)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-white no-print">
          <button
            onClick={closeLabelPrint}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            {t('close')}
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            <Printer className="w-4 h-4" />
            <span>
              {t('print')} ({expanded.length})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
