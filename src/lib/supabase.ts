import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import { SIMULATION } from '#lib/simulation.ts';

/**
 * Browser Supabase client, or `null` when the project isn't configured yet,
 * so the rest of the app keeps working without accounts.
 * The session is kept in localStorage and refreshed automatically.
 */
export const supabase =
	// the simulation never talks to a database, even if keys are present
	!SIMULATION && PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY
		? createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)
		: null;
