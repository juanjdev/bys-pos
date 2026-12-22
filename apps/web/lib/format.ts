import { formatCop as formatCopBase, type Cop } from '@bys/core';

const BOGOTA_TIME_ZONE = 'America/Bogota';

const timeFormatter = new Intl.DateTimeFormat('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: BOGOTA_TIME_ZONE,
});

const dateFormatter = new Intl.DateTimeFormat('es-CO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: BOGOTA_TIME_ZONE,
});

/**
 * "$ 55.000", unsigned. Re-exported from @bys/core so web code has one place
 * to import money formatting from alongside the signed/time/date helpers below.
 */
export const formatCop = formatCopBase;

const MINUS_SIGN = '\u2212'; // real minus sign, not a hyphen

/**
 * "$ 55.000" for amounts at or above zero, a negative amount with a real minus sign (U+2212)
 * for negative amounts. Use this wherever a value can go negative (change due,
 * differences, voids); use formatCop for amounts that are always zero or positive.
 */
export function formatCopSigned(amount: Cop): string {
  return amount < 0 ? `${MINUS_SIGN} ${formatCopBase(-amount)}` : formatCopBase(amount);
}

// Intl can separate the time from "a. m."/"p. m." with a regular space, a
// non-breaking space (U+00A0) or a narrow no-break space (U+202F) depending on
// the runtime's bundled ICU data, so the exact output isn't portable across
// Node/ICU versions. Normalize to a regular space here so formatTimeCo's
// output (and any test asserting it) is deterministic everywhere.
const ICU_SPACE_VARIANTS = /[\u00a0\u202f]/g;

/** "11:42 a. m." in America/Bogota, regardless of the viewer's local time zone. */
export function formatTimeCo(date: Date): string {
  return timeFormatter.format(date).replace(ICU_SPACE_VARIANTS, ' ');
}

/** "Martes 22 de diciembre" in America/Bogota: capitalized weekday, no year, no comma. */
export function formatDateCo(date: Date): string {
  const parts = dateFormatter.formatToParts(date);
  const weekday = parts.find((part) => part.type === 'weekday')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalizedWeekday} ${day} de ${month}`;
}
