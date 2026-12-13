import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getExpenses, addExpense, updateExpense, deleteExpense, clearExpenses, expenseToRow } from '@/lib/expensesStore';
import { recordVendorExpense } from '@/lib/vendorMemoryStore';
import { Expense } from '@/types/expense';
import {
  apiErrorResponse,
  parseJsonObject,
  type ExpensePayload,
} from '@/lib/supabase/http';

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error al leer los gastos desde Supabase:', error);
      return apiErrorResponse(error, 'No se pudieron obtener los gastos.');
    }

    // Mapear a formato Expense (usando mappers internos del store)
    const expenses: Expense[] = (data ?? []).map((row: any) => ({
      id: row.id,
      vendor: row.vendor,
      date: row.expense_date,
      amount: row.total_amount,
      currency: row.currency,
      category: row.category || 'misc',
      line_items: row.items || [],
      confidence: row.confidence || {
        vendor: 1.0,
        date: 1.0,
        amount: 1.0,
        category: 1.0,
      },
      raw_notes: row.raw_notes ?? null,
      image_thumbnail: row.receipt_image_path ?? null,
      created_at: row.created_at,
      user_id: row.user_id,
    }));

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
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // Build a standard Expense structure
    const newExpense: Expense = {
      id: body.id || crypto.randomUUID(),
      vendor: body.vendor !== undefined ? body.vendor : null,
      date: body.date !== undefined ? body.date : null,
      amount: body.amount !== undefined ? body.amount : null,
      currency: body.currency,
      category: body.category || 'misc',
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
      user_id: user.id,
    };

    // Guardar en Supabase directamente (evitando el store local)
    const { data, error } = await supabase
      .from('expenses')
      .insert(expenseToRow(newExpense, newExpense.image_thumbnail))
      .select()
      .single();

    if (error) {
      console.error('Error al insertar el gasto en Supabase:', error);
      throw new Error('No se pudo guardar el gasto.');
    }

    // Update vendor memory (opcional, sin bloquear creación)
    if (newExpense.vendor) {
      await recordVendorExpense(newExpense.vendor, newExpense.amount, newExpense.category, user.id);
    }

    // Devolver formato Expense completo
    const result: Expense = {
      id: data.id,
      vendor: data.vendor,
      date: data.expense_date,
      amount: data.total_amount,
      currency: data.currency,
      category: data.category || 'misc',
      line_items: data.items || [],
      confidence: data.confidence || {
        vendor: 1.0,
        date: 1.0,
        amount: 1.0,
        category: 1.0,
      },
      raw_notes: data.raw_notes ?? null,
      image_thumbnail: data.receipt_image_path ?? null,
      created_at: data.created_at,
      user_id: data.user_id,
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error al crear el gasto desde la API:', error);
    return apiErrorResponse(error, 'No se pudo crear el gasto.');
  }
}

export async function DELETE() {
  try {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // Borrar solo los gastos del usuario actual
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('user_id', user.id);

    if (error) {
      console.error('Error al borrar los gastos desde Supabase:', error);
      return apiErrorResponse(error, 'No se pudieron borrar los gastos.');
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al borrar los gastos desde la API:', error);
    return apiErrorResponse(error, 'No se pudieron borrar los gastos.');
  }
}
