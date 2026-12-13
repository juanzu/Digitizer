import 'server-only';

import { Expense } from '@/types/expense';
import { getSupabaseServerClient } from '@/lib/supabase/server';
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
  currentPath: string | null
): Promise<string | null> {
  if (typeof image === 'string' && isReceiptImageData(image)) {
    return uploadReceiptImage(image);
  }

  if (image === null) return null;

  if (typeof image === 'string' && image.trim() && !/^https?:\/\//i.test(image)) {
    return image;
  }

  return currentPath;
}

export async function getExpenses(): Promise<Expense[]> {
  const { data, error } = await getSupabaseServerClient()
    .from('expenses')
    .select('*')
    .order('created_at', { ascending: false });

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

export async function addExpense(expense: Expense): Promise<Expense> {
  const receiptImagePath = await resolveReceiptImagePath(
    expense.image_thumbnail,
    null
  );

  const { data, error } = await getSupabaseServerClient()
    .from('expenses')
    .insert(expenseToRow(expense, receiptImagePath))
    .select('*')
    .single();

  if (error) {
    console.error('Error al insertar el gasto en Supabase:', error);
    if (receiptImagePath) {
      await deleteReceiptImages([receiptImagePath]);
    }
    throw new Error('No se pudo guardar el gasto.');
  }

  const imageThumbnail = await createReceiptSignedUrl(receiptImagePath);
  return rowToExpense(data as ExpenseRow, imageThumbnail);
}

export async function updateExpense(
  id: string,
  updates: Partial<Expense>
): Promise<Expense | null> {
  const client = getSupabaseServerClient();

  const { data: currentRow, error: readError } = await client
    .from('expenses')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (readError) {
    console.error('Error al leer el gasto antes de actualizarlo:', readError);
    throw new Error('No se pudo actualizar el gasto.');
  }

  if (!currentRow) return null;

  const current = currentRow as ExpenseRow;
  const existingExpense = rowToExpense(current, null);
  const currentImagePath = current.receipt_image_path;

  let newImagePath = currentImagePath;
  let shouldDeleteOldImage = false;

  if ('image_thumbnail' in updates) {
    newImagePath = await resolveReceiptImagePath(
      updates.image_thumbnail,
      currentImagePath
    );
    shouldDeleteOldImage = newImagePath !== currentImagePath;
  }

  const updatedExpense: Expense = {
    ...existingExpense,
    ...updates,
    id: existingExpense.id,
    created_at: existingExpense.created_at,
    // Reset confidence to 1.0 when a field is manually corrected/updated by the user
    confidence: {
      ...existingExpense.confidence,
      ...(updates.vendor !== undefined ? { vendor: 1.0 } : {}),
      ...(updates.date !== undefined ? { date: 1.0 } : {}),
      ...(updates.amount !== undefined ? { amount: 1.0 } : {}),
      ...(updates.category !== undefined ? { category: 1.0 } : {}),
    },
  };

  const patch = {
    ...expenseUpdatesToRow(updates),
    confidence: updatedExpense.confidence,
    receipt_image_path: newImagePath,
  };

  const { data, error } = await client
    .from('expenses')
    .update(patch)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('Error al actualizar el gasto en Supabase:', error);
    if (newImagePath && newImagePath !== currentImagePath) {
      await deleteReceiptImages([newImagePath]);
    }
    throw new Error('No se pudo actualizar el gasto.');
  }

  if (!data) {
    if (newImagePath && newImagePath !== currentImagePath) {
      await deleteReceiptImages([newImagePath]);
    }
    return null;
  }

  if (shouldDeleteOldImage && currentImagePath) {
    await deleteReceiptImages([currentImagePath]);
  }

  const imageThumbnail = await createReceiptSignedUrl(newImagePath);
  return rowToExpense(data as ExpenseRow, imageThumbnail);
}

export async function deleteExpense(id: string): Promise<boolean> {
  const { data, error } = await getSupabaseServerClient()
    .from('expenses')
    .delete()
    .eq('id', id)
    .select('receipt_image_path')
    .maybeSingle();

  if (error) {
    console.error('Error al eliminar el gasto desde Supabase:', error);
    throw new Error('No se pudo eliminar el gasto.');
  }

  if (!data) return false;

  const receiptImagePath = (data as { receipt_image_path: string | null })
    .receipt_image_path;
  if (receiptImagePath) {
    await deleteReceiptImages([receiptImagePath]);
  }

  return true;
}

export { expenseToRow } from '@/lib/supabase/mappers';

export async function clearExpenses(): Promise<void> {
  const client = getSupabaseServerClient();

  const { data, error: readError } = await client
    .from('expenses')
    .select('receipt_image_path');

  if (readError) {
    console.error('Error al leer las imágenes de los gastos:', readError);
    throw new Error('No se pudieron borrar los gastos.');
  }

  const { error } = await client
    .from('expenses')
    .delete()
    .not('id', 'is', null);

  if (error) {
    console.error('Error al borrar los gastos desde Supabase:', error);
    throw new Error('No se pudieron borrar los gastos.');
  }

  const paths = ((data ?? []) as Array<{ receipt_image_path: string | null }>)
    .map((row) => row.receipt_image_path);
  await deleteReceiptImages(paths);
}
