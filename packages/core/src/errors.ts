export type DomainErrorCode =
  | 'invalid_amount'
  | 'invalid_quantity'
  | 'invalid_transition'
  | 'unknown_status'
  | 'table_required'
  | 'table_not_allowed'
  | 'tab_not_open'
  | 'payment_mismatch'
  | 'insufficient_cash'
  | 'invalid_movement'
  | 'invalid_seq';

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
