<script lang="ts">
	// 2C. Map View (Ride & Record) — press to start, live timer + distance, pause for
	// a break, stop to upload the ride now or just save it.
	// The recording itself lives in the shared `ride` store, so it keeps running
	// while you plan a route or navigate; this screen is its controls.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { ChevronLeft, Pause, Play, X } from '@lucide/svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { DEFAULT_ORIGIN } from '#lib/mocks/places.ts';
	import { mockRoute } from '#lib/mocks/mockRoute.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { navSettings } from '#lib/stores/navSettings.svelte.ts';
	import { ride, saveRecording } from '#lib/stores/ride.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	function start() {
		location.startCompass(); // a tap: iPhones allow asking for the compass now
		ride.start();
	}

	/**
	 * The prompt covering the controls: Cancel asks first so a stray tap can't throw
	 * a ride away, and Stop asks whether to upload the ride now or just save it.
	 */
	let prompt = $state<'cancel' | 'finish' | null>(null);
	/** Stop paused the clock for its prompt; "Keep recording" should carry on */
	let pausedForPrompt = false;

	function askFinish() {
		pausedForPrompt = !ride.paused;
		ride.pause(); // the ride is over unless they say otherwise
		prompt = 'finish';
	}

	function keepRecording() {
		if (prompt === 'finish' && pausedForPrompt) ride.resume();
		prompt = null;
	}

	/** Stop and save (as Only me), then either open the Upload page or the saved ride. */
	async function finish(uploadNow: boolean) {
		prompt = null;
		const finished = ride.stop();
		// A no-GPS demo ride borrowed the mock position source: hand it back to real GPS.
		if (finished.demo) location.startGps();
		const id = await saveRecording(finished);
		if (!id) return; // not saved (demo, too short, logged out): its toast says why
		if (uploadNow) await goto(resolve('/map/routes/[id]/upload', { id }));
		else await goto(resolve('/map/routes/[id]', { id }));
	}

	function cancel() {
		prompt = null;
		const wasDemo = ride.discard();
		if (wasDemo) location.startGps();
		toast.show('Recording cancelled');
	}

	// Navigate's "Ride ended" card sends the rider here with ?finish=1 to end the
	// recording: open the Stop prompt straight away.
	onMount(() => {
		if (page.url.searchParams.get('finish') === '1' && ride.recording) askFinish();
	});

	// the recording ended some other way (e.g. on arrival): drop a stale prompt
	$effect(() => {
		if (!ride.recording) prompt = null;
	});

	// GPS blocked or off (e.g. on a laptop, or permission denied)? Fall back to a demo
	// ride so the screen still works. A slow first fix is not a reason: keep waiting.
	// (With "Simulate ride" on, the rider is already parked at the demo origin.)
	$effect(() => {
		if (ride.recording && location.mode === 'gps' && location.blocked) {
			const demo = mockRoute(DEFAULT_ORIGIN, {
				name: 'demo',
				coord: [DEFAULT_ORIGIN.coord[0] - 0.012, DEFAULT_ORIGIN.coord[1] + 0.009]
			});
			location.error = null;
			location.startMock(demo.coordinates);
		}
	});

	const isDemo = $derived(ride.recording && location.mode === 'mock' && !navSettings.simulate);
</script>

