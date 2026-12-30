import 'server-only';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  ALLOWED_CATEGORY_ICONS,
  Category,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_SLUG,
  isAllowedIcon,
  isValidHexColor,
  normalizeCategorySlug,
} from '@/lib/categories';

export interface CategoryRow {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  color: string | null;
  icon: string | null;
  is_active: boolean;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

const CATEGORY_SELECT =
  'id, user_id, slug, name, color, icon, is_active, sort_order, created_at, updated_at';

function rowToCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    user_id: row.user_id,
    slug: row.slug,
    name: row.name,
    color: row.color || '#71717a',
    icon: row.icon || 'tag',
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order ?? 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function logSupabaseError(context: string, error: unknown) {
  const e = error as { code?: string; message?: string; details?: string; hint?: string } | null;
  if (e && (e.code || e.message)) {
    console.error(context, { code: e.code, message: e.message, details: e.details, hint: e.hint });
  } else {
    console.error(context, error);
  }
}

/** Idempotent seed: creates default categories for user if missing. Safe to call multiple times. */
export async function ensureDefaultCategories(userId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const rows = DEFAULT_CATEGORIES.map((c) => ({
    user_id: userId,
    slug: c.slug,
    name: c.name,
    color: c.color,
    icon: c.icon,
    is_active: true,
    sort_order: c.sort_order,
  }));

  const { error } = await supabase
    .from('categories')
    .upsert(rows, { onConflict: 'user_id,slug', ignoreDuplicates: true });

  if (error) {
    logSupabaseError('Error al sembrar categorías iniciales (Supabase):', error);
    throw new Error('No se pudieron inicializar las categorías.');
  }
}

export async function getCategories(
  userId: string,
  options?: { activeOnly?: boolean }
): Promise<Category[]> {
  await ensureDefaultCategories(userId);

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from('categories')
    .select(CATEGORY_SELECT)
    .eq('user_id', userId)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });

  if (options?.activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) {
    logSupabaseError('Error al obtener categorías (Supabase):', error);
    throw new Error('No se pudieron obtener las categorías.');
  }

  return ((data ?? []) as CategoryRow[]).map(rowToCategory);
}

export async function getCategoryBySlug(
  userId: string,
  slug: string
): Promise<Category | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('categories')
    .select(CATEGORY_SELECT)
    .eq('user_id', userId)
    .eq('slug', slug)
    .maybeSingle();

  if (error) {
    logSupabaseError('Error al consultar categoría por slug (Supabase):', error);
    throw new Error('No se pudo consultar la categoría.');
  }
  return data ? rowToCategory(data as CategoryRow) : null;
}

export async function getCategoryById(
  userId: string,
  id: string
): Promise<Category | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('categories')
    .select(CATEGORY_SELECT)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    logSupabaseError('Error al consultar categoría por id (Supabase):', error);
    throw new Error('No se pudo consultar la categoría.');
  }
  return data ? rowToCategory(data as CategoryRow) : null;
}

export function validateCategoryName(name: unknown): string | null {
  if (typeof name !== 'string') return 'El nombre de la categoría es obligatorio.';
  const trimmed = name.trim();
  if (!trimmed) return 'El nombre de la categoría es obligatorio.';
  if (trimmed.length < 2) return 'El nombre de la categoría debe tener al menos 2 caracteres.';
  if (trimmed.length > 60) return 'El nombre de la categoría no puede superar 60 caracteres.';
  return null;
}

export function validateCategoryColor(color: unknown): string | null {
  if (color === undefined) return null; // omit to use default
  if (!isValidHexColor(color)) return 'El color debe ser un valor hexadecimal válido (#RRGGBB).';
  return null;
}

export function validateCategoryIcon(icon: unknown): string | null {
  if (icon === undefined) return null; // omit to use default
  if (!isAllowedIcon(icon)) return 'El ícono seleccionado no es válido.';
  return null;
}

