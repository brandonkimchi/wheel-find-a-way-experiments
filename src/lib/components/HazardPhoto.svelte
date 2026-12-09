<script lang="ts">
	// A hazard's photo. Tapping it opens the full-size image in a new tab.
	let {
		url,
		label,
		height = 120
	}: {
		url: string;
		/** the hazard type, for the alt text */
		label: string;
		height?: number;
	} = $props();

	/** the file was deleted or won't load: hide the frame rather than show a broken image */
	let broken = $state(false);
</script>

{#if !broken}
	<!-- an external file in Supabase Storage, not an app page, so there's nothing to resolve() -->
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		class="photo"
		href={url}
		target="_blank"
		rel="noopener noreferrer"
		style:height="{height}px"
		aria-label="Open the photo full size"
	>
		<img
			src={url}
			alt="Photo of the reported {label.toLowerCase()}"
			onerror={() => (broken = true)}
		/>
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{/if}

<style>
	.photo {
		display: block;
		width: 100%;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		overflow: hidden;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
</style>
