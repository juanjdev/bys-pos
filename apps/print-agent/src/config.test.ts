import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const baseEnv = {
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_ANON_KEY: 'anon-key',
  AGENT_EMAIL: 'agent@test.local',
  AGENT_PASSWORD: 'secret-password',
  PRINTER_KITCHEN_HOST: '192.168.1.50',
  PRINTER_CASHIER_HOST: '192.168.1.51',
  STATE_DIR: '/tmp/bys-print-agent',
};

describe('loadConfig', () => {
  it('applies every documented default', () => {
    const config = loadConfig(baseEnv);

    expect(config).toEqual({
      supabaseUrl: 'http://127.0.0.1:54321',
      supabaseAnonKey: 'anon-key',
      agentEmail: 'agent@test.local',
      agentPassword: 'secret-password',
      printers: {
        kitchen: { host: '192.168.1.50', port: 9100, statusCheck: false },
        cashier: { host: '192.168.1.51', port: 9100, statusCheck: false },
      },
      codePage: 'cp858',
      columns: 48,
      businessName: 'Buenas y Santas',
      healthPort: 9180,
      heartbeatIntervalMs: 15000,
      pollIntervalMs: 30000,
      stateDir: '/tmp/bys-print-agent',
    });
  });

  it('reads every overridden value', () => {
    const config = loadConfig({
      ...baseEnv,
      PRINTER_KITCHEN_PORT: '9101',
      PRINTER_KITCHEN_STATUS_CHECK: 'true',
      PRINTER_CASHIER_PORT: '9102',
      PRINTER_CASHIER_STATUS_CHECK: 'true',
      PRINTER_CODE_PAGE: 'cp1252',
      PRINTER_COLUMNS: '42',
      BUSINESS_NAME: 'Buenas y Santas SAS',
      HEALTH_PORT: '9191',
      HEARTBEAT_INTERVAL_MS: '5000',
      POLL_INTERVAL_MS: '10000',
    });

    expect(config.printers).toEqual({
      kitchen: { host: '192.168.1.50', port: 9101, statusCheck: true },
      cashier: { host: '192.168.1.51', port: 9102, statusCheck: true },
    });
    expect(config.codePage).toBe('cp1252');
    expect(config.columns).toBe(42);
    expect(config.businessName).toBe('Buenas y Santas SAS');
    expect(config.healthPort).toBe(9191);
    expect(config.heartbeatIntervalMs).toBe(5000);
    expect(config.pollIntervalMs).toBe(10000);
  });

  it('rejects a missing required variable, naming only the field', () => {
    const { SUPABASE_URL: _omitted, ...withoutUrl } = baseEnv;

    expect(() => loadConfig(withoutUrl)).toThrow('SUPABASE_URL');
  });

  it('never includes the password or keys in its error message', () => {
    const env = { ...baseEnv, AGENT_PASSWORD: '', SUPABASE_ANON_KEY: 'super-secret-anon-key' };

    try {
      loadConfig(env);
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain('super-secret-anon-key');
    }
  });

  it('rejects an invalid code page', () => {
    expect(() => loadConfig({ ...baseEnv, PRINTER_CODE_PAGE: 'latin1' })).toThrow();
  });
});
