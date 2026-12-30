import 'server-only';

import { ExpenseCategory, VendorMemoryInfo } from '@/types/expense';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface VendorMemoryEntry {
  typical_category: ExpenseCategory;
  amount_history: number[];
  average_amount: number;
  last_seen: string; // nombre interno de la app; en la BD se guarda como updated_at
  user_id: string; // uuid, references auth.users
}

/** Función auxiliar para normalizar el nombre del proveedor */
function normalizeVendorName(vendorName: string): string {
  return vendorName.trim().toLowerCase();
}

/** Función auxiliar para calcular distancia de Levenshtein */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = i;
  }
  for (let i = 1; i <= a.length; i++) {
    matrix[0 * (i + 1)] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[j * (i + 1)] = Math.min(
        matrix[(j - 1) * (i + 1) + 1] + 1, // deletion
        matrix[j * (i + 1)] + 1, // insertion
        matrix[(j - 1) * (i + 1)] + cost // substitution
      );
    }
  }

  return matrix[b.length * (a.length + 1)];
}

/**
 * Lee la memoria de proveedores del usuario autenticado.
 * RLS filtrar automáticamente por user_id = auth.uid().
 * Usa lista explícita de columnas reales; NO select('*').
 */
export async function getVendorMemoryStore(): Promise<Record<string, VendorMemoryEntry>> {
  const supabase = await createSupabaseServerClient();
  // Columnas reales de vendor_memory: user_id, vendor_name, typical_category, avg_amount, amount_history, updated_at
  // Seleccionamos solo las columnas que existen; evitamos select('*')
  const { data, error } = await supabase.from('vendor_memory')
    .select('user_id, vendor_name, typical_category, avg_amount, amount_history, updated_at');

  if (error) {
    console.error('Error al leer la memoria de proveedores desde Supabase:', error);
    throw new Error('No se pudo leer la memoria de proveedores.');
  }

  const store: Record<string, VendorMemoryEntry> = {};
  for (const row of (data ?? []) as {
    user_id: string;
    vendor_name: string;
    typical_category: string | null;
    avg_amount: number | string | null;
    amount_history: unknown;
    updated_at: string | null;
  }[]) {
    if (row.user_id && row.vendor_name) {
      // Almacenar usando user_id + vendor_name como clave composta
      // La columna real es updated_at; la app lo mapea a last_seen
      const key = `${row.user_id}:${row.vendor_name}`;
      store[key] = {
        // Preserve slug as-is; do not silently coerce unknown slugs.
        typical_category: (row.typical_category ?? '').trim(),
        amount_history: Array.isArray(row.amount_history) ? row.amount_history : [],
        average_amount: Number(row.avg_amount) || 0,
        last_seen: row.updated_at || new Date().toISOString().slice(0, 10),
        user_id: row.user_id,
      };
    }
  }

  return store;
}

/**
 * Guarda el historial de un proveedor para el usuario actual.
 * Si el proveedor ya existe (matching fuzzy), actualiza; si no, crea nuevo.
 * Realiza upsert con onConflict: 'user_id, vendor_name'.
 *
 * @param userId ID del usuario autenticado.
 */
export async function saveVendorMemoryStore(
  store: Record<string, VendorMemoryEntry>,
  userId: string
): Promise<void> {
  // Convertir el store client-side a filas para upsert
  // Mapeo: last_seen (app) -> updated_at (columna real); avg_amount, visit_count, amount_history, vendor_name, user_id ya coinciden
  const rows = Object.entries(store).map(([fullKey, entry]) => {
    const [uid, vendorName] = fullKey.split(':');
    return {
      user_id: uid || userId,
      vendor_name: vendorName || '',
      typical_category: entry.typical_category,
      visit_count: entry.amount_history.length,
      avg_amount: entry.average_amount,
      amount_history: entry.amount_history,
      updated_at: entry.last_seen, // columna real del esquema vendor_memory
    } as {
      user_id: string;
      vendor_name: string;
      typical_category: string | null;
      visit_count: number;
      avg_amount: number | string | null;
      amount_history: number[];
      updated_at: string | null;
    };
  });

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('vendor_memory')
    .upsert(rows, { onConflict: 'user_id,vendor_name' });

  if (error) {
    console.error('Error al guardar la memoria de proveedores en Supabase:', error);
    throw new Error('No se pudo guardar la memoria de proveedores.');
  }
}

/**
 * Consulta la memoria de proveedores para un proveedor dado.
 * Tolerante a fallos: si Supabase falla, devuelve undefined sin romper OCR.
 */
