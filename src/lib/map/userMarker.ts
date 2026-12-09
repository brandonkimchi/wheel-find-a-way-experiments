/**
 * The rider's own position marker.
 *
 * Two visual states, both plain DOM elements built imperatively here (MapLibre
 * markers live outside Svelte's render tree):
 *
 *  - PLANNING  → the small heading "cone" (a translucent wedge + dot) used while
 *                browsing a route. Created inline in MapView historically; kept
 *                there since it's tiny.
 *  - NAVIGATING → a big circle with a directional arrow, built here. It's much
 *                larger so it reads at speed, and the arrow points in the rider's
 *                heading. Rotation is applied through MapLibre's own
 *                Marker.setRotation() (rotationAlignment: 'map'), NOT a child
 *                transform — MapLibre rewrites the marker transform every frame,
 *                so a child rotation gets visually overridden.
 *
 * The arrow glyph is the uploaded static/icons/direction-arrow.svg, a triangle
 * pointing up (north) in a 1792×1792 box. We pull out its <path>, neutralise
 * the hardcoded fill to currentColor, and drop it into our own sized <svg>.
 */
import arrowRaw from '../../../static/icons/direction-arrow.svg?raw';

/** Inner <path> of the arrow SVG, recoloured to currentColor, re-centred. */
const ARROW_PATH = (() => {
	const path = arrowRaw
		.replace(/<!DOCTYPE[^>]*>/i, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.match(/<path[^>]*\/?>/i)?.[0];
	if (!path) return '';
	return /fill=/i.test(path)
		? path.replace(/fill="[^"]*"/gi, 'fill="currentColor"')
		: path.replace(/<path/i, '<path fill="currentColor"');
})();

/**
 * Build the large navigation marker element: a filled circle "puck" with the
 * heading arrow on top. The element is square and centre-anchored (MapLibre's
 * default 'center' anchor), so Marker.setRotation() spins it around the fix.
 *
 * The arrow's source viewBox is 1792×1792 with the tip at the top, so dropping
 * it straight into a 0..1792 inner <svg> keeps "up = heading 0 (north)", which
 * is exactly what setRotation(heading) expects.
 */
export function createNavMarkerElement(): HTMLElement {
	const el = document.createElement('div');
	el.className = 'user-nav-marker';
	el.innerHTML = `
		<svg width="100%" height="100%" viewBox="0 0 48 48" aria-hidden="true">
			<circle class="puck" cx="24" cy="24" r="21" />
			<svg class="arrow" x="13" y="9" width="22" height="22" viewBox="0 0 1792 1792">
				${ARROW_PATH}
			</svg>
		</svg>
	`;
	return el;
}
