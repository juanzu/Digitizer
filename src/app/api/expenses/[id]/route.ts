import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/supabase/server';
import { getExpenseById, updateExpense, deleteExpense } from '@/lib/expensesStore';
import { assertCategoryActiveForUser, ensureDefaultCategories } from '@/lib/categoriesStore';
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

  try {
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const userId = user.id;

    const body = await parseJsonObject<ExpensePayload>(request);
    if (!body) {
      return NextResponse.json(
        { error: 'Los datos de la actualización no son válidos.' },
        { status: 400 }
      );
    }

    // Validate category change: if category is unchanged allow (even inactive); if changed must exist and be active.
    if (body.category !== undefined) {
      await ensureDefaultCategories(userId);
      const existing = await getExpenseById(id, userId);
      if (!existing) {
        return NextResponse.json(
          { error: 'Gasto no encontrado o no tiene permiso.' },
          { status: 404 }
        );
      }
      const nextCategory = (body.category || '').trim() || 'misc';
      if (nextCategory !== (existing.category || '').trim()) {
        try {
          await assertCategoryActiveForUser(userId, nextCategory);
        } catch (err) {
          const msg = (err as Error)?.message || 'La categoría seleccionada no es válida.';
          return NextResponse.json({ error: msg }, { status: 400 });
        }
      }
      body.category = nextCategory;
    }

    // Actualizar y verificar propiedad
    const updated = await updateExpense(id, body, userId);
    if (!updated) {
      // Puede ser que el gasto no exista o no pertenezca al usuario
      return NextResponse.json(
        { error: 'Gasto no encontrado o no tiene permiso.' },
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
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const userId = user.id;

    // Borrar verificando propiedad
    const success = await deleteExpense(id, userId);
    if (!success) {
      return NextResponse.json(
        { error: 'Gasto no encontrado o no tiene permiso.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al eliminar el gasto desde la API:', error);
    return apiErrorResponse(error, 'No se pudo eliminar el gasto.');
  }
}