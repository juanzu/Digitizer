import type {
  ConfidenceScores,
  Expense,
  ExpenseCategory,
  LineItem,
} from '@/types/expense';
import type { VendorMemoryEntry } from '@/lib/vendorMemoryStore';

export interface ExpenseRow {
  id: string;
  vendor: string | null;
  expense_date: string | null;
  total_amount: number | string | null;
  currency: string | null;
  category: string | null;
  items: unknown;
  confidence: unknown;
  receipt_image_path: string | null;
  raw_notes: string | null;
  created_at: string;
}

export interface VendorMemoryRow {
  vendor_name: string;
  typical_category: string | null;
  visit_count: number | null;
  avg_amount: number | string | null;
  amount_history: unknown;
  updated_at: string | null;
}

const DEFAULT_CONFIDENCE: ConfidenceScores = {
  vendor: 0,
  date: 0,
  amount: 0,
  category: 0,
};

function toNumber(value: unknown, fallback: number | null = null): number | null {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toConfidence(value: unknown): ConfidenceScores {
  const source =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};

  return {
    vendor: toNumber(source.vendor, DEFAULT_CONFIDENCE.vendor)!,
    date: toNumber(source.date, DEFAULT_CONFIDENCE.date)!,
    amount: toNumber(source.amount, DEFAULT_CONFIDENCE.amount)!,
    category: toNumber(source.category, DEFAULT_CONFIDENCE.category)!,
  };
}

function toLineItems(value: unknown): LineItem[] {
  return Array.isArray(value) ? (value as LineItem[]) : [];
}

export function rowToExpense(
  row: ExpenseRow,
  imageThumbnail: string | null
): Expense {
  return {
    id: row.id,
    vendor: row.vendor,
    date: row.expense_date,
    amount: toNumber(row.total_amount),
    currency: row.currency ?? undefined,
    category: (row.category || 'misc') as ExpenseCategory,
    line_items: toLineItems(row.items),
    confidence: toConfidence(row.confidence),
    raw_notes: row.raw_notes ?? null,
    image_thumbnail: imageThumbnail,
    created_at: row.created_at,
  };
}

export function expenseToRow(
  expense: Expense,
  receiptImagePath: string | null
): ExpenseRow {
  return {
    id: expense.id,
    vendor: expense.vendor,
    expense_date: expense.date,
    total_amount: expense.amount,
    currency: expense.currency ?? null,
    category: expense.category || 'misc',
    items: expense.line_items ?? [],
    confidence: expense.confidence,
    receipt_image_path: receiptImagePath,
    raw_notes: expense.raw_notes,
    created_at: expense.created_at,
  };
}

export function expenseUpdatesToRow(
  updates: Partial<Expense>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};

  if ('vendor' in updates) row.vendor = updates.vendor;
  if ('date' in updates) row.expense_date = updates.date;
  if ('amount' in updates) row.total_amount = updates.amount;
  if ('currency' in updates) row.currency = updates.currency ?? null;
  if ('category' in updates) row.category = updates.category;
  if ('line_items' in updates) row.items = updates.line_items;
  if ('confidence' in updates) row.confidence = updates.confidence;
  if ('raw_notes' in updates) row.raw_notes = updates.raw_notes;

  return row;
}

export function vendorRowToEntry(row: VendorMemoryRow): VendorMemoryEntry {
  const history = Array.isArray(row.amount_history)
    ? row.amount_history
        .map((value) => toNumber(value))
        .filter((value): value is number => value !== null)
    : [];

  return {
    typical_category: (row.typical_category || 'misc') as ExpenseCategory,
    amount_history: history,
    average_amount: toNumber(row.avg_amount, 0)!,
    last_seen: row.updated_at
      ? row.updated_at.slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  };
}

export function vendorEntryToRow(
  vendorName: string,
  entry: VendorMemoryEntry
): VendorMemoryRow {
  return {
    vendor_name: vendorName,
    typical_category: entry.typical_category,
    visit_count: entry.amount_history.length,
    avg_amount: entry.average_amount,
    amount_history: entry.amount_history,
    updated_at: entry.last_seen,
  };
}
