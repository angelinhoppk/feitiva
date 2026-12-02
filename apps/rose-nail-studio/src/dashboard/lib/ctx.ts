import { supabase } from '../../lib/supabase';
import { DEFAULT_TZ } from '../../lib/format';

export type Status = 'pending' | 'confirmed' | 'arrived' | 'completed' | 'canceled' | 'no_show';
export type Role = 'owner' | 'staff';
export interface Studio { name: string; timezone: string; address: string | null; area: string | null; whatsapp: string | null; instagram: string | null; about: string | null;
  approval_mode: 'auto' | 'manual'; slot_step_min: number; horizon_days: number; min_lead_min: number; cancel_window_h: number; reschedule_window_h: number;
  policies: Record<string, string>; is_sample: boolean }
export interface Pro { id: string; name: string; bio: string | null; sort: number; active: boolean; user_id: string | null }
export interface Ctx { role: Role; userId: string; displayName: string; proId: string | null; studio: Studio; tz: string; pros: Pro[] }
export const app: { ctx: Ctx | null } = { ctx: null };
export const C = (): Ctx => { if (!app.ctx) throw new Error('not booted'); return app.ctx; };
export const isOwner = () => C().role === 'owner';

export class AppError extends Error {
  constructor(public kind: 'forbidden' | 'auth' | 'network' | 'other', message: string, public code?: string) { super(message); }
}
export function toAppError(e: any): AppError {
  if (e instanceof AppError) return e;
  const code = e?.code as string | undefined, status = e?.status as number | undefined, msg = String(e?.message ?? e ?? '');
  if (code === '42501' || status === 403) return new AppError('forbidden', 'Você não tem permissão para isso.', code);
  if (code === 'PGRST301' || code === 'PGRST303' || status === 401 || /jwt/i.test(msg)) return new AppError('auth', 'Sua sessão expirou. Entre de novo.', code);
  if (status === 0 || /failed to fetch|networkerror|network request|load failed/i.test(msg)) return new AppError('network', 'Sem conexão com o servidor.', code);
  return new AppError('other', msg || 'Algo deu errado.', code);
}
/** unwrap a supabase-js response, throwing AppError */
export async function q<T>(p: PromiseLike<{ data: any; error: any }>): Promise<T> {
  let r;
  try { r = await p; } catch (e) { throw toAppError(e); }
  if (r.error) throw toAppError(r.error);
  return r.data as T;
}
/** Dashboard RPC: business errors come back as {error, message} (HTTP 200) and are returned to the caller; 42501 etc. throw. */
export async function rpc<T = any>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  return q<T>(supabase.rpc(name, args as never) as never);
}
export { supabase };

export async function boot(): Promise<Ctx | null> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const uid = s.session.user.id;
  const [m, st, pros] = await Promise.all([
    q<any[]>(supabase.from('rn_members').select('role,display_name,active').eq('user_id', uid)),
    q<any[]>(supabase.from('rn_studio').select('*').eq('id', 1)),
    q<Pro[]>(supabase.from('rn_professionals').select('id,name,bio,sort,active,user_id').order('sort').order('name')),
  ]);
  if (!m[0]?.active || !st[0]) throw new AppError('forbidden', 'Esta conta não tem acesso ao painel.', '42501');
  const role = m[0].role as Role;
  const mine = pros.find((p) => p.user_id === uid) ?? null;
  app.ctx = { role, userId: uid, displayName: m[0].display_name, proId: mine?.id ?? null, studio: st[0], tz: st[0].timezone || DEFAULT_TZ,
    pros: role === 'owner' ? pros : pros.filter((p) => p.id === mine?.id) };
  return app.ctx;
}
export async function reloadStudio() { const st = await q<any[]>(supabase.from('rn_studio').select('*').eq('id', 1)); if (app.ctx) { app.ctx.studio = st[0]; app.ctx.tz = st[0].timezone; } }
export async function reloadPros() {
  const c = C(); const pros = await q<Pro[]>(supabase.from('rn_professionals').select('id,name,bio,sort,active,user_id').order('sort').order('name'));
  c.pros = c.role === 'owner' ? pros : pros.filter((p) => p.id === c.proId);
}
