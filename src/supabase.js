import { createClient } from '@supabase/supabase-js';
import { onceFetch } from './once.js';

const SUPABASE_URL  = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON) {
  console.error(
    '[Nova Geo ERP] Missing Supabase env vars.\n' +
    'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your Render environment.'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, { global: { fetch: onceFetch((...a) => fetch(...a)) } });
