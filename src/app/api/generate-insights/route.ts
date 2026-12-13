import { NextResponse } from 'next/server';
import { getExpenses } from '@/lib/expensesStore';
import { Expense } from '@/types/expense';
import { DEFAULT_CURRENCY, categoryLabel, formatCurrency } from '@/lib/textos';

export interface InsightItem {
  observation: string;
  category_tag: string;
}

function generateOfflineInsights(expenses: Expense[]): InsightItem[] {
  const insights: InsightItem[] = [];

  // Group by category
  const categoryTotals: Record<string, number> = {};
  const categoryCounts: Record<string, number> = {};
  const vendorTotals: Record<string, { total: number; count: number; category: string }> = {};
  const dayOfWeekSpend: Record<string, number> = { Dom: 0, Lun: 0, Mar: 0, Mié: 0, Jue: 0, Vie: 0, Sáb: 0 };
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  let totalAmount = 0;

  expenses.forEach((e) => {
    const amt = Number(e.amount) || 0;
    totalAmount += amt;

    const cat = e.category || 'misc';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

    const vendor = (e.vendor || 'Sin especificar').trim();
    if (!vendorTotals[vendor]) {
      vendorTotals[vendor] = { total: 0, count: 0, category: cat };
    }
    vendorTotals[vendor].total += amt;
    vendorTotals[vendor].count += 1;

    if (e.date) {
      try {
        const d = new Date(e.date);
        if (!isNaN(d.getTime())) {
          const dayName = dayNames[d.getDay()];
          dayOfWeekSpend[dayName] = (dayOfWeekSpend[dayName] || 0) + amt;
        }
      } catch {}
    }
  });

  // 1. Analyze Category Concentration Root Cause
  const sortedCategories = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  if (sortedCategories.length > 0) {
    const [topCat, topCatAmount] = sortedCategories[0];
    const percentage = Math.round((topCatAmount / Math.max(1, totalAmount)) * 100);
    const topVendorForCat = Object.entries(vendorTotals)
      .filter(([_, data]) => data.category === topCat)
      .sort((a, b) => b[1].total - a[1].total)[0];

    let obs = `${categoryLabel(topCat)} representa el ${percentage}% del gasto total.`;
    if (topVendorForCat) {
      obs += ` La causa principal son las transacciones repetidas con "${topVendorForCat[0]}" (${topVendorForCat[1].count} recibos por un total de ${formatCurrency(topVendorForCat[1].total, DEFAULT_CURRENCY)}).`;
    }
    insights.push({
      observation: obs,
      category_tag: topCat,
    });
  }

  // 2. Day of Week Pattern Detection
  const sortedDays = Object.entries(dayOfWeekSpend).sort((a, b) => b[1] - a[1]);
  if (sortedDays.length > 0 && sortedDays[0][1] > 0) {
    const peakDay = sortedDays[0][0];
    const peakAmount = sortedDays[0][1];
    const peakPercentage = Math.round((peakAmount / Math.max(1, totalAmount)) * 100);

    insights.push({
      observation: `El gasto se concentra los ${peakDay} (${peakPercentage}% del total de salidas). Considera programar pedidos de inventario o viajes al inicio de la semana para ordenar el flujo de caja.`,
      category_tag: sortedCategories[0]?.[0] || 'transport',
    });
  }

  // 3. Repeat Vendor Frequency Anomaly
  const repeatVendors = Object.entries(vendorTotals).filter(([_, data]) => data.count >= 2);
  if (repeatVendors.length > 0) {
    const mostFrequent = repeatVendors.sort((a, b) => b[1].count - a[1].count)[0];
    insights.push({
      observation: `Alta frecuencia de compras en "${mostFrequent[0]}" (${mostFrequent[1].count} visitas). Consolidar en pedidos únicos al por mayor podría reducir los costos de transporte por unidad y de procesamiento de facturas.`,
      category_tag: mostFrequent[1].category,
    });
  } else if (sortedCategories.length > 1) {
    const secondCat = sortedCategories[1];
    insights.push({
      observation: `El gasto secundario proviene de ${categoryLabel(secondCat[0]).toLowerCase()} (${Math.round((secondCat[1] / Math.max(1, totalAmount)) * 100)}% del total). Revisa suscripciones innecesarias o aumentos recurrentes de precios de proveedores.`,
      category_tag: secondCat[0],
    });
  }

  return insights.slice(0, 4);
}

