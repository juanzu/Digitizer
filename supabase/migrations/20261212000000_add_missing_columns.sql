-- Migración necesaria para que el esquema de Supabase coincida con la app.
-- La app usa estas dos columnas y no existen en el esquema actual.

-- Notas OCR / texto libre del recibo.
alter table public.expenses
  add column if not exists raw_notes text;

-- Historial de montos por proveedor (máximo 20 valores en la app).
alter table public.vendor_memory
  add column if not exists amount_history jsonb not null default '[]'::jsonb;
