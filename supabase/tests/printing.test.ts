import { newId } from '@bys/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createLocation, expectRpcError, line, openCash, pay, printJobs, takeaway, type Fixture } from './fixture.ts';

let f: Fixture;
let jobId: string;

beforeAll(async () => {
  f = await createLocation();
  await openCash(f);
  const { orderId } = await takeaway(f, [line(f.menu.soda)], [pay('card', 4000)]);
  jobId = (await printJobs(f.locationId, orderId))[0]?.id as string;
});

describe('print jobs', () => {
  it('lets exactly one of several concurrent claims win', async () => {
    const claims = await Promise.all(
      Array.from({ length: 5 }, () => f.agent.rpc('claim_print_job', { p_job_id: jobId })),
    );

    const won = claims.filter((c) => c.data?.id === jobId);
    expect(won).toHaveLength(1);
    expect(won[0]?.data).toMatchObject({ status: 'printing', attempts: 1 });
  });

  it('puts a retry back in the queue and keeps unknown jobs out of it', async () => {
    await call(f.agent, 'report_print_job', { p_job_id: jobId, p_outcome: 'retry', p_error: 'ECONNREFUSED' });
    expect((await printJobs(f.locationId)).find((j) => j.id === jobId)?.status).toBe('pending');

    await call(f.agent, 'claim_print_job', { p_job_id: jobId });
    await call(f.agent, 'report_print_job', { p_job_id: jobId, p_outcome: 'unknown', p_error: 'socket closed after write' });
    expect((await printJobs(f.locationId)).find((j) => j.id === jobId)?.status).toBe('unknown');

    const again = await call<{ id: string | null }>(f.agent, 'claim_print_job', { p_job_id: jobId });
    expect(again.id).toBeNull();
    await expectRpcError(f.agent, 'report_print_job', { p_job_id: jobId, p_outcome: 'printed' }, 'print_job_not_claimed');
  });

  it('reprints as a new job marked as a reprint, once per request id', async () => {
    const reprintId = newId();
    const args = { p_id: reprintId, p_cashier_session_id: f.cashierSession, p_job_id: jobId };
    await call(f.station, 'request_reprint', args);
    await call(f.station, 'request_reprint', args);

    const jobs = await printJobs(f.locationId);
    const original = jobs.find((j) => j.id === jobId);
    const reprints = jobs.filter((j) => j.reprint);
    expect(reprints).toHaveLength(1);
    expect(reprints[0]).toMatchObject({ id: reprintId, status: 'pending', payload: original?.payload });
  });

  it('does not let an agent claim jobs from another location', async () => {
    const other = await createLocation();
    const pending = (await printJobs(f.locationId)).find((j) => j.status === 'pending');
    const claim = await call<{ id: string | null }>(other.agent, 'claim_print_job', { p_job_id: pending?.id });
    expect(claim.id).toBeNull();
  });

  it('records heartbeats and connectivity events visible to staff', async () => {
    await call(f.agent, 'record_heartbeat', { p_version: '0.1.0', p_printers: { kitchen: true, cashier: false } });
    await call(f.agent, 'record_heartbeat', { p_version: '0.1.1', p_printers: { kitchen: true, cashier: true } });
    const eventId = newId();
    const event = { p_id: eventId, p_started_at: '2026-12-21T20:00:00Z', p_ended_at: '2026-12-21T20:03:30Z' };
    await call(f.agent, 'record_connectivity_event', event);
    await call(f.agent, 'record_connectivity_event', event);

    const heartbeats = await f.station.from('agent_heartbeats').select('version, printers');
    expect(heartbeats.data).toEqual([{ version: '0.1.1', printers: { kitchen: true, cashier: true } }]);
    const events = await f.owner.from('connectivity_events').select('duration_seconds');
    expect(events.data).toEqual([{ duration_seconds: 210 }]);
  });
});
