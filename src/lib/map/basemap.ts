/**
 * The basemap, in one place: where the map tiles come from and the style built
 * on them. Shared by the main map (MapView) and the small route previews on the
 * cards (routeThumbs.ts), so the two always show the same map.
 */
import type { StyleSpecification } from 'maplibre-gl';
import { SIMULATION } from '#lib/simulation.ts';
import { buildBasemapLayers } from './mapStyles.ts';

export const PMTILES_URL: string =
	import.meta.env.VITE_PMTILES_URL ?? 'https://pmtiles.io/protomaps(vector)ODbL_firenze.pmtiles';

/**
 * The map style. `labels: false` leaves out every text layer, for pictures too
 * small to read names on (it also skips downloading the fonts).
 */
export function basemapStyle({ labels = true } = {}): StyleSpecification {
	const layers = buildBasemapLayers();
	return {
		version: 8,
		glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
		sources: {
			basemap: {
				type: 'vector',
				// SIMULATION: the map around SUTD is read from files in static/sim-tiles
				...(SIMULATION
					? {
							tiles: [`${globalThis.location?.origin ?? ''}/sim-tiles/{z}/{x}/{y}.mvt`],
							minzoom: 9,
							maxzoom: 14
						}
					: { url: `pmtiles://${PMTILES_URL}` }),
				attribution: '© OpenStreetMap contributors'
			}
		},
		layers: labels ? layers : layers.filter((l) => l.type !== 'symbol')
	};
}
