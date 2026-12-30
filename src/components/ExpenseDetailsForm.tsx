'use client';

import { useState, useEffect } from 'react';
import { ProcessedReceiptResponse, LineItem, ConfidenceScores } from '@/types/expense';
import { DEFAULT_CURRENCY, CURRENCIES, formatCurrency } from '@/lib/textos';
import CategorySelect from '@/components/CategorySelect';
import { useCategories } from '@/hooks/useCategories';
import { DEFAULT_CATEGORY_SLUG } from '@/lib/categories';

interface ExpenseDetailsFormProps {
  initialData: ProcessedReceiptResponse;
  onSave: (data: {
    vendor: string | null;
    date: string | null;
    amount: number | null;
    currency?: string;
    category: string;
    line_items: LineItem[];
    confidence: ConfidenceScores;
    raw_notes: string | null;
  }) => void;
  onDiscard: () => void;
  isSaving?: boolean;
}

export default function ExpenseDetailsForm({
  initialData,
  onSave,
  onDiscard,
  isSaving = false,
}: ExpenseDetailsFormProps) {
  const { categories, loading: categoriesLoading } = useCategories();
  const activeCategories = categories.filter((c) => c.is_active);
  const hasActiveCategories = activeCategories.length > 0;

  const [vendor, setVendor] = useState(initialData.vendor || '');
  const [date, setDate] = useState(initialData.date || '');
  const [currency, setCurrency] = useState(initialData.currency || DEFAULT_CURRENCY);
  const [category, setCategory] = useState<string>(initialData.category || DEFAULT_CATEGORY_SLUG);
  const [lineItems, setLineItems] = useState<LineItem[]>(initialData.line_items || []);
  const [rawNotes, setRawNotes] = useState(initialData.raw_notes || '');

  // Calculate sum of line items
  const lineItemsSum = Math.round(
    lineItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100
  ) / 100;

  // Initialize total amount: prioritize line items sum if present
  const initialAmountVal = () => {
    if (initialData.line_items && initialData.line_items.length > 0) {
      const sum = Math.round(initialData.line_items.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100;
      if (sum > 0) return sum;
    }
    return initialData.amount !== null ? initialData.amount : '';
  };

  const [amount, setAmount] = useState<number | ''>(initialAmountVal());

  // Track confidence. If modified, set to 1.0.
  const [confidence, setConfidence] = useState<ConfidenceScores>({
    vendor: initialData.confidence?.vendor ?? 0.5,
    date: initialData.confidence?.date ?? 0.5,
    amount: initialData.confidence?.amount ?? 0.5,
    category: initialData.confidence?.category ?? 0.5,
  });

  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemAmt, setNewItemAmt] = useState<number | ''>('');

  // Sync state when initialData changes
  useEffect(() => {
    setVendor(initialData.vendor || '');
    setDate(initialData.date || '');
    setCurrency(initialData.currency || DEFAULT_CURRENCY);
    setCategory(initialData.category || DEFAULT_CATEGORY_SLUG);
    setLineItems(initialData.line_items || []);
    setRawNotes(initialData.raw_notes || '');
    
    // Auto-sync initial total to sum of items if items exist
    const items = initialData.line_items || [];
    const itemsSum = Math.round(items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0) * 100) / 100;
    if (items.length > 0 && itemsSum > 0) {
      setAmount(itemsSum);
    } else {
      setAmount(initialData.amount !== null ? initialData.amount : '');
    }

    setConfidence({
      vendor: initialData.confidence?.vendor ?? 0.5,
      date: initialData.confidence?.date ?? 0.5,
      amount: initialData.confidence?.amount ?? 0.5,
      category: initialData.confidence?.category ?? 0.5,
    });
  }, [initialData]);

  // Recalculate total amount when line items are updated
  const recalculateTotal = (items: LineItem[]) => {
    const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const rounded = Math.round(total * 100) / 100;
    setAmount(rounded);
    setConfidence(prev => ({ ...prev, amount: 1.0 }));
  };

  const handleVendorChange = (val: string) => {
    setVendor(val);
    setConfidence(prev => ({ ...prev, vendor: 1.0 }));
  };

  const handleDateChange = (val: string) => {
    setDate(val);
    setConfidence(prev => ({ ...prev, date: 1.0 }));
  };

  const handleAmountChange = (val: number | '') => {
    setAmount(val);
    setConfidence(prev => ({ ...prev, amount: 1.0 }));
  };

  const handleCategoryChange = (val: string) => {
    setCategory(val);
    setConfidence(prev => ({ ...prev, category: 1.0 }));
  };

  const handleLineItemChange = (index: number, field: keyof LineItem, val: string | number) => {
    const updated = [...lineItems];
    if (field === 'amount') {
      updated[index] = { ...updated[index], amount: Number(val) || 0 };
    } else {
      updated[index] = { ...updated[index], description: String(val) };
    }
    setLineItems(updated);
    recalculateTotal(updated);
  };

  const addLineItem = () => {
    if (!newItemDesc.trim()) return;
    const amountVal = Number(newItemAmt) || 0;
    const updated = [...lineItems, { description: newItemDesc.trim(), amount: amountVal }];
    setLineItems(updated);
    recalculateTotal(updated);
    setNewItemDesc('');
    setNewItemAmt('');
  };

  const deleteLineItem = (index: number) => {
    const updated = lineItems.filter((_, i) => i !== index);
    setLineItems(updated);
    recalculateTotal(updated);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      vendor: vendor.trim() || null,
      date: date || null,
      amount: amount === '' ? null : Number(amount),
      currency,
      category,
      line_items: lineItems,
      confidence,
      raw_notes: rawNotes.trim() || null,
    });
  };

  const getConfidenceBadge = (score: number) => {
    let color = '';
    let label = '';
    
    if (score === 1.0) {
      return (
        <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400">
          Verificado
        </span>
      );
    }

    if (score >= 0.8) {
      color = 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';
      label = `${Math.round(score * 100)}% Coincide`;
    } else if (score >= 0.5) {
      color = 'bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20';
      label = `${Math.round(score * 100)}% Verificar`;
    } else {
      color = 'bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20';
      label = `${Math.round(score * 100)}% Revisar`;
    }

    return (
      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${color}`}>
        {label}
      </span>
    );
  };

  const lowConfidenceCount = Object.values(confidence).filter(score => score < 0.6).length;
  const isMathSynced = lineItems.length === 0 || (amount !== '' && Math.abs(Number(amount) - lineItemsSum) < 0.01);

  const vendorMem = initialData.vendor_memory;

  return (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 pb-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Verifica los datos escaneados
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Revisa los artículos, la categoría, la moneda y la exactitud del total
          </p>
        </div>
        
        {/* Currency Selector */}
        <div className="flex items-center space-x-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
          <span className="text-[11px] font-semibold text-zinc-500 px-1.5 uppercase">Moneda:</span>
          {CURRENCIES.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => setCurrency(sym)}
              className={`px-2 py-0.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                currency === sym
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {/* Vendor Memory Recognition Badge */}
      {vendorMem?.is_recognized && (
        <div className="p-3 rounded-xl border bg-indigo-500/10 border-indigo-500/20 text-indigo-900 dark:text-indigo-200 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="text-sm">🧠</span>
            <div>
              <span className="font-bold">Proveedor reconocido:</span> visto {vendorMem.visit_count} {vendorMem.visit_count > 1 ? 'veces' : 'vez'} antes (categoría habitual: <span className="capitalize font-semibold">{vendorMem.typical_category}</span>, promedio: {formatCurrency(vendorMem.average_amount, currency)})
            </div>
          </div>
        </div>
      )}

      {/* Vendor Memory Anomaly Warning */}
      {vendorMem?.is_high_amount_anomaly && vendorMem.anomaly_warning && (
        <div className="p-3 rounded-xl border bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex items-center space-x-2">
          <span className="text-base font-bold">⚠️</span>
          <div>
            <span className="font-bold">Advertencia de monto inusual:</span> {vendorMem.anomaly_warning}
          </div>
        </div>
      )}

      {/* Live Math Validation Indicator */}
      {lineItems.length > 0 && (
        <div className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 transition-all ${
          isMathSynced
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300'
        }`}>
          <div className="flex items-center space-x-2.5">
            <span className={`text-base font-extrabold flex h-6 w-6 items-center justify-center rounded-full ${
              isMathSynced ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
            }`}>
              {isMathSynced ? '✓' : '!'}
            </span>
            <div>
              <p className="font-bold text-xs sm:text-sm">
                {isMathSynced
                  ? `La suma de artículos (${formatCurrency(lineItemsSum, currency)}) coincide perfectamente con el total`
                  : `Los artículos suman ${formatCurrency(lineItemsSum, currency)}, pero el total es ${formatCurrency(Number(amount || 0), currency)}`}
              </p>
              <p className="text-[11px] opacity-80 mt-0.5">
                {isMathSynced
                  ? 'Todos los costos detallados suman correctamente el total.'
                  : 'Haz clic en sincronizar para igualar el total a la suma exacta de los artículos.'}
              </p>
            </div>
          </div>
          {!isMathSynced && (
            <button
              type="button"
              onClick={() => {
                setAmount(lineItemsSum);
                setConfidence(prev => ({ ...prev, amount: 1.0 }));
              }}
              className="w-full sm:w-auto px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shadow-xs transition-colors shrink-0 cursor-pointer"
            >
              Sincronizar total a {formatCurrency(lineItemsSum, currency)}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Vendor */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1">
              <span>Proveedor / comercio</span>
              {confidence.vendor < 0.6 && <span className="text-amber-500 font-bold" title="Campo incierto — por favor revisa">⚠️ Revisar</span>}
            </label>
            {getConfidenceBadge(confidence.vendor)}
          </div>
          <input
            type="text"
            value={vendor}
            onChange={(e) => handleVendorChange(e.target.value)}
            className={`w-full px-3 py-2 text-sm rounded-xl border text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 transition-all ${
              confidence.vendor < 0.6
                ? 'bg-amber-500/10 border-amber-500/50 dark:bg-amber-500/20 focus:ring-amber-500/30'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 focus:ring-indigo-500/20 focus:border-indigo-500'
            }`}
            placeholder="p. ej. Restaurante El Portal"
          />
        </div>

        {/* Category */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1">
              <span>Categoría del gasto</span>
              {confidence.category < 0.6 && <span className="text-amber-500 font-bold" title="Campo incierto — por favor revisa">⚠️ Revisar</span>}
            </label>
            {getConfidenceBadge(confidence.category)}
          </div>
          <CategorySelect
            value={category}
            onChange={handleCategoryChange}
            triggerClassName={`w-full px-3 py-2 text-sm rounded-xl border text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 transition-all ${
              confidence.category < 0.6
                ? 'bg-amber-500/10 border-amber-500/50 dark:bg-amber-500/20 focus:ring-amber-500/30'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 focus:ring-indigo-500/20 focus:border-indigo-500'
            }`}
          />
        </div>

        {/* Date */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1">
              <span>Fecha de la transacción</span>
              {confidence.date < 0.6 && <span className="text-amber-500 font-bold" title="Campo incierto — por favor revisa">⚠️ Revisar</span>}
            </label>
            {getConfidenceBadge(confidence.date)}
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            className={`w-full px-3 py-2 text-sm rounded-xl border text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 transition-all ${
              confidence.date < 0.6
                ? 'bg-amber-500/10 border-amber-500/50 dark:bg-amber-500/20 focus:ring-amber-500/30'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 focus:ring-indigo-500/20 focus:border-indigo-500'
            }`}
          />
        </div>

        {/* Amount */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1">
              <span>Monto total</span>
              {confidence.amount < 0.6 && <span className="text-amber-500 font-bold" title="Campo incierto — por favor revisa">⚠️ Revisar</span>}
            </label>
            {getConfidenceBadge(confidence.amount)}
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-500 dark:text-zinc-400 font-bold">
              {currency}
            </span>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => handleAmountChange(e.target.value === '' ? '' : Number(e.target.value))}
              className={`w-full pl-8 pr-3 py-2 text-sm font-semibold rounded-xl border text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 transition-all ${
                confidence.amount < 0.6
                  ? 'bg-amber-500/10 border-amber-500/50 dark:bg-amber-500/20 focus:ring-amber-500/30'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 focus:ring-indigo-500/20 focus:border-indigo-500'
              }`}
              placeholder="0,00"
            />
          </div>
        </div>
      </div>

      {/* Line Items Section */}
      <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-900">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
            <span>Artículos detallados</span>
            <span className="bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[11px] px-2 py-0.5 rounded-full font-bold">
              {lineItems.length} artículo{lineItems.length === 1 ? '' : 's'}
            </span>
          </label>

          {lineItems.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-500">Suma de artículos:</span>
              <span className="font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-900/60">
                {formatCurrency(lineItemsSum, currency)}
              </span>
            </div>
          )}
        </div>

        {lineItems.length > 0 ? (
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs bg-white dark:bg-zinc-950">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-100/80 dark:bg-zinc-900/80 text-zinc-600 dark:text-zinc-400 text-[11px] font-bold uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-4 py-2.5">Descripción del artículo</th>
                  <th className="px-4 py-2.5 w-36 text-right">Monto ({currency})</th>
                  <th className="px-3 py-2.5 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900/80">
                {lineItems.map((item, idx) => {
                  // Extract quantity prefix e.g. "3kg", "2kg", "4bunch", "100gm", "1" if present
                  const qtyMatch = item.description.match(/^(\d+(?:\.\d+)?\s*(?:kg|g|gm|gram|bunch|pcs|pkt|liter|l|m|cm|bag|box|can)?)\s+(.+)$/i);
                  const qtyTag = qtyMatch ? qtyMatch[1] : null;
                  const cleanDesc = qtyMatch ? qtyMatch[2] : item.description;
                  const isDiscount = (item.amount || 0) < 0;

                  return (
                    <tr key={idx} className={`hover:bg-zinc-50 dark:hover:bg-zinc-900/40 text-xs transition-colors ${isDiscount ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}`}>
                      <td className="px-3 py-2.5 text-center text-zinc-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          {qtyTag && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold text-[10px] uppercase border border-amber-200 dark:border-amber-900/50 flex-shrink-0">
                              {qtyTag}
                            </span>
                          )}
                          {isDiscount && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 font-bold text-[10px] uppercase border border-emerald-200 dark:border-emerald-900/50 flex-shrink-0">
                              DESCUENTO
                            </span>
                          )}
                          <input
                            type="text"
                            value={cleanDesc}
                            onChange={(e) => {
                              const newText = qtyTag ? `${qtyTag} ${e.target.value}` : e.target.value;
                              handleLineItemChange(idx, 'description', newText);
                            }}
                            className="w-full bg-transparent border-0 p-0 focus:ring-0 focus:outline-hidden text-zinc-900 dark:text-zinc-50 font-medium text-xs sm:text-sm"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        <div className="flex items-center justify-end gap-1">
                          <span className={`text-xs ${isDiscount ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-zinc-400'}`}>{currency}</span>
                          <input
                            type="number"
                            step="any"
                            value={item.amount}
                            onChange={(e) => handleLineItemChange(idx, 'amount', e.target.value)}
                            className={`w-24 bg-transparent border-0 p-0 focus:ring-0 focus:outline-hidden text-right font-black text-xs sm:text-sm ${
                              isDiscount ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-50'
                            }`}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => deleteLineItem(idx)}
                          className="text-zinc-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors p-1 cursor-pointer"
                          title="Eliminar artículo"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-zinc-50 dark:bg-zinc-900/60 border-t border-zinc-200 dark:border-zinc-800 text-xs font-bold">
                  <td colSpan={2} className="px-4 py-2.5 text-zinc-600 dark:text-zinc-400">
                    Total general ({lineItems.length} artículo{lineItems.length === 1 ? '' : 's'})
                  </td>
                  <td className="px-4 py-2.5 text-right font-black text-indigo-600 dark:text-indigo-400 font-mono text-sm">
                    {formatCurrency(lineItemsSum, currency)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-xs text-zinc-500 italic dark:text-zinc-500 bg-zinc-50 dark:bg-zinc-900/30 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
            No se extrajeron artículos. Agrega artículos abajo para calcular el desglose.
          </p>
        )}

        {/* Add Line Item Row */}
        <div className="flex gap-2 items-center bg-zinc-50/80 dark:bg-zinc-900/40 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
          <input
            type="text"
            value={newItemDesc}
            onChange={(e) => setNewItemDesc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addLineItem();
              }
            }}
            placeholder="Agrega los detalles del nuevo artículo (p. ej. 1 kg de manzanas)..."
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
          />
          <div className="relative w-28">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">
              {currency}
            </span>
            <input
              type="number"
              step="0.01"
              value={newItemAmt}
              onChange={(e) => setNewItemAmt(e.target.value === '' ? '' : Number(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addLineItem();
                }
              }}
              placeholder="0,00"
              className="w-full pl-6 pr-2 py-2 text-xs font-semibold rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 text-right font-mono"
            />
          </div>
          <button
            type="button"
            onClick={addLineItem}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-all shadow-xs cursor-pointer flex items-center gap-1 flex-shrink-0"
          >
            <span>+ Agregar artículo</span>
          </button>
        </div>
      </div>

      {/* Raw Notes */}
      <div className="space-y-1.5 pt-3 border-t border-zinc-100 dark:border-zinc-900">
        <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider block">
          Notas manuscritas / contexto
        </label>
        <textarea
          value={rawNotes}
          onChange={(e) => setRawNotes(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          placeholder="p. ej. Pagado con tarjeta, descuento de $10.000, notas manuscritas, etc."
        />
      </div>

      {!categoriesLoading && !hasActiveCategories && (
        <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs">
          No hay categorías activas disponibles. Crea o reactiva una categoría en la sección <strong>Categorías</strong> para poder registrar este gasto.
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between pt-4 border-t border-zinc-100 dark:border-zinc-900">
        <div>
          {lowConfidenceCount > 0 ? (
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center space-x-1.5">
              <span>⚠️</span>
              <span>{lowConfidenceCount} campo{lowConfidenceCount > 1 ? 's' : ''} requiere{lowConfidenceCount > 1 ? 'n' : ''} tu revisión</span>
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center space-x-1.5">
              <span>✓</span>
              <span>Todos los campos verificados</span>
            </span>
          )}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onDiscard}
            disabled={isSaving}
            className="px-4 py-2 text-sm font-semibold rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors text-zinc-700 dark:text-zinc-300 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Descartar
          </button>
          <button
            type="submit"
            disabled={isSaving || (!categoriesLoading && !hasActiveCategories)}
            className="px-5 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 text-white shadow-sm hover:shadow-md transition-all cursor-pointer flex items-center space-x-1.5 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            <span>{isSaving ? 'Guardando...' : 'Guardar gasto'}</span>
            {!isSaving && (
              <span className="text-xs bg-indigo-700 dark:bg-indigo-700 px-2 py-0.5 rounded-md">
                {formatCurrency(typeof amount === 'number' ? amount : 0, currency)}
              </span>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
