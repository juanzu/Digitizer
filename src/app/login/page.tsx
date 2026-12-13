'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Initialize Supabase client for client-side use
// Usando las variables de entorno directamente
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://eugleestsywtdkgmutsn.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_-kdKmfF07lqKQqWvfON8oQ_okkxRXtp';

// Create Supabase client
// Usando createClient de @supabase/supabase-js.
// NOTA: Este cliente usa localStorage para la sesión por defecto.
// La gestión de cookies y la sincronización con el middleware se maneja
// a través del proxy en src/proxy.ts y el createServerClient del servidor.
import { createClient } from '@supabase/supabase-js';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    // Verificar si ya hay sesión al montar el componente
    const checkAuth = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data?.session) {
        // No hay sesión, permitir acceso a login
        return;
      }
      // Ya hay usuario logueado, redirigir al home
      router.replace('/');
    };

    checkAuth();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      // Redirigir al home después de iniciar sesión exitoso
      // Usar window.location.assign para asegurar la redirección
      window.location.assign('/');
    } catch (err: any) {
      setError(
        err.message || 'Error al iniciar sesión. Por favor, verifica tus credenciales.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black p-8">
      <div className="bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 shadow-2xl text-center max-w-md">
        <div className="w-12 h-12 rounded-full bg-indigo-600 flex items-center justify-center mx-auto mb-4">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6 text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="8" y1="12" x2="16" y2="12" />
            <line x1="12" y1="8" x2="12" y2="16" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-white mb-2">
          Iniciar sesión
        </h2>
        {error && (
          <div
            className="bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-300 rounded-border p-3 mb-4 text-center"
          >
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2"
            >
              Correo electrónico
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm focus-outline"
            />
          </div>
          <div>
            <label
              className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2"
            >
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm focus-outline"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors"
          >
            Iniciar sesión
          </button>
        </form>
      </div>
    </div>
  );
}