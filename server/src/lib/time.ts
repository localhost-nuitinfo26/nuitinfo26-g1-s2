/** Utilitaires d'heure, toujours exprimés dans le fuseau d'affichage (DISPLAY_TZ). */

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(tz, f);
  }
  return f;
}

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function localParts(date: Date, tz: string): LocalParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(tz).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute };
}

/** Clé d'heure locale, ex. « 2026-12-04T02 ». */
export function hourKey(date: Date, tz: string): string {
  const p = localParts(date, tz);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}`;
}

export function localHour(date: Date, tz: string): number {
  return localParts(date, tz).hour;
}

/** « 4h12 » */
export function formatHourMinute(date: Date, tz: string): string {
  const p = localParts(date, tz);
  return `${p.hour}h${String(p.minute).padStart(2, '0')}`;
}

/** Vrai entre minuit et 8h (heure locale) : la partie « après minuit » de la nuit. */
export function isAfterMidnight(date: Date, tz: string): boolean {
  const h = localHour(date, tz);
  return h >= 0 && h < 8;
}

/** Rang d'une heure dans la nuit (15h → 0 … 7h → 16), pour comparer « le plus tardif ». */
export function nightOrder(date: Date, tz: string): number {
  const p = localParts(date, tz);
  const shifted = (p.hour + 24 - 12) % 24; // midi = 0, minuit = 12, 7h = 19
  return shifted * 60 + p.minute;
}

export const MINUTE = 60_000;
