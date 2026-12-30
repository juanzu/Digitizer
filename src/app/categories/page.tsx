'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCategories, refreshCategories } from '@/hooks/useCategories';
import { ALLOWED_CATEGORY_ICONS, DEFAULT_CATEGORY_SLUG, iconEmoji, isValidHexColor, isAllowedIcon, type Category } from '@/lib/categories';
import ConfirmDialog from '@/components/ConfirmDialog';
import ThemeToggle from '@/components/ThemeToggle';
import LogoutButton from '@/components/LogoutButton';
import { browserClient } from '@/lib/supabase/client';

type Notice = { type: 'success' | 'error'; message: string } | null;

export default function CategoriesPage() {
  const { categories, loading, refresh } = useCategories();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);

  // New category form
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#6366f1');
  const [newIcon, setNewIcon] = useState<string>('tag');

  // Edit modal
  const [editing, setEditing] = useState<Category | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#6366f1');
  const [editIcon, setEditIcon] = useState<string>('tag');

  // Inactivation confirmation
  const [toInactivate, setToInactivate] = useState<Category | null>(null);

  useEffect(() => {
    browserClient.auth
      .getUser()
      .then((result: { data?: { user?: { email?: string } | null } }) => setUserEmail(result.data?.user?.email ?? null))
      .catch(() => setUserEmail(null));
  }, []);

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setEditName(cat.name);
    setEditColor(cat.color || '#71717a');
    setEditIcon(cat.icon || 'tag');
    setNotice(null);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);

    const name = newName.trim();
    if (name.length < 2 || name.length > 60) {
      setNotice({ type: 'error', message: 'El nombre debe tener entre 2 y 60 caracteres.' });
      return;
    }
    if (!isValidHexColor(newColor)) {
      setNotice({ type: 'error', message: 'El color debe ser un valor hexadecimal válido (#RRGGBB).' });
      return;
    }
    if (!isAllowedIcon(newIcon)) {
      setNotice({ type: 'error', message: 'El ícono seleccionado no es válido.' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, color: newColor, icon: newIcon }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: 'error', message: data?.error || 'No se pudo crear la categoría.' });
        return;
      }
      await refreshCategories();
      setNewName('');
      setNewColor('#6366f1');
      setNewIcon('tag');
      setNotice({ type: 'success', message: `Categoría "${data.name}" creada con éxito.` });
    } catch {
      setNotice({ type: 'error', message: 'No se pudo crear la categoría. Revisa tu conexión.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setNotice(null);

    const name = editName.trim();
    if (name.length < 2 || name.length > 60) {
      setNotice({ type: 'error', message: 'El nombre debe tener entre 2 y 60 caracteres.' });
      return;
    }
    if (!isValidHexColor(editColor)) {
      setNotice({ type: 'error', message: 'El color debe ser un valor hexadecimal válido (#RRGGBB).' });
      return;
    }
    if (!isAllowedIcon(editIcon)) {
      setNotice({ type: 'error', message: 'El ícono seleccionado no es válido.' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`/api/categories/${editing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, color: editColor, icon: editIcon }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: 'error', message: data?.error || 'No se pudo actualizar la categoría.' });
        return;
      }
      await refreshCategories();
      setEditing(null);
      setNotice({ type: 'success', message: 'Categoría actualizada con éxito.' });
    } catch {
      setNotice({ type: 'error', message: 'No se pudo actualizar la categoría. Revisa tu conexión.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (cat: Category, is_active: boolean) => {
    setNotice(null);
    setIsSaving(true);
    try {
      const res = await fetch(`/api/categories/${cat.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: 'error', message: data?.error || 'No se pudo actualizar la categoría.' });
        return;
      }
      await refreshCategories();
      setNotice({ type: 'success', message: is_active ? `Categoría "${cat.name}" reactivada.` : `Categoría "${cat.name}" inactivada.` });
    } catch {
      setNotice({ type: 'error', message: 'No se pudo actualizar la categoría. Revisa tu conexión.' });
    } finally {
      setIsSaving(false);
      setToInactivate(null);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-50 font-sans transition-colors duration-300">
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-black/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:h-16 sm:py-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              href="/"
              className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-xs font-semibold shrink-0"
            >
              ← Volver
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight leading-tight truncate">Categorías</h1>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium leading-tight">
                Personaliza las categorías de tus gastos
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            {userEmail && (
              <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]" title={userEmail}>
                {userEmail}
              </span>
            )}
            <ThemeToggle />
            {userEmail && <LogoutButton />}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6">
        {notice && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs font-medium ${
              notice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            {notice.message}
          </div>
        )}

        {/* Create category form */}
        <section className="p-4 sm:p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">Nueva categoría</h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              El identificador (slug) se genera automáticamente y no cambia después.
            </p>
          </div>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="cat-name" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Nombre</label>
              <input
                id="cat-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={60}
                placeholder="Ej. Mantenimiento de equipos"
                className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cat-color" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Color</label>
              <div className="flex items-center gap-1.5">
                <input
                  id="cat-color"
                  type="color"
                  value={isValidHexColor(newColor) ? newColor : '#6366f1'}
                  onChange={(e) => setNewColor(e.target.value.toUpperCase())}
                  className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent p-0.5"
                />
                <input
                  type="text"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  maxLength={7}
                  aria-label="Color hexadecimal"
                  className="w-full min-w-0 px-2 py-2 text-xs font-mono rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                />
              </div>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="cat-icon" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Ícono</label>
              <select
                id="cat-icon"
                value={newIcon}
                onChange={(e) => setNewIcon(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50"
              >
                {ALLOWED_CATEGORY_ICONS.map((icon) => (
                  <option key={icon} value={icon}>{iconEmoji(icon)} {icon}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSaving ? 'Guardando...' : 'Agregar'}
              </button>
            </div>
          </form>
        </section>

        {/* Categories list */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden shadow-2xs">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 px-4 py-3">
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
              Tus categorías ({categories.length})
            </h2>
            <button
              type="button"
              onClick={() => { void refresh(); }}
              disabled={loading}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Actualizando...' : 'Actualizar lista'}
            </button>
          </div>

          {loading && categories.length === 0 ? (
            <p className="p-6 text-xs text-center text-zinc-500">Cargando categorías...</p>
          ) : categories.length === 0 ? (
            <p className="p-6 text-xs text-center text-zinc-500">
              No hay categorías disponibles. Crea una categoría para comenzar.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 text-xs font-semibold border-b border-zinc-200 dark:border-zinc-800">
                    <th className="px-4 py-3">Categoría</th>
                    <th className="px-4 py-3">Identificador</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {categories.map((cat) => {
                    const isProtected = cat.slug === DEFAULT_CATEGORY_SLUG;
                    return (
                      <tr key={cat.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/20 text-sm transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm"
                              style={{ backgroundColor: `${cat.color}1a`, border: `1px solid ${cat.color}40` }}
                              aria-hidden="true"
                            >
                              {iconEmoji(cat.icon)}
                            </span>
                            <span className="font-semibold text-zinc-900 dark:text-zinc-50 truncate">{cat.name}</span>
                            {isProtected && (
                              <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                Respaldo protegido
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-zinc-500 dark:text-zinc-400">{cat.slug}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            cat.is_active
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border border-zinc-200 dark:border-zinc-800'
                          }`}>
                            {cat.is_active ? 'Activa' : 'Inactiva'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(cat)}
                              disabled={isSaving}
                              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer disabled:opacity-50"
                            >
                              Editar
                            </button>
                            {!isProtected && (
                              <button
                                type="button"
                                onClick={() => cat.is_active ? setToInactivate(cat) : void handleToggleActive(cat, true)}
                                disabled={isSaving}
                                className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer disabled:opacity-50"
                              >
                                {cat.is_active ? 'Inactivar' : 'Reactivar'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Las categorías inactivas no aparecen para gastos nuevos, pero los gastos existentes conservan su categoría y se muestran correctamente en el historial y las gráficas. &quot;Otros gastos&quot; es la categoría de respaldo y no se puede inactivar.
        </p>
      </main>

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 pb-3">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">Editar categoría</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 p-1"
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Identificador: <span className="font-mono">{editing.slug}</span> (no se modifica)
            </p>
            <form onSubmit={handleUpdate} className="space-y-3">
              <div>
                <label htmlFor="edit-cat-name" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Nombre</label>
                <input
                  id="edit-cat-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={60}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-cat-color" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Color</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="edit-cat-color"
                      type="color"
                      value={isValidHexColor(editColor) ? editColor : '#71717a'}
                      onChange={(e) => setEditColor(e.target.value.toUpperCase())}
                      className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={editColor}
                      onChange={(e) => setEditColor(e.target.value)}
                      maxLength={7}
                      aria-label="Color hexadecimal"
                      className="w-full min-w-0 px-2 py-2 text-xs font-mono rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="edit-cat-icon" className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">Ícono</label>
                  <select
                    id="edit-cat-icon"
                    value={editIcon}
                    onChange={(e) => setEditIcon(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                  >
                    {ALLOWED_CATEGORY_ICONS.map((icon) => (
                      <option key={icon} value={icon}>{iconEmoji(icon)} {icon}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-900">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSaving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!toInactivate}
        title="Inactivar categoría"
        description={`¿Inactivar "${toInactivate?.name || ''}"? No se mostrará para gastos nuevos, pero los gastos existentes conservarán su categoría.`}
        confirmLabel="Inactivar"
        onCancel={() => setToInactivate(null)}
        onConfirm={() => { if (toInactivate) void handleToggleActive(toInactivate, false); }}
      />
    </div>
  );
}
