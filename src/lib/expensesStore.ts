import 'server-only';

import { Expense } from '@/types/expense';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  ExpenseRow,
  expenseToRow,
  expenseUpdatesToRow,
  rowToExpense,
} from '@/lib/supabase/mappers';
import {
  createReceiptSignedUrl,
  createReceiptSignedUrls,
  deleteReceiptImages,
  isReceiptImageData,
  uploadReceiptImage,
} from '@/lib/supabase/receipts';

async function resolveReceiptImagePath(
  image: string | null | undefined,
  currentPath: string | null,
  userId: string
): Promise<string | null> {
  if (typeof image === 'string' && isReceiptImageData(image)) {
    return uploadReceiptImage(image, userId);
  }

  if (image === null) return null;

  if (typeof image === 'string' && image.trim() && !/^https?:\/\//i.test(image)) {
    return image;
  }

  return currentPath;
}

/**
 * Lee los gastos del usuario autenticado.
 * RLS (Row Level Security) filtrará automáticamente por user_id = auth.uid().
 */
export async function getExpenses(): Promise<Expense[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('expenses').select('*').order('created_at', { ascending: false });

  if (error) {
    console.error('Error al leer los gastos desde Supabase:', error);
    throw new Error('No se pudieron obtener los gastos.');
  }

  const rows = (data ?? []) as ExpenseRow[];
  const signedUrls = await createReceiptSignedUrls(
    rows.map((row) => row.receipt_image_path)
  );

  return rows.map((row) => {
    const imageThumbnail = row.receipt_image_path
      ? signedUrls.get(row.receipt_image_path) ?? null
      : null;

    return rowToExpense(row, imageThumbnail);
  });
}

/**
 * Lee un gasto específico del usuario autenticado.
 * RLS (Row Level Security) filtrará automáticamente por user_id = auth.uid().
 */
export async function getExpenseById(id: string, userId: string): Promise<Expense | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('Error al leer el gasto desde Supabase:', error);
    throw new Error('No se pudo obtener el gasto.');
  }

  if (!data || data.user_id !== userId) return null;

  const row = data as ExpenseRow;
  const imageThumbnail = row.receipt_image_path
    ? await createReceiptSignedUrl(row.receipt_image_path)
    : null;

  return rowToExpense(row, imageThumbnail);
}

/**
 * Guarda un nuevo gasto.
 * - Asigna user_id = id del usuario autenticado (pasado por el API route).
 * - Sube la imagen al bucket y guarda la ruta.
 * - Devuelve el gasto creado con URL firmada.
 *
 * @param userId ID del usuario autenticado (debe venir del API route).
 */
export async function addExpense(expense: Expense, userId: string): Promise<Expense> {
  const receiptImagePath = await resolveReceiptImagePath(
    expense.image_thumbnail,
    null,
    userId
  );

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('expenses')
    .insert({
      ...expenseToRow(expense, receiptImagePath),
      user_id: userId,
    })
    .select()
    .single();

  if (error) {
    const err = error as { code?: string; message?: string; details?: string; hint?: string };
    console.error('Error al insertar el gasto en Supabase:', {
      code: err.code,
      message: err.message,
      details: err.details,
      hint: err.hint,
    });
    if (receiptImagePath) {
      await deleteReceiptImages([receiptImagePath]);
    }
    throw new Error('No se pudo guardar el gasto.');
  }

  const imageThumbnail = await createReceiptSignedUrl(receiptImagePath);
  return rowToExpense(data as ExpenseRow, imageThumbnail);
}

/**
 * Actualiza un gasto existente.
 * Verifica que el gasto pertenezca al usuario actual (mediante RLS y comprobación explícita).
 */
export async function updateExpense(
  id: string,
  updates: Partial<Expense>,
  userId: string
): Promise<Expense | null> {
  const supabase = await createSupabaseServerClient();

  // Primero verificamos que el gasto exista y pertenezca al usuario
  const { data: currentRow, error: readError } = await supabase
    .from('expenses')
    .select('*, user_id')
    .eq('id', id)
    .maybeSingle();

  if (readError || !currentRow || currentRow.user_id !== userId) {
    return null; // No autorizado o no encontrado
  }

  const patch = {
    ...expenseUpdatesToRow(updates),
    user_id: userId, // Asegurar que user_id no cambie
  };

  const { data, error } = await supabase
    .from('expenses')
    .update(patch)
    .eq('id', id)
    .select()
    .maybeSingle();

  if (error) {
    console.error('Error al actualizar el gasto en Supabase:', error);
    throw new Error('No se pudo actualizar el gasto.');
  }

  if (!data) return null;

  return rowToExpense(data as ExpenseRow, null);
}

/**
 * Elimina un gasto.
 * Verifica que el gasto pertenezca al usuario actual.
 */
export async function deleteExpense(id: string, userId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();

  // Verificar propiedad antes de borrar
  const { data: currentRow, error: readError } = await supabase
    .from('expenses')
    .select('receipt_image_path, user_id')
    .eq('id', id)
    .maybeSingle();

  if (readError || !currentRow || currentRow.user_id !== userId) {
    return false; // No autorizado o no encontrado
  }

  const receiptImagePath = currentRow.receipt_image_path;

  const { error } = await supabase.from('expenses').delete().eq('id', id);

  if (error) {
    console.error('Error al eliminar el gasto desde Supabase:', error);
    return false;
  }

  // Borrar imagen del bucket best-effort
  if (receiptImagePath) {
    await deleteReceiptImages([receiptImagePath]);
  }

  return true;
}

/**
 * Borra todos los gastos del usuario actual.
 * Usa RLS para borrar solo los suyo.
 */
export async function clearExpenses(): Promise<void> {
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.from('expenses').delete().not('id', 'is', null);

  if (error) {
    console.error('Error al borrar los gastos desde Supabase:', error);
    throw new Error('No se pudieron borrar los gastos.');
  }
}

export { expenseToRow } from '@/lib/supabase/mappers';
