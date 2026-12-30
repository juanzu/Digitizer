import 'server-only';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  BUDGET_CURRENCY_OPTIONS,
  DEFAULT_ALERT_THRESHOLD,
  DEFAULT_MONTHLY_BUDGET,
  MAX_MONTHLY_BUDGET,
  SETTINGS_SELECT,
  defaultUserSettings,
  isBudgetCurrency,
  type BudgetCurrency,
  type UserSettings,
} from '@/lib/userSettings';

interface UserSettingsRow {
  user_id: string;
  monthly_budget: number | string | null;
  currency: string | null;
  alert_threshold: number | string | null;
  created_at: string | null;
  updated_at: string | null;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function logSupabaseError(context: string, error: unknown) {
  const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
  if (e && (e.code || e.message)) {
    console.error(context, { code: e.code, message: e.message, details: e.details, hint: e.hint });
  } else {
    console.error(context, error);
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function rowToSettings(row: UserSettingsRow): UserSettings {
  const monthly = toFiniteNumber(row.monthly_budget);
  const threshold = toFiniteNumber(row.alert_threshold);
  const currency = isBudgetCurrency(row.currency) ? row.currency : 'COP';

  return {
    user_id: row.user_id,
    monthly_budget: monthly !== null && monthly >= 0 ? monthly : DEFAULT_MONTHLY_BUDGET,
    currency,
    alert_threshold:
      threshold !== null && threshold > 0 && threshold <= 100 ? threshold : DEFAULT_ALERT_THRESHOLD,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

export function parseMonthlyBudget(value: unknown): ValidationResult<number> {
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: 'El presupuesto mensual es obligatorio.' };
  }
  const amount = toFiniteNumber(value);
  if (amount === null) {
    return { ok: false, error: 'El presupuesto mensual debe ser un n?mero v?lido.' };
  }
  if (amount < 0) {
    return { ok: false, error: 'El presupuesto mensual no puede ser negativo.' };
  }
  if (amount > MAX_MONTHLY_BUDGET) {
    return { ok: false, error: 'El presupuesto mensual supera el l?mite permitido.' };
  }
  return { ok: true, value: Math.round(amount * 100) / 100 };
}

export function parseCurrency(value: unknown): ValidationResult<BudgetCurrency> {
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: 'La moneda es obligatoria.' };
  }
  if (!isBudgetCurrency(value)) {
    return {
      ok: false,
      error: 'La moneda debe ser una de: ' + BUDGET_CURRENCY_OPTIONS.join(', ') + '.',
    };
  }
  return { ok: true, value };
}

export function parseAlertThreshold(value: unknown): ValidationResult<number> {
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: 'El umbral de alerta es obligatorio.' };
  }
  const threshold = toFiniteNumber(value);
  if (threshold === null) {
    return { ok: false, error: 'El umbral de alerta debe ser un n?mero v?lido.' };
  }
  if (threshold <= 0 || threshold > 100) {
    return { ok: false, error: 'El umbral de alerta debe estar entre 1 y 100.' };
  }
  return { ok: true, value: Math.round(threshold * 100) / 100 };
}

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('user_settings')
    .select(SETTINGS_SELECT)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    logSupabaseError('Error al obtener la configuraci?n del usuario (Supabase):', error);
    throw new Error('No se pudo obtener la configuraci?n.');
  }

  if (!data) return defaultUserSettings(userId);
  return rowToSettings(data as UserSettingsRow);
}

export async function upsertUserSettings(
  userId: string,
  input: { monthly_budget: number; currency: BudgetCurrency; alert_threshold: number }
): Promise<UserSettings> {
  const supabase = await createSupabaseServerClient();
  const now = new Date().toISOString();

  // Importante: NO incluir created_at aqu?. En actualizaci?n evita sobrescribirlo.
  // En inserci?n, la columna usa su default now() definido en la migraci?n.
  const { data, error } = await supabase
    .from('user_settings')
    .upsert(
      {
        user_id: userId,
        monthly_budget: input.monthly_budget,
        currency: input.currency,
        alert_threshold: input.alert_threshold,
        updated_at: now,
      },
      { onConflict: 'user_id' }
    )
    .select(SETTINGS_SELECT)
    .single();

  if (error) {
    logSupabaseError('Error al guardar la configuraci?n del usuario (Supabase):', error);
    throw new Error('No se pudo guardar la configuraci?n.');
  }

  return rowToSettings(data as UserSettingsRow);
}
