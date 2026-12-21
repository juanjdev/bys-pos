import { describe, expect, it } from 'vitest';
import { TicketBuilder, decodeText, encodeText } from './escpos.ts';

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');

describe('text encoding', () => {
  it('encodes Spanish characters for CP858', () => {
    expect(hex(encodeText('ñÑáéíóúÁÉÍÓÚü¿¡', 'cp858'))).toBe('a4 a5 a0 82 a1 a2 a3 b5 90 d6 e0 e9 81 a8 ad');
  });

  it('encodes Spanish characters for CP1252', () => {
    expect(hex(encodeText('ñÑáéíóúÁÉÍÓÚü¿¡', 'cp1252'))).toBe('f1 d1 e1 e9 ed f3 fa c1 c9 cd d3 da fc bf a1');
  });

  it('keeps ASCII, turns non-breaking spaces into spaces and unknown characters into ?', () => {
    expect(decodeText(encodeText('$ 12.500 ok', 'cp858'), 'cp858')).toBe('$ 12.500 ok');
    expect(decodeText(encodeText('Café 🍔 ☕', 'cp858'), 'cp858')).toBe('Café ? ?');
  });

  it('falls back to the letter without its accent when the code page lacks it', () => {
    expect(decodeText(encodeText('Ŝ ő', 'cp1252'), 'cp1252')).toBe('S o');
  });

  it('round-trips through the decoder', () => {
    const text = 'Señor Ñandú: ¿Qué tal? ¡Sí!';
    expect(decodeText(encodeText(text, 'cp858'), 'cp858')).toBe(text);
    expect(decodeText(encodeText(text, 'cp1252'), 'cp1252')).toBe(text);
  });
});

describe('ticket builder', () => {
  it('starts with init and the code page selection', () => {
    expect(hex(new TicketBuilder('cp858').init().bytes())).toBe('1b 40 1b 74 13');
    expect(hex(new TicketBuilder('cp1252').init().bytes())).toBe('1b 40 1b 74 10');
  });

  it('emits the formatting, cut and drawer kick commands', () => {
    const bytes = new TicketBuilder('cp858').align('center').bold(true).size(2, 2).line('Hola').size(1, 1).bold(false).cut().kick().bytes();

    expect(hex(bytes)).toBe('1b 61 01 1b 45 01 1d 21 11 48 6f 6c 61 0a 1d 21 00 1b 45 00 1d 56 42 00 1b 70 00 19 fa');
  });
});
