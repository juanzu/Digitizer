import { NextResponse } from 'next/server';
import { ProcessedReceiptResponse } from '@/types/expense';
import { checkVendorMemory } from '@/lib/vendorMemoryStore';
import Tesseract from 'tesseract.js';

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
Tu tarea es analizar imágenes de recibos, que pueden tener escritura a mano desordenada, impresión térmica desgastada, secciones rotas y diseños locales no estándar.
Extrae campos estructurados, cada artículo con su precio exacto, detecta el símbolo de la moneda y evalúa tu propia confianza para los campos clave.
Los recibos pueden estar escritos en español; interpreta nombres de comercios, artículos, fechas y montos en español, y conserva los textos originales del recibo.

Extrae la siguiente estructura JSON (no cambies los nombres de las claves):
{
  "vendor": string | null,
  "date": string | null,        // formato ISO (AAAA-MM-DD) si se puede determinar; si no, null
  "amount": number | null,      // monto total bruto como número
  "currency": string,           // símbolo de moneda extraído, p. ej. "$", "€", "US$", "£"
  "category": "inventory" | "transport" | "utilities" | "rent" | "supplies" | "meals" | "equipment" | "marketing" | "repairs" | "software" | "services" | "taxes" | "insurance" | "misc",
  "line_items": [
    { "description": string, "amount": number }
  ],
  "confidence": {
    "vendor": number,   // flotante entre 0.0 y 1.0
    "date": number,     // flotante entre 0.0 y 1.0
    "amount": number,   // flotante entre 0.0 y 1.0
    "category": number  // flotante entre 0.0 y 1.0
  },
  "raw_notes": string | null // notas manuscritas, deducciones de depósito, garabatos o contexto
}

REGLAS CRÍTICAS:
1. Maneja escritura a mano deficiente, impresión desgastada, partes rotas y diseños no estándar.
2. EXACTITUD DEL MONTO TOTAL Y DESCUENTOS: Extrae descuentos, promociones, cashback, deducciones por canje, depósitos o artículos devueltos como artículos con montos NEGATIVOS (p. ej., {"description": "Descuento / Promoción", "amount": -20.00}). Verifica que sum(line_items) sea exactamente igual al monto total neto pagado (costos positivos menos descuentos negativos).
3. MONEDA: Busca símbolos de moneda. Para recibos colombianos, usa "$" (peso colombiano). También reconoce "US$", "€" y "£". Si no se especifica, usa "$" por defecto. No inventes conversiones de moneda.
4. Categoriza con cuidado (usa exactamente estos valores internos):
   - "meals" para restaurantes, cafeterías, comidas, bebidas y hospitalidad.
   - "inventory" para mercancía comprada para reventa o materias primas.
   - "transport" para combustible, gasolina, diésel, domicilios, alquiler de vehículos, viajes.
   - "utilities" para electricidad, agua, energía, teléfono, internet.
   - "rent" para alquiler de local, arriendo de espacio, arrendamiento de terreno.
   - "supplies" para empaques, papelería, aseo del local, insumos menores.
   - "equipment" para ferretería, electrónica, maquinaria, equipos de cómputo, herramientas pesadas.
   - "marketing" para anuncios, impresión de pendones, volantes, artículos promocionales, publicidad en redes.
   - "repairs" para mantenimiento de vehículos, mecánica, reparaciones del local, trabajos de mantenimiento.
   - "software" para aplicaciones SaaS, suscripciones, dominios, alojamiento en la nube.
   - "services" para honorarios profesionales, servicios legales, contabilidad, consultoría, contratistas.
   - "taxes" para IVA, impuestos, aranceles, licencias y tasas gubernamentales.
   - "insurance" para pólizas de seguro del negocio o del vehículo.
   - "misc" para cualquier otra cosa.
5. EVALUACIÓN DE CONFIANZA:
   - Para cada campo ("vendor", "date", "amount", "category"), asigna una confianza flotante entre 0.0 y 1.0 según la claridad visual.
   - Si la escritura no es clara, el recibo está desgastado/roto, borroso o un campo es ambiguo, asigna una confianza BAJA con honestidad (< 0.6).
   - No adivines con falsa confianza: es mejor marcar la incertidumbre que reportar un valor erróneo como seguro.
