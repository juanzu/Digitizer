import 'server-only';

import { ExpenseCategory, VendorMemoryInfo } from '@/types/expense';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface VendorMemoryEntry {
  typical_category: ExpenseCategory;
  amount_history: number[];
  average_amount: number;
  last_seen: string;
  user_id: string; // uuid, references auth.users
}

// Funciones auxiliares definidas en este archivo para evitar imports circulares

function normalizeVendorName(vendorName: string): string {
  return vendorName.trim().toLowerCase();
}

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
 * RLS filtrará automáticamente por user_id = auth.uid().
 */
export async function getVendorMemoryStore(): Promise<Record<string, VendorMemoryEntry>> {
  const supabase = await createSupabaseServerClient();
  // Usamos un cast que incluye todas las columnas de la tabla vendor_memory
  const { data, error } = await supabase.from('vendor_memory')
    .select('user_id, vendor_name, typical_category, average_amount, amount_history, last_seen');

  if (error) {
    console.error('Error al leer la memoria de proveedores desde Supabase:', error);
    throw new Error('No se pudo leer la memoria de proveedores.');
  }

  const store: Record<string, VendorMemoryEntry> = {};
  for (const row of (data ?? []) as {
    user_id: string;
    vendor_name: string;
    typical_category: string | null;
    average_amount: number | string | null;
    amount_history: unknown;
    last_seen: string | null;
  }[]) {
    if (row.user_id && row.vendor_name) {
      // Almacenar usando user_id + vendor_name como clave composta
      const key = `${row.user_id}:${row.vendor_name}`;
      store[key] = {
        typical_category: (row.typical_category || 'misc') as ExpenseCategory,
        amount_history: Array.isArray(row.amount_history) ? row.amount_history : [],
        average_amount: Number(row.average_amount) || 0,
        last_seen: row.last_seen || new Date().toISOString().slice(0, 10),
        user_id: row.user_id,
      };
    }
  }

  return store;
}

/**
 * Guarda el historial de un proveedor para el usuario actual.
 * Si el proveedor ya existe (matching fuzzy), actualiza; si no, crea nuevo.
 *
 * @param userId ID del usuario autenticado.
 */
export async function saveVendorMemoryStore(
  store: Record<string, VendorMemoryEntry>,
  userId: string
): Promise<void> {
  // Convertir el store client-side a filas para upsert
  const rows = Object.entries(store).map(([fullKey, entry]) => {
    const [uid, vendorName] = fullKey.split(':');
    return {
      user_id: uid || userId,
      vendor_name: vendorName || '',
      typical_category: entry.typical_category,
      visit_count: entry.amount_history.length,
      avg_amount: entry.average_amount,
      amount_history: entry.amount_history,
      last_seen: entry.last_seen,
    } as {
      user_id: string;
      vendor_name: string;
      typical_category: string | null;
      visit_count: number;
      avg_amount: number | string | null;
      amount_history: number[];
      last_seen: string | null;
    };
  });

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('vendor_memory')
    .upsert(rows, { onConflict: 'user_id, vendor_name' });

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
      anomalyWarning = `Este monto es notablemente más alto que tu gasto habitual aquí (${matchedEntry.average_amount.toFixed(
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

    // Persistir en Supabase
    // La función lanza error si falla, el try/catch externo lo maneja
    await saveVendorMemoryStore(store, userId);
  } catch (error) {
    // Registrar el proveedor es un extra: no debe tumbar la creación del gasto.
    console.error('No se pudo registrar la memoria del proveedor:', error);
  }
}