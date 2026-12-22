import net from 'node:net';
import { decodeText, type CodePage } from '../escpos.ts';

// Local stand-ins for the two network printers: each listens like a printer on TCP and prints
// every ticket it receives to the terminal as readable text. Development only.
const codePage: CodePage = process.env.PRINTER_CODE_PAGE === 'cp1252' ? 'cp1252' : 'cp858';
const printers = [
  { name: 'COCINA', port: Number(process.env.FAKE_KITCHEN_PORT ?? 9101) },
  { name: 'CAJA', port: Number(process.env.FAKE_CASHIER_PORT ?? 9102) },
];

const DLE = 0x10;
const EOT = 0x04;
const STATUS_OK = 0x12;
const DRAWER_KICK = [0x1b, 0x70];

// Lengths of the ESC/POS commands the agent sends (escpos.ts), so they can be skipped before decoding.
const commandLengths: Record<string, number> = {
  '1b40': 2, // init
  '1b74': 3, // code page
  '1b61': 3, // align
  '1b45': 3, // bold
  '1b64': 3, // feed
  '1b70': 5, // drawer kick
  '1d21': 3, // size
  '1d56': 4, // cut
};

function render(bytes: Buffer): string {
  const text: number[] = [];
  for (let i = 0; i < bytes.length; ) {
    const key = bytes.subarray(i, i + 2).toString('hex');
    const length = commandLengths[key];
    if (length) {
      i += length;
      continue;
    }
    const byte = bytes[i] ?? 0;
    if (byte === 0x0a || byte >= 0x20) text.push(byte);
    i += 1;
  }
  return decodeText(Uint8Array.from(text), codePage);
}

for (const printer of printers) {
  const server = net.createServer((socket) => {
    const chunks: Buffer[] = [];
    socket.on('error', () => {});
    socket.on('data', (chunk: Buffer) => {
      if (chunk.length === 3 && chunk[0] === DLE && chunk[1] === EOT) {
        socket.write(Buffer.from([STATUS_OK]));
        return;
      }
      chunks.push(chunk);
    });
    socket.on('end', () => {
      const bytes = Buffer.concat(chunks);
      socket.end();
      if (bytes.length === 0) return;
      const kick = bytes.includes(Buffer.from(DRAWER_KICK));
      const time = new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' });
      console.log(`\n===== ${printer.name} ${time} (${bytes.length} bytes)${kick ? ' [CAJÓN ABIERTO]' : ''} =====`);
      console.log(render(bytes).trimEnd());
    });
  });
  server.listen(printer.port, '127.0.0.1', () => {
    console.log(`Impresora falsa ${printer.name} escuchando en 127.0.0.1:${printer.port}`);
  });
}
