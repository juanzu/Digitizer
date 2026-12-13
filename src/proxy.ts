import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

// Activar logs temporales solo en desarrollo
const IS_DEVELOPMENT = process.env.NODE_ENV === 'development';

function logProxy(message: string, ...optionalParams: any[]) {
  if (IS_DEVELOPMENT) {
    console.log(`[PROXY] ${message}`, ...optionalParams);
  }
}

function getCookieNames(request: NextRequest): string[] {
  try {
    const cookies = request.cookies.getAll();
    return cookies.map(c => c.name);
  } catch (e) {
    return [];
  }
}

// Middleware proxy para Next 16
// Este archivo debe estar en src/proxy.ts (fuera de la carpeta app)
export async function middleware(request: NextRequest) {
  const pathName = request.nextUrl.pathname;

  // Crear la response para poder modificar cookies
  const response = NextResponse.next();

  // Crear cliente Supabase con acceso a request y response
  const supabase = createServerClient(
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

  logProxy('=== Middleware request started ===');
  logProxy('pathname:', pathName);

  // Log cookies entrantes (solo nombres)
  const incomingCookies = getCookieNames(request);
  logProxy('incoming cookies:', incomingCookies);

  // Obtener el usuario usando getUser() (no getSession)
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  // Log del resultado de getUser()
  if (user) {
    logProxy('user found:', user.id);
  } else {
    logProxy('user NOT found, error:', userError?.message || 'unknown',
      userError?.status !== undefined ? `status: ${userError.status}` : '');
  }

  // ===== LÓGICA DEL PROXY =====

  let decision: string;
  let redirectUrl: string | null = null;

  // Caso 1: Sin usuario y ruta de página (no /api y no /login)
  // -> Redirigir a /login
  if (!user && !pathName.startsWith('/api/') && pathName !== '/login') {
    decision = 'redirect to /login';
    redirectUrl = '/login';
    logProxy('decision:', decision, '-> redirecting to', redirectUrl);
  }
  // Caso 2: Sin usuario y ruta /api/* -> 401 JSON en español
  else if (!user && pathName.startsWith('/api/')) {
    decision = '401 JSON';
    logProxy('decision:', decision, '-> returning 401 JSON');
    const jsonBody = { error: 'No autorizado. Por favor, inicia sesión.' };
    return NextResponse.json(jsonBody, { status: 401 } as const);
  }
  // Caso 3: Con usuario y ruta /login -> redirigir a /
  else if (user && pathName === '/login') {
    decision = 'redirect to /';
    redirectUrl = '/';
    logProxy('decision:', decision, '-> redirecting to', redirectUrl);
  }
  // Caso 4: Usuario autenticado - continuar normalmente
  else {
    decision = 'continue';
    logProxy('decision:', decision, '-> user authenticated, continuing');
  }

  // Copiar cookies explícitamente a la respuesta antes de devolverla o redirect.
  // Esto es CRUCIAL: si getUser() estableció cookies nuevas, o setAll ya las puso,
  // debemos asegurarnos de que la response final las tenga.
  try {
    const allCookies = request.cookies.getAll();
    allCookies.forEach(({ name, value }: { name: string; value: string }) => {
      response.cookies.set(name, value);
    });
    logProxy('cookies copied from request to response');
  } catch (e) {
    logProxy('error copying cookies from request:', e);
  }

  // Si hubo redirect, también asegurar cookies en la respuesta de redirect
  if (redirectUrl) {
    logProxy('about to redirect to:', redirectUrl);
    // Copiar cookies nuevamente para el redirect (por si acaso)
    try {
      const allCookies = request.cookies.getAll();
      allCookies.forEach(({ name, value }: { name: string; value: string }) => {
        response.cookies.set(name, value);
      });
      logProxy('cookies copied for redirect response');
      // Retornar redirect código 307 con cookies seteadas en la response
      return NextResponse.redirect(new URL(redirectUrl, request.url), 307);
    } catch (e) {
      logProxy('error copying cookies for redirect:', e);
      return NextResponse.redirect(new URL(redirectUrl, request.url), 307);
    }
  }

  logProxy('=== Middleware request completed with decision:', decision);
  return response;
}

// Configurar matcher: excluir _next/static, _next/image, favicon.ico y /login
export const config = {
  matcher: [
    // Aplicar a todas las rutas menos a los recursos estáticos y /login
    '/((?!_next/static|_next/image|favicon\\.ico|login).*)',
    '/api/:path*',
  ],
};

// Exportar default para Next 16 proxy
export default middleware;