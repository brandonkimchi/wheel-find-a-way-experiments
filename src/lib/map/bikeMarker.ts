/**
 * Bike-parking map markers.
 *
 * MapLibre markers are plain DOM elements created imperatively (they live
 * outside Svelte's render tree), so this is a small factory module rather than
 * a `.svelte` component. It owns everything about the parking pin: the uploaded
 * glyph, the teardrop SVG, and building a configured `Marker`. MapView just
 * calls `createParkingMarker()` and drops the result on the map.
 *
 * Styling lives in `bikeMarker.css`, imported once by MapView so the classes
 * are global (MapLibre marker elements are not scoped to a component).
 */
import { Marker } from 'maplibre-gl';
import type { BikeParking, LngLat } from '#lib/types.ts';
// Raw bike glyph markup. We strip its hardcoded fill so it inherits
// currentColor, letting the open / sheltered / selected states recolour it.
import bikeMarkerRaw from '../../../static/icons/bike-marker.svg?raw';

/** Inner <path>s of the bike SVG with colours neutralised to currentColor. */
const BIKE_GLYPH = (() => {
	const path = bikeMarkerRaw
		.replace(/<!DOCTYPE[^>]*>/i, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		// pull out just the <path> data so we can drop it into our own <svg>
		.match(/<path[^>]*\/>/gi)
		?.join('');
	if (!path) return '';
	// Force every path to paint with currentColor regardless of the source
	// file's hardcoded fill (the uploaded icon sets fill on the <svg> root).
	return /fill=/i.test(path)
		? path.replace(/fill="[^"]*"/gi, 'fill="currentColor"')
		: path.replace(/<path/gi, '<path fill="currentColor"');
})();

export interface ParkingMarkerOptions {
	spot: BikeParking;
	/** whether this marker is the currently selected one */
	selected: boolean;
	/** called when the marker is tapped */
	onSelect: () => void;
}

/**
 * Build a MapLibre `Marker` for a bike-parking spot.
 *
 * The whole marker is one SVG: a teardrop pin whose tip is at the bottom-centre
 * of its own viewBox, plus the bike glyph in the head. Because the SVG box
 * exactly bounds the pin (no CSS rotation / no absolutely-positioned layers),
 * MapLibre's 'bottom' anchor (translate(-50%,-100%)) lands the tip precisely on
 * the coordinate and keeps it there at every zoom. currentColor drives the glyph.
 */
export function createParkingMarker({ spot, selected, onSelect }: ParkingMarkerOptions): Marker {
	const el = document.createElement('button');
	el.type = 'button';
	el.className = 'parking-marker';
	el.classList.toggle('selected', selected);
	el.classList.toggle('sheltered', spot.sheltered);
	el.setAttribute('aria-label', `${spot.description}, ${spot.rackCount} racks`);
	el.innerHTML = `
		<svg class="pin" width="32" height="40" viewBox="0 0 32 40" aria-hidden="true">
			<path class="pin-body"
				d="M16 39 C9 28 3 23 3 15 A13 13 0 0 1 29 15 C29 23 23 28 16 39 Z" />
			<svg class="pin-glyph" x="6" y="5" width="20" height="20" viewBox="0 0 24 24">
				${BIKE_GLYPH}
			</svg>
		</svg>`;
	el.addEventListener('click', (e) => {
		e.stopPropagation();
		onSelect();
	});
	// Anchor at the SVG's bottom-centre, which is the teardrop tip.
	return new Marker({ element: el, anchor: 'bottom' }).setLngLat(spot.coord as LngLat);
}
