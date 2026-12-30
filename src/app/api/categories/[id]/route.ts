import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/supabase/server';
import { updateCategory } from '@/lib/categoriesStore';
import { isUuid, parseJsonObject } from '@/lib/supabase/http';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'El identificador de la categoría no es válido.' }, { status: 400 });
  }

  try {
    const { user } = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const body = await parseJsonObject<{ name?: string; color?: string; icon?: string; is_active?: boolean }>(request);
    if (!body) {
      return NextResponse.json({ error: 'Los datos de la categoría no son válidos.' }, { status: 400 });
    }

    const updated = await updateCategory(user.id, id, {
      name: body.name,
      color: body.color,
      icon: body.icon,
      is_active: body.is_active,
    });
    return NextResponse.json(updated);
  } catch (error: unknown) {
    const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    const msg = (error as Error)?.message || '';
    const isValidation =
      typeof msg === 'string' &&
      (msg.includes('obligatorio') || msg.includes('caracteres') || msg.includes('hexadecimal') ||
        msg.includes('ícono') || msg.includes('Ya existe') || msg.includes('no es válido') ||
        msg.includes('no se pudo validar') || msg.includes('no se puede inactivar') ||
        msg.includes('no existe'));
    if (e && (e.code || e.message) && !isValidation) {
      console.error('Error al actualizar categoría (Supabase):', { code: e.code, message: e.message, details: e.details, hint: e.hint });
    } else if (!isValidation) {
      console.error('Error al actualizar categoría:', error);
    }
    if (isValidation) {
      const status = msg.includes('no existe') ? 404 : 400;
      return NextResponse.json({ error: msg }, { status });
    }
    return NextResponse.json({ error: 'No se pudo actualizar la categoría.' }, { status: 500 });
  }
}
