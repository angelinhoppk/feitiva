// Creates the two SAMPLE login users and links them to rn_members. Needs the service role key (never commit it).
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SEED_OWNER_PASSWORD=... SEED_STAFF_PASSWORD=... node scripts/seed-users.mjs
// Requires supabase/seed.sql to have run first. Idempotent. Run only against a project the owner approved (D2).
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_OWNER_PASSWORD, SEED_STAFF_PASSWORD } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SEED_OWNER_PASSWORD || !SEED_STAFF_PASSWORD) {
  console.error('Defina SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_OWNER_PASSWORD e SEED_STAFF_PASSWORD.');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function ensureUser(email, password) {
  const { data: list, error: le } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (le) throw le;
  const found = list.users.find((u) => u.email === email);
  if (found) return found.id;
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return data.user.id;
}

const ownerId = await ensureUser('owner@exemplo.test', SEED_OWNER_PASSWORD);
const staffId = await ensureUser('equipe@exemplo.test', SEED_STAFF_PASSWORD);
let r = await db.from('rn_members').upsert([
  { user_id: ownerId, role: 'owner', display_name: 'Dona (exemplo)', active: true },
  { user_id: staffId, role: 'staff', display_name: 'Ana (exemplo)', active: true },
]);
if (r.error) throw r.error;
r = await db.from('rn_professionals').update({ user_id: staffId }).eq('name', 'Ana (exemplo)');
if (r.error) throw r.error;
console.log('ok: owner@exemplo.test (owner) e equipe@exemplo.test (staff, Ana) prontos.');
