'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useCategories } from '@/hooks/useCategories';
import { iconEmoji, DEFAULT_CATEGORY_SLUG } from '@/lib/categories';

interface CategorySelectProps {
  value: string;
  onChange: (value: string) => void;
  triggerClassName?: string;
  /** Include inactive categories in the list (for editing existing expenses). */
  includeInactive?: boolean;
  /** Allow selecting an unknown current value (shown as neutral). */
  allowUnknownCurrent?: boolean;
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export default function CategorySelect({
  value,
  onChange,
  triggerClassName = '',
  includeInactive = false,
  allowUnknownCurrent = false,
}: CategorySelectProps) {
  const { categories: allCategories, loading } = useCategories();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const options = useMemo(() => {
    const base = (allCategories || []).filter((c) => includeInactive || c.is_active);
    // If current value is not in list (inactive or unknown), add a synthetic option so it displays.
    const hasCurrent = base.some((c) => c.slug === value);
    const extras: typeof base = [];
    if (value && !hasCurrent) {
      const inAll = (allCategories || []).find((c) => c.slug === value);
      if (inAll) {
        extras.push(inAll);
      } else if (allowUnknownCurrent) {
        extras.push({
          id: `unknown-${value}`,
          user_id: '',
          slug: value,
          name: value,
          color: '#71717a',
          icon: 'tag',
          is_active: false,
          sort_order: 9999,
          created_at: '',
          updated_at: '',
        } as any);
      }
    }
    return [...extras, ...base].map((c) => ({
      value: c.slug,
      label: c.name,
      icon: iconEmoji(c.icon),
      color: c.color || '#71717a',
      inactive: !c.is_active,
      unknown: !inAllFromAll(c.slug, allCategories || []),
    }));

    function inAllFromAll(slug: string, all: any[]) {
      return all.some((x) => x.slug === slug);
    }
  }, [allCategories, includeInactive, value, allowUnknownCurrent]);

  const filteredOptions = useMemo(() => {
    const term = normalize(query.trim());
    if (!term) return options;
    return options.filter(
      (option) => normalize(option.label).includes(term) || normalize(option.value).includes(term)
    );
  }, [options, query]);

  const currentOption = options.find((option) => option.value === value) ?? options.find((o) => o.value === DEFAULT_CATEGORY_SLUG) ?? options[0] ?? { value: value || 'misc', label: value || 'Otros gastos', icon: '📁', color: '#71717a', inactive: false, unknown: false };
  const likelyScrollable = filteredOptions.length > 8;

  const updateScrollButtons = () => {
    const list = listRef.current;
    if (!list) return;
    setCanScrollUp(list.scrollTop > 4);
    setCanScrollDown(list.scrollTop + list.clientHeight < list.scrollHeight - 4);
  };

  const scrollList = (direction: 1 | -1) => {
    listRef.current?.scrollBy({ top: direction * 160, behavior: 'smooth' });
  };

  const selectOption = (nextValue: string) => {
    onChange(nextValue);
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => searchRef.current?.focus(), 20);
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(updateScrollButtons);
    return () => cancelAnimationFrame(frame);
  }, [isOpen, filteredOptions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const highlighted = listRef.current?.querySelector<HTMLElement>(`[data-category-option="${highlightedIndex}"]`);
    highlighted?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, isOpen]);

  const moveHighlight = (direction: 1 | -1) => {
    setHighlightedIndex((current) => {
      if (filteredOptions.length === 0) return 0;
      return Math.min(filteredOptions.length - 1, Math.max(0, current + direction));
    });
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); moveHighlight(1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); moveHighlight(-1); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filteredOptions[highlightedIndex];
      if (option) selectOption(option.value);
    }
  };

  const toggleDropdown = () => {
    if (isOpen) { setIsOpen(false); return; }
    setQuery('');
    setHighlightedIndex(0);
    setCanScrollUp(false);
    setCanScrollDown(true);
    setIsOpen(true);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={toggleDropdown}
        className={`flex items-center justify-between gap-2 text-left ${triggerClassName}`}
        disabled={loading && options.length === 0}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="shrink-0">{currentOption.icon}</span>
          <span className="truncate">
            {loading && options.length === 0 ? 'Cargando categorías...' : currentOption.label}
          </span>
          {currentOption.inactive && (
            <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">Inactiva</span>
          )}
        </span>
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 text-zinc-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-40 mt-1 w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-950">
          <div className="border-b border-zinc-100 p-2 dark:border-zinc-900">
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400">
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setHighlightedIndex(0); setCanScrollUp(false); setCanScrollDown(true); }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Buscar categoría..."
                className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-8 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
              />
              {query && (
                <button type="button" onClick={() => { setQuery(''); setHighlightedIndex(0); setCanScrollUp(false); setCanScrollDown(true); searchRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200" title="Borrar búsqueda">×</button>
              )}
            </div>
          </div>

          <div className="relative">
            {likelyScrollable && canScrollUp && (
              <button type="button" onClick={() => scrollList(-1)} className="absolute right-1 top-1 z-10 flex h-6 w-6 items-center justify-center rounded-md border border-zinc-200 bg-white/95 text-[10px] text-zinc-500 shadow-xs hover:text-indigo-600 dark:border-zinc-700 dark:bg-zinc-900/95 dark:hover:text-indigo-400" title="Desplazar hacia arriba">▲</button>
            )}
            <div ref={listRef} role="listbox" aria-label="Buscar categoría de gasto" onScroll={updateScrollButtons} className="category-select-scroll max-h-60 overflow-y-auto overscroll-contain p-1 pr-7">
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option, index) => {
                  const isSelected = option.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-category-option={index}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={() => selectOption(option.value)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                        isHighlighted ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <span aria-hidden="true" className="shrink-0">{option.icon}</span>
                      <span className="flex-1 truncate">{option.label}</span>
                      {option.inactive && <span className="shrink-0 text-[10px] text-zinc-400">(inactiva)</span>}
                      {isSelected && <span className="shrink-0 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">✓</span>}
                    </button>
                  );
                })
              ) : (
                <p className="px-3 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">No se encontraron categorías.</p>
              )}
            </div>
            {likelyScrollable && canScrollDown && (
              <button type="button" onClick={() => scrollList(1)} className="absolute bottom-1 right-1 z-10 flex h-6 w-6 items-center justify-center rounded-md border border-zinc-200 bg-white/95 text-[10px] text-zinc-500 shadow-xs hover:text-indigo-600 dark:border-zinc-700 dark:bg-zinc-900/95 dark:hover:text-indigo-400" title="Desplazar hacia abajo">▼</button>
            )}
          </div>

          <div className="border-t border-zinc-100 px-3 py-1.5 text-[10px] text-zinc-400 dark:border-zinc-900 dark:text-zinc-500">
            {filteredOptions.length} de {options.length} categorías
            <span className="hidden sm:inline"> • Usa ↑ ↓ y Enter</span>
          </div>
        </div>
      )}

      <style jsx global>{`
        .category-select-scroll { scrollbar-width: thin; scrollbar-color: #a1a1aa transparent; }
        .category-select-scroll::-webkit-scrollbar { width: 8px; }
        .category-select-scroll::-webkit-scrollbar-track { background: transparent; }
        .category-select-scroll::-webkit-scrollbar-thumb { background-color: #d4d4d8; border-radius: 9999px; border: 2px solid transparent; background-clip: content-box; }
        .dark .category-select-scroll::-webkit-scrollbar-thumb { background-color: #52525b; }
      `}</style>
    </div>
  );
}
