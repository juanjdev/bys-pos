import { createAgent } from './agent.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const agent = createAgent(config, { log: (message) => console.error(message) });

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.error(`${signal} received, shutting down`);
  await agent.stop();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await agent.start();
console.error('print agent started');
