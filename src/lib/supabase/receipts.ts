import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const RECEIPTS_BUCKET = 'receipts';

// Las URLs se generan al leer y caducan pronto: la base solo guarda la ruta.
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export class ReceiptImageError extends Error {
  constructor(
    public readonly code: 'too_large' | 'invalid' | 'upload_failed',
    message: string
  ) {
    super(message);
    this.name = 'ReceiptImageError';
  }
}

export function isReceiptImageData(value: unknown): boolean {
  return typeof value === 'string' && /^data:(?:image\/[^;]+|application\/pdf);base64,/i.test(value);
}

function extensionFor(contentType: string): string {
  const known: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
    'application/pdf': 'pdf',
  };

  const normalized = contentType.toLowerCase();
  if (known[normalized]) return known[normalized];

  const subtype = normalized.split('/')[1] || 'bin';
  return subtype.replace(/[^a-z0-9]/g, '') || 'bin';
}

/**
 * Sube un archivo (imagen o PDF) en data URL al bucket privado y devuelve la ruta
 * que debe guardarse en `expenses.receipt_image_path`.
 */
export async function uploadReceiptImage(dataUrl: string, userId: string): Promise<string> {
  const match = /^data:((?:image\/[^;]+)|application\/pdf);base64,([\s\S]+)$/i.exec(dataUrl);
  if (!match) {
    throw new ReceiptImageError(
      'invalid',
      'El archivo del recibo debe ser una imagen o un PDF en formato válido.'
    );
  }

  const contentType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length === 0) {
    throw new ReceiptImageError(
      'invalid',
      'El archivo del recibo está vacío o no se pudo leer.'
    );
  }

  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new ReceiptImageError(
      'too_large',
      'El archivo del recibo supera el tamaño máximo permitido (10 MB).'
    );
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const path = `recibos/${safeUserId}/${year}/${month}/${crypto.randomUUID()}.${extensionFor(contentType)}`;

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase
    .storage.from(RECEIPTS_BUCKET)
    .upload(path, buffer, { contentType, upsert: false });

  if (error) {
    console.error('Error al subir el archivo del recibo a Supabase Storage:', error);
    throw new ReceiptImageError(
      'upload_failed',
      'No se pudo subir el archivo del recibo.'
    );
  }

  return path;
}

export async function createReceiptSignedUrl(
  path: string | null | undefined
): Promise<string | null> {
  if (!path) return null;

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .storage.from(RECEIPTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error) {
    console.error('Error al crear la URL firmada del recibo:', error);
    return null;
  }

  return data?.signedUrl ?? null;
}

export async function createReceiptSignedUrls(
  paths: Array<string | null | undefined>
): Promise<Map<string, string>> {
  const uniquePaths = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (uniquePaths.length === 0) return new Map();

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .storage.from(RECEIPTS_BUCKET)
    .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);

  if (error) {
    console.error('Error al crear las URLs firmadas de los recibos:', error);
    return new Map();
  }

  const signedUrls = new Map<string, string>();
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      signedUrls.set(item.path, item.signedUrl);
    }
  }

  return signedUrls;
}

/**
 * Borrado best-effort: si falla, no debe impedir borrar el gasto.
 */
export async function deleteReceiptImages(
  paths: Array<string | null | undefined>
): Promise<void> {
  const uniquePaths = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (uniquePaths.length === 0) return;

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase
    .storage.from(RECEIPTS_BUCKET)
    .remove(uniquePaths);

  if (error) {
    console.error('Error al borrar imágenes de recibos de Supabase Storage:', error);
  }
}
