<script lang="ts">
	// The round coloured badge for a hazard type: the same colour and icon as its
	// pin on the map (hazardMarker.ts), so a card about a report is recognisably
	// about *that kind* of report. Presentation feedback: the reroute card used one
	// generic warning icon for every type.
	import { kindInfo, type HazardKind } from '#lib/services/hazards.ts';

	let { kind, size = 28 }: { kind: HazardKind; size?: number } = $props();

	const info = $derived(kindInfo(kind));
</script>

<span
	class="badge"
	style="--pin: {info.color}; --pin-ink: {info.ink}; width: {size}px; height: {size}px"
	aria-hidden="true"
>
	<info.icon size={Math.round(size * 0.6)} strokeWidth={2.4} />
</span>

<style>
	.badge {
		flex: none;
		display: inline-grid;
		place-items: center;
		border-radius: 50%;
		background: var(--pin);
		color: var(--pin-ink);
	}
</style>
