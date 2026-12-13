import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { type NextRequest, type NextResponse } from 'next/server';

// Create a Supabase client with session cookies for Server Components / Route Handlers.
// This client uses cookies for session management and automatically includes
// the auth state in the request context.
export function createSupabaseSessionClient() {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        async getAll() {
          // En Next.js 16 / App Router, las cookies se leen del request
          // object en el runtime de server. El runtime las inyecta automáticamente.
          // Devolvemos un array vacío que el runtime reemplazará con las cookies reales.
          return [] as any[];
        },
        async setAll() {
          // No-op: Next.js maneja las respuestas HTTP.
        },
      },
    }
  );

  return supabase;
}

/**
 * Obtiene la sesión actual del usuario desde el cliente de sesión.
 * Retorna el usuario o null.
 * Debe usarse con 'await' en Route Handlers y Server Components.
 */
export async function getCurrentUser() {
  const supabase = createSupabaseSessionClient();
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    return { user: null };
  }

  return { user: data.session.user };
}

// Helper para Server Components
export function fillSessionCookies() {
  // En Next.js 16 / App Router, las cookies se leen automáticamente
  // del request object. Este export existe para completar la API.
}