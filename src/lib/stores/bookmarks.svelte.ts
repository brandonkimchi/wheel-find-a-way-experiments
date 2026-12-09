import { bookmarkIds, setBookmark } from '#lib/services/routes.ts';
import { auth } from '#lib/stores/auth.svelte.ts';
import { toast } from '#lib/stores/toast.svelte.ts';

/**
 * Which routes you've saved (bookmarked), shared by every screen with a save
 * button (Home Feed, Follow Route, route details) so they always agree.
 */
class BookmarkStore {
	ids = $state(new Set<string>());
	#loadedFor: string | null = null;

	/** Load your saved ids once per login. */
	async load() {
		const uid = auth.user?.id ?? null;
		if (!uid || this.#loadedFor === uid) return;
		this.#loadedFor = uid;
		try {
			this.ids = await bookmarkIds();
		} catch (e) {
			this.#loadedFor = null;
			console.error('Saved routes failed to load:', e);
		}
	}

	has(id: string) {
		return this.ids.has(id);
	}

	/** Save or unsave a route. */
	async toggle(id: string) {
		if (!auth.member) return toast.show('Log in to save routes');
		const on = !this.ids.has(id);
		// update straight away; undo if the server says no
		this.ids = new Set(on ? [...this.ids, id] : [...this.ids].filter((x) => x !== id));
		try {
			await setBookmark(id, on);
			toast.show(on ? 'Saved to your routes' : 'Removed from saved');
		} catch (e) {
			console.error('Saving route failed:', e);
			this.ids = new Set(on ? [...this.ids].filter((x) => x !== id) : [...this.ids, id]);
			toast.show('Could not update saved routes');
		}
	}
}

export const bookmarks = new BookmarkStore();
