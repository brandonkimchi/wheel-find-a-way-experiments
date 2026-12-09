<script lang="ts">
	// A person's profile photo, or the default person icon if they haven't added one.
	import { CircleUser } from '@lucide/svelte';

	interface Props {
		url?: string | null;
		size: number;
		/** stroke width of the fallback icon */
		stroke?: number;
	}

	let { url, size, stroke = 1.5 }: Props = $props();
	/** the photo failed to load (deleted, offline): fall back to the icon */
	let broken = $state(false);
	$effect(() => {
		void url;
		broken = false;
	});
</script>

{#if url && !broken}
	<img
		src={url}
		alt=""
		width={size}
		height={size}
		style="width: {size}px; height: {size}px"
		loading="lazy"
		onerror={() => (broken = true)}
	/>
{:else}
	<CircleUser {size} strokeWidth={stroke} />
{/if}

<style>
	img {
		flex: none;
		display: block;
		border-radius: 50%;
		object-fit: cover;
		background: var(--surface-2);
	}
</style>
