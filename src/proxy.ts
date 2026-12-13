import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

function createSupabaseClient(request: NextRequest, response: NextResponse) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        async getAll() {
          return request.cookies.getAll();
        },

        async setAll(cookiesToSet) {
          if (cookiesToSet && typeof cookiesToSet.forEach === 'function') {
            cookiesToSet.forEach(({
              name,
              value
            }: { name: string; value: string }) => {
              response.cookies.set(name, value);
            });
          }
        },
      },
    }
  );
}

export async function middleware(request: NextRequest) {
  const pathName = request.nextUrl.pathname;
  const response = NextResponse.next();
  const supabase = createSupabaseClient(request, response);
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  // Sin usuario y ruta de página (no /api y no /login) -> redirigir a /login
  if (!user && !pathName.startsWith('/api/') && pathName !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Sin usuario y ruta /api/* -> 401 JSON en español
  if (!user && pathName.startsWith('/api/')) {
    return NextResponse.json(
      { error: 'No autorizado. Por favor, inicia sesión.' },
      { status: 401 }
    );
  }

  // Con usuario y ruta /login -> redirigir a /
  if (user && pathName === '/login') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // Usuario autenticado - continuar
  return response;
}

// Configurar matcher: excluir _next/static, _next/image, favicon.ico y /login
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|login).*)',
    '/api/:path*',
  ],
};

// Exportar default para Next 16 proxy
export default middleware;