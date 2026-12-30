// Textos centralizados de la interfaz y formato regional (es-CO).
export const LOCALE = 'es-CO';
export const DEFAULT_CURRENCY = '$';
export const DEFAULT_BUDGET = 1000000;
export const CURRENCIES = [DEFAULT_CURRENCY, 'US$', '€', '£'];

const numberFormatter = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integerFormatter = new Intl.NumberFormat(LOCALE, {
  maximumFractionDigits: 0,
});

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatInteger(value: number): string {
  return integerFormatter.format(value);
}

export function formatCurrency(value: number, currency: string = DEFAULT_CURRENCY): string {
  return `${currency}${formatNumber(value)}`;
}

export const CATEGORY_LABELS: Record<string, string> = {
  meals: 'Comidas, restaurantes y hospitalidad',
  inventory: 'Inventario / mercancía para reventa',
  transport: 'Transporte, combustible y viajes',
  utilities: 'Servicios públicos y facturas',
  rent: 'Alquiler y local comercial',
  supplies: 'Útiles de la tienda y papelería',
  equipment: 'Equipos y maquinaria',
  marketing: 'Marketing y publicidad',
  repairs: 'Reparaciones y mantenimiento',
  software: 'Software y suscripciones',
  services: 'Honorarios y servicios profesionales',
  taxes: 'Impuestos, IVA y licencias',
  insurance: 'Seguros y coberturas',
  misc: 'Otros gastos',
};

export function categoryLabel(category: string, namesBySlug?: Record<string, string>): string {
  if (namesBySlug && namesBySlug[category]) return namesBySlug[category];
  if (CATEGORY_LABELS[category]) return CATEGORY_LABELS[category];
  // Preserve unknown slug visibly (do not coerce to misc)
  return category || 'Sin categoría';
}
