import { resolve } from '$app/paths';
import { formatDistance } from '#lib/geo.ts';
import type { SavedRoute } from '#lib/services/routes.ts';
import { toast } from '#lib/stores/toast.svelte.ts';

/** Share a route link with the phone's share sheet, or copy it on desktop. */
export async function shareRoute(route: SavedRoute) {
	const url = new URL(resolve('/map/routes/[id]', { id: route.id }), location.origin).href;
	const text = `${route.name} · ${formatDistance(route.distance_m)} on WheelFindAWay`;
	if (navigator.share) {
		await navigator.share({ title: 'WheelFindAWay route', text, url }).catch(() => {});
	} else {
		await navigator.clipboard.writeText(url);
		toast.show('Link copied');
	}
}
