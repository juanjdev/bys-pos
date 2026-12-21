import { DomainError } from './errors.ts';

export const roundStatuses = ['en_cocina', 'entregado'] as const;
export type RoundStatus = (typeof roundStatuses)[number];

export const initialRoundStatus: RoundStatus = 'en_cocina';

const roundTransitions: Record<RoundStatus, readonly RoundStatus[]> = {
  en_cocina: ['entregado'],
  entregado: [],
};

export function isRoundStatus(value: string): value is RoundStatus {
  return (roundStatuses as readonly string[]).includes(value);
}

export function nextRoundStatus(from: string, to: string): RoundStatus {
  if (!isRoundStatus(from)) throw new DomainError('unknown_status', `Unknown round status: ${from}`);
  if (!isRoundStatus(to)) throw new DomainError('unknown_status', `Unknown round status: ${to}`);
  if (!roundTransitions[from].includes(to)) {
    throw new DomainError('invalid_transition', `Round cannot go from ${from} to ${to}`);
  }
  return to;
}
