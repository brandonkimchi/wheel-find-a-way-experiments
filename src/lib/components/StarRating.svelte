<script lang="ts">
	// Five stars: read-only display, or tap to pick a rating when `onpick` is given.
	import { Star } from '@lucide/svelte';

	interface Props {
		value: number;
		size?: number;
		onpick?: (rating: number) => void;
	}

	let { value, size = 18, onpick }: Props = $props();
</script>

{#if onpick}
	<div class="stars" role="radiogroup" aria-label="Rating">
		{#each [1, 2, 3, 4, 5] as n (n)}
			<button
				type="button"
				role="radio"
				aria-checked={n === value}
				aria-label="{n} star{n > 1 ? 's' : ''}"
				onclick={() => onpick(n)}
			>
				<Star size={size + 10} fill={n <= value ? 'currentColor' : 'none'} />
			</button>
		{/each}
	</div>
{:else}
	<span class="stars" role="img" aria-label="{value} out of 5 stars">
		{#each [1, 2, 3, 4, 5] as n (n)}
			<Star {size} fill={n <= Math.round(value) ? 'currentColor' : 'none'} />
		{/each}
	</span>
{/if}

<style>
	.stars {
		display: inline-flex;
		gap: 2px;
		color: #e0a400;
	}
	button {
		display: flex;
		padding: 2px;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
	}
</style>
