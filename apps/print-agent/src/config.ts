import { z } from 'zod';

const port = z.coerce.number().int().positive().max(65535);
const positiveMs = z.coerce.number().int().positive();
const boolFlag = z.enum(['true', 'false']).default('false');

const envSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  AGENT_EMAIL: z.email(),
  AGENT_PASSWORD: z.string().min(1),
  PRINTER_KITCHEN_HOST: z.string().min(1),
  PRINTER_KITCHEN_PORT: port.default(9100),
  PRINTER_KITCHEN_STATUS_CHECK: boolFlag,
  PRINTER_CASHIER_HOST: z.string().min(1),
  PRINTER_CASHIER_PORT: port.default(9100),
  PRINTER_CASHIER_STATUS_CHECK: boolFlag,
  PRINTER_CODE_PAGE: z.enum(['cp858', 'cp1252']).default('cp858'),
  PRINTER_COLUMNS: z.coerce.number().int().positive().default(48),
  BUSINESS_NAME: z.string().min(1).default('Buenas y Santas'),
  HEALTH_PORT: port.default(9180),
  HEARTBEAT_INTERVAL_MS: positiveMs.default(15000),
  POLL_INTERVAL_MS: positiveMs.default(30000),
  STATE_DIR: z.string().min(1),
});

export interface PrinterSettings {
  host: string;
  port: number;
  statusCheck: boolean;
}

export interface AgentConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  agentEmail: string;
  agentPassword: string;
  printers: { kitchen: PrinterSettings; cashier: PrinterSettings };
  codePage: 'cp858' | 'cp1252';
  columns: number;
  businessName: string;
  healthPort: number;
  heartbeatIntervalMs: number;
  pollIntervalMs: number;
  stateDir: string;
}

// Reads and validates the agent's configuration from the environment. Never logs the raw
// environment: a validation error names only the offending field paths.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Invalid print agent configuration: ${fields.join(', ')}`);
  }

  const data = parsed.data;
  return {
    supabaseUrl: data.SUPABASE_URL,
    supabaseAnonKey: data.SUPABASE_ANON_KEY,
    agentEmail: data.AGENT_EMAIL,
    agentPassword: data.AGENT_PASSWORD,
    printers: {
      kitchen: { host: data.PRINTER_KITCHEN_HOST, port: data.PRINTER_KITCHEN_PORT, statusCheck: data.PRINTER_KITCHEN_STATUS_CHECK === 'true' },
      cashier: { host: data.PRINTER_CASHIER_HOST, port: data.PRINTER_CASHIER_PORT, statusCheck: data.PRINTER_CASHIER_STATUS_CHECK === 'true' },
    },
    codePage: data.PRINTER_CODE_PAGE,
    columns: data.PRINTER_COLUMNS,
    businessName: data.BUSINESS_NAME,
    healthPort: data.HEALTH_PORT,
    heartbeatIntervalMs: data.HEARTBEAT_INTERVAL_MS,
    pollIntervalMs: data.POLL_INTERVAL_MS,
    stateDir: data.STATE_DIR,
  };
}