6. Devuelve ÚNICAMENTE la cadena JSON sin formato adicional, comenzando con '{' y terminando con '}'.`;

async function callGeminiVision(base64Data: string, mediaType: string, apiKey: string): Promise<ProcessedReceiptResponse> {
  const models = ['gemini-3.6-flash', 'gemini-flash-latest', 'gemini-2.0-flash', 'gemini-3.5-flash'];
  let lastError = '';

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const payload = {
        contents: [
          {
            parts: [
              { text: SYSTEM_PROMPT + "\n\nExtrae los datos del recibo de esta imagen." },
              {
                inlineData: {
                  mimeType: mediaType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
        },
      };

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        lastError = `La API de Gemini (${model}) respondió ${response.status}: ${errorText}`;
        console.warn(lastError);
        continue;
      }

      const resData = await response.json();
      const rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error(`Respuesta vacía de la API de Gemini, modelo ${model}`);

      return parseJsonResponse(rawText);
    } catch (err: any) {
      lastError = err.message || String(err);
      console.warn(`Error trying Gemini model ${model}:`, lastError);
    }
  }

  throw new Error(`Fallaron todos los modelos de Gemini. Último error: ${lastError}`);
}


async function callClaudeVision(base64Data: string, mediaType: string, apiKey: string): Promise<ProcessedReceiptResponse> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
            { type: 'text', text: 'Extrae los datos de este recibo.' },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Error de la API de Claude ${response.status}: ${errorText}`);
  }

  const resData = await response.json();
  const rawText = resData.content?.[0]?.text;
  if (!rawText) throw new Error('Respuesta vacía de la API de Claude');

  return parseJsonResponse(rawText);
}

async function callOpenAIVision(base64Data: string, mediaType: string, apiKey: string): Promise<ProcessedReceiptResponse> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Extrae los datos de este recibo.' },
            { type: 'image_url', image_url: { url: `data:${mediaType};base64,${base64Data}` } },
          ],
        },
      ],
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Error de la API de OpenAI ${response.status}: ${errorText}`);
  }

  const resData = await response.json();
  const rawText = resData.choices?.[0]?.message?.content;
  if (!rawText) throw new Error('Respuesta vacía de la API de OpenAI');

  return parseJsonResponse(rawText);
}

function parseJsonResponse(rawText: string): ProcessedReceiptResponse {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, '');
    cleaned = cleaned.replace(/```$/, '');
    cleaned = cleaned.trim();
  }

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      parsed = JSON.parse(match[0]);
    } else {
      throw new Error('No se pudo interpretar la salida JSON');
    }
  }

  const defaultConf = { vendor: 0.5, date: 0.5, amount: 0.5, category: 0.5 };
  if (!parsed.confidence || typeof parsed.confidence !== 'object') {
    parsed.confidence = defaultConf;
  } else {
    parsed.confidence = {
      vendor: typeof parsed.confidence.vendor === 'number' ? parsed.confidence.vendor : 0.5,
      date: typeof parsed.confidence.date === 'number' ? parsed.confidence.date : 0.5,
      amount: typeof parsed.confidence.amount === 'number' ? parsed.confidence.amount : 0.5,
      category: typeof parsed.confidence.category === 'number' ? parsed.confidence.category : 0.5,
    };
  }

  return parsed as ProcessedReceiptResponse;
}

