<script lang="ts">
	import { Bike, History, Route } from '@lucide/svelte';

	interface Props {
		title: string;
		minutes?: number;
		km?: number;
		/** free text instead of the time/distance line, e.g. "2.3 km away" */
		detail?: string;
		onclick?: () => void;
	}

	let { title, minutes, km, detail, onclick }: Props = $props();
</script>

<!-- One "Recent" row: ↺ Tampines Mall / 🚲 25 min ride  📍…📍 9 km -->
<li>
	<button type="button" {onclick}>
		<History size={20} />
		<span class="text">
			<span class="title">{title}</span>
			{#if detail}
				<span class="meta"><span>{detail}</span></span>
			{:else if minutes != null || km != null}
				<span class="meta">
					{#if minutes != null}<span><Bike size={16} /> {minutes} min ride</span>{/if}
					{#if km != null}<span><Route size={16} /> {km} km</span>{/if}
				</span>
			{/if}
		</span>
	</button>
</li>

<style>
	li {
		border-bottom: 1.5px solid var(--border-strong);
	}
	button {
		width: 100%;
		min-height: var(--tap);
		display: flex;
		align-items: flex-start;
		gap: var(--sp-2);
		padding: var(--sp-3) 0;
		border: none;
		background: none;
		text-align: left;
		cursor: pointer;
	}
	button > :global(svg) {
		flex: none;
		margin-top: 1px;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.title {
		font-weight: 700;
	}
	.meta {
		display: flex;
		gap: var(--sp-4);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.meta span {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
	}
</style>
