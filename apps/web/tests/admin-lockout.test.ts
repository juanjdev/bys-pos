import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@bys/core';
import { performAdminLogin } from '../features/auth/admin-login';
import { ADMIN_LOGIN_MAX_FAILURES } from '../features/auth/admin-lockout';
import { adminClient, anonClient, createLocation, service, type Fixture } from './fixture';

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
});

const uniqueIp = () => `ip-${newId()}`;

function deps() {
  return { supabase: anonClient(), adminClient: adminClient() };
}

describe('admin login lockout', () => {
  it('locks the email after five wrong passwords, even when the right password is then used', async () => {
    const ip = uniqueIp();
    for (let i = 0; i < ADMIN_LOGIN_MAX_FAILURES; i++) {
      const result = await performAdminLogin(deps(), f.ownerEmail, 'wrong-password', ip);
      expect(result.ok).toBe(false);
    }

    const result = await performAdminLogin(deps(), f.ownerEmail, f.ownerPassword, ip);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toMatch(/intentos/i);
  });

  it('locks an IP across different emails', async () => {
    const ip = uniqueIp();
    for (let i = 0; i < ADMIN_LOGIN_MAX_FAILURES; i++) {
      const result = await performAdminLogin(deps(), `nope-${newId()}@test.local`, 'wrong-password', ip);
      expect(result.ok).toBe(false);
    }

    const result = await performAdminLogin(deps(), f.ownerEmail, f.ownerPassword, ip);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toMatch(/intentos/i);
  });

  it('records every genuine attempt, and does not record one refused by the lockout itself', async () => {
    const owner = await createLocation();
    const ip = uniqueIp();

    await performAdminLogin(deps(), owner.ownerEmail, 'wrong-password', ip);
    await performAdminLogin(deps(), owner.ownerEmail, owner.ownerPassword, ip);

    const { data } = await service
      .from('admin_login_attempts')
      .select('success')
      .eq('email', owner.ownerEmail)
      .order('created_at', { ascending: true });
    expect(data).toEqual([{ success: false }, { success: true }]);
  });

  it('refuses, and signs out, a non-admin member who used the right password', async () => {
    const supabase = anonClient();
    const result = await performAdminLogin({ supabase, adminClient: adminClient() }, f.stationEmail, f.stationPassword, uniqueIp());

    expect(result).toEqual({ ok: false, error: 'Correo o contraseña incorrectos.' });
    const { data } = await supabase.auth.getUser();
    expect(data.user).toBeNull();
  });

  it('never reveals that an email does not exist', async () => {
    const result = await performAdminLogin(deps(), `unknown-${newId()}@test.local`, 'whatever', uniqueIp());
    expect(result).toEqual({ ok: false, error: 'Correo o contraseña incorrectos.' });
  });

  it('records at most five attempts under 20 concurrent wrong passwords for one email and one IP', async () => {
    const owner = await createLocation();
    const ip = uniqueIp();

    const results = await Promise.all(
      Array.from({ length: 20 }, () => performAdminLogin(deps(), owner.ownerEmail, 'wrong-password', ip)),
    );

    const recorded = results.filter((r) => !r.ok && r.error === 'Correo o contraseña incorrectos.');
    const lockedOut = results.filter((r) => !r.ok && /intentos/i.test(r.error));
    expect(recorded).toHaveLength(ADMIN_LOGIN_MAX_FAILURES);
    expect(lockedOut).toHaveLength(20 - ADMIN_LOGIN_MAX_FAILURES);

    const { data } = await service.from('admin_login_attempts').select('success').eq('email', owner.ownerEmail);
    expect(data).toHaveLength(ADMIN_LOGIN_MAX_FAILURES);
    expect(data?.every((row) => row.success === false)).toBe(true);
  });

  it('records at most five attempts under 20 concurrent wrong passwords for one IP across different emails', async () => {
    const ip = uniqueIp();
    const emails = Array.from({ length: 20 }, () => `race-${newId()}@test.local`);

    const results = await Promise.all(emails.map((email) => performAdminLogin(deps(), email, 'wrong-password', ip)));

    const recorded = results.filter((r) => !r.ok && r.error === 'Correo o contraseña incorrectos.');
    const lockedOut = results.filter((r) => !r.ok && /intentos/i.test(r.error));
    expect(recorded).toHaveLength(ADMIN_LOGIN_MAX_FAILURES);
    expect(lockedOut).toHaveLength(20 - ADMIN_LOGIN_MAX_FAILURES);

    const { data } = await service.from('admin_login_attempts').select('success').eq('ip', ip);
    expect(data).toHaveLength(ADMIN_LOGIN_MAX_FAILURES);
    expect(data?.every((row) => row.success === false)).toBe(true);
  });
});
