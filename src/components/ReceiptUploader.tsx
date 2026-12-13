'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { ProcessedReceiptResponse } from '@/types/expense';
import { convertPdfToImageDataUrl } from '@/lib/pdfRenderer';
import { DEFAULT_CURRENCY, formatCurrency } from '@/lib/textos';

interface ReceiptUploaderProps {
  onUpload: (base64Image: string, sampleData?: ProcessedReceiptResponse) => void;
  isProcessing: boolean;
}

const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ACCEPTED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const ACCEPTED_FILE_ATTRIBUTE =
  'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf';

const PROCESSING_STEPS = [
  'Subiendo la imagen…',
  'Leyendo el texto del recibo…',
  'Extrayendo proveedor, fecha y total…',
  'Casi listo, revisando los datos…',
];

type FileKind = 'image' | 'pdf';
type SelectionSource = 'camera' | 'file' | 'drop';

interface PendingSelection {
  url: string;
  fileName: string;
  fileSize: number;
  kind: FileKind;
  source: SelectionSource;
}

interface PreparingState {
  label: string;
  progress: number | null;
}

function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : '';
}

function getFileKind(file: File): FileKind | null {
  const mimeType = file.type.toLowerCase();
  const extension = getFileExtension(file.name);

  if (mimeType === 'application/pdf' || extension === '.pdf') {
    return 'pdf';
  }

  if (ACCEPTED_IMAGE_TYPES.includes(mimeType) || ACCEPTED_IMAGE_EXTENSIONS.includes(extension)) {
    return 'image';
  }

  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function validateFile(file: File): string | null {
  if (!getFileKind(file)) {
    return 'Formato no compatible. Acepta imágenes JPG, JPEG, PNG o WEBP, y documentos PDF.';
  }

  if (file.size === 0) {
    return 'El archivo está vacío. Elige otro archivo o vuelve a tomar la foto.';
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `El archivo pesa ${formatFileSize(file.size)} y el límite es ${MAX_FILE_SIZE_MB} MB. Elige un archivo más pequeño.`;
  }

  return null;
}

function readFileAsDataUrl(file: File, onProgress: (percent: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onProgress(100);
        resolve(reader.result);
      } else {
        reject(new Error('No pudimos leer el archivo. Inténtalo de nuevo.'));
      }
    };

    reader.onerror = () => reject(new Error('No pudimos leer el archivo. Inténtalo de nuevo.'));
    reader.onabort = () => reject(new Error('La lectura del archivo se canceló.'));
    reader.readAsDataURL(file);
  });
}

function generateSampleReceiptImage(
  title: string,
  subtitle: string,
  items: { desc: string; amt: string }[],
  total: string
): string {
  if (typeof window === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Background receipt paper
  ctx.fillStyle = '#faf8f5';
  ctx.fillRect(0, 0, 400, 480);

  // Outer stroke
  ctx.strokeStyle = '#e2ded4';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 376, 456);

  // Header
  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 200, 52);

  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#71717a';
  ctx.fillText(subtitle, 200, 74);
  ctx.fillText(`Fecha: ${new Date().toISOString().split('T')[0]}  |  Factura #9201`, 200, 94);

  // Divider
  ctx.strokeStyle = '#d4d4d8';
  ctx.beginPath();
  ctx.moveTo(30, 114);
  ctx.lineTo(370, 114);
  ctx.stroke();

  // Items
  let y = 145;
  items.forEach((item) => {
    ctx.font = '13px monospace';
    ctx.fillStyle = '#27272a';
    ctx.textAlign = 'left';
    ctx.fillText(item.desc, 35, y);
    ctx.textAlign = 'right';
    ctx.fillText(`${DEFAULT_CURRENCY}${item.amt}`, 365, y);
    y += 35;
  });

  // Divider
  ctx.strokeStyle = '#d4d4d8';
  ctx.beginPath();
  ctx.moveTo(30, y + 10);
  ctx.lineTo(370, y + 10);
  ctx.stroke();

  // Total
  y += 45;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#09090b';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL PAGADO:', 35, y);
  ctx.textAlign = 'right';
  ctx.fillText(`${DEFAULT_CURRENCY}${total}`, 365, y);

  // Footer stamp
  ctx.font = 'italic 12px sans-serif';
  ctx.fillStyle = '#4f46e5';
  ctx.textAlign = 'center';
  ctx.fillText('★ Recibo digital — Pagado en su totalidad ★', 200, y + 45);

  return canvas.toDataURL('image/png');
}

function CameraIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" x2="12" y1="3" y2="15" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </svg>
  );
}

function DocumentIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" x2="16" y1="13" y2="13" />
      <line x1="8" x2="16" y1="17" y2="17" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </svg>
  );
}

