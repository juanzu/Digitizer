import { NextResponse } from 'next/server';
import { updateExpense, deleteExpense } from '@/lib/expensesStore';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const updated = await updateExpense(id, body);
    if (!updated) {
      return NextResponse.json({ error: 'Gasto no encontrado' }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error al actualizar el gasto desde la API:', error);
    return NextResponse.json({ error: 'No se pudo actualizar el gasto' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const success = await deleteExpense(id);
    if (!success) {
      return NextResponse.json({ error: 'Gasto no encontrado' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al eliminar el gasto desde la API:', error);
    return NextResponse.json({ error: 'No se pudo eliminar el gasto' }, { status: 500 });
  }
}
