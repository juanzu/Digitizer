'use client';

import { useState, useMemo } from 'react';
import { Expense, LineItem } from '@/types/expense';
import { useCategories } from '@/hooks/useCategories';
import { iconEmoji, DEFAULT_CATEGORY_SLUG } from '@/lib/categories';
import { DEFAULT_CURRENCY, LOCALE, categoryLabel, formatCurrency } from '@/lib/textos';
import ConfirmDialog from '@/components/ConfirmDialog';
import CategorySelect from '@/components/CategorySelect';

interface ExpensesHistoryProps {
  expenses: Expense[];
  onDeleteExpense: (id: string) => void;
  onUpdateExpense?: (id: string, updates: Partial<Expense>) => void;
  onClearHistory?: () => void;
}

export default function ExpensesHistory({ expenses, onDeleteExpense, onUpdateExpense, onClearHistory }: ExpensesHistoryProps) {
  const { categories } = useCategories();
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
  const categoryNames = Object.fromEntries(categories.map((c) => [c.slug, c.name]));

  const getBadgeStyle = (slug: string) => {
    const cat = categoryBySlug.get(slug);
    if (!cat) {
      return {
        label: slug || 'Sin categoría',
        style: {
          backgroundColor: 'rgba(113,113,122,0.10)',
          color: '#52525b',
          border: '1px solid rgba(113,113,122,0.25)',
        },
      };
    }
    return {
      label: `${iconEmoji(cat.icon)} ${cat.name}${cat.is_active ? '' : ' (inactiva)'}`,
      style: {
        backgroundColor: `${cat.color}1a`,
        color: cat.color,
        border: `1px solid ${cat.color}40`,
      },
    };
  };

  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [includeConfidenceExport, setIncludeConfidenceExport] = useState(false);

  // Form states for modal edit
  const [editVendor, setEditVendor] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState<number | ''>('');
  const [editCurrency, setEditCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [editCategory, setEditCategory] = useState<string>(DEFAULT_CATEGORY_SLUG);
  const [editLineItems, setEditLineItems] = useState<LineItem[]>([]);
  const [editNotes, setEditNotes] = useState('');

  // Lightbox Modal state
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);

  // Delete confirmation state
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Sin fecha';
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(LOCALE, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const getConfidenceColor = (score?: number) => {
    if (score === undefined || score === 1.0) return 'text-zinc-400 dark:text-zinc-500';
    if (score >= 0.8) return 'text-emerald-500 dark:text-emerald-400';
    if (score >= 0.5) return 'text-amber-500 dark:text-amber-400';
    return 'text-rose-500 dark:text-rose-400';
  };

  // Filtered expenses list
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const matchesSearch =
        !searchQuery ||
        (e.vendor && e.vendor.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (e.raw_notes && e.raw_notes.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (e.line_items && e.line_items.some((item) => item.description.toLowerCase().includes(searchQuery.toLowerCase())));

      const matchesCategory = selectedCategory === 'all' || e.category === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [expenses, searchQuery, selectedCategory]);

  // CSV Export handler
  const handleExportCSV = () => {
    if (expenses.length === 0) {
      alert('No hay registros de gastos para exportar.');
      return;
    }

    const headers = [
      'ID',
      'Proveedor',
      'Fecha de la transacción',
      'Monto',
      'Moneda',
      'Categoría',
      'Artículos detallados',
      'Notas',
      'Creado el',
      ...(includeConfidenceExport ? ['Conf. proveedor', 'Conf. fecha', 'Conf. monto', 'Conf. categoría'] : []),
    ];

    const rows = filteredExpenses.map((e) => [
      `"${e.id}"`,
      `"${(e.vendor || '').replace(/"/g, '""')}"`,
      `"${e.date || ''}"`,
      e.amount || 0,
      `"${e.currency || DEFAULT_CURRENCY}"`,
      `"${e.category}"`,
      `"${(e.line_items || []).map((i) => `${i.description}: ${e.currency || DEFAULT_CURRENCY}${i.amount}`).join('; ').replace(/"/g, '""')}"`,
      `"${(e.raw_notes || '').replace(/"/g, '""')}"`,
      `"${e.created_at}"`,
      ...(includeConfidenceExport
        ? [
            `"${Math.round((e.confidence?.vendor ?? 1.0) * 100)}%"`,
            `"${Math.round((e.confidence?.date ?? 1.0) * 100)}%"`,
            `"${Math.round((e.confidence?.amount ?? 1.0) * 100)}%"`,
            `"${Math.round((e.confidence?.category ?? 1.0) * 100)}%"`,
          ]
        : []),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `digitizer_gastos_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Printable PDF Report Handler
  const handlePrintPDF = () => {
    if (filteredExpenses.length === 0) {
      alert('No hay registros de gastos para imprimir.');
      return;
    }

    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('Permite las ventanas emergentes para abrir el informe PDF.');
      return;
    }

    const totalAmount = filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const mainCurr = filteredExpenses[0]?.currency || DEFAULT_CURRENCY;

    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <title>Informe de gastos de Digitizer - ${new Date().toLocaleDateString(LOCALE)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 30px; color: #09090b; background: #fff; }
          .header { border-bottom: 2px solid #e4e4e7; padding-bottom: 15px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
          h1 { margin: 0; font-size: 22px; font-weight: 800; text-transform: uppercase; letter-spacing: -0.5px; }
          .subtitle { color: #71717a; font-size: 12px; margin: 4px 0 0 0; }
          .kpi { background: #f4f4f5; border: 1px solid #e4e4e7; padding: 15px 20px; border-radius: 12px; margin-bottom: 25px; }
          .kpi-title { font-size: 11px; text-transform: uppercase; color: #71717a; font-weight: 700; margin: 0; }
          .kpi-val { font-size: 26px; font-weight: 800; margin: 5px 0 0 0; color: #18181b; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
          th { background: #18181b; color: #ffffff; text-align: left; padding: 10px 12px; font-weight: 600; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; }
          td { border-bottom: 1px solid #e4e4e7; padding: 10px 12px; vertical-align: top; }
          tr:nth-child(even) { background-color: #fafafa; }
          .items { margin: 4px 0 0 0; padding-left: 16px; font-size: 11px; color: #52525b; }
          .items li { margin-bottom: 2px; }
          .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; background: #e4e4e7; color: #27272a; text-transform: uppercase; }
          @media print {
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1>Informe de impuestos y gastos de Digitizer</h1>
            <p class="subtitle">Generado el ${new Date().toLocaleString(LOCALE)} • ${filteredExpenses.length} registros en total</p>
          </div>
        </div>

        <div class="kpi">
          <p class="kpi-title">Gasto total filtrado</p>
          <p class="kpi-val">${formatCurrency(totalAmount, mainCurr)}</p>
        </div>

        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Proveedor / comercio</th>
              <th>Categoría</th>
              <th>Desglose de artículos</th>
              ${includeConfidenceExport ? '<th>Confianza</th>' : ''}
              <th style="text-align: right;">Monto</th>
            </tr>
          </thead>
          <tbody>
            ${filteredExpenses.map((e) => `
              <tr>
                <td style="white-space: nowrap;">${e.date || 'N/D'}</td>
                <td><strong>${e.vendor || 'Recibo escaneado'}</strong></td>
                <td><span class="badge">${categoryLabel(e.category, categoryNames)}</span></td>
                <td>
                  ${(e.line_items && e.line_items.length > 0)
                    ? `<ul class="items">${e.line_items.map((i) => `<li>${i.description}: <strong>${formatCurrency(Number(i.amount), e.currency || DEFAULT_CURRENCY)}</strong></li>`).join('')}</ul>`
                    : (e.raw_notes ? `<span style="font-style: italic; color:#71717a;">${e.raw_notes}</span>` : 'Sin desglose de artículos')}
                </td>
                ${includeConfidenceExport ? `<td>
                  Proveedor: ${Math.round((e.confidence?.vendor ?? 1.0) * 100)}%<br>
                  Monto: ${Math.round((e.confidence?.amount ?? 1.0) * 100)}%<br>
                  Fecha: ${Math.round((e.confidence?.date ?? 1.0) * 100)}%
                </td>` : ''}
                <td style="text-align: right; font-weight: bold; white-space: nowrap;">${formatCurrency(Number(e.amount || 0), e.currency || DEFAULT_CURRENCY)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `;
    printWin.document.write(html);
    printWin.document.close();
  };

  // Open modal in View mode
  const handleOpenDetail = (expense: Expense) => {
    setSelectedExpense(expense);
    setIsEditing(false);
  };

  // Switch modal to Edit mode
  const handleStartEdit = () => {
    if (!selectedExpense) return;
    setEditVendor(selectedExpense.vendor || '');
    setEditDate(selectedExpense.date || '');
    setEditAmount(selectedExpense.amount !== null ? selectedExpense.amount : '');
    setEditCurrency(selectedExpense.currency || DEFAULT_CURRENCY);
    setEditCategory(selectedExpense.category || 'misc');
    setEditLineItems(selectedExpense.line_items ? [...selectedExpense.line_items] : []);
    setEditNotes(selectedExpense.raw_notes || '');
    setIsEditing(true);
  };

  // Save changes from Edit mode
  const handleSaveEdit = () => {
    if (!selectedExpense || !onUpdateExpense) return;
    const updates: Partial<Expense> = {
      vendor: editVendor.trim() || null,
      date: editDate || null,
      amount: editAmount === '' ? null : Number(editAmount),
      currency: editCurrency,
      category: editCategory,
      line_items: editLineItems,
      raw_notes: editNotes.trim() || null,
    };

    onUpdateExpense(selectedExpense.id, updates);
    setSelectedExpense((prev) => (prev ? { ...prev, ...updates } : null));
    setIsEditing(false);
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header & Export Buttons */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Historial escaneado
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Consulta, filtra, edita y exporta el historial de gastos
          </p>
        </div>

        <div className="flex flex-wrap items-center space-x-2 w-full sm:w-auto justify-end gap-y-2">
          {/* Confidence Export Toggle */}
          <label className="flex items-center space-x-1.5 text-xs text-zinc-600 dark:text-zinc-400 font-medium cursor-pointer pr-2">
            <input
              type="checkbox"
              checked={includeConfidenceExport}
              onChange={(e) => setIncludeConfidenceExport(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <span>Incluir niveles de confianza</span>
          </label>

          {expenses.length > 0 && onClearHistory && (
            <button
              onClick={() => setShowClearConfirm(true)}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-red-200 dark:border-red-900/40 bg-red-50/50 dark:bg-red-950/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors text-xs font-semibold cursor-pointer"
              title="Borrar todos los registros de gastos"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
              </svg>
              <span>Borrar</span>
            </button>
          )}

          <button
            onClick={handlePrintPDF}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-xs font-semibold cursor-pointer"
            title="Generar informe PDF imprimible"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>
            </svg>
            <span>Informe PDF</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-xs font-semibold cursor-pointer"
            title="Exportar registros a un archivo CSV"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" x2="12" y1="15" y2="3"/>
            </svg>
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Search & Category Filter Controls */}
      {expenses.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* Search bar */}
          <div className="relative sm:col-span-2">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar proveedor, artículo o nota..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          >
            <option value="all">Todas las categorías ({expenses.length})</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {iconEmoji(c.icon)} {c.name}{c.is_active ? '' : ' (inactiva)'}
              </option>
            ))}
            {Array.from(new Set(expenses.map((e) => (e.category ?? '').trim()).filter((slug) => slug && !categoryBySlug.has(slug)))).map((slug) => (
              <option key={slug} value={slug}>
                {slug} (sin categoría activa)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Expenses Table */}
      {filteredExpenses.length > 0 ? (
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-2xs bg-white dark:bg-zinc-950">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 text-xs font-semibold border-b border-zinc-200 dark:border-zinc-800">
                  <th className="px-4 py-3">Proveedor / comercio</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Categoría</th>
                  <th className="px-4 py-3 text-right">Monto</th>
                  <th className="px-4 py-3 text-center">Recibo</th>
                  <th className="px-4 py-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {filteredExpenses.map((expense) => {
                  const badge = getBadgeStyle(expense.category);
                  const curr = expense.currency || DEFAULT_CURRENCY;

                  return (
                    <tr
                      key={expense.id}
                      className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/20 text-sm transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-50">
                        <div className="flex items-center space-x-2">
                          <span>{expense.vendor || 'Recibo escaneado'}</span>
                          {expense.line_items && expense.line_items.length > 0 && (
                            <span className="text-[10px] bg-zinc-100 dark:bg-zinc-900 text-zinc-500 px-1.5 py-0.5 rounded-md font-medium">
                              {expense.line_items.length} artículo{expense.line_items.length === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {formatDate(expense.date)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full" style={badge.style}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-zinc-950 dark:text-white whitespace-nowrap">
                        {formatCurrency(expense.amount !== null ? expense.amount : 0, curr)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {expense.image_thumbnail ? (
                          <button
                            type="button"
                            onClick={() => {
                              setLightboxImage(expense.image_thumbnail);
                              setZoomLevel(1);
                              setRotation(0);
                            }}
                            className="relative group inline-block cursor-pointer"
                            title="Haz clic para ampliar el recibo"
                          >
                            <img
                              src={expense.image_thumbnail}
                              alt="Miniatura del recibo"
                              className="w-8 h-8 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700 shadow-2xs group-hover:opacity-80 transition-opacity"
                            />
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            onClick={() => handleOpenDetail(expense)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Ver / editar detalles"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
                            </svg>
                          </button>
                          <button
                            onClick={() => setExpenseToDelete(expense)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Eliminar gasto"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-8 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/20 rounded-2xl text-center space-y-2">
          <div className="p-3 bg-zinc-100 dark:bg-zinc-900 rounded-full text-zinc-400">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
            </svg>
          </div>
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {expenses.length === 0 ? 'Aún no hay gastos guardados en el historial' : 'Ningún gasto coincide con la búsqueda'}
          </p>
          <p className="text-[11px] text-zinc-400 max-w-xs">
            {expenses.length === 0
              ? 'Sube un recibo en el panel de la izquierda para empezar a escanear y organizar.'
              : 'Prueba a borrar la búsqueda o a cambiar de categoría.'}
          </p>
        </div>
      )}

      {/* Detail / Edit Modal */}
      {selectedExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg overflow-visible shadow-2xl space-y-4 p-6">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 pb-3">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                {isEditing ? 'Editar registro de gasto' : 'Detalles del gasto'}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedExpense(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                ✕
              </button>
            </div>

            {isEditing ? (
              <div className="space-y-3 sm:space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase">Proveedor</label>
                    <input
                      type="text"
                      value={editVendor}
                      onChange={(e) => setEditVendor(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border rounded-xl dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase">Fecha</label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border rounded-xl dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase">Monto ({editCurrency})</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full px-3 py-1.5 text-xs border rounded-xl dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase">Categoría</label>
                    <CategorySelect
                      value={editCategory}
                      onChange={setEditCategory}
                      includeInactive
                      allowUnknownCurrent
                      triggerClassName="w-full px-3 py-1.5 text-xs border rounded-xl dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Edit Line Items */}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Artículos detallados</label>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {editLineItems.map((item, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => {
                            const copy = [...editLineItems];
                            copy[i].description = e.target.value;
                            setEditLineItems(copy);
                          }}
                          className="flex-1 px-2 py-1 text-xs border rounded-lg dark:border-zinc-800 bg-transparent"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={item.amount}
                          onChange={(e) => {
                            const copy = [...editLineItems];
                            copy[i].amount = Number(e.target.value) || 0;
                            setEditLineItems(copy);
                          }}
                          className="w-20 px-2 py-1 text-xs border rounded-lg dark:border-zinc-800 bg-transparent text-right font-bold"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end space-x-2 pt-2 border-t dark:border-zinc-900">
                  <button
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border dark:border-zinc-800"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-base font-bold text-zinc-900 dark:text-white">
                      {selectedExpense.vendor || 'Recibo escaneado'}
                    </h4>
                    <p className="text-xs text-zinc-500">{formatDate(selectedExpense.date)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(selectedExpense.amount ?? 0, selectedExpense.currency || DEFAULT_CURRENCY)}
                    </p>
                    <span
                      className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={getBadgeStyle(selectedExpense.category).style}
                    >
                      {getBadgeStyle(selectedExpense.category).label}
                    </span>
                  </div>
                </div>

                {/* Line Items */}
                {selectedExpense.line_items && selectedExpense.line_items.length > 0 && (
                  <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-zinc-50 dark:bg-zinc-900">
                        <tr>
                          <th className="px-3 py-1.5">Artículo</th>
                          <th className="px-3 py-1.5 text-right">Precio</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                        {selectedExpense.line_items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-1.5">{item.description}</td>
                            <td className="px-3 py-1.5 text-right font-bold">
                              {formatCurrency(item.amount, selectedExpense.currency || DEFAULT_CURRENCY)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Raw Notes */}
                {selectedExpense.raw_notes && (
                  <div className="p-3 bg-zinc-50 dark:bg-zinc-900/40 rounded-xl text-xs space-y-1">
                    <p className="font-bold text-zinc-500 uppercase text-[10px]">Notas y texto OCR</p>
                    <p className="text-zinc-700 dark:text-zinc-300 font-mono whitespace-pre-wrap">
                      {selectedExpense.raw_notes}
                    </p>
                  </div>
                )}

                <div className="flex justify-end space-x-2 pt-2 border-t dark:border-zinc-900">
                  {onUpdateExpense && (
                    <button
                      onClick={handleStartEdit}
                      className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white cursor-pointer"
                    >
                      Editar gasto
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Modal for Full Receipt Image View & Rotation */}
      {lightboxImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative max-w-3xl w-full flex flex-col items-center justify-center space-y-3">
            {/* Controls header */}
            <div className="flex items-center space-x-3 bg-zinc-900/90 border border-zinc-800 px-4 py-2 rounded-full text-white text-xs">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.25))}
                className="hover:text-indigo-400 font-bold px-2 cursor-pointer"
                title="Alejar"
              >
                - Zoom
              </button>
              <span>{Math.round(zoomLevel * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(3, z + 0.25))}
                className="hover:text-indigo-400 font-bold px-2 cursor-pointer"
                title="Acercar"
              >
                + Zoom
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="hover:text-indigo-400 font-bold px-2 cursor-pointer"
                title="Girar 90°"
              >
                🔄 Girar
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="text-rose-400 font-bold px-2 cursor-pointer"
              >
                Cerrar ✕
              </button>
            </div>

            {/* Image container */}
            <div className="overflow-auto max-h-[80vh] w-full flex justify-center p-4 bg-zinc-950/50 rounded-2xl border border-zinc-800">
              <img
                src={lightboxImage}
                alt="Recibo escaneado completo"
                className="object-contain transition-transform duration-200 rounded-lg shadow-2xl"
                style={{
                  transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Single expense delete confirmation */}
      <ConfirmDialog
        open={expenseToDelete !== null}
        title="Eliminar registro de gasto"
        description={
          expenseToDelete
            ? `¿Seguro que quieres eliminar «${expenseToDelete.vendor || 'Recibo escaneado'}»? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Sí, eliminar"
        onCancel={() => setExpenseToDelete(null)}
        onConfirm={() => {
          if (!expenseToDelete) return;
          onDeleteExpense(expenseToDelete.id);
          setExpenseToDelete(null);
        }}
      />

      {/* Clear all history confirmation */}
      <ConfirmDialog
        open={showClearConfirm}
        title="Borrar todo el historial"
        description={`Se eliminarán los ${expenses.length} registros guardados. Esta acción no se puede deshacer.`}
        confirmLabel="Sí, borrar todo"
        onCancel={() => setShowClearConfirm(false)}
        onConfirm={() => {
          onClearHistory?.();
          setShowClearConfirm(false);
        }}
      />
    </div>
  );
}
