'use client';

import { useState, useEffect } from 'react';
import ReceiptUploader from '@/components/ReceiptUploader';
import ExpenseDetailsForm from '@/components/ExpenseDetailsForm';
import AnalyticsPanel from '@/components/AnalyticsPanel';
import ExpensesHistory from '@/components/ExpensesHistory';
import ThemeToggle from '@/components/ThemeToggle';
import LogoutButton from '@/components/LogoutButton';
import SuccessDialog from '@/components/SuccessDialog';
import { Expense, ProcessedReceiptResponse, LineItem } from '@/types/expense';
import { DEFAULT_CATEGORY_SLUG } from '@/lib/categories';
import { useCategories } from '@/hooks/useCategories';
import Link from 'next/link';
import { browserClient } from '@/lib/supabase/client';
import { formatCurrency } from '@/lib/textos';

type ScanNotice = {
  type: 'success' | 'warning' | 'error';
  message: string;
};

const SCAN_NOTICE_STYLES: Record<ScanNotice['type'], string> = {
  success:
    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  warning:
    'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  error: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
};

export default function Home() {
  const { categories } = useCategories();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [scannedReceipt, setScannedReceipt] = useState<ProcessedReceiptResponse | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isImageExpanded, setIsImageExpanded] = useState(false);
  const [isLiveApi, setIsLiveApi] = useState(false);
  const [activeProvider, setActiveProvider] = useState<string>('OCR local de Tesseract');
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [scanNotice, setScanNotice] = useState<ScanNotice | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [successDialog, setSuccessDialog] = useState<{
    open: boolean;
    vendor: string;
    amount: number | null;
    currency: string;
  }>({ open: false, vendor: '', amount: null, currency: 'COP' });

  // API Key Settings Modal
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [providerInput, setProviderInput] = useState<'gemini' | 'openai' | 'claude'>('gemini');

  // Fetch expenses history and check API key status on mount
  useEffect(() => {
    async function loadData() {
      // Cargar usuario actual
      try {
        const { data } = await browserClient.auth.getUser();
        setUserEmail(data.user?.email ?? null);
      } catch (err) {
        setUserEmail(null);
      }

      // Load saved key from localStorage if present
      const savedKey = localStorage.getItem('digitizer_api_key');
      const savedProvider = localStorage.getItem('digitizer_api_provider') as 'gemini' | 'openai' | 'claude';
      if (savedKey) {
        setApiKeyInput(savedKey);
      }
      if (savedProvider) {
        setProviderInput(savedProvider);
      }

      try {
        // Load history
        const historyRes = await fetch('/api/expenses');
        if (historyRes.ok) {
          const data = await historyRes.json();
          setExpenses(data);
        }
      } catch (err) {
        console.error('No se pudieron cargar los gastos:', err);
      } finally {
        setIsLoadingHistory(false);
      }

      try {
        // Check API status
        const statusRes = await fetch('/api/process-receipt');
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          setIsLiveApi(statusData.live || !!savedKey);
          setActiveProvider(savedKey ? `${savedProvider.toUpperCase()} · IA de visión` : statusData.provider || 'OCR local de Tesseract');
        }
      } catch (err) {
        console.error('No se pudo verificar el estado de la API:', err);
      }
    }

    loadData();
  }, []);

  // Fullscreen receipt preview: lock background scroll and close with Escape.
  useEffect(() => {
    if (!isImageExpanded) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsImageExpanded(false);
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isImageExpanded]);

  const handleSaveApiKey = () => {
    if (apiKeyInput.trim()) {
      localStorage.setItem('digitizer_api_key', apiKeyInput.trim());
      localStorage.setItem('digitizer_api_provider', providerInput);
      setIsLiveApi(true);
      setActiveProvider(`${providerInput.toUpperCase()} · IA de visión`);
    } else {
      localStorage.removeItem('digitizer_api_key');
      localStorage.removeItem('digitizer_api_provider');
      setIsLiveApi(false);
      setActiveProvider('OCR local de Tesseract');
    }
    setShowKeyModal(false);
  };

  // Handle receipt image processing
  const handleReceiptUpload = async (base64Image: string, sampleData?: ProcessedReceiptResponse) => {
    setIsProcessing(true);
    setUploadedImage(base64Image);
    setIsImageExpanded(false);
    setScannedReceipt(null);
    setScanNotice(null);

    if (sampleData) {
      // Map demo category to an active user category (demo defaults may be inactive).
      const activeSlugs = new Set(categories.filter((c) => c.is_active).map((c) => c.slug));
      const mappedCategory = activeSlugs.has(sampleData.category)
        ? sampleData.category
        : (activeSlugs.has(DEFAULT_CATEGORY_SLUG) ? DEFAULT_CATEGORY_SLUG : categories.find((c) => c.is_active)?.slug || DEFAULT_CATEGORY_SLUG);
      const adjusted = { ...sampleData, category: mappedCategory };
      setTimeout(() => {
        setScannedReceipt(adjusted);
        setIsProcessing(false);
        setScanNotice({
          type: 'success',
          message: 'Recibo de muestra cargado. Revisa los datos y guárdalo cuando esté listo.',
        });
      }, 400);
      return;
    }

    const savedKey = localStorage.getItem('digitizer_api_key');
    const savedProvider = localStorage.getItem('digitizer_api_provider') || 'gemini';

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (savedKey) {
      headers['x-api-key'] = savedKey;
      headers['x-provider'] = savedProvider;
    }

    try {
      const res = await fetch('/api/process-receipt', {
        method: 'POST',
        headers,
        body: JSON.stringify({ image: base64Image }),
      });

      if (!res.ok) {
        throw new Error('API server returned error');
      }

      const parsedData = await res.json();
      
      if (parsedData.error) {
        setScanNotice({
          type: 'warning',
          message: parsedData.error || 'No pudimos leer el recibo. Ingresa los datos manualmente.',
        });
        setScannedReceipt(null);
        setUploadedImage(null);
      } else {
        setScanNotice({
          type: 'success',
          message: 'Recibo analizado correctamente. Revisa los datos y guarda el gasto.',
        });
        setScannedReceipt(parsedData);
      }
    } catch (error) {
      console.error('Error processing receipt:', error);
      setScanNotice({
        type: 'error',
        message:
          'No pudimos conectar con el servidor para leer el recibo. Completa los datos manualmente o vuelve a intentarlo.',
      });
      setScannedReceipt({
        vendor: null,
        date: null,
        amount: null,
        category: 'misc',
        line_items: [],
        confidence: { vendor: 0, date: 0, amount: 0, category: 0 },
        raw_notes: 'La solicitud al servidor falló. Completa los datos manualmente.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Save verified expense to storage
  const handleSaveExpense = async (finalData: {
    vendor: string | null;
    date: string | null;
    amount: number | null;
    currency?: string;
    category: string;
    line_items: LineItem[];
    raw_notes: string | null;
  }) => {
    setIsSavingExpense(true);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...finalData,
          image_thumbnail: uploadedImage,
        }),
      });

      if (res.ok) {
        const savedExpense = await res.json();
        setExpenses((prev) => [savedExpense, ...prev]);
        setScanNotice(null);
        setSuccessDialog({
          open: true,
          vendor: savedExpense.vendor || finalData.vendor || 'Sin proveedor',
          amount: savedExpense.amount ?? finalData.amount ?? null,
          currency: savedExpense.currency || finalData.currency || 'COP',
        });
      } else {
        let message = 'No se pudo guardar el gasto. Inténtalo de nuevo.';
        try {
          const data = await res.json();
          if (data?.error && typeof data.error === 'string') message = data.error;
        } catch {
          // ignore parse errors
        }
        setScanNotice({ type: 'error', message });
      }
    } catch (err) {
      console.error('Error saving expense:', err);
      setScanNotice({
        type: 'error',
        message: 'No se pudo guardar el gasto. Revisa tu conexión e inténtalo de nuevo.',
      });
    } finally {
      setIsSavingExpense(false);
    }
  };

  // Clear all historical expenses
  const handleClearAllHistory = async () => {
    try {
      const res = await fetch('/api/expenses', {
        method: 'DELETE',
      });
      if (res.ok) {
        setExpenses([]);
      } else {
        alert('No se pudo borrar el historial de gastos.');
      }
    } catch (err) {
      console.error('Error clearing expenses history:', err);
      alert('Error al borrar el historial de gastos.');
    }
  };

  // Delete single expense
  const handleDeleteExpense = async (id: string) => {
    try {
      const res = await fetch(`/api/expenses/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setExpenses((prev) => prev.filter((e) => e.id !== id));
      } else {
        alert('No se pudo eliminar el gasto');
      }
    } catch (err) {
      console.error('Error deleting expense:', err);
      alert('Error al eliminar el gasto');
    }
  };

  // Update expense
  const handleUpdateExpense = async (id: string, updates: Partial<Expense>) => {
    try {
      const res = await fetch(`/api/expenses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const updatedExpense = await res.json();
        setExpenses((prev) => prev.map((e) => (e.id === id ? updatedExpense : e)));
      } else {
        let message = 'No se pudo actualizar el gasto';
        try {
          const data = await res.json();
          if (data?.error && typeof data.error === 'string') message = data.error;
        } catch {
          // ignore parse errors
        }
        alert(message);
      }
    } catch (err) {
      console.error('Error updating expense:', err);
      alert('Error al actualizar el gasto');
    }
  };

  // Manual entry
  const handleAddManually = () => {
    setUploadedImage(null);
    setScanNotice(null);
    setScannedReceipt({
      vendor: '',
      date: new Date().toISOString().split('T')[0],
      amount: 0,
      category: 'misc',
      line_items: [],
      confidence: {
        vendor: 1.0,
        date: 1.0,
        amount: 1.0,
        category: 1.0,
      },
      raw_notes: 'Registro creado manualmente.',
    });
  };

  // Discard current scan
  const handleDiscard = () => {
    setScannedReceipt(null);
    setUploadedImage(null);
    setIsImageExpanded(false);
    setScanNotice(null);
  };

  const handleCloseSuccessDialog = () => {
    setSuccessDialog((s) => ({ ...s, open: false }));
    setScannedReceipt(null);
    setUploadedImage(null);
    setIsImageExpanded(false);
    setScanNotice(null);
  };

  return (
    <div className="flex flex-col min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-50 font-sans transition-colors duration-300">
      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-black/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:h-16 sm:py-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/10">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="sm:w-5 sm:h-5">
                <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/>
                <path d="M16 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight leading-tight truncate">Digitizer</h1>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium leading-tight line-clamp-2 sm:line-clamp-1">OCR de recibos y gestor de gastos</p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <Link
              href="/categories"
              className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-xs font-semibold"
            >
              Categorías
            </Link>
            {userEmail && (
              <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]" title={userEmail}>
                {userEmail}
              </span>
            )}
            {/* Engine Status indicator & API Key Button */}
            <button
              onClick={() => setShowKeyModal(true)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                isLiveApi
                  ? 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                  : 'bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 hover:bg-indigo-500/20'
              }`}
              title="Haz clic para configurar la clave de API de IA de visión para OCR de manuscritos"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isLiveApi ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500'}`} />
              <span>{activeProvider}</span>
              <span className="text-[10px] text-zinc-400 font-normal">⚙</span>
            </button>

            {/* Theme Toggle */}
            <ThemeToggle />

            {userEmail && <LogoutButton />}

            {/* Quick manual entry button */}
            {!scannedReceipt && (
              <button
                onClick={handleAddManually}
                id="add-manually-btn"
                className="px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-black hover:bg-indigo-600 dark:hover:bg-indigo-400 hover:text-white dark:hover:text-black shadow-sm font-semibold text-xs tracking-wide transition-all cursor-pointer"
              >
                Agregar
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
          
          {/* Left Column - Scanner & Details Editor (takes 2 cols) */}
          <div className="lg:col-span-2 space-y-4 sm:space-y-6">
            {!scannedReceipt ? (
              <div className="bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 space-y-4 sm:space-y-6 shadow-xs">
                <div>
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Subir recibo</h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Selecciona una imagen de tu factura, cuenta, nota manuscrita o recibo para digitalizarlo.
                  </p>
                </div>
                <ReceiptUploader onUpload={handleReceiptUpload} isProcessing={isProcessing} />
              </div>
            ) : (
              <div className="bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 shadow-xs">
                {scanNotice && (
                  <div
                    role={scanNotice.type === 'error' ? 'alert' : 'status'}
                    className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${SCAN_NOTICE_STYLES[scanNotice.type]}`}
                  >
                    <span aria-hidden="true" className="mt-px shrink-0 font-bold">
                      {scanNotice.type === 'success' ? '✓' : scanNotice.type === 'warning' ? '!' : '×'}
                    </span>
                    <p className="min-w-0 flex-1 leading-relaxed">{scanNotice.message}</p>
                    <button
                      type="button"
                      onClick={() => setScanNotice(null)}
                      aria-label="Cerrar aviso"
                      className="shrink-0 cursor-pointer rounded-md px-1 text-sm leading-none opacity-70 transition-opacity hover:opacity-100"
                    >
                      ✕
                    </button>
                  </div>
                )}
                {uploadedImage ? (
                  /* Split view for uploaded receipts: visual on left, editor on right */
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4 sm:gap-6">
                    {/* Left: Image Viewer */}
                    <div className="md:col-span-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Vista del recibo</span>
                        <button
                          onClick={() => setIsImageExpanded(true)}
                          className="text-[10px] text-indigo-500 hover:text-indigo-600 font-semibold cursor-pointer"
                        >
                          Ampliar imagen
                        </button>
                      </div>
                      <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-2 overflow-hidden flex items-center justify-center max-h-[350px] md:max-h-[500px]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={uploadedImage}
                          alt="Recibo subido"
                          className="max-w-full max-h-[330px] md:max-h-[480px] object-contain rounded-lg"
                        />
                      </div>
                    </div>
                    {/* Right: Verification Form */}
                    <div className="md:col-span-3">
                      <ExpenseDetailsForm
                        initialData={scannedReceipt}
                        onSave={handleSaveExpense}
                        onDiscard={handleDiscard}
                        isSaving={isSavingExpense}
                      />
                    </div>
                  </div>
                ) : (
                  /* Full width editor for manual entries */
                  <ExpenseDetailsForm
                    initialData={scannedReceipt}
                    onSave={handleSaveExpense}
                    onDiscard={handleDiscard}
                    isSaving={isSavingExpense}
                  />
                )}
              </div>
            )}
          </div>

          {/* Right Column - Stats & History */}
          <div className="space-y-8">
            {/* Analytics */}
            <div className="bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 shadow-xs">
              <AnalyticsPanel expenses={expenses} />
            </div>

            {/* History */}
            <div className="bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 shadow-xs">
              {isLoadingHistory ? (
                <div className="flex flex-col items-center justify-center py-12 text-zinc-400 space-y-2">
                  <div className="w-6 h-6 border-2 border-zinc-300 border-t-indigo-500 rounded-full animate-spin" />
                  <span className="text-xs">Cargando gastos...</span>
                </div>
              ) : (
                <ExpensesHistory
                  expenses={expenses}
                  onDeleteExpense={handleDeleteExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onClearHistory={handleClearAllHistory}
                />
              )}
            </div>
          </div>

        </div>
      </main>

      {/* Fullscreen receipt preview */}
      {isImageExpanded && uploadedImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada del recibo"
          onClick={() => setIsImageExpanded(false)}
        >
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-6"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="text-xs font-semibold text-white sm:text-sm">Vista ampliada del recibo</span>
            <div className="flex items-center gap-2">
              <span className="hidden text-[11px] text-white/50 sm:inline">Pulsa Esc para cerrar</span>
              <button
                type="button"
                onClick={() => setIsImageExpanded(false)}
                className="cursor-pointer rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
              >
                Cerrar ✕
              </button>
            </div>
          </div>
          <div
            className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2 sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={uploadedImage}
              alt="Recibo ampliado"
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* API Key Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 pb-3">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                Configurar clave del motor de IA de visión
              </h3>
              <button
                onClick={() => setShowKeyModal(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 p-1"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Para un análisis avanzado de recibos manuscritos, pega a continuación una clave de API de Gemini 2.0, OpenAI o Claude. Si la dejas en blanco, se usará el OCR local Tesseract.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Proveedor de IA
                </label>
                <select
                  value={providerInput}
                  onChange={(e) => setProviderInput(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="gemini">Google Gemini 2.0 Flash (recomendado para manuscritos)</option>
                  <option value="openai">OpenAI GPT-4o Vision</option>
                  <option value="claude">Anthropic Claude 3.5 Sonnet</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Clave de API
                </label>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIzaSy... o sk-..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-zinc-900">
              <button
                onClick={() => setShowKeyModal(false)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveApiKey}
                className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Guardar ajustes
              </button>
            </div>
          </div>
        </div>
      )}

      <SuccessDialog
        open={successDialog.open}
        title="Gasto registrado con éxito"
        description={`Proveedor: ${successDialog.vendor}. Monto: ${formatCurrency(successDialog.amount ?? 0, successDialog.currency || 'COP')}.`}
        confirmLabel="Aceptar"
        onConfirm={handleCloseSuccessDialog}
      />

      <footer className="mt-auto border-t border-zinc-200 dark:border-zinc-800 py-4 sm:py-6 bg-white dark:bg-black text-center text-[11px] sm:text-xs text-zinc-500 px-3">
        <p>© 2026 Digitizer. Hecho para pequeños comerciantes.</p>
      </footer>
    </div>
  );
}

