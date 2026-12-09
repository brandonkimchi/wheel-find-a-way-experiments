/** [longitude, latitude] — the order MapLibre and GeoJSON use. */
export type LngLat = [number, number];

export interface Place {
	name: string;
	coord: LngLat;
	/** the street address under the name in search results ("8 Somapah Road, Singapore 487372") */
	address?: string;
}

export interface RouteStep {
	instruction: string;
	/** metres covered by this step */
	distance: number;
	/** index into Route.coordinates where this step starts */
	startIndex: number;
	/** 'left' | 'right' | 'straight' | 'arrive' … used to pick the turn icon */
	maneuver: Maneuver;
}

export type Maneuver =
	'depart' | 'straight' | 'left' | 'right' | 'slight-left' | 'slight-right' | 'arrive';

export interface Route {
	from: Place;
	to: Place;
	coordinates: LngLat[];
	/** metres */
	distance: number;
	/** seconds */
	duration: number;
	steps: RouteStep[];
	/** where the route came from — shown in the UI so you know if you're on mock data */
	source: 'mock' | 'openrouteservice' | 'onemap' | 'saved';
	/** fraction (0–1) of the distance on roads rather than paths/cycleways, if the provider says */
	roadShare?: number;
	/** true when this route was planned to steer clear of the spots the request asked to avoid */
	detour?: boolean;
}

/** A bike-parking location near a point, from the LTA DataMall Bicycle Parking dataset. */
export interface BikeParking {
	/** human-readable location, e.g. "Blk 123 Tampines St 11" */
	description: string;
	coord: LngLat;
	/** e.g. 'Yellow Box', 'Racks', 'MRT' — raw LTA rack type */
	rackType: string;
	/** number of parking slots */
	rackCount: number;
	/** whether the parking is sheltered from rain */
	sheltered: boolean;
}
