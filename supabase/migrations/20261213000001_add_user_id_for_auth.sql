-- FASE 1: Agregar user_id a expenses y vendor_memory para propiedad por usuario
-- Las tablas estarán vacías al correr la migración.

-- 1. Tabla expenses: user_id not null con FK a auth.users y cascade on delete
alter table public.expenses
  add column if not exists user_id uuid not null references auth.users(id) on delete cascade;

-- 2. Tabla vendor_memory: user_id not null con FK a auth.users y cascade on delete,
--    y restricción de unicidad sobre (user_id, vendor_name)
alter table public.vendor_memory
  add column if not exists user_id uuid not null references auth.users(id) on delete cascade;

-- 3. Índice y restricción de unicidad para vendor_memory por usuario
--    Esto evita que el mismo proveedor aparezca twice por usuario
create unique index if not exists vendor_memory_user_name_idx
  on public.vendor_memory (user_id, vendor_name);

-- 4. Índice en expenses por usuario (ayuda en el rendimiento de RLS)
create index if not exists expenses_user_idx
  on public.expenses (user_id);

-- 5. Comentario para documentation
comment on column public.expenses.user_id is 'Propietario del gasto, vinculado a auth.users';
comment on column public.vendor_memory.user_id is 'Propietario de la entrada de memoria de proveedor';
comment on constraint vendor_memory_user_name_idx is 'Unicidad de proveedor por usuario';
