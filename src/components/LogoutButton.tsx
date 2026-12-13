'use client';

import { useState } from 'react';
import { browserClient } from '@/lib/supabase/client';

export default function LogoutButton() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await browserClient.auth.signOut();
    } catch (err) {
      // Si falla, igualmente redirigir a /login
      console.error('Error al cerrar sesión:', err);
    } finally {
      window.location.assign('/login');
    }
  };

  return (
    <button
      onClick={handleLogout}
      disabled={isLoggingOut}
      title="Cerrar sesión"
      aria-label="Cerrar sesión"
      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      <span>{isLoggingOut ? 'Cerrando sesión...' : 'Cerrar sesión'}</span>
    </button>
  );
}