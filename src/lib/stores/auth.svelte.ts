import type { User } from '@supabase/supabase-js';
import { SIM_GUEST_ID } from '#lib/simulation.ts';
import { location } from '#lib/stores/location.svelte.ts';
import { supabase } from '#lib/supabase.ts';

/** A row of the `profiles` table (see supabase/schema.sql). */
export interface Profile {
	id: string;
	username: string;
	total_km: number;
	avatar_url: string | null;
}

/** The signed-in user and their profile, kept in sync with Supabase. */
class AuthState {
	user = $state<User | null>(null);
	profile = $state<Profile | null>(null);
	/** false until Supabase has told us whether there is a saved session */
	ready = $state(!supabase);

	constructor() {
		supabase?.auth.onAuthStateChange((event, session) => {
			this.user = session?.user ?? null;
			// the next person on this phone shouldn't see where you last were
			if (event === 'SIGNED_OUT') location.forgetLast();
			this.ready = true;
			// Supabase warns against awaiting its own calls inside this callback.
			setTimeout(() => this.loadProfile(), 0);
		});
	}

	/**
	 * Logged in with an account. A guest who reports a hazard gets an invisible guest
	 * session (ensureRider) so the report is theirs to undo, but everywhere else the
	 * app still treats them as a guest: no feed, no profile, rides not saved.
	 */
	get member(): boolean {
		return !!this.user && !this.user.is_anonymous;
	}

	/** the member's user id, or null for a guest (with or without a guest session) */
	get memberId(): string | null {
		return this.member ? (this.user?.id ?? null) : null;
	}

	/**
	 * Make sure there's someone to file a report as: the member, or else a guest
	 * session made on the spot (Supabase anonymous sign-in; it must be switched on
	 * under Authentication → Sign In / Providers). Returns the user id.
	 */
	async ensureRider(): Promise<string> {
		if (this.user) return this.user.id;
		if (!supabase) {
			// SIMULATION: a made-up guest, so the report is "yours" to undo
			this.user = { id: SIM_GUEST_ID, is_anonymous: true } as User;
			return SIM_GUEST_ID;
		}
		const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
		// profiles need a username (supabase/schema.sql); guests get guest_ + random
		const { data, error } = await supabase.auth.signInAnonymously({
			options: { data: { username: `guest_${suffix}` } }
		});
		if (error || !data.user) throw error ?? new Error('Guest sign-in failed');
		this.user = data.user;
		return data.user.id;
	}

	async loadProfile() {
		if (!supabase || !this.user) {
			this.profile = null;
			return;
		}
		const { data, error } = await supabase
			.from('profiles')
			.select('id, username, total_km, avatar_url')
			.eq('id', this.user.id)
			.single();
		if (error) console.error('Could not load profile:', error.message);
		this.profile = data;
	}

	async signOut() {
		await supabase?.auth.signOut();
	}
}

export const auth = new AuthState();
