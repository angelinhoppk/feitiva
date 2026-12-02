// Public (anon) API: thin typed wrappers over the rn_* RPCs. No secrets here: only the anon key reaches the browser.
import { supabase } from './supabase';

export type Service = { id: string; name: string; description: string | null; duration_min: number; price_cents: number; price_is_from: boolean; is_sample: boolean; professional_ids: string[] };
export type Category = { id: string; name: string; sort: number; services: Service[] };
export type Professional = { id: string; name: string; bio: string | null; photo_url: string | null; is_sample: boolean };
export type Hours = { weekday: number; opens: string; closes: string };
export type Studio = {
  name: string; timezone: string; address: string | null; area: string | null; whatsapp: string | null; instagram: string | null; about: string | null;
  approval_mode: 'auto' | 'manual'; slot_step_min: number; horizon_days: number; min_lead_min: number; cancel_window_h: number; reschedule_window_h: number;
  policies: Record<string, string>; is_sample: boolean; hours: Hours[];
};
export type Catalog = { studio: Studio; categories: Category[]; professionals: Professional[] };
export type Slot = { slot_start: string; professional_ids: string[] };
export type Booking = {
  appointment_id: string; status: string; manage_token: string | null; replay: boolean; start_at: string; end_at: string; timezone: string; service_name: string;
  quoted_price_cents: number; price_is_from: boolean; professional_name: string; any_professional: boolean; studio_name: string; studio_address: string | null;
  cancel_window_h: number; reschedule_window_h: number; approval_mode: string; is_sample: boolean;
  customer_name?: string; can_cancel?: boolean; can_reschedule?: boolean; service_id?: string; professional_id?: string | null;
};
export type Alternative = { start: string; professional_ids: string[] };
export type ApiError = { error: string; message: string; field?: string; alternatives?: Alternative[] };
export type RpcResult<T> = { ok: true; data: T } | { ok: false; network: boolean; message: string };

/** RPC call that never throws: a missing PostgREST error code means the request itself failed (offline, timeout, CORS). */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, network: !error.code, message: error.message };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, network: true, message: String(e) };
  }
}

let catalogP: Promise<RpcResult<Catalog>> | null = null;
export function getCatalog(): Promise<RpcResult<Catalog>> {
  if (!catalogP) catalogP = rpc<Catalog>('rn_public_catalog').then((r) => { if (!r.ok) catalogP = null; return r; });
  return catalogP;
}
export const getAvailability = (service: string, professional: string | null, from: string, to: string) =>
  rpc<Slot[]>('rn_get_availability', { p_service: service, p_professional: professional, p_from: from, p_to: to });

export type NewBooking = { key: string; service: string; professional: string | null; start: string; name: string; phone: string; email: string; note: string; honeypot: string };
export const createBooking = (b: NewBooking) => rpc<Booking | ApiError>('rn_create_booking', {
  p_idempotency_key: b.key, p_service: b.service, p_professional: b.professional, p_start: b.start, p_name: b.name, p_phone: b.phone,
  p_email: b.email || null, p_note: b.note || null, p_honeypot: b.honeypot || null,
});
export const getBookingByToken = (token: string) => rpc<Booking | null>('rn_get_booking_by_token', { p_token: token });
export const cancelByToken = (token: string) => rpc<Booking | ApiError>('rn_cancel_by_token', { p_token: token });
export const rescheduleByToken = (token: string, start: string, idem: string) => rpc<Booking | ApiError>('rn_reschedule_by_token', { p_token: token, p_new_start: start, p_idem: idem });
export const getGallery = () => rpc<{ id: string; storage_path: string; alt: string; category: string | null; width: number; height: number; is_sample: boolean }[]>('rn_public_gallery');

export const isApiError = (x: unknown): x is ApiError => !!x && typeof x === 'object' && 'error' in x;

export const STATUS_LABEL: Record<string, string> = { pending: 'Agendado (aguardando)', confirmed: 'Confirmado', arrived: 'Chegou', completed: 'Concluído', canceled: 'Cancelado', no_show: 'Não compareceu' };
