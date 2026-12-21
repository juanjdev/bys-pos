import { DomainError } from './errors.ts';

export const orderSeries = ['', 'L'] as const;
export type OrderSeries = (typeof orderSeries)[number];

export interface OrderNumberKey {
  locationId: string;
  businessDate: string;
  series: OrderSeries;
  seq: number;
}

const bogotaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function assertSeq(seq: number): void {
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new DomainError('invalid_seq', `Order sequence must be a positive whole number, got ${seq}`);
  }
}

export function formatOrderNumber(series: OrderSeries, seq: number): string {
  assertSeq(seq);
  return `${series}${seq}`;
}

export function orderNumberKey(key: OrderNumberKey): string {
  assertSeq(key.seq);
  return [key.locationId, key.businessDate, key.series, key.seq].join('|');
}

export function businessDate(instant: Date): string {
  return bogotaDate.format(instant);
}
