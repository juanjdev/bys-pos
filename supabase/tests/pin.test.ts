import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@bys/core';
import { call, createLocation, expectRpcError, line, service, type Fixture } from './fixture.ts';

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
});

describe('PIN login', () => {
  it('returns no session for a wrong PIN', async () => {
    const session = await call(f.station, 'verify_pin', { p_cashier_id: f.cashierId, p_pin: '0000' });
    expect(session).toBeNull();
  });

  it('locks the cashier after five failures in a row', async () => {
    for (let i = 0; i < 4; i++) {
      await call(f.station, 'verify_pin', { p_cashier_id: f.cashierId, p_pin: '0000' });
    }
    await expectRpcError(f.station, 'verify_pin', { p_cashier_id: f.cashierId, p_pin: '1234' }, 'pin_locked');
  });

  it('only lets the station device verify PINs', async () => {
    await expectRpcError(f.owner, 'verify_pin', { p_cashier_id: f.adminCashierId, p_pin: '9999' }, 'not_allowed');
  });

  it('requires four digits when an admin sets a PIN', async () => {
    await expectRpcError(
      f.owner,
      'upsert_cashier',
      { p_id: f.cashierId, p_name: 'Marta', p_role: 'cashier', p_pin: '12a4' },
      'invalid_pin_format',
    );
  });

  it('stops accepting a cashier session once it ends or expires', async () => {
    const g = await createLocation();
    const openTab = (session: string) => ({
      p_cashier_session_id: session,
      p_input: { orderId: newId(), roundId: newId(), tableNumber: 1, lines: [line(g.menu.soda)] },
    });

    await call(g.station, 'end_cashier_session', { p_cashier_session_id: g.cashierSession });
    await expectRpcError(g.station, 'open_tab', openTab(g.cashierSession), 'cashier_session_required');

    await service.from('cashier_sessions').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('id', g.adminSession);
    await expectRpcError(g.station, 'open_tab', openTab(g.adminSession), 'cashier_session_required');
  });
});
