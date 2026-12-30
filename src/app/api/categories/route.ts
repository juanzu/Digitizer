import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/supabase/server';
import { createCategory, getCategories } from '@/lib/categoriesStore';
import { parseJsonObject } from '@/lib/supabase/http';

export async function GET(request: Request) {
  try {
    const { user } = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get('active') === '1' || searchParams.get('active') === 'true';
    const categories = await getCategories(user.id, { activeOnly });
    return NextResponse.json(categories);
  } catch (error) {
    const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    if (e && (e.code || e.message)) {
      console.error('Error al listar categorías (Supabase):', { code: e.code, message: e.message, details: e.details, hint: e.hint });
    } else {
      console.error('Error al listar categorías:', error);
    }
    return NextResponse.json({ error: 'No se pudieron obtener las categorías.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const body = await parseJsonObject<{ name?: string; color?: string; icon?: string }>(request);
    if (!body) {
      return NextResponse.json({ error: 'Los datos de la categoría no son válidos.' }, { status: 400 });
    }

    const created = await createCategory(user.id, {
      name: body.name ?? '',
      color: body.color,
      icon: body.icon,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
    const msg = (error as Error)?.message || '';
    const isValidation =
      typeof msg === 'string' &&
      (msg.includes('obligatorio') || msg.includes('caracteres') || msg.includes('hexadecimal') ||
        msg.includes('ícono') || msg.includes('Ya existe') || msg.includes('no es válido') ||
        msg.includes('no se pudo validar'));
    if (e && (e.code || e.message) && !isValidation) {
      console.error('Error al crear categoría (Supabase):', { code: e.code, message: e.message, details: e.details, hint: e.hint });
    } else if (!isValidation) {
      console.error('Error al crear categoría:', error);
    }
    if (isValidation) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: 'No se pudo crear la categoría.' }, { status: 500 });
  }
}