export async function POST(request: Request) {
  try {
    const expenses = await getExpenses();

    if (expenses.length < 5) {
      return NextResponse.json({
        insufficient_data: true,
        message: 'Agrega al menos 5 gastos para desbloquear el análisis de causas del gasto.',
        insights: [],
      });
    }

    const customKey = request.headers.get('x-api-key')?.trim();
    const customProvider = request.headers.get('x-provider')?.trim() || 'gemini';

    const apiKey = customKey || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

    if (!apiKey) {
      // Offline heuristic fallback
      const offlineInsights = generateOfflineInsights(expenses);
      return NextResponse.json({
        insufficient_data: false,
        insights: offlineInsights,
        source: 'heuristic',
      });
    }

    // Prepare structured summary for AI prompt
    const expenseSummary = expenses.slice(0, 50).map((e) => ({
      vendor: e.vendor || 'Sin especificar',
      date: e.date || 'Sin fecha',
      amount: e.amount || 0,
      currency: e.currency || DEFAULT_CURRENCY,
      category: e.category,
      items_count: e.line_items?.length || 0,
    }));

    const prompt = `Eres un analista financiero especializado en causas del gasto para pequeñas empresas.
Analiza estos ${expenseSummary.length} registros de gastos:
${JSON.stringify(expenseSummary, null, 2)}

INSTRUCCIONES:
Encuentra de 2 a 4 patrones o causas específicas y poco evidentes de las tendencias de gasto.
NO te limites a repetir los totales generales, los promedios ni los principales proveedores (el usuario ya ve esas estadísticas).
En cambio, busca:
- Tendencias en el tiempo o patrones repetidos ligados a días, proveedores o categorías específicas.
- Concentraciones repentinas que sugieran una causa (p. ej. "los costos de transporte subieron principalmente por viajes repetidos a fin de semana al mismo proveedor").
- Oportunidades para reducir costos o mejorar la eficiencia del flujo de trabajo.

Responde ESTRICTAMENTE con JSON válido con esta forma:
{
  "insights": [
    {
      "observation": "observación detallada en español...",
      "category_tag": "category_name (p. ej. inventory, transport, meals, utilities, supplies, etc.)"
    }
  ]
}`;

    let insightsResult: InsightItem[] = [];

    if (customProvider === 'claude' || process.env.ANTHROPIC_API_KEY) {
      const claudeKey = customKey || process.env.ANTHROPIC_API_KEY!;
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': claudeKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-20241022',
          max_tokens: 1500,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (response.ok) {
        const resData = await response.json();
        const rawText = resData.content?.[0]?.text;
        if (rawText) {
          const cleaned = rawText.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();
          const parsed = JSON.parse(cleaned);
          insightsResult = parsed.insights || [];
        }
      }
    } else if (customProvider === 'openai' || process.env.OPENAI_API_KEY) {
      const openAiKey = customKey || process.env.OPENAI_API_KEY!;
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
        }),
      });

      if (response.ok) {
        const resData = await response.json();
        const rawText = resData.choices?.[0]?.message?.content;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          insightsResult = parsed.insights || [];
        }
      }
    } else if (customProvider === 'gemini' || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      const gemKey = customKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY!;
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${gemKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });

      if (response.ok) {
        const resData = await response.json();
        const rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          insightsResult = parsed.insights || [];
        }
      }
    }

    if (!insightsResult || insightsResult.length === 0) {
      insightsResult = generateOfflineInsights(expenses);
    }

    return NextResponse.json({
      insufficient_data: false,
      insights: insightsResult,
      source: 'ai',
    });
  } catch (error: any) {
    console.error('Error al generar las recomendaciones:', error);
    // Fallback to offline heuristic insights on error
    try {
      const expenses = await getExpenses();
      const offlineInsights = generateOfflineInsights(expenses);
      return NextResponse.json({
        insufficient_data: false,
        insights: offlineInsights,
        source: 'heuristic_fallback',
      });
    } catch {
      return NextResponse.json({ error: 'No se pudieron generar las recomendaciones' }, { status: 500 });
    }
  }
}
