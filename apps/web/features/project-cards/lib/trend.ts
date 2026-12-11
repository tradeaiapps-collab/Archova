import { addDays, isoWeekday, localDateOf, type LocalDate } from '@archova/time';

export interface Dated {
  /** When it was opened or issued, ISO instant, or null if it never was. */
  opened: string | null;
  /** When it was closed, ISO instant, or null while open. */
  closed: string | null;
}

export interface WeekCount {
  /** Monday of the week, project-local. */
  weekStart: LocalDate;
  opened: number;
  closed: number;
}

/** Monday on or before the date. */
export const mondayOf = (d: LocalDate): LocalDate => addDays(d, 1 - isoWeekday(d));

/**
 * How many items were opened and closed in each of the last `weeks` project-local weeks (Monday to Sunday), oldest
 * first, the current week last. Counts only what the records say; an item with no date is not counted.
 */
export function weeklyCounts(
  items: readonly Dated[],
  timeZone: string,
  today: LocalDate,
  weeks = 6,
): WeekCount[] {
  const thisWeek = mondayOf(today);
  const rows: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--)
    rows.push({ weekStart: addDays(thisWeek, -7 * i), opened: 0, closed: 0 });
  const first = rows[0]?.weekStart ?? thisWeek;
  const bump = (instant: string | null, key: 'opened' | 'closed') => {
    if (!instant) return;
    const wk = mondayOf(localDateOf(instant, timeZone));
    if (wk < first) return;
    const row = rows.find((r) => r.weekStart === wk);
    if (row) row[key]++;
  };
  for (const it of items) {
    bump(it.opened, 'opened');
    bump(it.closed, 'closed');
  }
  return rows;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "w/c 2 Dec" for a week starting on that Monday. */
export function weekLabel(weekStart: LocalDate): string {
  const [, m, d] = weekStart.split('-').map(Number) as [number, number, number];
  return `w/c ${d} ${MONTHS[m - 1]}`;
}
