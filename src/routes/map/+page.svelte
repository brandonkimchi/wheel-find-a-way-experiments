<script lang="ts">
	// 2. Map View — choose what to do
	import { resolve } from '$app/paths';
	import { Bike, MapPin, Route } from '@lucide/svelte';
	import Panel from '#lib/components/Panel.svelte';

	const OPTIONS = [
		{ href: resolve('/map/navigate'), label: 'Navigate', icon: MapPin },
		{ href: resolve('/map/follow'), label: 'Follow Route', icon: Route },
		{ href: resolve('/map/record'), label: 'Ride & Record', icon: Bike }
	];
</script>

<Panel>
	<h2>What would you like to do?</h2>
	<div class="options">
		{#each OPTIONS as o (o.label)}
			<a class="option" href={o.href}>
				<o.icon size={34} strokeWidth={1.8} />
				<span>{o.label}</span>
			</a>
		{/each}
	</div>
</Panel>

<style>
	h2 {
		margin: var(--sp-1) 0 var(--sp-3);
		font-size: var(--fs-md);
		font-weight: 700;
	}
	.options {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--sp-3);
	}
	.option {
		aspect-ratio: 0.85;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		padding: var(--sp-2);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		text-align: center;
		text-decoration: none;
		font-weight: 700;
		font-size: var(--fs-sm);
		transition: transform 0.08s;
	}
	.option:active {
		transform: scale(0.97);
		background: var(--accent-soft);
	}
	.option :global(svg) {
		color: var(--accent);
	}
</style>