<Panel handle={false}>
	<!-- both views share one grid cell, so the prompt keeps the panel's height -->
	<div class="stack">
		<div class="view" class:covered={prompt} inert={!!prompt}>
			<div class="controls">
				{#if ride.recording}
					<div class="stat" class:on-hold={ride.paused}>
						<span class="value">{ride.clock}</span>
						<span class="label">Time</span>
					</div>
					<button
						class="rec stop"
						class:still={ride.paused}
						type="button"
						aria-label="Stop recording"
						onclick={askFinish}
					>
						<span class="square"></span>
					</button>
					<div class="stat right" class:on-hold={ride.paused}>
						<span class="value">{(ride.metres / 1000).toFixed(1)} km</span>
						<span class="label">Distance</span>
					</div>
				{:else}
					<button class="back" type="button" onclick={() => goto(resolve('/map'))}>
						<ChevronLeft size={28} strokeWidth={2.6} />
						Back
					</button>
					<button class="rec" type="button" aria-label="Start recording" onclick={start}>
						<span class="dot"></span>
					</button>
					<span class="hint">Tap to record</span>
				{/if}
			</div>
			{#if ride.recording}
				<div class="actions">
					<button class="pill cancel" type="button" onclick={() => (prompt = 'cancel')}>
						<X size={18} strokeWidth={2.6} />
						Cancel
					</button>
					<button
						class="pill pause"
						class:resume={ride.paused}
						type="button"
						onclick={() => (ride.paused ? ride.resume() : ride.pause())}
					>
						{#if ride.paused}
							<Play size={16} fill="currentColor" />
							Resume
						{:else}
							<Pause size={16} fill="currentColor" />
							Pause
						{/if}
					</button>
				</div>
			{/if}
			{#if ride.paused}
				<p class="demo" role="status">
					Paused — route recording is on hold. Tap Resume to carry on.
				</p>
			{:else if isDemo}
				<p class="demo">No GPS here — showing a demo ride</p>
			{:else if ride.recording}
				<p class="demo">
					Recording keeps going while you navigate.<br />Press stop to end recording.
				</p>
			{/if}
		</div>
		{#if prompt === 'finish'}
			<div
				class="confirm"
				role="alertdialog"
				aria-labelledby="finish-title"
				aria-describedby="finish-desc"
			>
				<p id="finish-title" class="confirm-title">Finish this ride?</p>
				<p id="finish-desc" class="confirm-desc">
					<span class="confirm-stats">{ride.clock} · {(ride.metres / 1000).toFixed(1)} km</span>
				</p>
				<div class="confirm-actions">
					<button class="pill" type="button" onclick={() => finish(false)}>Save</button>
					<button class="pill primary" type="button" onclick={() => finish(true)}> Upload </button>
				</div>
				<button class="keep" type="button" onclick={keepRecording}>Keep recording</button>
			</div>
		{:else if prompt === 'cancel'}
			<div
				class="confirm"
				role="alertdialog"
				aria-labelledby="cancel-title"
				aria-describedby="cancel-desc"
			>
				<p id="cancel-title" class="confirm-title">Cancel this recording?</p>
				<p id="cancel-desc" class="confirm-desc">
					<span class="confirm-stats">{ride.clock} · {(ride.metres / 1000).toFixed(1)} km</span>
					This ride will be discarded and won't be saved.
				</p>
				<div class="confirm-actions">
					<button class="pill" type="button" onclick={keepRecording}> Keep recording </button>
					<button class="pill discard" type="button" onclick={cancel}>Yes, cancel</button>
				</div>
			</div>
		{/if}
	</div>
</Panel>

<style>
	.controls {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		min-height: 84px;
		padding-top: var(--sp-3);
	}
	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.value {
		font-size: var(--fs-lg);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}
	.label {
		color: var(--text-muted);
		font-size: var(--fs-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	/* paused: the numbers have stopped, so they go grey */
	.stat.on-hold .value {
		color: var(--text-muted);
	}
	.right {
		align-items: flex-end;
		text-align: right;
	}
	.hint {
		justify-self: end;
	}
	/* Cancel and Pause share a row under Stop, so Stop stays centred and the main button */
	.actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3);
		margin-top: var(--sp-3);
	}
	.pill {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		min-height: var(--tap);
		border: 1.5px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.pill:active {
		transform: scale(0.97);
	}
	.cancel {
		color: var(--danger);
	}
	/* paused: Resume becomes the obvious next tap */
	.pause.resume {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.hint {
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.back {
		justify-self: start;
		display: flex;
		align-items: center;
		height: var(--tap);
		padding: 0;
		border: none;
		background: none;
		font-size: var(--fs-lg);
		font-weight: 700;
		cursor: pointer;
	}
	.rec {
		width: 68px;
		height: 68px;
		display: grid;
		place-items: center;
		border: 5px solid var(--text);
		border-radius: 50%;
		background: var(--surface);
		cursor: pointer;
	}
	.rec:active {
		transform: scale(0.95);
	}
	.dot {
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: var(--danger);
	}
	.square {
		width: 24px;
		height: 24px;
		border-radius: 4px;
		background: var(--text);
	}
	.stop {
		animation: pulse 1.6s ease-in-out infinite;
	}
	.stop.still {
		animation: none;
	}
	@keyframes pulse {
		50% {
			box-shadow: 0 0 0 8px rgb(224 64 58 / 0.18);
		}
	}
	.stack {
		display: grid;
	}
	.stack > * {
		grid-area: 1 / 1;
	}
	.view.covered {
		visibility: hidden;
	}
	.confirm {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--sp-3);
		padding-top: var(--sp-3);
		text-align: center;
	}
	.confirm-title {
		margin: 0;
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.confirm-desc {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.confirm-stats {
		display: block;
		margin-bottom: var(--sp-1);
		color: var(--text);
		font-size: var(--fs-md);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	/* same pill shape and grid as the Cancel / Pause row */
	.confirm-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3);
	}
	.pill.primary {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	/* a quiet way back out of the Stop prompt */
	.keep {
		align-self: center;
		margin-top: calc(var(--sp-2) * -1);
		min-height: 28px;
		padding: 0 var(--sp-3);
		border: none;
		background: none;
		color: var(--text-muted);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.pill.discard {
		border-color: var(--danger);
		background: var(--danger);
		color: #fff;
	}
	.demo {
		margin: var(--sp-2) 0 0;
		text-align: center;
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
</style>
