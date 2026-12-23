import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@bys/core';
import { SupabaseDataSource } from '../data/supabase/pos-data-source';
import { call, createLocation, service, type Fixture } from './fixture';

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
});

describe('SupabaseDataSource', () => {
  it('lists only active cashiers, by name', async () => {
    const dataSource = new SupabaseDataSource(f.station);
    const ids = (await dataSource.listActiveCashiers()).map((c) => c.id);
    expect(ids).toContain(f.cashierId);
    expect(ids).not.toContain(f.inactiveCashierId);
  });

  it('returns a session id for the correct PIN', async () => {
    const dataSource = new SupabaseDataSource(f.station);
    const result = await dataSource.verifyPin(f.cashierId, '1234');
    expect(result).toEqual({ status: 'ok', cashierSessionId: expect.any(String) });
  });

  it('returns invalid for a wrong PIN', async () => {
    const dataSource = new SupabaseDataSource(f.station);
    const result = await dataSource.verifyPin(f.cashierId, '0000');
    expect(result).toEqual({ status: 'invalid' });
  });

  it('maps the database lockout error to a locked status', async () => {
    const cashierId = newId();
    await call(f.owner, 'upsert_cashier', { p_id: cashierId, p_name: 'Temporal', p_role: 'cashier', p_pin: '1234' });

    const dataSource = new SupabaseDataSource(f.station);
    for (let i = 0; i < 5; i++) {
      await dataSource.verifyPin(cashierId, '0000');
    }
    const result = await dataSource.verifyPin(cashierId, '1234');
    expect(result).toEqual({ status: 'locked' });
  });

  it('ends a cashier session', async () => {
    const cashierId = newId();
    await call(f.owner, 'upsert_cashier', { p_id: cashierId, p_name: 'Otro', p_role: 'cashier', p_pin: '4321' });

    const dataSource = new SupabaseDataSource(f.station);
    const verified = await dataSource.verifyPin(cashierId, '4321');
    if (verified.status !== 'ok') throw new Error('expected a session id');

    await expect(dataSource.endCashierSession(verified.cashierSessionId)).resolves.toBeUndefined();
  });

  it('lists menu products in creation order, never alphabetically', async () => {
    const categoryId = newId();
    const { error: categoryError } = await service
      .from('categories')
      .insert({ id: categoryId, location_id: f.locationId, name: 'Hamburguesas', sort_order: 1 });
    if (categoryError) throw new Error(categoryError.message);

    // Named so alphabetical order ("de pollo" < "doble carne" < "sencilla") would scramble this,
    // the bug this guards against (apps/web/data/supabase/pos-data-source.ts used to order
    // products by name). Inserted sequentially so each gets a later created_at than the last.
    const names = ['Hamburguesa doble carne', 'Hamburguesa de pollo', 'Hamburguesa sencilla'];
    for (const name of names) {
      const { error } = await service.from('products').insert({ id: newId(), location_id: f.locationId, category_id: categoryId, name, price: 15_000 });
      if (error) throw new Error(error.message);
    }

    const dataSource = new SupabaseDataSource(f.station);
    const categories = await dataSource.listMenu();
    const category = categories.find((c) => c.id === categoryId);
    expect(category?.products.map((p) => p.name)).toEqual(names);
  });
});
