import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { PrinterName } from './jobs.ts';

export interface PendingJob {
  id: string;
  printer: PrinterName;
  payload: unknown;
  reprint: boolean;
}

export type ReportOutcome = 'printed' | 'failed' | 'unknown';

// Everything the agent needs from Supabase, kept narrow so tests can provide a fake.
export interface AgentGateway {
  signIn(): Promise<void>;
  fetchPendingJobs(): Promise<PendingJob[]>;
  fetchPrintingJobIds(): Promise<string[]>;
  claimJob(id: string): Promise<PendingJob | null>;
  reportJob(id: string, outcome: ReportOutcome, error: string | null): Promise<void>;
  recordHeartbeat(version: string, printers: unknown): Promise<void>;
  recordConnectivityEvent(id: string, startedAt: string, endedAt: string): Promise<void>;
  // Calls onChange once per (re)subscribe and on every relevant INSERT/UPDATE. Returns an unsubscribe function.
  subscribeJobs(onChange: () => void): () => void;
  close(): Promise<void>;
}

interface PrintJobRow {
  id: string | null;
  printer: string | null;
  payload: unknown;
  reprint: boolean | null;
}

function toPendingJob(row: PrintJobRow): PendingJob | null {
  if (!row.id) return null;
  return { id: row.id, printer: row.printer as PrinterName, payload: row.payload, reprint: row.reprint ?? false };
}

export function createSupabaseGateway(url: string, anonKey: string, email: string, password: string): AgentGateway {
  const client: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: true } });
  let channel: RealtimeChannel | undefined;

  async function signIn(): Promise<void> {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  }

  async function fetchPendingJobs(): Promise<PendingJob[]> {
    const { data, error } = await client
      .from('print_jobs')
      .select('id, printer, payload, reprint')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as PendingJob[];
  }

  async function fetchPrintingJobIds(): Promise<string[]> {
    const { data, error } = await client.from('print_jobs').select('id').eq('status', 'printing');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => (row as { id: string }).id);
  }

  async function claimJob(id: string): Promise<PendingJob | null> {
    const { data, error } = await client.rpc('claim_print_job', { p_job_id: id });
    if (error) throw new Error(error.message);
    return toPendingJob(data as PrintJobRow);
  }

  async function reportJob(id: string, outcome: ReportOutcome, jobError: string | null): Promise<void> {
    const { error } = await client.rpc('report_print_job', { p_job_id: id, p_outcome: outcome, p_error: jobError });
    if (error) throw new Error(error.message);
  }

  async function recordHeartbeat(version: string, printers: unknown): Promise<void> {
    const { error } = await client.rpc('record_heartbeat', { p_version: version, p_printers: printers });
    if (error) throw new Error(error.message);
  }

  async function recordConnectivityEvent(id: string, startedAt: string, endedAt: string): Promise<void> {
    const { error } = await client.rpc('record_connectivity_event', { p_id: id, p_started_at: startedAt, p_ended_at: endedAt });
    if (error) throw new Error(error.message);
  }

  function subscribeJobs(onChange: () => void): () => void {
    channel = client
      .channel('print_jobs_agent')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'print_jobs' }, () => onChange())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'print_jobs' }, (payload) => {
        if ((payload.new as { status?: string }).status === 'pending') onChange();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onChange();
      });
    const subscribed = channel;
    return () => {
      void subscribed.unsubscribe();
    };
  }

  async function close(): Promise<void> {
    if (channel) await channel.unsubscribe();
    await client.auth.signOut().catch(() => {});
  }

  return {
    signIn,
    fetchPendingJobs,
    fetchPrintingJobIds,
    claimJob,
    reportJob,
    recordHeartbeat,
    recordConnectivityEvent,
    subscribeJobs,
    close,
  };
}
