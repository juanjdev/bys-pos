export type CodePage = 'cp858' | 'cp1252';

const codePageNumber: Record<CodePage, number> = { cp858: 19, cp1252: 16 };

// Upper half (0x80-0xFF) of each code page, indexed by byte - 0x80.
const cp858High =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐' +
  '└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈ€ÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
const cp1252High = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 128 }, (_, i) => 0x80 + i));

const highTables: Record<CodePage, string> = { cp858: cp858High, cp1252: cp1252High };

const encodeTables = Object.fromEntries(
  Object.entries(highTables).map(([page, high]) => [page, new Map([...high].map((char, i) => [char, 0x80 + i]))]),
) as Record<CodePage, Map<string, number>>;

const QUESTION_MARK = 0x3f;

function encodeChar(char: string, table: Map<string, number>): number {
  if (char === '\n') return 0x0a;
  if (char === ' ' || char === '\t') return 0x20;
  const code = char.codePointAt(0) ?? QUESTION_MARK;
  if (code >= 0x20 && code < 0x7f) return code;
  return table.get(char) ?? QUESTION_MARK;
}

export function encodeText(text: string, codePage: CodePage): Uint8Array {
  const table = encodeTables[codePage];
  const bytes: number[] = [];
  for (const char of text.normalize('NFC')) {
    let byte = encodeChar(char, table);
    if (byte === QUESTION_MARK && char !== '?') {
      const base = char.normalize('NFD').replace(/\p{M}/gu, '');
      if (base.length === 1) byte = encodeChar(base, table);
    }
    bytes.push(byte);
  }
  return Uint8Array.from(bytes);
}

export function decodeText(bytes: Uint8Array, codePage: CodePage): string {
  const high = highTables[codePage];
  return [...bytes].map((byte) => (byte < 0x80 ? String.fromCharCode(byte) : high[byte - 0x80])).join('');
}

export type Alignment = 'left' | 'center' | 'right';

const alignments: Record<Alignment, number> = { left: 0, center: 1, right: 2 };

export class TicketBuilder {
  readonly #codePage: CodePage;
  readonly #bytes: number[] = [];

  constructor(codePage: CodePage) {
    this.#codePage = codePage;
  }

  #push(...bytes: number[]): this {
    this.#bytes.push(...bytes);
    return this;
  }

  init(): this {
    return this.#push(0x1b, 0x40, 0x1b, 0x74, codePageNumber[this.#codePage]);
  }

  align(alignment: Alignment): this {
    return this.#push(0x1b, 0x61, alignments[alignment]);
  }

  bold(on: boolean): this {
    return this.#push(0x1b, 0x45, on ? 1 : 0);
  }

  size(width: 1 | 2, height: 1 | 2): this {
    return this.#push(0x1d, 0x21, ((width - 1) << 4) | (height - 1));
  }

  text(text: string): this {
    return this.#push(...encodeText(text, this.#codePage));
  }

  line(text = ''): this {
    return this.text(text).#push(0x0a);
  }

  feed(lines: number): this {
    return this.#push(0x1b, 0x64, lines);
  }

  cut(): this {
    return this.#push(0x1d, 0x56, 0x42, 0x00);
  }

  kick(): this {
    return this.#push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.#bytes);
  }
}
