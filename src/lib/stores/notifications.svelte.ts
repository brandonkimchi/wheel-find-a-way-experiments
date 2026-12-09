import { seenAt, unreadCount } from '#lib/services/notifications.ts';
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';

/** Checked at most this often (ms) as you move around the app. */
const CHECK_EVERY_MS = 60_000;

/** The bell's unread count. */
class NotificationStore {
	unread = $state(0);
	#checkedAt = 0;

	/** Re-count, unless we did recently (pass force after opening the bell). */
	async check(force = false) {
		if (!supabase || !auth.member) {
			this.unread = 0;
			return;
		}
		if (!force && Date.now() - this.#checkedAt < CHECK_EVERY_MS) return;
		this.#checkedAt = Date.now();
		try {
			this.unread = await unreadCount(await seenAt());
		} catch (e) {
			console.error('Notification count failed:', e);
		}
	}
}

export const notifications = new NotificationStore();
