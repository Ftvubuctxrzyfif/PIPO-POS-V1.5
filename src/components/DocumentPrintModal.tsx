import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime, formatMoney } from '../i18n/index.ts';
import { BarcodeSvg } from './BarcodeView.tsx';

export const DocumentPrintModal: React.FC = () => {
  const { printDoc, closePrint, settings, lang, dir, t } = useApp();
  const [paperSize, setPaperSize] = useState<'58mm' | '80mm' | 'A4'>(
    printDoc?.paperSize || settings.default_paper_size || '80mm'
  );

  useEffect(() => {
    if (printDoc) {
      setPaperSize(printDoc.paperSize || settings.default_paper_size || '80mm');
    }
  }, [printDoc, settings.default_paper_size]);

  if (!printDoc) return null;

  const isThermal = paperSize === '58mm' || paperSize === '80mm';
  const widthClass = paperSize === '58mm' ? 'w-[58mm] text-[10px]' : paperSize === '80mm' ? 'w-[80mm] text-[11px]' : 'w-full max-w-[210mm] text-[12px]';
  const { date, time } = formatDateTime(printDoc.date, lang);

  const handlePrint = async () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/60 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 no-print">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-semibold text-slate-900">{printDoc.title}</h3>
            <span className="font-mono-num text-xs text-slate-500">{printDoc.docNo}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(['58mm', '80mm', 'A4'] as const).map((sz) => (
                <button
                  key={sz}
                  onClick={() => setPaperSize(sz)}
                  className={`px-2.5 py-1 rounded font-medium ${
                    paperSize === sz ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
            <button onClick={closePrint} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6 bg-slate-100 flex justify-center">
          <div
            id="ar-print-root"
            dir={dir}
            className={`bg-white text-slate-950 shadow-sm border border-slate-200 ${widthClass} ${
              isThermal ? 'p-3' : 'p-8'
            }`}
          >
            {/* Store Header — NEVER missing store name, date, or doc number */}
            <div className={`flex flex-col ${isThermal ? 'items-center text-center' : 'items-center text-center'} border-b border-dashed border-slate-400 pb-3 mb-3`}>
              <img
                src={settings.store_logo || '/icon.png'}
                alt={settings.store_name || 'PIPO mobilePOS'}
                className={`${isThermal ? 'h-10' : 'h-14'} w-auto object-contain rounded-lg mb-1.5`}
              />
              <div className={`${isThermal ? 'text-sm' : 'text-xl'} font-bold tracking-tight`}>
                {settings.store_name || 'PIPO mobilePOS'}
              </div>
              {settings.store_address && <div className="text-[0.9em] text-slate-700">{settings.store_address}</div>}
              {(settings.store_phone || settings.store_email) && (
                <div className="text-[0.88em] text-slate-700 font-mono-num">
                  {[settings.store_phone, settings.store_email].filter(Boolean).join(' · ')}
                </div>
              )}
              {settings.store_tax_id && (
                <div className="text-[0.82em] text-slate-600 font-mono-num">{settings.store_tax_id}</div>
              )}
              {settings.store_extra_info && (
                <div className="text-[0.82em] text-slate-600">{settings.store_extra_info}</div>
              )}
            </div>

            {/* Document Title & Metadata */}
            <div className="text-center font-bold uppercase tracking-wide border-b border-slate-300 pb-1.5 mb-2.5">
              {printDoc.title}
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[0.9em] mb-3">
              <div>
                <span className="text-slate-500">{t('invoiceNo')}: </span>
                <span className="font-mono-num font-semibold">{printDoc.docNo}</span>
              </div>
              <div className="text-end">
                <span className="text-slate-500">{t('date')}: </span>
                <span className="font-mono-num">
                  {date} {time}
                </span>
              </div>
              {printDoc.partyName && (
                <div>
                  <span className="text-slate-500">{printDoc.partyLabel || t('customer')}: </span>
                  <span className="font-semibold">{printDoc.partyName}</span>
                </div>
              )}
              {printDoc.partyPhone && (
                <div className="text-end">
                  <span className="text-slate-500">{t('phone')}: </span>
                  <span className="font-mono-num">{printDoc.partyPhone}</span>
                </div>
              )}
              {printDoc.partyAddress && (
                <div className="col-span-2">
                  <span className="text-slate-500">{t('address')}: </span>
                  <span>{printDoc.partyAddress}</span>
                </div>
              )}
              {printDoc.staffName && (
                <div className="col-span-2">
                  <span className="text-slate-500">{t('responsible')}: </span>
                  <span>{printDoc.staffName}</span>
                </div>
              )}
              {printDoc.metaFields?.map((mf, i) => (
                <div key={i} className={isThermal ? 'col-span-2 flex justify-between' : ''}>
                  <span className="text-slate-500">{mf.label}: </span>
                  <span className="font-medium font-mono-num">{mf.value}</span>
                </div>
              ))}
            </div>

            {/* Line Items Table */}
            {printDoc.items && printDoc.items.length > 0 && (
              <table className="w-full border-collapse border-t border-b border-slate-400 text-[0.9em] mb-3">
                <thead>
                  <tr className="border-b border-slate-300 text-start">
                    <th className="py-1.5 text-start font-semibold">{t('name')}</th>
                    <th className="py-1.5 text-center font-semibold">{t('qty')}</th>
                    <th className="py-1.5 text-end font-semibold">{t('price')}</th>
                    <th className="py-1.5 text-end font-semibold">{t('total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {printDoc.items.map((item, idx) => (
                    <tr key={idx} className="border-b border-dashed border-slate-200 last:border-b-0">
                      <td className="py-1.5 pe-1">
                        <div className="font-medium leading-tight">{item.name}</div>
                        {item.meta && (
                          <div className="text-[0.82em] text-slate-600 font-mono-num">{item.meta}</div>
                        )}
                        {item.discount ? (
                          <div className="text-[0.8em] text-slate-600">
                            {t('discount')}: -{formatMoney(item.discount, settings.currency, lang)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-1.5 text-center font-mono-num">{item.qty}</td>
                      <td className="py-1.5 text-end font-mono-num whitespace-nowrap">
                        {item.unitPrice.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', {
                          minimumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-1.5 text-end font-mono-num font-semibold whitespace-nowrap">
                        {item.total.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', {
                          minimumFractionDigits: 2,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Totals Block */}
            {printDoc.totals && printDoc.totals.length > 0 && (
              <div className="space-y-1 text-[0.95em] border-b border-dashed border-slate-400 pb-3 mb-3">
                {printDoc.totals.map((row, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between ${
                      row.bold ? 'text-[1.15em] font-bold border-t border-slate-300 pt-1.5 mt-1' : ''
                    }`}
                  >
                    <span>{row.label}</span>
                    <span className="font-mono-num">{row.value}</span>
                  </div>
                ))}
              </div>
            )}

            {printDoc.notes && (
              <div className="text-[0.86em] text-slate-700 mb-2 whitespace-pre-wrap">
                <span className="font-semibold">{t('notes')}: </span>
                {printDoc.notes}
              </div>
            )}

            {printDoc.warrantyText && (
              <div className="text-[0.85em] border border-slate-300 rounded p-2 mb-2 bg-slate-50">
                <span className="font-semibold">{t('nav_warranties')}: </span>
                {printDoc.warrantyText}
              </div>
            )}

            {/* Document Barcode for quick re-lookup */}
            <div className="flex flex-col items-center my-2">
              <BarcodeSvg value={printDoc.docNo} format="CODE128" height={28} width={1.2} fontSize={9} />
            </div>

            {/* Footer & Policies */}
            <div className="text-center text-[0.8em] text-slate-600 space-y-1 border-t border-dashed border-slate-300 pt-2">
              {settings.return_policy && <div>{settings.return_policy}</div>}
              {settings.warranty_policy && <div>{settings.warranty_policy}</div>}
              {settings.receipt_footer && (
                <div className="font-semibold text-slate-800 pt-1">{settings.receipt_footer}</div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-white no-print">
          <button
            onClick={closePrint}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            {t('close')}
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            <Printer className="w-4 h-4" />
            <span>{t('print')} / PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
