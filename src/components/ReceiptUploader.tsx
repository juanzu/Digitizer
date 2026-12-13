'use client';

import { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { ProcessedReceiptResponse } from '@/types/expense';
import { convertPdfToImageDataUrl } from '@/lib/pdfRenderer';
import { DEFAULT_CURRENCY, formatCurrency } from '@/lib/textos';

interface ReceiptUploaderProps {
  onUpload: (base64Image: string, sampleData?: ProcessedReceiptResponse) => void;
  isProcessing: boolean;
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

export default function ReceiptUploader({ onUpload, isProcessing }: ReceiptUploaderProps) {
  const [dragActive, setDragActive] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isRenderingPdf, setIsRenderingPdf] = useState(false);

  const handleFile = async (file: File) => {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');

    if (!isPdf && !isImage) {
      alert('Sube una imagen válida (PNG, JPG, WEBP) o un documento PDF.');
      return;
    }

    if (isPdf) {
      setIsRenderingPdf(true);
      try {
        const imageDataUrl = await convertPdfToImageDataUrl(file);
        setPreviewUrl(imageDataUrl);
        onUpload(imageDataUrl);
      } catch (err: any) {
        console.error('No se pudo convertir el recibo PDF:', err);
        alert(`Error al procesar el PDF: ${err.message || 'No se pudo renderizar el documento PDF.'}`);
      } finally {
        setIsRenderingPdf(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;
      setPreviewUrl(base64);
      onUpload(base64);
    };
    reader.readAsDataURL(file);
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
      amount: 35500.00,
      currency: DEFAULT_CURRENCY,
      category: 'inventory',
      line_items: [
        { description: 'Arroz Diana 5 kg', amount: 18500.00 },
        { description: 'Aceite de girasol 1 L', amount: 12500.00 },
        { description: 'Panela 1 kg', amount: 4500.00 },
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
        amount: 168000.00,
        currency: DEFAULT_CURRENCY,
        category: 'transport',
        line_items: [
          { description: 'Diésel corriente - 12 galones', amount: 168000.00 },
        ],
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
        amount: 70000.00,
        currency: DEFAULT_CURRENCY,
        category: 'equipment',
        line_items: [
          { description: 'Martillo de uña (2 unidades)', amount: 48000.00 },
          { description: 'Caja de puntillas y tornillos', amount: 22000.00 },
        ],
        confidence: { vendor: 1.0, date: 1.0, amount: 1.0, category: 1.0 },
        raw_notes: 'Recibo de muestra: Ferretería El Tornillo Feliz',
      };
    }

    const sampleBase64 = generateSampleReceiptImage(title, subtitle, items, total);
    if (sampleBase64) {
      setPreviewUrl(sampleBase64);
      onUpload(sampleBase64, sampleData);
    }
  };

  const handleDrag = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const onButtonClick = () => {
    fileInputRef.current?.click();
  };

  const resetUploader = () => {
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="w-full space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept="image/*,application/pdf,.pdf"
        onChange={handleChange}
        disabled={isProcessing || isRenderingPdf}
      />

      {!previewUrl ? (
        <div className="space-y-4">
          <div
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            onClick={onButtonClick}
            className={`relative group flex flex-col items-center justify-center w-full h-56 sm:h-80 rounded-2xl border-2 border-dashed transition-all duration-300 cursor-pointer overflow-hidden
              ${
                dragActive
                  ? 'border-indigo-500 bg-indigo-500/5 dark:bg-indigo-500/10 shadow-lg shadow-indigo-500/10'
                  : 'border-zinc-300 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/20 hover:border-indigo-500 dark:hover:border-indigo-500 hover:bg-indigo-50/20 dark:hover:bg-indigo-950/20'
              }`}
          >
            {/* Decorative gradients */}
            <div className="absolute inset-0 bg-radial-gradient from-indigo-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

            <div className="flex flex-col items-center justify-center p-4 sm:p-6 text-center space-y-3 sm:space-y-4">
              <div className="p-4 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 group-hover:scale-110 group-hover:text-indigo-500 dark:group-hover:text-indigo-400 transition-all duration-300">
                {isRenderingPdf ? (
                  <div className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" x2="12" y1="3" y2="15"/>
                  </svg>
                )}
              </div>
              <div>
                <p className="text-base font-semibold text-zinc-800 dark:text-zinc-200">
                  {isRenderingPdf ? 'Procesando página del PDF...' : 'Arrastra y suelta tu recibo o factura en PDF'}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Admite imágenes PNG, JPG, WEBP y facturas en PDF
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onButtonClick();
                }}
                disabled={isRenderingPdf}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-black shadow-sm group-hover:bg-indigo-600 dark:group-hover:bg-indigo-400 group-hover:text-white dark:group-hover:text-black transition-all duration-300 cursor-pointer disabled:opacity-50"
              >
                {isRenderingPdf ? 'Procesando...' : 'Seleccionar archivos'}
              </button>
            </div>
          </div>

          {/* Quick Demo Sample Receipts */}
          <div className="space-y-2 pt-2">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
              O prueba estos recibos de muestra
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => loadSampleReceipt('grocery')}
                disabled={isProcessing}
                className="flex flex-col items-start p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 hover:border-indigo-500/50 transition-all text-left group cursor-pointer shadow-2xs"
              >
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                  🛒 Factura de mercado
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Mercado La Esquina ({formatCurrency(35500)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => loadSampleReceipt('fuel')}
                disabled={isProcessing}
                className="flex flex-col items-start p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:bg-sky-50/50 dark:hover:bg-sky-950/30 hover:border-sky-500/50 transition-all text-left group cursor-pointer shadow-2xs"
              >
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-sky-600 dark:group-hover:text-sky-400">
                  ⛽ Recibo de combustible
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Estación El Roble ({formatCurrency(168000)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => loadSampleReceipt('hardware')}
                disabled={isProcessing}
                className="flex flex-col items-start p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 hover:border-emerald-500/50 transition-all text-left group cursor-pointer shadow-2xs"
              >
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                  🔧 Herramientas y ferretería
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Ferretería El Tornillo Feliz ({formatCurrency(70000)})
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden shadow-md">
          {/* Image Preview Container */}
          <div className="relative w-full h-56 sm:h-80 flex items-center justify-center bg-zinc-100 dark:bg-zinc-900">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Vista previa del recibo"
              className="max-w-full max-h-full object-contain p-2 transition-all duration-300 filter group-hover:brightness-95"
            />

            {/* Scanning Laser Animation */}
            {isProcessing && (
              <>
                {/* Visual laser bar */}
                <div className="absolute left-0 right-0 h-1.5 bg-indigo-500/80 dark:bg-indigo-400/80 shadow-[0_0_15px_#4f46e5] dark:shadow-[0_0_15px_#818cf8] animate-scan pointer-events-none" />
                {/* Tinted Overlay */}
                <div className="absolute inset-0 bg-indigo-500/5 dark:bg-indigo-400/5 pointer-events-none" />
              </>
            )}

            {/* Status / Loader Overlay */}
            {isProcessing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xs text-white space-y-3">
                <div className="relative flex items-center justify-center">
                  <div className="w-12 h-12 rounded-full border-4 border-zinc-700 border-t-indigo-400 animate-spin" />
                  <div className="absolute w-6 h-6 rounded-full bg-indigo-500/20 animate-pulse" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold tracking-wide">Procesando recibo...</p>
                  <p className="text-[10px] text-zinc-400 mt-1">Extrayendo campos con IA</p>
                </div>
              </div>
            )}
          </div>

          {/* Action Bar */}
          {!isProcessing && (
            <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 border-t border-zinc-100 dark:border-zinc-900 bg-zinc-50/50 dark:bg-zinc-950/50">
              <span className="text-xs text-zinc-500 dark:text-zinc-500 flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-500">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                  <polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
                Listo para digitalizar
              </span>
              <button
                type="button"
                onClick={resetUploader}
                className="text-xs font-semibold text-red-500 hover:text-red-600 dark:hover:text-red-400 transition-colors py-1 px-2 rounded-lg hover:bg-red-500/5 cursor-pointer"
              >
                Quitar archivo
              </button>
            </div>
          )}
        </div>
      )}

      {/* Embedded CSS for scan line animation */}
      <style jsx global>{`
        @keyframes scan {
          0% { top: 0%; }
          50% { top: 100%; }
          100% { top: 0%; }
        }
        .animate-scan {
          animation: scan 3s infinite linear;
        }
      `}</style>
    </div>
  );
}
