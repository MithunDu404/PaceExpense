import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/shared/types/database';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
        'Missing Supabase environment variables.\n' +
        'Make sure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set in your .env file.'
    );
}

export const SESSION_KEY = 'pace-session';

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, { auth: { storageKey: SESSION_KEY } });
