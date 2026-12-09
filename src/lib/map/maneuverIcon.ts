/**
 * Map a route-step `Maneuver` to a Lucide icon component, so the directions
 * panel can show a turn glyph next to each instruction.
 */
import {
	ArrowUp,
	ArrowUpLeft,
	ArrowUpRight,
	CornerUpLeft,
	CornerUpRight,
	MapPin,
	Navigation
} from '@lucide/svelte';
import type { Maneuver } from '#lib/types.ts';
import type { Component } from 'svelte';

const ICONS: Record<Maneuver, Component> = {
	depart: Navigation,
	straight: ArrowUp,
	left: CornerUpLeft,
	right: CornerUpRight,
	'slight-left': ArrowUpLeft,
	'slight-right': ArrowUpRight,
	arrive: MapPin
};

export function maneuverIcon(m: Maneuver): Component {
	return ICONS[m] ?? ArrowUp;
}
