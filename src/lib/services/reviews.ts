/**
 * Route reviews (table in supabase/07_reviews.sql).
 * reviews links to both routes and profiles, so joins name their foreign key.
 */
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';

export interface Review {
	route_id: string;
	user_id: string;
	rating: number;
	comment: string;
	created_at: string;
	updated_at: string;
	author: { username: string; avatar_url: string | null } | null;
}

/** One of your reviews, with the route it's about. */
export interface MyReview extends Review {
	route: { id: string; name: string } | null;
}

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

function me() {
	const id = auth.memberId;
	if (!id) throw new Error('Not logged in');
	return id;
}

/** Reviews of a route, newest first. */
export async function listReviews(routeId: string): Promise<Review[]> {
	const { data, error } = await db()
		.from('reviews')
		.select('*, author:profiles!reviews_user_id_fkey(username, avatar_url)')
		.eq('route_id', routeId)
		.order('updated_at', { ascending: false });
	if (error) throw error;
	return data as Review[];
}

/** Your reviews, newest first. */
export async function myReviews(): Promise<MyReview[]> {
	const { data, error } = await db()
		.from('reviews')
		.select(
			'*, author:profiles!reviews_user_id_fkey(username, avatar_url), route:routes!reviews_route_id_fkey(id, name)'
		)
		.eq('user_id', me())
		.order('updated_at', { ascending: false });
	if (error) throw error;
	return data as MyReview[];
}

/** Add or change your review of a route. */
export async function saveReview(routeId: string, rating: number, comment: string) {
	const { error } = await db().from('reviews').upsert({
		route_id: routeId,
		user_id: me(),
		rating,
		comment: comment.trim(),
		updated_at: new Date()
	});
	if (error) throw error;
}

export async function deleteReview(routeId: string) {
	const { error } = await db().from('reviews').delete().eq('route_id', routeId).eq('user_id', me());
	if (error) throw error;
}
