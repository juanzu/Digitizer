import { NextResponse } from 'next/server';
import type {
  ConfidenceScores,
  ExpenseCategory,
  LineItem,
} from '@/types/expense';
import { ReceiptImageError } from './receipts';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ExpensePayload {
  id?: string;
  vendor?: string | null;
  date?: string | null;
  amount?: number | null;
  currency?: string;
  category?: ExpenseCategory;
  line_items?: LineItem[];
  confidence?: ConfidenceScores;
  raw_notes?: string | null;
  image_thumbnail?: string | null;
}

export async function parseJsonObject<T extends object>(
  request: Request
): Promise<T | null> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/**
 * Traduce errores internos a respuestas en español sin exponer detalles de
 * Supabase al cliente.
 */
export function apiErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ReceiptImageError) {
    const status =
      error.code === 'too_large' ? 413 : error.code === 'invalid' ? 400 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
