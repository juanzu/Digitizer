export interface Category {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  color: string;
  icon: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CategoryInput {
  name: string;
  color: string;
  icon: string;
  is_active?: boolean;
}

export const DEFAULT_CATEGORY_SLUG = 'misc';

export const DEFAULT_CATEGORIES: Array<{
  slug: string;
  name: string;
  color: string;
  icon: string;
  sort_order: number;
}> = [
  { slug: 'meals', name: 'Comidas, restaurantes y hospitalidad', color: '#8b5cf6', icon: 'meals', sort_order: 10 },
  { slug: 'inventory', name: 'Inventario / mercancía para reventa', color: '#6366f1', icon: 'inventory', sort_order: 20 },
  { slug: 'transport', name: 'Transporte, combustible y viajes', color: '#0ea5e9', icon: 'transport', sort_order: 30 },
  { slug: 'utilities', name: 'Servicios públicos y facturas', color: '#f59e0b', icon: 'utilities', sort_order: 40 },
  { slug: 'rent', name: 'Alquiler y local comercial', color: '#f43f5e', icon: 'rent', sort_order: 50 },
  { slug: 'supplies', name: 'Útiles de la tienda y papelería', color: '#10b981', icon: 'supplies', sort_order: 60 },
  { slug: 'equipment', name: 'Equipos y maquinaria', color: '#06b6d4', icon: 'equipment', sort_order: 70 },
  { slug: 'marketing', name: 'Marketing y publicidad', color: '#d946ef', icon: 'marketing', sort_order: 80 },
  { slug: 'repairs', name: 'Reparaciones y mantenimiento', color: '#f97316', icon: 'repairs', sort_order: 90 },
  { slug: 'software', name: 'Software y suscripciones', color: '#7c3aed', icon: 'software', sort_order: 100 },
  { slug: 'services', name: 'Honorarios y servicios profesionales', color: '#2563eb', icon: 'services', sort_order: 110 },
  { slug: 'taxes', name: 'Impuestos, IVA y licencias', color: '#dc2626', icon: 'taxes', sort_order: 120 },
  { slug: 'insurance', name: 'Seguros y coberturas', color: '#0d9488', icon: 'insurance', sort_order: 130 },
  { slug: 'misc', name: 'Otros gastos', color: '#71717a', icon: 'misc', sort_order: 140 },
];

// Closed list of allowed icon keys. The project has no lucide-react usage;
// these keys map to existing UI emojis (kept in components) and are validated server-side.
export const ALLOWED_CATEGORY_ICONS = [
  'meals', 'inventory', 'transport', 'utilities', 'rent', 'supplies', 'equipment',
  'marketing', 'repairs', 'software', 'services', 'taxes', 'insurance', 'misc',
  'tag', 'wallet', 'home', 'car', 'shopping', 'tools', 'phone', 'briefcase',
] as const;

export const CATEGORY_ICON_EMOJI: Record<string, string> = {
  meals: '🍷',
  inventory: '📦',
  transport: '🚚',
  utilities: '⚡',
  rent: '🏢',
  supplies: '🛒',
  equipment: '⚙️',
  marketing: '📢',
  repairs: '🛠️',
  software: '💻',
  services: '💼',
  taxes: '🏛️',
  insurance: '🛡️',
  misc: '📁',
  tag: '🏷️',
  wallet: '👛',
  home: '🏠',
  car: '🚗',
  shopping: '🛍️',
  tools: '🧰',
  phone: '📱',
  briefcase: '💼',
};

export function iconEmoji(icon: string | null | undefined): string {
  if (!icon) return '🏷️';
  return CATEGORY_ICON_EMOJI[icon] || '🏷️';
}

export type CategoryIconKey = (typeof ALLOWED_CATEGORY_ICONS)[number];

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);
}

export function isAllowedIcon(value: unknown): value is string {
  return typeof value === 'string' && (ALLOWED_CATEGORY_ICONS as readonly string[]).includes(value);
}

export function normalizeCategorySlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'categoria';
}
