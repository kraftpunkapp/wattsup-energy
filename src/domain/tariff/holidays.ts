import { addDays } from "@/lib/time";

// Jours fériés de France métropolitaine (T83) : certaines offres les facturent comme un
// dimanche. Pâques par l'algorithme grégorien (Meeus), les fêtes mobiles en découlent.

const FIXED = ["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"];
const byYear = new Map<number, Set<string>>();

function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((8 * b + 13) / 25) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${year}-${pad(Math.floor(n / 31))}-${pad((n % 31) + 1)}`;
}

/** `date` (AAAA-MM-JJ) est-il férié ? */
export function isFrenchHoliday(date: string): boolean {
  const year = Number(date.slice(0, 4));
  let days = byYear.get(year);
  if (!days) {
    const e = easter(year);
    // Lundi de Pâques, Ascension, lundi de Pentecôte.
    days = new Set([...FIXED.map((d) => `${year}-${d}`), ...[1, 39, 50].map((n) => addDays(e, n))]);
    byYear.set(year, days);
  }
  return days.has(date);
}