// Fallback offline OCR using Tesseract.js when no API Key is set
async function processWithTesseract(imageBuffer: Buffer): Promise<ProcessedReceiptResponse> {
  const { data } = await Tesseract.recognize(imageBuffer, 'spa+eng');
  const fullText = data.text || '';
  const lines = fullText.split('\n').map((l) => l.trim()).filter(Boolean);

  let vendor: string | null = null;
  let date: string | null = null;
  let amount: number | null = null;
  const lineItems: { description: string; amount: number }[] = [];

  // Try extracting vendor from top non-empty lines
  if (lines.length > 0) {
    const candidate = lines[0].replace(/[^a-zA-Z0-9\s&'-]/g, '').trim();
    if (candidate.length > 2) vendor = candidate;
  }

  // Try extracting date (YYYY-MM-DD or DD-MM-YYYY or DD/MM/YYYY)
  const dateRegex = /\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/;
  const dateMatch = fullText.match(dateRegex);
  if (dateMatch) {
    const rawDate = dateMatch[1];
    try {
      const parts = rawDate.split(/[-/]/);
      if (parts[0].length === 4) {
        date = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      } else {
        date = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    } catch {
      date = null;
    }
  }

  // Try extracting amounts (look for lines with currency symbols or numbers)
  const numberRegex = /(?:\$|cop|rs\.?|inr|€|£|us\$)?\s*([0-9]{1,6}(?:\.[0-9]{1,2})?)/gi;
  const foundAmounts: number[] = [];

  lines.forEach((line) => {
    const isTotalLine = /total|amount|paid|net/i.test(line);
    const matches = Array.from(line.matchAll(numberRegex));
    matches.forEach((m) => {
      const val = parseFloat(m[1]);
      if (!isNaN(val) && val > 0 && val < 500000) {
        foundAmounts.push(val);
        if (isTotalLine && (amount === null || val > amount)) {
          amount = val;
        }
      }
    });

    // Check if line looks like item description followed by numbers (rate / subtotal / amount)
    const itemMatch = line.match(/^([a-zA-Z0-9\s&'.-]+?)\s+((?:\d+(?:\.\d{1,2})?\s*)+)$/i);
    if (itemMatch) {
      const desc = itemMatch[1].trim();
      const numTokens = itemMatch[2].trim().split(/\s+/).map((n) => parseFloat(n)).filter((n) => !isNaN(n) && n > 0);
      if (desc.length >= 2 && numTokens.length > 0) {
        // Take the last number as the line item amount (e.g. Rate Amount -> Amount)
        const itemAmt = numTokens[numTokens.length - 1];
        if (!/total|subtotal|cash|bill|date|change/i.test(desc)) {
          lineItems.push({ description: desc, amount: itemAmt });
        }
      }
    }
  });

  if (amount === null && foundAmounts.length > 0) {
    amount = Math.max(...foundAmounts);
  }

  // Basic categorization heuristic based on keywords
  let category: ProcessedReceiptResponse['category'] = 'misc';
  const lowerText = fullText.toLowerCase();
  if (/fuel|diesel|petrol|truck|transport|auto|cab|travel|combustible|gasolina|diésel|diesel|transporte|viaje|domicilio/i.test(lowerText)) {
    category = 'transport';
  } else if (/electricity|water|power|bill|gpay|upi|utility|electricidad|agua|energía|factura|servicios|teléfono|internet/i.test(lowerText)) {
    category = 'utilities';
  } else if (/rent|shop|lease|deposit|space|arriendo|alquiler|local|depósito|bodega/i.test(lowerText)) {
    category = 'rent';
  } else if (/rice|oil|kirana|grocery|item|goods|inventory|stock|arroz|aceite|mercado|tienda|mercancía|inventario/i.test(lowerText)) {
    category = 'inventory';
  } else if (/tool|hardware|hammer|nail|screw|paper|box|supply|supplies|herramienta|ferretería|martillo|puntilla|tornillo|papel|caja|insumo/i.test(lowerText)) {
    category = 'supplies';
  } else if (/restaurant|restaurante|café|cafetería|comida|almuerzo|bebida|hotel/i.test(lowerText)) {
    category = 'meals';
  } else if (/tax|iva|impuesto|licencia|seguro/i.test(lowerText)) {
    category = 'taxes';
  }

  return {
    vendor: vendor || 'Recibo escaneado',
    date: date || new Date().toISOString().split('T')[0],
    amount: amount || 0,
    category,
    line_items: lineItems,
    confidence: {
      vendor: vendor ? 0.65 : 0.30,
      date: date ? 0.70 : 0.20,
      amount: amount ? 0.75 : 0.25,
      category: category !== 'misc' ? 0.60 : 0.40,
    },
    raw_notes: `Texto extraído del OCR local de Tesseract:\n${fullText.slice(0, 300)}${fullText.length > 300 ? '...' : ''}`,
  };
}

export async function GET(request: Request) {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const hasKey = !!(geminiKey || anthropicKey || openaiKey);
  const activeProvider = geminiKey ? 'Gemini 3.6 Flash' : anthropicKey ? 'Claude 3.5 Sonnet' : openaiKey ? 'OpenAI GPT-4o' : 'OCR local de Tesseract';

  return NextResponse.json({
    live: hasKey,
    provider: activeProvider,
  });
}

export async function POST(request: Request) {
  try {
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

    const { mediaType, base64Data, buffer } = parseBase64Image(image);

    let result: ProcessedReceiptResponse;

    // Prioritize configured keys with automatic offline fallback on 503 / API error
    try {
      if (customKey) {
        if (customProvider === 'gemini') {
          result = await callGeminiVision(base64Data, mediaType, customKey);
        } else if (customProvider === 'openai') {
          result = await callOpenAIVision(base64Data, mediaType, customKey);
        } else {
          result = await callClaudeVision(base64Data, mediaType, customKey);
        }
      } else if (geminiKey) {
        try {
          result = await callGeminiVision(base64Data, mediaType, geminiKey);
        } catch (geminiErr: any) {
          console.warn('Gemini API call failed, falling back to local OCR:', geminiErr.message);
          result = await processWithTesseract(buffer);
          result.raw_notes = `[OCR de respaldo activo] La API en la nube respondió con 503 o error. Se cambió al OCR local de Tesseract.\n${result.raw_notes || ''}`;
        }
      } else if (anthropicKey) {
        try {
          result = await callClaudeVision(base64Data, mediaType, anthropicKey);
        } catch (claudeErr: any) {
          console.warn('Claude API failed, falling back to local OCR:', claudeErr.message);
          result = await processWithTesseract(buffer);
        }
      } else if (openaiKey) {
        try {
          result = await callOpenAIVision(base64Data, mediaType, openaiKey);
        } catch (openaiErr: any) {
          console.warn('OpenAI API failed, falling back to local OCR:', openaiErr.message);
          result = await processWithTesseract(buffer);
        }
      } else {
        console.log('No AI API key found. Running local Tesseract.js OCR engine...');
        result = await processWithTesseract(buffer);
      }
    } catch (apiErr: any) {
      console.warn('All Vision API processing failed, running Tesseract fallback:', apiErr.message);
      result = await processWithTesseract(buffer);
    }

    // Auto-Postprocess Result for High Accuracy:
    // 1. If line items exist, sum them up. If amount is missing or less than sum of items (due to deposit/discount deductions), set amount to sum of line items.
    if (result.line_items && result.line_items.length > 0) {
      const itemsSum = Math.round(result.line_items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) / 100;
      if (itemsSum > 0) {
        if (result.amount === null || result.amount === 0 || itemsSum > (result.amount || 0)) {
          result.amount = itemsSum;
          if (result.confidence) result.confidence.amount = 1.0;
        }
      }
    }

    // 2. Normalize currency symbol
    if (!result.currency) {
      result.currency = '$';
    }

    // 3. Vendor Memory Lookup & Auto-Suggest
    if (result.vendor) {
      const memInfo = await checkVendorMemory(result.vendor, result.amount);
      if (memInfo) {
        result.vendor_memory = memInfo;
        if (memInfo.typical_category && (result.category === 'misc' || (result.confidence?.category && result.confidence.category < 0.6))) {
          result.category = memInfo.typical_category;
        }
      }
    }

    return NextResponse.json(result);

  } catch (error: any) {
    console.error('Error processing receipt OCR:', error);

    return NextResponse.json({
      error: 'Error al extraer el texto del recibo',
      details: error.message || 'Error desconocido',
      vendor: null,
      date: null,
      amount: null,
      category: 'misc',
      line_items: [],
      confidence: {
        vendor: 0.0,
        date: 0.0,
        amount: 0.0,
        category: 0.0,
      },
      raw_notes: `Falló el intento de extracción: ${error.message || 'Error al procesar la imagen'}. Ingresa los datos manualmente.`,
    }, { status: 200 });
  }
}


