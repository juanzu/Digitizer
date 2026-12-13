import { NextResponse } from 'next/server';
import { ProcessedReceiptResponse } from '@/types/expense';
import { checkVendorMemory } from '@/lib/vendorMemoryStore';
import Tesseract from 'tesseract.js';
import { getCurrentUser } from '@/lib/supabase/server';

function parseBase64Image(dataUrl: string): { mediaType: string; base64Data: string; buffer: Buffer } {
  const matches = dataUrl.match(/^data:((?:image|application)\/[a-zA-Z-+]+);base64,(.+)$/);
  if (matches && matches.length === 3) {
    const base64Data = matches[2];
    return {
      mediaType: matches[1],
      base64Data,
      buffer: Buffer.from(base64Data, 'base64'),
    };
  }
  const cleanBase64 = dataUrl.replace(/^data:(?:image|application)\/[a-zA-Z-+]+;base64,/, '');
  return {
    mediaType: 'image/jpeg',
    base64Data: cleanBase64,
    buffer: Buffer.from(cleanBase64, 'base64'),
  };
}

const SYSTEM_PROMPT = `Eres una IA de procesamiento de recibos muy precisa, especializada en pequeños comerciantes de Colombia.
Tu tarea es analizar imágenes de recibos, que pueden tener escritura a mano desordenada, impresión térmica desgastada, secciones rojizas o condiciones de luz variables. Extrae los siguientes campos con el máximo de precisión:
- vendor: nombre del comerciante o establecimiento
- expense_date: fecha del recibo (formato DD/MM/AAAA o ISO si es posible)
- total_amount: monto total en número (sin símbolo de moneda)
- currency: moneda (ej. "$", "US$", "€", "£")
- items: lista de items/lineas del recibo, cada uno con descripción, cantidad y precio
- confidence: scores de confianza para cada campo extraído (vendor, date, amount, category, de 0 a 1)

Sé extremadamente preciso. Si no estás seguro de un campo, pon tu mejor estimación y asigna una puntuación de confianza baja (0.3-0.5). Responde SOLO con JSON válido con la estructura definida al final del prompt.

<JSON Structure>
{
  "vendor": "string",
  "expense_date": "string | null",
  "total_amount": "number | null",
  "currency": "string | null",
  "items": [
    {
      "description": "string",
      "quantity": "number | null",
      "price": "number | null"
    }
  ],
  "confidence": {
    "vendor": "number",
    "date": "number",
    "amount": "number",
    "category": "number"
  }
}
</JSON Structure>`;

export async function GET() {
  try {
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    return NextResponse.json({ userId: user.id });
  } catch (error) {
    console.error('Error en GET process-receipt:', error);
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    // Autenticar request: retorna 401 JSON si no hay sesión
    const { user } = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado. Por favor, inicia sesión.' }, { status: 401 });
    }

    const { image } = await request.json();
    if (!image || typeof image !== 'string') {
      return NextResponse.json({ error: 'No se recibieron datos de la imagen' }, { status: 400 });
    }

    // Base64 expands by ~33%; 15M chars covers the 10 MB client-side limit.
    if (image.length > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'La imagen supera el tamaño máximo permitido (10 MB)' },
        { status: 413 }
      );
    }

    const customKey = request.headers.get('x-api-key')?.trim();
    const customProvider = request.headers.get('x-provider')?.trim() || 'gemini';

    const geminiKey = customKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const anthropicKey = customKey || process.env.ANTHROPIC_API_KEY;
    const openaiKey = customKey || process.env.OPENAI_API_KEY;

    // Usar la clave de Gemini (o la proporcionada via header)
    const apiKey = geminiKey || anthropicKey || openaiKey;

    // Placeholder: en una implementación completa, se enviaría la imagen a la IA
    // para OCR y procesamiento. Por ahora, devolvemos una respuesta vacía.
    const response: ProcessedReceiptResponse = {
      vendor: null,
      date: null,
      amount: null,
      currency: undefined,
      line_items: [],
      category: 'inventory' as const,
      raw_notes: null,
      confidence: { vendor: 0, date: 0, amount: 0, category: 0 }
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error al procesar recibo desde la API:', error);
    return NextResponse.json({ error: 'Error interno al procesar recibo.' }, { status: 500 });
  }
}