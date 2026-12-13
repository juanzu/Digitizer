import { NextResponse } from 'next/server';
import { getExpenses, addExpense, clearExpenses } from '@/lib/expensesStore';
import { recordVendorExpense } from '@/lib/vendorMemoryStore';
import { Expense } from '@/types/expense';
import {
  apiErrorResponse,
  parseJsonObject,
  type ExpensePayload,
} from '@/lib/supabase/http';

export async function GET() {
  try {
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
    };

    const savedExpense = await addExpense(newExpense);

    // Update vendor memory without blocking expense creation if it fails.
    if (newExpense.vendor) {
      await recordVendorExpense(
        newExpense.vendor,
        newExpense.amount,
        newExpense.category
      );
    }

    return NextResponse.json(savedExpense);
  } catch (error) {
    console.error('Error al crear el gasto desde la API:', error);
    return apiErrorResponse(error, 'No se pudo crear el gasto.');
  }
}

export async function DELETE() {
  try {
    await clearExpenses();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al borrar los gastos desde la API:', error);
    return apiErrorResponse(error, 'No se pudieron borrar los gastos.');
  }
}
