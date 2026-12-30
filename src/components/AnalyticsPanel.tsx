'use client';

import { useEffect, useMemo, useState } from 'react';
import { Expense } from '@/types/expense';
import InsightsPanel from '@/components/InsightsPanel';
import { DEFAULT_CURRENCY, formatCurrency, formatInteger } from '@/lib/textos';
import { useCategories } from '@/hooks/useCategories';
import {
  BUDGET_CURRENCY_OPTIONS,
  CURRENCY_SYMBOL,
  DEFAULT_ALERT_THRESHOLD,
  DEFAULT_MONTHLY_BUDGET,
  currencySymbol,
  isBudgetCurrency,
  normalizeBudgetCurrencyCode,
  type BudgetCurrency,
  type UserSettings,
} from '@/lib/userSettings';
import { getCurrentMonthLabelEs, isDateInCurrentMonthBogota } from '@/lib/budgetPeriod';

interface AnalyticsPanelProps {
  expenses: Expense[];
}

interface CategorySummary {
  category: string;
  label: string;
  amount: number;
  percentage: number;
  color: string;
  textColor: string;
  bgLight: string;
}

const NEUTRAL_META = {
  label: '',
  color: '#71717a',
  textColor: 'text-zinc-600 dark:text-zinc-400',
  bgLight: 'bg-zinc-500/5 dark:bg-zinc-500/10',
};

type SettingsResponse = UserSettings;

