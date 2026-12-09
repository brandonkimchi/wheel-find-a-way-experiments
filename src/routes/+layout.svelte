<script lang="ts">
	import '#lib/styles/app.css';
	import AppHeader from '#lib/components/AppHeader.svelte';
	import OfflineBanner from '#lib/components/OfflineBanner.svelte';
	import StudyCard from '#lib/components/StudyCard.svelte';
	import TabBar from '#lib/components/TabBar.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { beforeNavigate } from '$app/navigation';
	import { updated } from '$app/state';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { ride } from '#lib/stores/ride.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// ── Pick up a new deploy ─────────────────────────────────────────────────
	// A tab left open from before a deploy still runs the old app, whose page
	// files no longer exist on the server: moving to another screen then shows
	// a "500" error. So once a newer version is out, load it fresh — but never
	// mid-ride, where a reload would lose the navigation or the recording.
	const busy = () => mapView.navigating || ride.recording;

	// Moving to another screen: go there with a full page load instead.
	beforeNavigate(({ willUnload, to, cancel }) => {
		if (updated.current && !willUnload && to?.url && !busy()) {
			cancel();
			window.location.href = to.url.href;
		}
	});

	$effect(() => {
		// Coming back to the app (it was in the background): reload right away.
		async function onVisible() {
			if (document.visibilityState !== 'visible' || busy()) return;
			if (await updated.check()) window.location.reload();
		}
		// A screen's code that's gone after a deploy (Vite's own signal for it).
		function onPreloadError(e: Event) {
			e.preventDefault();
			window.location.reload();
		}
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('vite:preloadError', onPreloadError);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('vite:preloadError', onPreloadError);
		};
	});
</script>

<svelte:head>
	<title>WheelFindAWay</title>
</svelte:head>

<div class="app">
	<AppHeader />
	<OfflineBanner />
	<main class="screen">
		{@render children()}
	</main>
	<TabBar />
	<StudyCard />
	<Toast />
</div>

<style>
	.screen {
		position: relative;
		flex: 1;
		min-height: 0; /* lets children scroll / fill instead of overflowing */
		display: flex;
		flex-direction: column;
	}
</style>
