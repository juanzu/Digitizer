import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/supabase/server';
import { parseJsonObject } from '@/lib/supabase/http';
import {
  getUserSettings,
  parseAlertThreshold,
  parseCurrency,
  parseMonthlyBudget,
  upsertUserSettings,
} from '@/lib/userSettingsStore';

type SettingsPayload = {
  monthly_budget?: unknown;
  currency?: unknown;
  alert_threshold?: unknown;
};

export async function GET() {
  try {
    const { user } = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesi?n.' }, { status: 401 });
    }

    const settings = await getUserSettings(user.id);
    return NextResponse.json(settings);
  } catch (error) {
    const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    if (e && (e.code || e.message)) {
      console.error('Error al obtener la configuraci?n (Supabase):', {
        code: e.code,
        message: e.message,
        details: e.details,
        hint: e.hint,
      });
    } else {
      console.error('Error al obtener la configuraci?n:', error);
    }
    return NextResponse.json({ error: 'No se pudo obtener la configuraci?n.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { user } = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesi?n.' }, { status: 401 });
    }

    const body = await parseJsonObject<SettingsPayload>(request);
    if (!body) {
      return NextResponse.json({ error: 'Los datos de configuraci?n no son v?lidos.' }, { status: 400 });
    }

    const monthlyBudgetResult = parseMonthlyBudget(body.monthly_budget);
    if (!monthlyBudgetResult.ok) {
      return NextResponse.json({ error: monthlyBudgetResult.error }, { status: 400 });
    }

    const currencyResult = parseCurrency(body.currency);
    if (!currencyResult.ok) {
      return NextResponse.json({ error: currencyResult.error }, { status: 400 });
    }

    const alertThresholdResult = parseAlertThreshold(body.alert_threshold);
    if (!alertThresholdResult.ok) {
      return NextResponse.json({ error: alertThresholdResult.error }, { status: 400 });
    }

    const saved = await upsertUserSettings(user.id, {
      monthly_budget: monthlyBudgetResult.value,
      currency: currencyResult.value,
      alert_threshold: alertThresholdResult.value,
    });

    return NextResponse.json(saved);
  } catch (error) {
    const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    if (e && (e.code || e.message)) {
      console.error('Error al guardar la configuraci?n (Supabase):', {
        code: e.code,
        message: e.message,
        details: e.details,
        hint: e.hint,
      });
    } else {
      console.error('Error al guardar la configuraci?n:', error);
    }
    return NextResponse.json({ error: 'No se pudo guardar la configuraci?n.' }, { status: 500 });
  }
}