export default function AnalyticsPanel({ expenses }: AnalyticsPanelProps) {
  const { categories } = useCategories();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState(String(DEFAULT_MONTHLY_BUDGET));
  const [currencyInput, setCurrencyInput] = useState<BudgetCurrency>('COP');
  const [thresholdInput, setThresholdInput] = useState(String(DEFAULT_ALERT_THRESHOLD));
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadSettings = async () => {
      setIsLoadingSettings(true);
      setSettingsError(null);
      try {
        const res = await fetch('/api/settings', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const message = data?.error || 'No se pudo cargar la configuración del presupuesto.';
          if (mounted) setSettingsError(message);
          return;
        }
        if (mounted && data) {
          const loaded = data as SettingsResponse;
          setSettings(loaded);
          setBudgetInput(String(loaded.monthly_budget ?? DEFAULT_MONTHLY_BUDGET));
          setCurrencyInput(isBudgetCurrency(loaded.currency) ? loaded.currency : 'COP');
          setThresholdInput(String(loaded.alert_threshold ?? DEFAULT_ALERT_THRESHOLD));
        }
      } catch {
        if (mounted) setSettingsError('No se pudo cargar la configuración del presupuesto.');
      } finally {
        if (mounted) setIsLoadingSettings(false);
      }
    };

    void loadSettings();
    return () => {
      mounted = false;
    };
  }, []);

  // Detect dominant currency from expenses (for general stats display)
  const primaryCurrency = expenses.find((e) => e.currency)?.currency || DEFAULT_CURRENCY;

  const totalSpend = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  // Current month label in America/Bogota.
  const currentMonthLabel = useMemo(() => getCurrentMonthLabelEs(), []);

  // Budget calculations (current month, America/Bogota)
  const budgetLimit = settings?.monthly_budget ?? DEFAULT_MONTHLY_BUDGET;
  const alertThreshold = settings?.alert_threshold ?? DEFAULT_ALERT_THRESHOLD;
  const budgetCurrencyCode: BudgetCurrency = isBudgetCurrency(settings?.currency) ? settings.currency : 'COP';
  const budgetCurrency = currencySymbol(budgetCurrencyCode);
  const hasBudget = budgetLimit > 0;

  // Total del mes: solo gastos del mes actual (America/Bogota) cuya moneda coincide con la del presupuesto.
  // Símbolos heredados normalizados: "$"=COP, "US$"=USD, "€"=EUR, "£"=GBP.
  // Gastos sin fecha o con moneda distinta no se suman y se reportan en un aviso discreto.
  const { currentMonthTotal, excludedOtherCurrencyCount, excludedNoDateCount } = useMemo(() => {
    let total = 0;
    let otherCurrency = 0;
    let noDate = 0;

    for (const e of expenses) {
      const amount = typeof e.amount === 'number' && Number.isFinite(e.amount) ? e.amount : 0;
      const dateStr = e.date ?? null;
      const isInCurrentMonth = isDateInCurrentMonthBogota(dateStr);

      if (!isInCurrentMonth) {
        // Cuenta gastos sin fecha (o con fecha no parseable) como excluidos del mes.
        // No rompe el cálculo aunque amount/moneda sean nulos.
        const hasDate = typeof dateStr === 'string' && dateStr.trim().length > 0;
        const hasParseableDate = hasDate && /^(\d{4})-(\d{2})-(\d{2})/.test(dateStr as string);
        if (!hasParseableDate) noDate += 1;
        continue;
      }

      // Gasto dentro del mes actual: solo se suma si la moneda coincide con la del presupuesto.
      const expenseCurrencyCode = normalizeBudgetCurrencyCode(e.currency);
      if (expenseCurrencyCode === budgetCurrencyCode) {
        total += amount;
      } else {
        otherCurrency += 1;
      }
    }

    return {
      currentMonthTotal: total,
      excludedOtherCurrencyCount: otherCurrency,
      excludedNoDateCount: noDate,
    };
  }, [expenses, budgetCurrencyCode]);

  // Group by real expense category slugs (including inactive/unknown slugs)
  const categoryGrouped: Record<string, number> = {};
  expenses.forEach((e) => {
    const cat = (e.category ?? '').trim();
    if (!cat) return;
    categoryGrouped[cat] = (categoryGrouped[cat] || 0) + (e.amount || 0);
  });

  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));

  const summaries: CategorySummary[] = Object.entries(categoryGrouped)
    .map(([cat, amt]) => {
      const meta = categoryBySlug.get(cat);
      return {
        category: cat,
        label: meta?.name || cat,
        amount: Math.round(amt * 100) / 100,
        percentage: totalSpend > 0 ? (amt / totalSpend) * 100 : 0,
        color: meta?.color || NEUTRAL_META.color,
        textColor: NEUTRAL_META.textColor,
        bgLight: NEUTRAL_META.bgLight,
      };
    })
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  // Spending insights
  const avgExpense = expenses.length > 0 ? Math.round((totalSpend / expenses.length) * 100) / 100 : 0;
  const maxExpense = expenses.length > 0 ? Math.max(...expenses.map((e) => e.amount || 0)) : 0;
  const totalLineItems = expenses.reduce((count, e) => count + (e.line_items?.length || 0), 0);

  // Top Vendor
  const vendorCounts: Record<string, number> = {};
  expenses.forEach((e) => {
    if (e.vendor) {
      vendorCounts[e.vendor] = (vendorCounts[e.vendor] || 0) + (e.amount || 0);
    }
  });
  const topVendorEntry = Object.entries(vendorCounts).sort((a, b) => b[1] - a[1])[0];
  const topVendor = topVendorEntry ? topVendorEntry[0] : 'Ninguno';

  // Donut chart calculations
  const RADIUS = 40;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  let accumulatedPercent = 0;

  const budgetUsedPercent = hasBudget ? (currentMonthTotal / budgetLimit) * 100 : 0;
  const budgetUsedPercentRounded = Math.round(budgetUsedPercent * 100) / 100;
  const isOverBudget = hasBudget && currentMonthTotal > budgetLimit;
  const isOverThreshold = hasBudget && budgetUsedPercent >= alertThreshold;
  const excludedNoticeParts: string[] = [];
  if (excludedOtherCurrencyCount > 0) {
    excludedNoticeParts.push(
      `Hay ${excludedOtherCurrencyCount} gasto${excludedOtherCurrencyCount === 1 ? '' : 's'} del mes en otra moneda que no se incluye${excludedOtherCurrencyCount === 1 ? '' : 'n'} en el cálculo.`
    );
  }
  if (excludedNoDateCount > 0) {
    excludedNoticeParts.push(
      `Hay ${excludedNoDateCount} gasto${excludedNoDateCount === 1 ? '' : 's'} sin fecha que no se incluye${excludedNoDateCount === 1 ? '' : 'n'} en el cálculo.`
    );
  }

  const handleSaveBudget = async () => {
    if (isSavingBudget) return;
    setSaveError(null);
    setSaveSuccess(null);

    const parsedBudget = Number(budgetInput);
    const parsedThreshold = Number(thresholdInput);

    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
      setSaveError('El presupuesto mensual debe ser un número válido y no negativo.');
      return;
    }
    if (parsedBudget > 999999999999.99) {
      setSaveError('El presupuesto mensual supera el límite permitido.');
      return;
    }
    if (!isBudgetCurrency(currencyInput)) {
      setSaveError('La moneda seleccionada no es válida.');
      return;
    }
    if (!Number.isFinite(parsedThreshold) || parsedThreshold <= 0 || parsedThreshold > 100) {
      setSaveError('El umbral de alerta debe estar entre 1 y 100.');
      return;
    }

    setIsSavingBudget(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthly_budget: Math.round(parsedBudget * 100) / 100,
          currency: currencyInput,
          alert_threshold: Math.round(parsedThreshold * 100) / 100,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSaveError(data?.error || 'No se pudo guardar la configuración del presupuesto.');
        return;
      }
      const saved = data as SettingsResponse;
      setSettings(saved);
      setBudgetInput(String(saved.monthly_budget));
      setCurrencyInput(isBudgetCurrency(saved.currency) ? saved.currency : 'COP');
      setThresholdInput(String(saved.alert_threshold));
      setIsEditingBudget(false);
      setSaveSuccess('Presupuesto guardado correctamente.');
    } catch {
      setSaveError('No se pudo guardar la configuración del presupuesto. Revisa tu conexión.');
    } finally {
      setIsSavingBudget(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          Analítica e información
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Estadísticas en vivo de los recibos procesados y control del presupuesto
        </p>
      </div>

      {/* Main KPI Card */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 shadow-xs">
        <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 dark:bg-indigo-500/10 rounded-bl-full pointer-events-none" />
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
            Seguimiento total de gastos
          </p>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
            {primaryCurrency} Moneda principal
          </span>
        </div>
        
        <p className="text-3xl font-extrabold text-zinc-950 dark:text-white mt-1.5 tracking-tight">
          {formatCurrency(totalSpend, primaryCurrency)}
        </p>
        
        <div className="flex items-center gap-2 mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>{expenses.length} recibo{expenses.length !== 1 ? 's' : ''} guardado{expenses.length !== 1 ? 's' : ''}</span>
          <span>•</span>
          <span>{formatInteger(totalLineItems)} líneas de detalle en total</span>
        </div>
      </div>

      {/* Monthly Budget Tracker Card */}
      <div className="p-4 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-2xl space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2 min-w-0">
            <span className="text-base">??</span>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
                Presupuesto mensual de gastos
              </h3>
              <p className="text-[10px] text-zinc-400">Mes actual (America/Bogota): {currentMonthLabel}</p>
            </div>
          </div>
          {!isEditingBudget && (
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setSaveSuccess(null);
                setBudgetInput(String(settings?.monthly_budget ?? DEFAULT_MONTHLY_BUDGET));
                setCurrencyInput(isBudgetCurrency(settings?.currency) ? settings.currency : 'COP');
                setThresholdInput(String(settings?.alert_threshold ?? DEFAULT_ALERT_THRESHOLD));
                setIsEditingBudget(true);
              }}
              disabled={isLoadingSettings}
              className="shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50"
            >
              {hasBudget ? `Definir límite (${formatCurrency(budgetLimit, budgetCurrency)})` : 'Configurar presupuesto'}
            </button>
          )}
        </div>

        {isLoadingSettings && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Cargando configuración del presupuesto...</p>
        )}

        {settingsError && !isLoadingSettings && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{settingsError}</p>
        )}

        {saveError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{saveError}</p>
        )}
        {saveSuccess && !saveError && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400">{saveSuccess}</p>
        )}

        {isEditingBudget && (
          <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-zinc-500 uppercase">Límite mensual</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  disabled={isSavingBudget}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white disabled:opacity-60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-zinc-500 uppercase">Moneda</span>
                <select
                  value={currencyInput}
                  onChange={(e) => setCurrencyInput(e.target.value as BudgetCurrency)}
                  disabled={isSavingBudget}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white disabled:opacity-60"
                >
                  {BUDGET_CURRENCY_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {code} ({CURRENCY_SYMBOL[code]})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-zinc-500 uppercase">Umbral de alerta (%)</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="0.01"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  disabled={isSavingBudget}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white disabled:opacity-60"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsEditingBudget(false);
                  setSaveError(null);
                  setBudgetInput(String(settings?.monthly_budget ?? DEFAULT_MONTHLY_BUDGET));
                  setCurrencyInput(isBudgetCurrency(settings?.currency) ? settings.currency : 'COP');
                  setThresholdInput(String(settings?.alert_threshold ?? DEFAULT_ALERT_THRESHOLD));
                }}
                disabled={isSavingBudget}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleSaveBudget()}
                disabled={isSavingBudget}
                className="px-2.5 py-1.5 text-xs bg-indigo-600 text-white font-bold rounded-lg disabled:opacity-60"
              >
                {isSavingBudget ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        )}

        {/* Progress / status */}
        {!hasBudget ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900/30 p-3">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Aún no has configurado un presupuesto mensual.
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Define un límite para ver cuánto llevas gastado este mes y recibir alertas cuando te acerques al umbral.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-semibold gap-2">
              <span className={isOverBudget ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-600 dark:text-zinc-400'}>
                {budgetUsedPercentRounded}% usado este mes
              </span>
              <span className="text-zinc-500 text-right">
                {formatCurrency(currentMonthTotal, budgetCurrency)} / {formatCurrency(budgetLimit, budgetCurrency)}
              </span>
            </div>
            <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-900 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 rounded-full ${
                  isOverBudget
                    ? 'bg-rose-500'
                    : isOverThreshold
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, budgetUsedPercent))}%` }}
              />
            </div>
            {isOverBudget ? (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold mt-1">
                ?? Advertencia: el gasto del mes supera el presupuesto definido en {formatCurrency(currentMonthTotal - budgetLimit, budgetCurrency)}.
              </p>
                        ) : isOverThreshold ? (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-1">
                ?? Atenci?n: ya alcanzaste el {alertThreshold}% de tu presupuesto mensual.
              </p>
            ) : (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                Umbral de alerta configurado: {alertThreshold}%.
              </p>
            )}
            {excludedNoticeParts.length > 0 && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                {excludedNoticeParts.join(' ')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Spending Insights Grid */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl space-y-1">
          <p className="text-[10px] font-semibold text-zinc-400 uppercase">Costo promedio por recibo</p>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {formatCurrency(avgExpense, primaryCurrency)}
          </p>
        </div>
        <div className="p-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl space-y-1">
          <p className="text-[10px] font-semibold text-zinc-400 uppercase">Recibo más alto</p>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {formatCurrency(maxExpense, primaryCurrency)}
          </p>
        </div>
        <div className="p-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl space-y-1 col-span-2">
          <p className="text-[10px] font-semibold text-zinc-400 uppercase">Proveedor principal</p>
          <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400 truncate">
            {topVendor}
          </p>
        </div>
      </div>

      {/* Donut Chart and Category Distribution */}
      {summaries.length > 0 ? (
        <div className="flex flex-col space-y-4 p-5 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 pb-3">
            <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              Desglose por categoría
            </h3>
            <span className="text-[10px] text-zinc-400 font-medium">
              {summaries.length} categoría{summaries.length === 1 ? '' : 's'} activa{summaries.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Centered Chart Wrapper */}
          <div className="flex justify-center relative py-1">
            <svg width="140" height="140" viewBox="0 0 100 100" className="transform -rotate-90 filter drop-shadow-xs">
              <circle
                cx="50"
                cy="50"
                r={RADIUS}
                fill="transparent"
                stroke="currentColor"
                strokeWidth="10"
                className="text-zinc-100 dark:text-zinc-900"
              />
              {summaries.map((summary) => {
                const dashLength = (summary.percentage / 100) * CIRCUMFERENCE;
                const offset = (accumulatedPercent / 100) * CIRCUMFERENCE;
                accumulatedPercent += summary.percentage;
                const isActive = activeCategory === summary.category;

                return (
                  <circle
                    key={summary.category}
                    cx="50"
                    cy="50"
                    r={RADIUS}
                    fill="transparent"
                    stroke={summary.color}
                    strokeWidth={isActive ? "13" : "10"}
                    strokeDasharray={`${dashLength} ${CIRCUMFERENCE - dashLength}`}
                    strokeDashoffset={-offset}
                    className="transition-all duration-300 cursor-pointer"
                    onMouseEnter={() => setActiveCategory(summary.category)}
                    onMouseLeave={() => setActiveCategory(null)}
                  />
                );
              })}
            </svg>

            {/* Inner text details */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              {activeCategory ? (
                <>
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                    {summaries.find((s) => s.category === activeCategory)?.label ?? activeCategory}
                  </span>
                  <span className="text-base font-extrabold text-zinc-900 dark:text-white">
                    {Math.round((categoryGrouped[activeCategory] / totalSpend) * 100)}%
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                    Gastos
                  </span>
                  <span className="text-base font-extrabold text-zinc-900 dark:text-white">
                    {expenses.length} en total
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Formatted Legend List */}
          <div className="space-y-1.5 pt-1">
            {summaries.map((summary) => {
              const isActive = activeCategory === summary.category;
              return (
                <div
                  key={summary.category}
                  className={`flex items-center justify-between p-2 rounded-xl transition-all duration-200 cursor-pointer border ${
                    isActive
                      ? 'bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 shadow-2xs'
                      : 'border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                  }`}
                  onMouseEnter={() => setActiveCategory(summary.category)}
                  onMouseLeave={() => setActiveCategory(null)}
                >
                  <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                      style={{ backgroundColor: summary.color }}
                    />
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 leading-snug break-words">
                      {summary.label}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 border border-zinc-200/60 dark:border-zinc-800/60">
                      {Math.round(summary.percentage)}%
                    </span>
                    <span className="text-xs font-extrabold text-zinc-950 dark:text-white">
                      {formatCurrency(Math.round(summary.amount), primaryCurrency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-8 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/30 dark:bg-zinc-950/20 rounded-2xl text-center space-y-2">
          <div className="p-3 bg-zinc-100 dark:bg-zinc-900 rounded-full text-zinc-400">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/>
            </svg>
          </div>
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Aún no hay datos por categoría</p>
          <p className="text-[10px] text-zinc-400 max-w-xs">Escanea y guarda imágenes de recibos para llenar tu análisis de distribución de gastos.</p>
        </div>
      )}

      {/* Root-Cause Spend Insights Section */}
      <div className="pt-6 border-t border-zinc-100 dark:border-zinc-900">
        <InsightsPanel expensesCount={expenses.length} />
      </div>
    </div>
  );
}