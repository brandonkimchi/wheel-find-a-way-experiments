<script lang="ts">
	// Filter chips over a route list: Near me, a length, and the tags in use with
	// how many routes have each (so the feed shows what kind of routes are shared).
	import { LocateFixed, X } from '@lucide/svelte';
	import {
		isFiltering,
		LENGTHS,
		NO_FILTER,
		tagCounts,
		type RouteFilter
	} from '#lib/routeFilters.ts';
	import type { RouteTag, SavedRoute } from '#lib/services/routes.ts';

	interface Props {
		/** every loaded route, for the tag counts */
		routes: SavedRoute[];
		filter: RouteFilter;
		/** how many routes pass the filter, for the summary line */
		shown: number;
	}

	let { routes, filter = $bindable(), shown }: Props = $props();

	const tags = $derived(tagCounts(routes));

	function toggleTag(id: RouteTag) {
		filter = {
			...filter,
			tags: filter.tags.includes(id) ? filter.tags.filter((t) => t !== id) : [...filter.tags, id]
		};
	}
</script>

<div class="filters">
	<div class="chips" role="group" aria-label="Filter routes">
		<button
			type="button"
			class="chip"
			class:on={filter.nearMe}
			aria-pressed={filter.nearMe}
			onclick={() => (filter = { ...filter, nearMe: !filter.nearMe })}
		>
			<LocateFixed size={14} /> Near me
		</button>
		{#each LENGTHS as l (l.id)}
			<button
				type="button"
				class="chip"
				class:on={filter.length === l.id}
				aria-pressed={filter.length === l.id}
				onclick={() => (filter = { ...filter, length: filter.length === l.id ? 'any' : l.id })}
			>
				{l.label}
			</button>
		{/each}
		{#each tags as t (t.id)}
			<button
				type="button"
				class="chip tag"
				class:on={filter.tags.includes(t.id)}
				aria-pressed={filter.tags.includes(t.id)}
				aria-label="{t.label}, {t.count} {t.count === 1 ? 'route' : 'routes'}"
				onclick={() => toggleTag(t.id)}
			>
				{t.label} <span class="count">{t.count}</span>
			</button>
		{/each}
	</div>
	{#if isFiltering(filter)}
		<p class="summary">
			{shown} of {routes.length}
			{routes.length === 1 ? 'route' : 'routes'}
			<button type="button" class="clear" onclick={() => (filter = NO_FILTER)}>
				<X size={14} /> Clear filters
			</button>
		</p>
	{/if}
</div>

<style>
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
	/* one swipeable row, edge to edge */
	.chips {
		display: flex;
		gap: var(--sp-2);
		margin: 0 calc(-1 * var(--sp-3));
		padding: 0 var(--sp-3) 2px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chips::-webkit-scrollbar {
		display: none;
	}
	.chip {
		flex: none;
		min-height: 34px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-size: var(--fs-sm);
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}
	.chip.on {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.count {
		min-width: 20px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-xs);
		line-height: 18px;
		text-align: center;
	}
	.chip.on .count {
		background: var(--surface);
	}
	.summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.clear {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: var(--sp-1);
		border: none;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
</style>
