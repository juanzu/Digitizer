export const BUDGET_TIME_ZONE = 'America/Bogota';

function getDatePartsInTimeZone(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function getCurrentMonthRangeInTimeZone(timeZone = BUDGET_TIME_ZONE): {
  startDate: string;
  endDate: string;
  year: number;
  month: number;
} {
  const now = new Date();
  const { year, month } = getDatePartsInTimeZone(now, timeZone);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${year}-${pad2(month)}-01`,
    endDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
    year,
    month,
  };
}

export function isDateInCurrentMonthBogota(dateStr: string | null | undefined, timeZone = BUDGET_TIME_ZONE): boolean {
  if (!dateStr) return false;
  // expense_date is stored as YYYY-MM-DD; compare lexicographically within month range.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return false;
  const { year, month } = getDatePartsInTimeZone(new Date(), timeZone);
  return Number(m[1]) === year && Number(m[2]) === month;
}

export function getCurrentMonthLabelEs(timeZone = BUDGET_TIME_ZONE): string {
  const { year, month } = getDatePartsInTimeZone(new Date(), timeZone);
  const date = new Date(Date.UTC(year, month - 1, 1));
  const label = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}