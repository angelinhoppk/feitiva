// Booking state kept in sessionStorage (survives reloads and a failed confirmation; cleared on success).
export type SlotPick = { start: string; proIds: string[] };
export type BookingState = {
  step: 1 | 2 | 3 | 4 | 5;
  tab?: string;                  // category tab in step 1
  serviceId?: string; addons: string[];
  pro: 'any' | string | null;    // null = not chosen yet
  slot?: SlotPick;
  name: string; phone: string; email: string; note: string; consent: boolean;
  key?: string;                  // idempotency key of the current attempt: stable across retries, renewed when service/slot change
  done?: { token: string; addonText: string };
};
const KEY = 'rn_booking_v1';
export const blank = (): BookingState => ({ step: 1, addons: [], pro: null, name: '', phone: '', email: '', note: '', consent: false });
export function load(): BookingState {
  try { return { ...blank(), ...(JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? {}) }; } catch { return blank(); }
}
export function save(s: BookingState): void { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: state stays in memory */ } }
export function clear(): void { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } }
export const newKey = (): string => crypto.randomUUID();
