'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { performAdminLogin } from './admin-login';

export interface AdminLoginState {
  error: string | null;
}

async function clientIp(): Promise<string | null> {
  const list = await headers();
  const forwarded = list.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() ?? null;
  return list.get('x-real-ip');
}

export async function adminLogin(_prevState: AdminLoginState, formData: FormData): Promise<AdminLoginState> {
  const email = String(formData.get('email') ?? '')
    .trim()
    .toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Ingresa el correo y la contraseña.' };
  }

  const supabase = await createClient();
  const adminClient = createAdminClient();
  const ip = await clientIp();

  const result = await performAdminLogin({ supabase, adminClient }, email, password, ip);
  if (!result.ok) {
    return { error: result.error };
  }

  redirect('/admin');
}
