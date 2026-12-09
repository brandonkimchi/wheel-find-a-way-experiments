<script lang="ts">
	// Upload Recording — straight after Stop → "Upload now". The ride is already saved
	// (as Only me, with an automatic name), so this page only fills in its details and
	// who can see it. Leaving without uploading keeps it as a private ride;
	// Discard deletes it.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy } from 'svelte';
	import { Bike, ChevronLeft, MapPin } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import RouteDetailsFields from '#lib/components/RouteDetailsFields.svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import {
		deleteRoute,
		getRoute,
		setVisibility,
		toMapRoute,
		updateRouteDetails,
		type RouteTag,
		type SavedRoute,
		type Visibility
	} from '#lib/services/routes.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	let route = $state<SavedRoute | null>(null);
	let failed = $state(false);
	let attempt = $state(0);
	let busy = $state(false);

	let name = $state('');
	let description = $state('');
	let tags = $state<RouteTag[]>([]);
	let visibility = $state<Visibility>('private');

	$effect(() => {
		const id = page.params.id;
		if (!auth.member || !id) return;
		void attempt; // reload on "Try again"
		failed = false;
		getRoute(id)
			.then((r) => {
				route = r;
				name = r.name; // the automatic "Ride · 4 Dec, 5:30 pm", ready to edit
				description = r.description ?? '';
				tags = [...(r.tags ?? [])];
				visibility = r.visibility; // a fresh ride is Only me
				mapView.showEnds = true;
				mapView.setRoute(toMapRoute(r), true);
			})
			.catch((e) => {
				console.error('Ride failed to load:', e);
				failed = true;
			});
	});

	$effect(() => {
		if (auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	onDestroy(() => mapView.clear());

	const openRide = () =>
		goto(resolve('/map/routes/[id]', { id: route!.id }), { replaceState: true });

	const UPLOADED: Record<Visibility, string> = {
		private: 'Ride saved · only you can see it',
		followers: 'Ride shared with your followers',
		public: 'Ride posted · everyone can see it'
	};

	async function upload(e: SubmitEvent) {
		e.preventDefault();
		const cleanName = name.trim();
		if (!cleanName) return toast.show('Give your ride a name');
		busy = true;
		try {
			await updateRouteDetails(route!.id, cleanName, description.trim(), [...tags]);
			if (visibility !== route!.visibility) await setVisibility(route!.id, visibility);
			toast.show(UPLOADED[visibility]);
			await openRide();
		} catch (err) {
			console.error(err);
			toast.show('Could not upload your ride');
		} finally {
			busy = false;
		}
	}

	async function discard() {
		if (!confirm('Discard this ride? It will be deleted and cannot be recovered.')) return;
		busy = true;
		try {
			await deleteRoute(route!.id);
			toast.show('Ride discarded');
			await goto(resolve('/map/record'), { replaceState: true });
		} catch (err) {
			console.error(err);
			toast.show('Could not discard your ride');
		} finally {
			busy = false;
		}
	}
</script>

<Panel>
	<header class="head">
		<button
			type="button"
			class="icon"
			aria-label="Back, keep the ride as Only me"
			onclick={() => route && openRide()}
		>
			<ChevronLeft size={26} />
		</button>
		<h1>Upload ride</h1>
	</header>

	{#if failed}
		<LoadError message="Couldn't load your ride." onretry={() => attempt++} />
	{:else if !route}
		<p class="note">Loading…</p>
	{:else}
		<div class="stats">
			<span><MapPin size={22} /> {formatDistance(route.distance_m)}</span>
			<span><Bike size={22} /> {formatDuration(route.duration_s)}</span>
		</div>

		<form class="form" onsubmit={upload}>
			<RouteDetailsFields bind:name bind:description bind:tags bind:visibility />
			<Button type="submit" block disabled={busy}>Upload</Button>
			<button type="button" class="discard" disabled={busy} onclick={discard}>
				Discard ride
			</button>
		</form>
	{/if}
</Panel>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-bottom: var(--sp-2);
	}
	.icon {
		display: flex;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	h1 {
		margin: 0;
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.note {
		color: var(--text-muted);
		text-align: center;
	}
	.stats {
		display: flex;
		justify-content: center;
		gap: var(--sp-6);
		margin: var(--sp-2) 0 var(--sp-4);
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.stats span {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		padding-bottom: var(--sp-4);
	}
	.discard {
		align-self: center;
		min-height: var(--tap);
		padding: 0 var(--sp-4);
		border: none;
		background: none;
		color: var(--danger);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.discard:disabled {
		opacity: 0.5;
	}
</style>
