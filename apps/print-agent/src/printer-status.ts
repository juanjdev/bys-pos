// ESC/POS real-time status, queried with DLE EOT (10 04 n) before a ticket is sent.
// Interpretation follows the Epson status byte layout used by most ESC/POS-compatible printers.

export type StatusQueryNumber = 1 | 2 | 4;

export const STATUS_QUERIES: ReadonlyArray<{ n: StatusQueryNumber; bytes: Uint8Array }> = [
  { n: 1, bytes: new Uint8Array([0x10, 0x04, 0x01]) },
  { n: 2, bytes: new Uint8Array([0x10, 0x04, 0x02]) },
  { n: 4, bytes: new Uint8Array([0x10, 0x04, 0x04]) },
];

export type StatusFailure = 'paper_out' | 'cover_open' | 'printer_error' | 'printer_offline';

export interface PrinterStatusFlags {
  offline: boolean;
  coverOpen: boolean;
  paperEnd: boolean;
  paperNearEnd: boolean;
  printerError: boolean;
}

export interface StatusBytes {
  n1: number;
  n2: number;
  n4: number;
}

// Every real-time status byte has bit0 clear, bit1 set, bit4 set and bit7 clear.
export function isValidStatusByte(byte: number): boolean {
  return (byte & 0x93) === 0x12;
}

export function parseStatusFlags(bytes: StatusBytes): PrinterStatusFlags {
  return {
    offline: (bytes.n1 & 0x08) !== 0,
    coverOpen: (bytes.n2 & 0x04) !== 0,
    paperEnd: (bytes.n2 & 0x20) !== 0 || (bytes.n4 & 0x60) === 0x60,
    paperNearEnd: (bytes.n4 & 0x0c) === 0x0c,
    printerError: (bytes.n2 & 0x40) !== 0,
  };
}

// Precedence: paper out first (it explains most other symptoms), then cover, generic error, offline.
export function decideFailure(flags: PrinterStatusFlags): StatusFailure | null {
  if (flags.paperEnd) return 'paper_out';
  if (flags.coverOpen) return 'cover_open';
  if (flags.printerError) return 'printer_error';
  if (flags.offline) return 'printer_offline';
  return null;
}
