/**
 * Notifications: new followers and new reviews of your routes (last 30 days),
 * read from `follows` and `reviews`. Only "last opened" is stored
 * (profiles.notifications_seen_at, supabase/11_notifications.sql).
 */
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';

const DAYS = 30;

interface Who {
	id: string;
	username: string;
	avatar_url: string | null;
}

export type Notification =
	| { kind: 'follow'; at: string; who: Who }
	| {
			kind: 'review';
			at: string;
			who: Who;
			route: { id: string; name: string };
			rating: number;
			comment: string;
	  };

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

function me() {
	const id = auth.memberId;
	if (!id) throw new Error('Not logged in');
	return id;
}

const since = () => new Date(Date.now() - DAYS * 86_400_000).toISOString();

/** When you last opened the bell (falls back to "never" if the column isn't there yet). */
export async function seenAt(): Promise<string> {
	const { data, error } = await db()
		.from('profiles')
		.select('notifications_seen_at')
		.eq('id', me())
		.single();
	if (error) {
		console.error('Notification time unavailable (run supabase/11_notifications.sql):', error);
		return new Date().toISOString(); // treat as all read rather than break
	}
	return data.notifications_seen_at as string;
}

/** How many new followers + reviews since `after`. */
export async function unreadCount(after: string): Promise<number> {
	const [follows, reviews] = await Promise.all([
		db()
			.from('follows')
			.select('follower_id', { count: 'exact', head: true })
			.eq('following_id', me())
			.gt('created_at', after),
		db()
			.from('reviews')
			.select('route_id, route:routes!reviews_route_id_fkey!inner(user_id)', {
				count: 'exact',
				head: true
			})
			.eq('route.user_id', me())
			.neq('user_id', me())
			.gt('updated_at', after)
	]);
	if (follows.error) throw follows.error;
	if (reviews.error) throw reviews.error;
	return (follows.count ?? 0) + (reviews.count ?? 0);
}

/** The last 30 days of notifications, newest first. */
export async function listNotifications(): Promise<Notification[]> {
	const [follows, reviews] = await Promise.all([
		db()
			.from('follows')
			.select('created_at, who:profiles!follows_follower_id_fkey(id, username, avatar_url)')
			.eq('following_id', me())
			.gt('created_at', since())
			.order('created_at', { ascending: false })
			.limit(50),
		db()
			.from('reviews')
			.select(
				'rating, comment, updated_at, who:profiles!reviews_user_id_fkey(id, username, avatar_url), route:routes!reviews_route_id_fkey!inner(id, name, user_id)'
			)
			.eq('route.user_id', me())
			.neq('user_id', me())
			.gt('updated_at', since())
			.order('updated_at', { ascending: false })
			.limit(50)
	]);
	if (follows.error) throw follows.error;
	if (reviews.error) throw reviews.error;

	type FollowRow = { created_at: string; who: Who };
	type ReviewRow = {
		rating: number;
		comment: string;
		updated_at: string;
		who: Who;
		route: { id: string; name: string };
	};
	const list: Notification[] = [
		...(follows.data as unknown as FollowRow[]).map((f): Notification => ({
			kind: 'follow',
			at: f.created_at,
			who: f.who
		})),
		...(reviews.data as unknown as ReviewRow[]).map((r): Notification => ({
			kind: 'review',
			at: r.updated_at,
			who: r.who,
			route: { id: r.route.id, name: r.route.name },
			rating: r.rating,
			comment: r.comment
		}))
	];
	return list.sort((a, b) => b.at.localeCompare(a.at));
}

/** Mark everything as read. */
export async function markSeen() {
	const { error } = await db()
		.from('profiles')
		.update({ notifications_seen_at: new Date().toISOString() })
		.eq('id', me());
	if (error) console.error('Could not mark notifications read:', error);
}
