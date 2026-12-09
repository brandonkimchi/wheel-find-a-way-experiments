/**
 * "A route starts here" map markers, for the Follow Route list.
 *
 * Presentation feedback: the shared routes list had a map above it that showed
 * nothing about the routes. Now each listed route gets a pin where it starts;
 * tapping one picks that route (its line is drawn and its card is highlighted).
 *
 * Plain DOM elements like the other markers (bikeMarker.ts, hazardMarker.ts),
 * because MapLibre markers live outside Svelte's render tree. Styling is in
 * `routeMarker.css`.
 */
import { mount, unmount } from 'svelte';
import { Flag, Play, Route as RouteIcon } from '@lucide/svelte';
import { Marker } from 'maplibre-gl';
import type { LngLat } from '#lib/types.ts';

export interface RouteMarkerOptions {
	name: string;
	/** where the route starts */
	at: LngLat;
	/** this is the route picked in the list: drawn dark and bigger */
	selected: boolean;
	onSelect: () => void;
}

export interface RouteMarker {
	marker: Marker;
	/** take it off the map and clean up its icon */
	remove: () => void;
}

/**
 * A round pin centred on the route's start. MapLibre owns the button's
 * `transform` (that's how it positions markers), so the bigger selected size is
 * applied to the inner `.dot`, and the button itself must never get a `position`.
 */
export function createRouteMarker({
	name,
	at,
	selected,
	onSelect
}: RouteMarkerOptions): RouteMarker {
	const el = document.createElement('button');
	el.type = 'button';
	el.className = 'route-marker';
	el.classList.toggle('selected', selected);
	el.setAttribute('aria-label', `${name}, starts here${selected ? ' (selected)' : ''}`);
	el.setAttribute('aria-pressed', String(selected));
	el.innerHTML = '<span class="dot" aria-hidden="true"></span>';
	const icon = mount(RouteIcon, {
		target: el.querySelector('.dot')!,
		props: { size: 16, strokeWidth: 2.4 }
	});
	el.addEventListener('click', (e) => {
		e.stopPropagation();
		onSelect();
	});
	const marker = new Marker({ element: el, anchor: 'center' }).setLngLat(at);
	return {
		marker,
		remove() {
			marker.remove();
			unmount(icon);
		}
	};
}

/**
 * Where the route on the map starts or ends: a green "Start" or a red "End" marker,
 * with the word next to it. Presentation feedback, then testing: a line alone
 * doesn't say which way it runs. The Start label hangs to the left and the End label
 * to the right, so both stay readable on a loop, where the two ends meet.
 */
export function createEndMarker(kind: 'start' | 'end', at: LngLat): RouteMarker {
	const el = document.createElement('div');
	el.className = `route-end ${kind}`;
	el.setAttribute('role', 'img');
	el.setAttribute('aria-label', kind === 'start' ? 'The route starts here' : 'The route ends here');
	el.innerHTML = `<span class="dot" aria-hidden="true"></span><span class="tag" aria-hidden="true">${
		kind === 'start' ? 'Start' : 'End'
	}</span>`;
	const icon = mount(kind === 'start' ? Play : Flag, {
		target: el.querySelector('.dot')!,
		props: { size: 14, strokeWidth: 2.6, fill: 'currentColor' }
	});
	const marker = new Marker({ element: el, anchor: 'center' }).setLngLat(at);
	return {
		marker,
		remove() {
			marker.remove();
			unmount(icon);
		}
	};
}
