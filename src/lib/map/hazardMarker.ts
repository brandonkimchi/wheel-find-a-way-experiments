/**
 * Hazard report map markers.
 *
 * Like the bike-parking markers (bikeMarker.ts), these are plain DOM elements
 * built here rather than in a `.svelte` component, because MapLibre markers live
 * outside Svelte's render tree. Styling is in `hazardMarker.css`.
 *
 * Presentation feedback: reports were hard to spot (a small white label with the
 * same triangle for every type). Now each one is a filled teardrop pin in its
 * type's colour with its type's icon, a label beside it, and, when it sits on the
 * route you're looking at, a larger pin with a pulse under it.
 */
import { mount, unmount } from 'svelte';
import { Marker } from 'maplibre-gl';
import { hazardTitle, kindInfo, type Hazard } from '#lib/services/hazards.ts';

export interface HazardMarkerOptions {
	hazard: Hazard;
	/** the report lies on the route shown on the map: drawn bigger, with a pulse */
	onRoute: boolean;
	/** a card is asking about this report right now: the biggest pin on the map */
	focus?: boolean;
	/** called when the pin is tapped */
	onSelect: () => void;
}

export interface HazardMarker {
	marker: Marker;
	/** take it off the map and clean up its icon */
	remove: () => void;
}

/**
 * Build a MapLibre `Marker` for a hazard report.
 *
 * The button is exactly the size of the teardrop (its tip at the bottom-centre),
 * so MapLibre's 'bottom' anchor puts the tip on the reported spot. The label and
 * the pulse are positioned outside that box so they never shift the tip. MapLibre
 * owns the button's `transform`, so the bigger on-route size is applied to the
 * inner `.body`, not the button.
 */
export function createHazardMarker({
	hazard,
	onRoute,
	focus = false,
	onSelect
}: HazardMarkerOptions): HazardMarker {
	const info = kindInfo(hazard.kind);
	const el = document.createElement('button');
	el.type = 'button';
	el.className = 'hazard-marker';
	el.classList.toggle('on-route', onRoute || focus);
	el.classList.toggle('focus', focus);
	el.style.setProperty('--pin', info.color);
	el.style.setProperty('--pin-ink', info.ink);
	const said = hazard.description.trim();
	el.setAttribute(
		'aria-label',
		`${info.label} reported${onRoute ? ' on your route' : ''}${said ? `: ${said}` : ''}, show details`
	);
	el.innerHTML = `
		<span class="body">
			<svg class="pin" width="38" height="46" viewBox="0 0 38 46" aria-hidden="true">
				<path class="pin-body"
					d="M19 45 C11 33 3 27 3 18 A16 16 0 0 1 35 18 C35 27 27 33 19 45 Z" />
			</svg>
			<span class="glyph" aria-hidden="true"></span>
		</span>
		<span class="label"></span>`;
	// the reporter's own words when there are any; long ones are cut short in CSS
	el.querySelector('.label')!.textContent = hazardTitle(hazard);
	// the same icon the Report sheet and the hazard card use for this type
	const icon = mount(info.icon, {
		target: el.querySelector('.glyph')!,
		props: { size: 20, strokeWidth: 2.4 }
	});
	el.addEventListener('click', (e) => {
		e.stopPropagation();
		onSelect();
	});
	const marker = new Marker({ element: el, anchor: 'bottom' }).setLngLat([hazard.lng, hazard.lat]);
	return {
		marker,
		remove() {
			marker.remove();
			unmount(icon);
		}
	};
}
