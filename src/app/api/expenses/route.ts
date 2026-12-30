import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/supabase/server';
import { getExpenses, addExpense, clearExpenses } from '@/lib/expensesStore';
import { recordVendorExpense } from '@/lib/vendorMemoryStore';
import { assertCategoryActiveForUser, ensureDefaultCategories } from '@/lib/categoriesStore';
import { Expense } from '@/types/expense';
import {
  apiErrorResponse,
  parseJsonObject,
  type ExpensePayload,
} from '@/lib/supabase/http';

export async function GET() {
  try {
    const { user, } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const expenses = await getExpenses();
    return NextResponse.json(expenses);
  } catch (error) {
    console.error('Error al obtener gastos desde la API:', error);
    return apiErrorResponse(error, 'No se pudieron obtener los gastos.');
  }
}

export async function POST(request: Request) {
  const body = await parseJsonObject<ExpensePayload>(request);
  if (!body) {
    return NextResponse.json(
      { error: 'Los datos del gasto no son válidos.' },
      { status: 400 }
    );
  }

  try {
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const userId = user.id;
    await ensureDefaultCategories(userId);

    const requestedCategory = (body.category || 'misc').trim() || 'misc';
    try {
      await assertCategoryActiveForUser(userId, requestedCategory);
    } catch (err) {
      const msg = (err as Error)?.message || 'La categoría seleccionada no es válida.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    // Build a standard Expense structure (user_id se asigna en el servidor)
    const newExpense: Expense = {
      id: body.id || crypto.randomUUID(),
      user_id: user.id,
      vendor: body.vendor !== undefined ? body.vendor : null,
      date: body.date !== undefined ? body.date : null,
      amount: body.amount !== undefined ? body.amount : null,
      currency: body.currency,
      category: requestedCategory,
      line_items: body.line_items || [],
      confidence: body.confidence || {
        vendor: body.vendor ? 1.0 : 0.0,
        date: body.date ? 1.0 : 0.0,
        amount: body.amount ? 1.0 : 0.0,
        category: body.category ? 1.0 : 0.0,
      },
      raw_notes: body.raw_notes || null,
      image_thumbnail: body.image_thumbnail || null,
      created_at: new Date().toISOString(),
    };

    // Guardar en Supabase con user_id asignado en el servidor
    const savedExpense = await addExpense(newExpense, userId);

    // Update vendor memory (opcional, sin bloquear creación)
    if (newExpense.vendor) {
      await recordVendorExpense(
        newExpense.vendor,
        newExpense.amount,
        newExpense.category,
        userId
      );
    }

    return NextResponse.json(savedExpense);
  } catch (error: unknown) {
    const supa = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    if (supa && (supa.code || supa.message)) {
      console.error('Error al crear el gasto (Supabase):', {
        code: supa.code,
        message: supa.message,
        details: supa.details,
        hint: supa.hint,
      });
    } else {
      console.error('Error al crear el gasto desde la API:', error);
    }
    return apiErrorResponse(error, 'No se pudo crear el gasto.');
  }
}

export async function DELETE() {
  try {
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    // clearExpenses ahora borra solo los del usuario actual por RLS
    await clearExpenses();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al borrar los gastos desde la API:', error);
    return apiErrorResponse(error, 'No se pudieron borrar los gastos.');
  }
}