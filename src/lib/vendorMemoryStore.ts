import 'server-only';

import { ExpenseCategory, VendorMemoryInfo } from '@/types/expense';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import {
  VendorMemoryRow,
  vendorEntryToRow,
  vendorRowToEntry,
} from '@/lib/supabase/mappers';

export interface VendorMemoryEntry {
  typical_category: ExpenseCategory;
  amount_history: number[];
  average_amount: number;
  last_seen: string;
  user_id: string; // uuid, references auth.users
}

export type VendorMemoryStore = Record<string, VendorMemoryEntry>;

export function normalizeVendorName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/gi, '') // Strip punctuation
    .replace(/\s+/g, ' '); // Collapse multiple spaces
}

function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

export async function getVendorMemoryStore(): Promise<VendorMemoryStore> {
  const { data, error } = await getSupabaseServerClient()
    .from('vendor_memory')
    .select('*');

  if (error) {
    console.error('Error al leer la memoria de proveedores desde Supabase:', error);
    throw new Error('No se pudo leer la memoria de proveedores.');
  }

  const store: VendorMemoryStore = {};
  for (const row of (data ?? []) as VendorMemoryRow[]) {
    if (!row.vendor_name) continue;
    store[row.vendor_name] = vendorRowToEntry(row);
  }

  return store;
}

export async function saveVendorMemoryStore(
  store: VendorMemoryStore
): Promise<void> {
  const rows = Object.entries(store).map(([vendorName, entry]) =>
    vendorEntryToRow(vendorName, entry)
  );

  if (rows.length === 0) return;

  const { error } = await getSupabaseServerClient()
    .from('vendor_memory')
    .upsert(rows, { onConflict: 'vendor_name' });

  if (error) {
    console.error('Error al guardar la memoria de proveedores en Supabase:', error);
    throw new Error('No se pudo guardar la memoria de proveedores.');
  }
}

export async function checkVendorMemory(
  vendorName: string | null,
  amount: number | null
): Promise<VendorMemoryInfo | undefined> {
  if (!vendorName || !vendorName.trim()) return undefined;

  try {
    const store = await getVendorMemoryStore();
    const normalized = normalizeVendorName(vendorName);
    if (!normalized) return undefined;

    let matchedEntry: VendorMemoryEntry | null = null;

    // 1. Direct match
    if (store[normalized]) {
      matchedEntry = store[normalized];
    } else {
      // 2. Fuzzy match (Levenshtein distance <= 2 or substring)
      const keys = Object.keys(store);
      for (const key of keys) {
        if (
          key === normalized ||
          (normalized.length > 4 && (key.includes(normalized) || normalized.includes(key))) ||
          levenshteinDistance(key, normalized) <= 2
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

export async function recordVendorExpense(
  vendorName: string | null,
  amount: number | null,
  category: ExpenseCategory,
  userId: string
): Promise<void> {
  if (!vendorName || !vendorName.trim()) return;

  try {
    const store = await getVendorMemoryStore();
    const normalized = normalizeVendorName(vendorName);
    if (!normalized) return;

    // Find existing key or use new normalized key
    let targetKey = normalized;
    const keys = Object.keys(store);
    for (const key of keys) {
      if (
        key === normalized ||
        (normalized.length > 4 && (key.includes(normalized) || normalized.includes(key))) ||
        levenshteinDistance(key, normalized) <= 2
      ) {
        targetKey = key;
        break;
      }
    }

    const existing = store[targetKey] || {
      typical_category: category,
      amount_history: [],
      average_amount: 0,
      last_seen: new Date().toISOString().split('T')[0],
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
      typical_category: category, // Let saved category win
      amount_history: history,
      average_amount: avg,
      last_seen: new Date().toISOString().split('T')[0],
      user_id: userId,
    };

    const { error } = await getSupabaseServerClient()
      .from('vendor_memory')
      .upsert(vendorEntryToRow(targetKey, entry), {
        onConflict: 'vendor_name',
      });

    if (error) {
      console.error('Error al guardar la memoria del proveedor en Supabase:', error);
    }
  } catch (error) {
    // Registrar el proveedor es un extra: no debe tumbar la creación del gasto.
    console.error('No se pudo registrar la memoria del proveedor:', error);
  }
}
