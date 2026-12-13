import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function middleware(request: NextRequest) {
  const pathName = request.nextUrl.pathname;

  // Solo proteger routes API que empiezan con /api/
  if (pathName.startsWith('/api/')) {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      // Respuesta 401 JSON para cualquier llamado a API sin autenticar
      return NextResponse.json(
        { error: 'No autorizado. Por favor, inicia sesión.' },
        { status: 401 }
      );
    }

    // Usuario autenticado: continuar normalmente
    return NextResponse.next();
  }

  // Rutas no-API: verificar si hay sesión
  // Si el usuario no está logueado y no está en la página de login,
  // redirigir a login. Si ya está en login, dejarlo pasar.
  if (pathName === '/login') {
    // Si ya está logueado, redirigir a home
    const supabase = getSupabaseServerClient();
    const { data: { user} } = await supabase.auth.getUser();
    if (user) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    // Si no está logueado y está en /login, dejar pasar
    return NextResponse.next();
  }

  // Para otras rutas (/, /profile, etc.): si no hay sesión, ir a login
  const supabase = getSupabaseServerClient();
  const { data: { user} } = await supabase.auth.getUser();

  if (!user) {
    // Agregar el URL original como query param para regresar después
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('reroute', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Usuario autenticado: continuar
  return NextResponse.next();
}

// Configurar qué rutas intercepta el middleware
export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js|jpeg|png|svg|webp|avif|mp4|mov|webm|wav|mp3|flv|pdf|docx?|xlsx?|data:).*)',
    '/api/:path*',
    '/login',
  ],
};
