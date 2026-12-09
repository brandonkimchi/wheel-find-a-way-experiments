/**
 * Following (table in supabase/03_follows.sql).
 * follows has two links to profiles, so every join names its foreign key.
 */
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';

export interface Person {
	id: string;
	username: string;
	total_km: number;
	avatar_url: string | null;
}

const PERSON = 'id, username, total_km, avatar_url';

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

function me() {
	const id = auth.memberId;
	if (!id) throw new Error('Not logged in');
	return id;
}

/** One person's profile, or null if there's no such account. */
export async function getPerson(id: string): Promise<Person | null> {
	const { data, error } = await db().from('profiles').select(PERSON).eq('id', id).maybeSingle();
	if (error) throw error;
	return data as Person | null;
}

/** How many people follow them, and how many they follow. */
export async function followCounts(id: string) {
	const count = async (column: 'follower_id' | 'following_id') => {
		const { count, error } = await db()
			.from('follows')
			.select('*', { count: 'exact', head: true })
			.eq(column, id);
		if (error) throw error;
		return count ?? 0;
	};
	const [followers, following] = await Promise.all([count('following_id'), count('follower_id')]);
	return { followers, following };
}

/** Whether you follow them, and whether they follow you. */
export async function relationship(id: string) {
	const { data, error } = await db()
		.from('follows')
		.select('follower_id, following_id')
		.or(
			`and(follower_id.eq.${me()},following_id.eq.${id}),and(follower_id.eq.${id},following_id.eq.${me()})`
		);
	if (error) throw error;
	return {
		youFollow: data.some((r) => r.follower_id === me()),
		followsYou: data.some((r) => r.follower_id === id)
	};
}

/** People who follow you. */
export async function listFollowers(): Promise<Person[]> {
	const { data, error } = await db()
		.from('follows')
		.select(`person:profiles!follows_follower_id_fkey(${PERSON})`)
		.eq('following_id', me())
		.order('created_at', { ascending: false });
	if (error) throw error;
	return (data as unknown as { person: Person }[]).map((r) => r.person);
}

/** People you follow. */
export async function listFollowing(): Promise<Person[]> {
	const { data, error } = await db()
		.from('follows')
		.select(`person:profiles!follows_following_id_fkey(${PERSON})`)
		.eq('follower_id', me())
		.order('created_at', { ascending: false });
	if (error) throw error;
	return (data as unknown as { person: Person }[]).map((r) => r.person);
}

/** Find people by username (not including you). */
export async function searchPeople(query: string): Promise<Person[]> {
	// escape LIKE wildcards so "a_b" matches literally
	const needle = query.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
	if (!needle) return [];
	const { data, error } = await db()
		.from('profiles')
		.select(PERSON)
		.ilike('username', `%${needle}%`)
		.neq('id', me())
		.order('username')
		.limit(20);
	if (error) throw error;
	return data as Person[];
}

export async function follow(id: string) {
	const { error } = await db().from('follows').insert({ following_id: id });
	if (error) throw error;
}

export async function unfollow(id: string) {
	const { error } = await db()
		.from('follows')
		.delete()
		.eq('follower_id', me())
		.eq('following_id', id);
	if (error) throw error;
}