export async function createCategory(
  userId: string,
  input: { name: string; color?: string; icon?: string }
): Promise<Category> {
  await ensureDefaultCategories(userId);

  const nameError = validateCategoryName(input.name);
  if (nameError) throw new Error(nameError);
  const colorError = validateCategoryColor(input.color);
  if (colorError) throw new Error(colorError);
  const iconError = validateCategoryIcon(input.icon);
  if (iconError) throw new Error(iconError);

  const name = input.name.trim();
  const color = input.color !== undefined ? input.color : '#71717a';
  const icon = input.icon !== undefined ? input.icon : 'tag';

  const supabase = await createSupabaseServerClient();

  // Check duplicate name (case-insensitive) for this user
  const { data: existingByName, error: nameCheckError } = await supabase
    .from('categories')
    .select('id, slug, name')
    .eq('user_id', userId)
    .ilike('name', name)
    .maybeSingle();
  if (nameCheckError) {
    logSupabaseError('Error al validar nombre de categoría (Supabase):', nameCheckError);
    throw new Error('No se pudo validar la categoría.');
  }
  if (existingByName) {
    throw new Error('Ya existe una categoría con ese nombre.');
  }

  // Generate unique slug (server-side). Add numeric suffix on collision.
  const baseSlug = normalizeCategorySlug(name);
  let slug = baseSlug;
  for (let i = 2; i < 200; i++) {
    const { data: existing, error: slugErr } = await supabase
      .from('categories')
      .select('id')
      .eq('user_id', userId)
      .eq('slug', slug)
      .maybeSingle();
    if (slugErr) {
      logSupabaseError('Error al validar slug de categoría (Supabase):', slugErr);
      throw new Error('No se pudo validar la categoría.');
    }
    if (!existing) break;
    slug = `${baseSlug}-${i}`;
  }

  // Determine sort_order
  const { data: maxRow } = await supabase
    .from('categories')
    .select('sort_order')
    .eq('user_id', userId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextOrder = Number((maxRow as { sort_order?: number } | null)?.sort_order ?? 140) + 10;

  const { data, error } = await supabase
    .from('categories')
    .insert({
      user_id: userId,
      slug,
      name,
      color,
      icon,
      is_active: true,
      sort_order: nextOrder,
    })
    .select(CATEGORY_SELECT)
    .single();

  if (error) {
    // Unique violation fallback
    const e = error as { code?: string };
    if (e.code === '23505') {
      throw new Error('Ya existe una categoría con ese nombre o identificador.');
    }
    logSupabaseError('Error al crear categoría (Supabase):', error);
    throw new Error('No se pudo crear la categoría.');
  }

  return rowToCategory(data as CategoryRow);
}

export async function updateCategory(
  userId: string,
  id: string,
  input: { name?: string; color?: string; icon?: string; is_active?: boolean }
): Promise<Category> {
  await ensureDefaultCategories(userId);
  const existing = await getCategoryById(userId, id);
  if (!existing) throw new Error('La categoría no existe.');

  // Protected default "misc": cannot inactivate or change slug (slug never changes anyway)
  if (existing.slug === DEFAULT_CATEGORY_SLUG && input.is_active === false) {
    throw new Error('La categoría "Otros gastos" no se puede inactivar.');
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (input.name !== undefined) {
    const nameError = validateCategoryName(input.name);
    if (nameError) throw new Error(nameError);
    const name = input.name.trim();
    // check duplicate name excluding self
    const supabase = await createSupabaseServerClient();
    const { data: dup, error: dupErr } = await supabase
      .from('categories')
      .select('id')
      .eq('user_id', userId)
      .ilike('name', name)
      .neq('id', id)
      .maybeSingle();
    if (dupErr) {
      logSupabaseError('Error al validar nombre de categoría (Supabase):', dupErr);
      throw new Error('No se pudo validar la categoría.');
    }
    if (dup) throw new Error('Ya existe otra categoría con ese nombre.');
    patch.name = name;
    // slug does NOT change
  }

  if (input.color !== undefined) {
    const colorError = validateCategoryColor(input.color);
    if (colorError) throw new Error(colorError);
    patch.color = input.color;
  }
  if (input.icon !== undefined) {
    const iconError = validateCategoryIcon(input.icon);
    if (iconError) throw new Error(iconError);
    patch.icon = input.icon;
  }
  if (input.is_active !== undefined) {
    if (typeof input.is_active !== 'boolean') {
      throw new Error('El estado de la categoría no es válido.');
    }
    patch.is_active = input.is_active;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('categories')
    .update(patch)
    .eq('user_id', userId)
    .eq('id', id)
    .select(CATEGORY_SELECT)
    .single();

  if (error) {
    logSupabaseError('Error al actualizar categoría (Supabase):', error);
    throw new Error('No se pudo actualizar la categoría.');
  }
  return rowToCategory(data as CategoryRow);
}

/** Resolve a category slug for saving an expense: must exist and be active. */
export async function assertCategoryActiveForUser(
  userId: string,
  slug: string
): Promise<Category> {
  await ensureDefaultCategories(userId);
  const cat = await getCategoryBySlug(userId, slug);
  if (!cat) {
    throw new Error('La categoría seleccionada no existe.');
  }
  if (!cat.is_active) {
    throw new Error('La categoría seleccionada está inactiva. Elige una categoría activa.');
  }
  return cat;
}

/** Resolve slug for OCR/AI output: if not an active slug, return misc (or first active fallback). */
export async function resolveCategorySlugForOcr(
  userId: string,
  slug: string | null | undefined
): Promise<string> {
  await ensureDefaultCategories(userId);
  const active = await getCategories(userId, { activeOnly: true });
  const activeSlugs = new Set(active.map((c) => c.slug));
  const normalized = (slug || '').trim().toLowerCase();
  if (normalized && activeSlugs.has(normalized)) return normalized;
  if (activeSlugs.has(DEFAULT_CATEGORY_SLUG)) return DEFAULT_CATEGORY_SLUG;
  return active[0]?.slug || DEFAULT_CATEGORY_SLUG;
}

export async function getActiveCategorySlugs(userId: string): Promise<string[]> {
  const active = await getCategories(userId, { activeOnly: true });
  return active.map((c) => c.slug);
}
