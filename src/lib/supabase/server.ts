import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error(
      'Faltan variables de entorno de Supabase para el cliente admin (URL o SERVICE_ROLE_KEY).'
    );
  }
  adminClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return adminClient;
}

/**
 * Crea un cliente Supabase ligado a la sesión del usuario en Server Components y Route Handlers.
 * Usa cookies() de next/headers para leer y escribir cookies de sesión.
 * Las cookies renovadas por getUser() se persisten automáticamente.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        async getAll() {
          return cookieStore.getAll().map((c) => ({ name: c.name, value: c.value }));
        },
        setAll(cookiesToSet: any[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing sessions.
          }
        },
      },
    }
  );
}

/**
 * Obtiene la sesión actual del usuario desde el cliente de sesión.
 * Retorna el usuario o null.
 * Debe usarse con 'await' en Route Handlers y Server Components.
 */
export async function getCurrentUser() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data?.user) {
    console.error('[getCurrentUser] Error al obtener usuario:', error?.message || 'sin error', error?.status ? `status: ${error.status}` : '');
    return { user: null };
  }

  return { user: data.user };
}

// Helper para Server Components
export function fillSessionCookies() {
  // En Next.js 16 / App Router, las cookies se leen automáticamente
  // del request object. Este export existe para completar la API.
}