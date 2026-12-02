import { createClient } from '@supabase/supabase-js';
import { config } from './config';

export const supabase = createClient(config.url ?? 'http://localhost:54321', config.anonKey ?? 'missing-anon-key');
