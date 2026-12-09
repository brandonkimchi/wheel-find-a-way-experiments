/**
 * OSM Bright-inspired colour constants and layer definitions for the
 * OpenMapTiles v3 vector PMTiles basemap.
 *
 * All source-layer names follow the OpenMapTiles schema:
 * https://openmaptiles.org/schema/
 */
import type { LayerSpecification } from 'maplibre-gl';

// ── Colour palette ────────────────────────────────────────────────────────────

export const MAP_COLORS = {
	background: '#f8f4f0',
	water: '#a0c8f0',
	waterText: '#5080b0',
	waterway: '#80b0d0',
	landuse: '#e8e8e8',
	landcover: '#d0e0c4',
	park: '#d8e8c8',
	road: '#ffffff',
	building: '#d9d0c9',
	aeroway: '#e0e0e0',
	boundary: '#9e9e9e',
	textPrimary: '#333333',
	textSecondary: '#444444',
	textMuted: '#666666',
	textFaint: '#aaaaaa',
	textNatural: '#4c4c4c',
	textHalo: '#ffffff'
} as const;

// ── Font stacks ───────────────────────────────────────────────────────────────

export const FONTS = {
	regular: ['Open Sans Regular', 'Arial Unicode MS Regular'] as string[],
	bold: ['Open Sans Bold', 'Arial Unicode MS Regular'] as string[],
	italic: ['Open Sans Italic', 'Arial Unicode MS Regular'] as string[]
};

// ── Layer definitions ─────────────────────────────────────────────────────────

/**
 * Returns the full ordered list of MapLibre layer specs for the basemap.
 * The source name 'basemap' must be registered in the map style before use.
 */
export function buildBasemapLayers(): LayerSpecification[] {
	return [
		{
			id: 'background',
			type: 'background',
			paint: { 'background-color': MAP_COLORS.background }
		},
		{
			id: 'water',
			type: 'fill',
			source: 'basemap',
			'source-layer': 'water',
			paint: { 'fill-color': MAP_COLORS.water }
		},
		{
			id: 'landuse',
			type: 'fill',
			source: 'basemap',
			'source-layer': 'landuse',
			paint: { 'fill-color': MAP_COLORS.landuse }
		},
		{
			id: 'landcover',
			type: 'fill',
			source: 'basemap',
			'source-layer': 'landcover',
			paint: { 'fill-color': MAP_COLORS.landcover }
		},
		{
			id: 'park',
			type: 'fill',
			source: 'basemap',
			'source-layer': 'park',
			paint: { 'fill-color': MAP_COLORS.park }
		},
		{
			id: 'waterway',
			type: 'line',
			source: 'basemap',
			'source-layer': 'waterway',
			paint: { 'line-color': MAP_COLORS.waterway, 'line-width': 1 }
		},
		{
			id: 'aeroway',
			type: 'line',
			source: 'basemap',
			'source-layer': 'aeroway',
			paint: { 'line-color': MAP_COLORS.aeroway, 'line-width': 3 }
		},
		{
			id: 'boundary',
			type: 'line',
			source: 'basemap',
			'source-layer': 'boundary',
			paint: {
				'line-color': MAP_COLORS.boundary,
				'line-width': 1,
				'line-dasharray': [2, 2]
			}
		},
		{
			// OpenMapTiles uses 'transportation', not 'roads'
			id: 'roads',
			type: 'line',
			source: 'basemap',
			'source-layer': 'transportation',
			paint: { 'line-color': MAP_COLORS.road, 'line-width': 1.5 }
		},
		{
			// OpenMapTiles uses 'building' (singular), not 'buildings'
			id: 'buildings',
			type: 'fill',
			source: 'basemap',
			'source-layer': 'building',
			paint: { 'fill-color': MAP_COLORS.building, 'fill-opacity': 0.7 }
		},
		{
			id: 'water-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'water_name',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 11,
				'text-font': FONTS.regular,
				'symbol-placement': 'line'
			},
			paint: {
				'text-color': MAP_COLORS.waterText,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1
			}
		},
		{
			id: 'road-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'transportation_name',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 11,
				'text-font': FONTS.regular,
				'symbol-placement': 'line'
			},
			paint: {
				'text-color': MAP_COLORS.textSecondary,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1
			}
		},
		{
			id: 'housenumber-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'housenumber',
			layout: {
				'text-field': ['get', 'housenumber'],
				'text-size': 9,
				'text-font': FONTS.regular
			},
			paint: { 'text-color': MAP_COLORS.textFaint }
		},
		{
			id: 'poi-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'poi',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 10,
				'text-font': FONTS.regular
			},
			paint: {
				'text-color': MAP_COLORS.textMuted,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1
			}
		},
		{
			id: 'mountain-peak-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'mountain_peak',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 11,
				'text-font': FONTS.italic
			},
			paint: {
				'text-color': MAP_COLORS.textNatural,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1
			}
		},
		{
			// OpenMapTiles uses 'place' (singular), not 'places'
			id: 'place-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'place',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 12,
				'text-font': FONTS.regular
			},
			paint: {
				'text-color': MAP_COLORS.textPrimary,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1.5
			}
		},
		{
			id: 'aerodrome-labels',
			type: 'symbol',
			source: 'basemap',
			'source-layer': 'aerodrome_label',
			layout: {
				'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
				'text-size': 12,
				'text-font': FONTS.bold
			},
			paint: {
				'text-color': MAP_COLORS.textSecondary,
				'text-halo-color': MAP_COLORS.textHalo,
				'text-halo-width': 1
			}
		}
	];
}