export default function ReceiptUploader({ onUpload, isProcessing }: ReceiptUploaderProps) {
  const [dragActive, setDragActive] = useState(false);
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [submittedPreview, setSubmittedPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState<PreparingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processingStep, setProcessingStep] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const showPreview = pending !== null || submittedPreview !== null;
  const displayUrl = pending?.url ?? submittedPreview;
  const isBusy = isProcessing || preparing !== null || submittedPreview !== null;

  useEffect(() => {
    if (!submittedPreview) return;

    const interval = window.setInterval(() => {
      setProcessingStep((step) => (step + 1) % PROCESSING_STEPS.length);
    }, 3000);

    return () => window.clearInterval(interval);
  }, [submittedPreview]);

  const handleSelectedFile = async (file: File, source: SelectionSource) => {
    if (isProcessing || preparing) return;

    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    const kind = getFileKind(file) as FileKind;

    try {
      if (kind === 'pdf') {
        setPreparing({ label: 'Preparando la primera página del PDF…', progress: null });
        const url = await convertPdfToImageDataUrl(file);
        setPending({ url, fileName: file.name, fileSize: file.size, kind, source });
      } else {
        setPreparing({ label: 'Leyendo la imagen…', progress: 0 });
        const url = await readFileAsDataUrl(file, (progress) =>
          setPreparing({ label: 'Leyendo la imagen…', progress })
        );
        setPending({ url, fileName: file.name, fileSize: file.size, kind, source });
      }
    } catch (err) {
      setPending(null);
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos preparar el archivo. Inténtalo de nuevo o elige otro.'
      );
    } finally {
      setPreparing(null);
    }
  };

  const handleCameraChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handleSelectedFile(file, 'camera');
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handleSelectedFile(file, 'file');
  };

  const openCamera = () => {
    if (isBusy) return;
    setError(null);
    cameraInputRef.current?.click();
  };

  const openFilePicker = () => {
    if (isBusy) return;
    setError(null);
    fileInputRef.current?.click();
  };

  const retakeSelection = () => {
    if (!pending) return;
    const source = pending.source;
    setPending(null);
    setError(null);
    if (source === 'camera') {
      cameraInputRef.current?.click();
    } else {
      fileInputRef.current?.click();
    }
  };

  const confirmPending = () => {
    if (!pending || isProcessing) return;
    const url = pending.url;
    setError(null);
    setPending(null);
    setProcessingStep(0);
    setSubmittedPreview(url);
    onUpload(url);
  };

  const resetUploader = () => {
    setPending(null);
    setSubmittedPreview(null);
    setError(null);
    setProcessingStep(0);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const submitSample = (url: string, sampleData: ProcessedReceiptResponse) => {
    if (isProcessing) return;
    setError(null);
    setPending(null);
    setProcessingStep(0);
    setSubmittedPreview(url);
    onUpload(url, sampleData);
  };

  const handleDragEnter = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isBusy) return;
    dragDepth.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isBusy) return;
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragActive(false);
    if (isBusy) return;

    const file = event.dataTransfer.files?.[0];
    if (file) void handleSelectedFile(file, 'drop');
  };

  const loadSampleReceipt = (vendorType: 'grocery' | 'fuel' | 'hardware') => {
    let title = 'Mercado La Esquina';
    let subtitle = 'Factura de mercado y reventa';
    let items = [
      { desc: 'Arroz Diana 5 kg', amt: '18.500,00' },
      { desc: 'Aceite de girasol 1 L', amt: '12.500,00' },
      { desc: 'Panela 1 kg', amt: '4.500,00' },
    ];
    let total = '35.500,00';
    let sampleData: ProcessedReceiptResponse = {
      vendor: 'Mercado La Esquina',
      date: new Date().toISOString().split('T')[0],
      amount: 35500.0,
      currency: DEFAULT_CURRENCY,
      category: 'inventory',
      line_items: [
        { description: 'Arroz Diana 5 kg', amount: 18500.0 },
        { description: 'Aceite de girasol 1 L', amount: 12500.0 },
        { description: 'Panela 1 kg', amount: 4500.0 },
      ],
      confidence: { vendor: 1.0, date: 1.0, amount: 1.0, category: 1.0 },
      raw_notes: 'Recibo de muestra: Mercado La Esquina',
    };

    if (vendorType === 'fuel') {
      title = 'Estación de Servicio El Roble';
      subtitle = 'Combustible para vehículo comercial';
      items = [{ desc: 'Diésel corriente - 12 galones', amt: '168.000,00' }];
      total = '168.000,00';
      sampleData = {
        vendor: 'Estación de Servicio El Roble',
        date: new Date().toISOString().split('T')[0],
        amount: 168000.0,
        currency: DEFAULT_CURRENCY,
        category: 'transport',
        line_items: [{ description: 'Diésel corriente - 12 galones', amount: 168000.0 }],
        confidence: { vendor: 1.0, date: 1.0, amount: 1.0, category: 1.0 },
        raw_notes: 'Recibo de muestra: Estación de Servicio El Roble',
      };
    } else if (vendorType === 'hardware') {
      title = 'Ferretería El Tornillo Feliz';
      subtitle = 'Herramientas y materiales de ferretería';
      items = [
        { desc: 'Martillo de uña (2 unidades)', amt: '48.000,00' },
        { desc: 'Caja de puntillas y tornillos', amt: '22.000,00' },
      ];
      total = '70.000,00';
      sampleData = {
        vendor: 'Ferretería El Tornillo Feliz',
        date: new Date().toISOString().split('T')[0],
        amount: 70000.0,
        currency: DEFAULT_CURRENCY,
        category: 'equipment',
        line_items: [
          { description: 'Martillo de uña (2 unidades)', amount: 48000.0 },
          { description: 'Caja de puntillas y tornillos', amount: 22000.0 },
        ],
        confidence: { vendor: 1.0, date: 1.0, amount: 1.0, category: 1.0 },
        raw_notes: 'Recibo de muestra: Ferretería El Tornillo Feliz',
      };
    }

    const sampleBase64 = generateSampleReceiptImage(title, subtitle, items, total);
    if (sampleBase64) submitSample(sampleBase64, sampleData);
  };

  return (
    <div className="w-full space-y-4">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={handleCameraChange}
        disabled={isBusy}
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_FILE_ATTRIBUTE}
        className="hidden"
        onChange={handleFileChange}
        disabled={isBusy}
        aria-hidden="true"
        tabIndex={-1}
      />

      {!showPreview ? (
        <div className="space-y-3">
          {preparing ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{preparing.label}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Esto puede tardar unos segundos.</p>
              </div>
              <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                {preparing.progress === null ? (
                  <div className="h-full w-1/2 animate-indeterminate rounded-full bg-indigo-600" />
                ) : (
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-[width] duration-200"
                    style={{ width: `${preparing.progress}%` }}
                  />
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Camera-first action */}
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={isBusy}
                  className="group flex w-full min-w-0 flex-col items-start gap-3 rounded-2xl bg-indigo-600 p-4 text-left text-white shadow-md shadow-indigo-600/20 transition-all hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:p-5"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition-transform group-hover:scale-105">
                    <CameraIcon />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold sm:text-base">Tomar foto del recibo</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-indigo-100">
                      Abre la cámara trasera y enfoca el recibo completo.
                    </span>
                  </span>
                  <span className="mt-auto inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/90">
                    Recomendado en celular
                  </span>
                </button>

                {/* File picker + drop zone */}
                <button
                  type="button"
                  onClick={openFilePicker}
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  disabled={isBusy}
                  className={`group flex w-full min-w-0 flex-col items-start gap-3 rounded-2xl border-2 border-dashed p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:p-5 ${
                    dragActive
                      ? 'border-indigo-500 bg-indigo-50 shadow-md shadow-indigo-500/10 dark:bg-indigo-500/10'
                      : 'border-zinc-300 bg-zinc-50/70 hover:border-indigo-500 hover:bg-indigo-50/40 dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/10'
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-transform group-hover:scale-105 ${
                      dragActive
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    <UploadIcon />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-zinc-800 dark:text-zinc-100">
                      {dragActive ? 'Suelta el archivo aquí' : 'Subir o arrastrar archivo'}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Toca para elegir de tu galería o arrástralo aquí en el escritorio.
                    </span>
                  </span>
                  <span className="mt-auto block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                    JPG, PNG, WEBP o PDF · máx. {MAX_FILE_SIZE_MB} MB
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">JPG</span>
                <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">JPEG</span>
                <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">PNG</span>
                <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">WEBP</span>
                <span className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-zinc-800">PDF</span>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                  Máx. {MAX_FILE_SIZE_MB} MB
                </span>
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              <span className="mt-0.5 shrink-0">
                <AlertIcon />
              </span>
              <p className="min-w-0 flex-1 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Descartar mensaje de error"
                className="shrink-0 rounded-md px-1 text-sm leading-none text-red-500 transition-colors hover:text-red-700 dark:hover:text-red-200"
              >
                ✕
              </button>
            </div>
          )}

          {!preparing && (
            <div className="space-y-2 pt-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                O prueba estos recibos de muestra
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => loadSampleReceipt('grocery')}
                  disabled={isBusy}
                  className="group flex cursor-pointer flex-col items-start rounded-xl border border-zinc-200 bg-white p-2.5 text-left shadow-2xs transition-all hover:border-indigo-500/50 hover:bg-indigo-50/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-950/30"
                >
                  <span className="text-xs font-bold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                    🛒 Factura de mercado
                  </span>
                  <span className="mt-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                    Mercado La Esquina ({formatCurrency(35500)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => loadSampleReceipt('fuel')}
                  disabled={isBusy}
                  className="group flex cursor-pointer flex-col items-start rounded-xl border border-zinc-200 bg-white p-2.5 text-left shadow-2xs transition-all hover:border-sky-500/50 hover:bg-sky-50/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-sky-500/50 dark:hover:bg-sky-950/30"
                >
                  <span className="text-xs font-bold text-zinc-900 group-hover:text-sky-600 dark:text-zinc-100 dark:group-hover:text-sky-400">
                    ⛽ Recibo de combustible
                  </span>
                  <span className="mt-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                    Estación El Roble ({formatCurrency(168000)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => loadSampleReceipt('hardware')}
                  disabled={isBusy}
                  className="group flex cursor-pointer flex-col items-start rounded-xl border border-zinc-200 bg-white p-2.5 text-left shadow-2xs transition-all hover:border-emerald-500/50 hover:bg-emerald-50/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-950/30"
                >
                  <span className="text-xs font-bold text-zinc-900 group-hover:text-emerald-600 dark:text-zinc-100 dark:group-hover:text-emerald-400">
                    🔧 Herramientas y ferretería
                  </span>
                  <span className="mt-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                    Ferretería El Tornillo Feliz ({formatCurrency(70000)})
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="relative w-full overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-md dark:border-zinc-800 dark:bg-zinc-950">
          <div className="relative flex h-56 w-full items-center justify-center bg-zinc-100 dark:bg-zinc-900 sm:h-80">
            {displayUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={displayUrl}
                alt="Vista previa del recibo"
                className="max-h-full max-w-full object-contain p-2"
              />
            )}

            {pending?.kind === 'pdf' && (
              <span className="absolute left-2 top-2 rounded-full bg-zinc-900/80 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-xs">
                PDF · página 1
              </span>
            )}

            {pending?.source === 'camera' && (
              <span className="absolute right-2 top-2 rounded-full bg-emerald-600/90 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-xs">
                Foto tomada
              </span>
            )}

            {submittedPreview && (
              <>
                <div className="pointer-events-none absolute inset-0 bg-indigo-500/5 dark:bg-indigo-400/5" />
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65 px-4 text-center text-white backdrop-blur-xs">
                  <div className="relative flex items-center justify-center">
                    <div className="h-12 w-12 animate-spin rounded-full border-4 border-zinc-700 border-t-indigo-400" />
                    <div className="absolute h-6 w-6 animate-pulse rounded-full bg-indigo-500/20" />
                  </div>
                  <div className="min-w-0">
                    <p aria-live="polite" className="text-sm font-semibold tracking-wide">
                      {PROCESSING_STEPS[processingStep]}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-300">
                      No cierres esta pantalla. Puede tardar unos segundos.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {pending ? (
            <div className="space-y-3 border-t border-zinc-100 p-3 dark:border-zinc-900 sm:p-4">
              <div className="flex min-w-0 items-start gap-2">
                <span className="mt-0.5 shrink-0 text-zinc-500 dark:text-zinc-400">
                  {pending.kind === 'pdf' ? <DocumentIcon /> : <ImageIcon />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                    {pending.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {pending.kind === 'pdf' ? `PDF · se usará la primera página · ` : ''}
                    {formatFileSize(pending.fileSize)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={confirmPending}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 sm:order-1"
                >
                  <CheckIcon />
                  {pending.source === 'camera' ? 'Usar foto' : 'Usar archivo'}
                </button>
                <button
                  type="button"
                  onClick={retakeSelection}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 sm:order-2"
                >
                  {pending.source === 'camera' ? 'Repetir foto' : 'Elegir otro archivo'}
                </button>
              </div>

              <button
                type="button"
                onClick={resetUploader}
                className="min-h-9 w-full cursor-pointer rounded-lg py-1 text-center text-[11px] font-semibold text-zinc-500 transition-colors hover:text-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 dark:text-zinc-400 dark:hover:text-red-400"
              >
                Cancelar y volver
              </button>
            </div>
          ) : (
            <div className="space-y-2 border-t border-zinc-100 p-3 dark:border-zinc-900 sm:p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
                <span className="min-w-0 truncate">
                  {isProcessing ? 'Procesando recibo…' : 'Preparando el envío…'}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div className="h-full w-1/3 animate-indeterminate rounded-full bg-indigo-600" />
              </div>
            </div>
          )}
        </div>
      )}

      {showPreview && error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          <span className="mt-0.5 shrink-0">
            <AlertIcon />
          </span>
          <p className="min-w-0 flex-1 leading-relaxed">{error}</p>
        </div>
      )}

      {/* Embedded CSS for indeterminate progress animation */}
      <style jsx global>{`
        @keyframes indeterminate {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(350%);
          }
        }
        .animate-indeterminate {
          animation: indeterminate 1.4s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
}
