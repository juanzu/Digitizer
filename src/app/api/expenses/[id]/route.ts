import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { updateExpense, deleteExpense } from '@/lib/expensesStore';
import {
  apiErrorResponse,
  isUuid,
  parseJsonObject,
  type ExpensePayload,
} from '@/lib/supabase/http';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: 'El identificador del gasto no es válido.' },
      { status: 400 }
    );
  }

  const body = await parseJsonObject<ExpensePayload>(request);
  if (!body) {
    return NextResponse.json(
      { error: 'Los datos de la actualización no son válidos.' },
      { status: 400 }
    );
  }

  try {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // Verificar que el gasto pertenezca al usuario actual
    const { data: existing, error: readError } = await supabase
      .from('expenses')
      .select('user_id')
      .eq('id', id)
      .maybeSingle();

    if (readError || !existing || existing.user_id !== user.id) {
      return NextResponse.json(
        { error: 'Gasto no encontrado o no tiene permiso.' },
        { status: 404 }
      );
    }

    const updated = await updateExpense(id, body);
    if (!updated) {
      return NextResponse.json(
        { error: 'Gasto no encontrado.' },
        { status: 404 }
      );
    }
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error al actualizar el gasto desde la API:', error);
    return apiErrorResponse(error, 'No se pudo actualizar el gasto.');
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: 'El identificador del gasto no es válido.' },
      { status: 400 }
    );
  }

  try {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // Verificar que el gasto pertenezca al usuario actual
    const { data: existing, error: readError } = await supabase
      .from('expenses')
      .select('user_id')
      .eq('id', id)
      .maybeSingle();

    if (readError || !existing || existing.user_id !== user.id) {
      return NextResponse.json(
        { error: 'Gasto no encontrado o no tiene permiso.' },
        { status: 404 }
      );
    }

    const success = await deleteExpense(id);
    if (!success) {
      return NextResponse.json(
        { error: 'Gasto no encontrado.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al eliminar el gasto desde la API:', error);
    return apiErrorResponse(error, 'No se pudo eliminar el gasto.');
  }
}
