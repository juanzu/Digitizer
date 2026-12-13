import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false } }
)

// 1. Insertar
const { data: fila, error: errIns } = await supabase
  .from('expenses')
  .insert({ vendor: 'Prueba de conexión', total_amount: 1234, currency: 'COP', category: 'misc' })
  .select()
  .single()
if (errIns) throw new Error('INSERT falló: ' + errIns.message)
console.log('✔ Insert OK, id:', fila.id)

// 2. Leer
const { data: leidas, error: errSel } = await supabase.from('expenses').select('id, vendor').limit(5)
if (errSel) throw new Error('SELECT falló: ' + errSel.message)
console.log('✔ Select OK, filas:', leidas.length)

// 3. Borrar la fila de prueba
const { error: errDel } = await supabase.from('expenses').delete().eq('id', fila.id)
if (errDel) throw new Error('DELETE falló: ' + errDel.message)
console.log('✔ Delete OK')

// 4. Storage
const ruta = `pruebas/conexion-${Date.now()}.txt`
const { error: errUp } = await supabase.storage.from('receipts').upload(ruta, Buffer.from('hola'), { contentType: 'text/plain' })
if (errUp) throw new Error('UPLOAD falló: ' + errUp.message)
console.log('✔ Upload al bucket OK')
await supabase.storage.from('receipts').remove([ruta])
console.log('✔ Todo funciona')