export async function checkVendorMemory(
  vendorName: string | null,
  amount: number | null,
  userId: string
): Promise<VendorMemoryInfo | undefined> {
  if (!vendorName || !vendorName.trim()) return undefined;

  try {
    const store = await getVendorMemoryStore();

    // Las claves en store son "userId:vendorNameNormalized"
    const normalized = vendorName.trim().toLowerCase();
    const keys = Object.keys(store);
    let matchedEntry: VendorMemoryEntry | null = null;

    // 1. Direct match
    if (keys.includes(`${userId}:${normalized}`)) {
      matchedEntry = store[`${userId}:${normalized}`];
    } else {
      // 2. Fuzzy match (substring o Levenshtein <= 2)
      for (const key of keys) {
        const [storedUser, storedVendor] = key.split(':');
        if (storedUser !== userId) continue; // Safety: solo de este usuario

        if (
          storedVendor === normalized ||
          (normalized.length > 4 &&
            (storedVendor.includes(normalized) || normalized.includes(storedVendor))) ||
          levenshteinDistance(storedVendor, normalized) <= 2
        ) {
          matchedEntry = store[key];
          break;
        }
      }
    }

    if (!matchedEntry) return undefined;

    const visitCount = matchedEntry.amount_history.length;
    const isHighAnomaly =
      amount !== null &&
      amount > 0 &&
      matchedEntry.average_amount > 0 &&
      amount > 2 * matchedEntry.average_amount;

    let anomalyWarning: string | undefined = undefined;
    if (isHighAnomaly) {
      anomalyWarning = `Este monto es notablemente más alto que tu gasto habitual (${matchedEntry.average_amount.toFixed(
        2
      )}). Confirma que el monto sea correcto.`;
    }

    return {
      is_recognized: true,
      visit_count: visitCount,
      typical_category: matchedEntry.typical_category,
      average_amount: matchedEntry.average_amount,
      last_seen: matchedEntry.last_seen,
      is_high_amount_anomaly: isHighAnomaly,
      anomaly_warning: anomalyWarning,
    };
  } catch (error) {
    // La memoria de proveedores es un extra: no debe romper el OCR.
    console.error('No se pudo consultar la memoria de proveedores:', error);
    return undefined;
  }
}

/**
 * Registra un nuevo gasto para un proveedor en la memoria.
 * Tolerante a fallos: si falla, no tumba la creación del gasto.
 * Loguea detalles del error original de Supabase (code, message, details, hint) en el servidor.
 *
 * @param userId ID del usuario autenticado.
 */
export async function recordVendorExpense(
  vendorName: string | null,
  amount: number | null,
  category: ExpenseCategory,
  userId: string
): Promise<void> {
  if (!vendorName || !vendorName.trim()) return;

  try {
    const store = await getVendorMemoryStore();

    // Key composed: "userId:vendorNameNormalized"
    const normalized = vendorName.trim().toLowerCase();
    const fullKey = `${userId}:${normalized}`;

    // Find existing key or use new normalized key
    let targetKey = fullKey;
    const keys = Object.keys(store);
    for (const key of keys) {
      if (
        key === fullKey ||
        (normalized.length > 4 &&
          (key.includes(fullKey) || fullKey.includes(key))) ||
        levenshteinDistance(key.substring(key.indexOf(':') + 1), normalized) <= 2
      ) {
        targetKey = key;
        break;
      }
    }

    const existing = store[targetKey] || {
      typical_category: category,
      amount_history: [],
      average_amount: 0,
      last_seen: new Date().toISOString().slice(0, 10),
      user_id: userId,
    };

    const history = [...existing.amount_history];
    if (amount !== null && amount > 0) {
      history.push(Math.round(amount * 100) / 100);
    }

    // Cap at last 20 entries
    if (history.length > 20) {
      history.shift();
    }

    const avg =
      history.length > 0
        ? Math.round(
            (history.reduce((sum, val) => sum + val, 0) / history.length) * 100
          ) / 100
        : 0;

    const entry: VendorMemoryEntry = {
      typical_category: category,
      amount_history: history,
      average_amount: avg,
      last_seen: new Date().toISOString().slice(0, 10),
      user_id: userId,
    };

    // Actualizar en store client-side
    store[targetKey] = entry;

    // Persistir en Supabase (upsert con onConflict)
    // La función lanza error si falla, el try/catch externo lo maneja
    await saveVendorMemoryStore(store, userId);
  } catch (error: unknown) {
    const supa = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    if (supa && (supa.code || supa.message)) {
      console.error('No se pudo registrar la memoria del proveedor (Supabase):', {
        code: supa.code,
        message: supa.message,
        details: supa.details,
        hint: supa.hint,
      });
    } else {
      console.error('No se pudo registrar la memoria del proveedor:', error);
    }
  }
}
