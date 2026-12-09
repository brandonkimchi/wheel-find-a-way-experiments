<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	type SnapState = 'collapsed' | 'default' | 'full';

	/**
	 * The bottom panel under the map in every Map View sketch.
	 *
	 * When `handle` is true (the default) the panel is a draggable bottom sheet
	 * with three snap points — swipe up to fill the screen, swipe down to
	 * collapse to just the handle:
	 *   - 'collapsed' → only the grab handle peeks above the bottom
	 *   - 'default'   → the resting height from the sketches (~55%)
	 *   - 'full'      → fills the available screen
	 * It snaps to the nearest state on release, taking drag velocity into
	 * account so a quick flick jumps a step further.
	 *
	 * When `handle` is false (e.g. the record screen's compact control bar) the
	 * panel keeps its original auto-height, non-draggable behaviour.
	 */
	let {
		children,
		handle = true,
		collapsedHeight = 0.12,
		reserveTop = 0
	}: {
		children: Snippet;
		handle?: boolean;
		/**
		 * Height of the 'collapsed' state as a fraction of the map area. Navigate makes
		 * it a little taller while riding, so the slim arrival/End bar fits in it.
		 */
		collapsedHeight?: number;
		/**
		 * Pixels at the top of the map the panel must never cover, even swiped all the
		 * way up. Navigate keeps the turn banner clear this way while riding.
		 */
		reserveTop?: number;
	} = $props();

	/** the map area's height, kept current, for turning `reserveTop` into a fraction */
	let areaHeight = $state(0);

	// Snap heights as a fraction of the panel's container (the map area).
	const SNAP: Record<SnapState, number> = $derived({
		collapsed: collapsedHeight,
		default: 0.55,
		full:
			reserveTop && areaHeight ? Math.max(0.55, Math.min(0.94, 1 - reserveTop / areaHeight)) : 0.94
	});
	const ORDER: SnapState[] = ['collapsed', 'default', 'full'];

	let snap = $state<SnapState>('default');

	// A page asking for a height (mapView.requestPanel). Only requests made after this
	// panel appeared count, so one left over from another screen isn't replayed.
	let seenRequest = mapView.panelRequest?.n ?? 0;
	$effect(() => {
		const r = mapView.panelRequest;
		if (!handle || !r || r.n <= seenRequest) return;
		seenRequest = r.n;
		snap = r.snap;
	});
	let section = $state<HTMLElement | null>(null);

	// keep areaHeight current (rotating the phone, the browser bars sliding)
	$effect(() => {
		const area = section?.parentElement;
		if (!area) return;
		const update = () => (areaHeight = area.clientHeight);
		update();
		const ro = new ResizeObserver(update);
		ro.observe(area);
		return () => ro.disconnect();
	});
	let body = $state<HTMLElement | null>(null);

	// Each swipeable panel starts at its default height; reset the shared state
	// on mount so a previous screen's 'full' doesn't leave the controls hidden.
	// untrack: SNAP changes whenever the page adjusts `reserveTop` (the turn banner
	// growing mid-ride), and that must not re-run this reset, or the map's
	// recenter/Report buttons would jump up to the default height while the panel
	// stays collapsed.
	$effect(() => {
		if (!handle) return;
		untrack(() => {
			mapView.panelSnap = 'default';
			mapView.panelFraction = SNAP.default;
		});
	});

	// The fixed bar (handle=false, e.g. Ride & Record) has no snap points, so measure
	// its real height and publish that; otherwise the map's recenter/Report buttons
	// keep the swipeable panel's default spot and float halfway up the screen.
	$effect(() => {
		if (handle || !section) return;
		const el = section;
		const container = el.parentElement;
		if (!container) return;
		const update = () => {
			if (!container.clientHeight) return;
			mapView.panelSnap = 'default';
			mapView.panelFraction = el.offsetHeight / container.clientHeight;
			// and keep toasts above the bar instead of on top of its buttons
			toast.lift = el.offsetHeight;
		};
		update();
		// re-measure when the bar changes size (e.g. the "No GPS here" note appears)
		const ro = new ResizeObserver(update);
		ro.observe(el);
		ro.observe(container);
		return () => {
			ro.disconnect();
			toast.lift = 0;
		};
	});

	// Live height as a fraction (0–1) of the container. Null = use the snap
	// state's value (CSS transitions it); a number = follow the finger mid-drag.
	let dragFrac = $state<number | null>(null);
	let dragging = $state(false); // true once the move threshold is crossed
	let armed = false; // pointer is down and we're watching for a drag
	let moved = false; // the pointer moved far enough to count as a drag

	let startY = 0;
	let startFrac = 0;
	let lastY = 0;
	let lastT = 0;
	let velocity = 0; // fraction per ms, +down / −up
	let activeEl: HTMLElement | null = null;

	// A drag only begins after the pointer moves this far (px), so a plain tap
	// on the handle — or a tap on a link inside the body — is never hijacked.
	const MOVE_THRESHOLD = 6;

	const containerHeight = () => section?.parentElement?.clientHeight ?? window.innerHeight;

	const currentFrac = $derived(dragFrac ?? SNAP[snap]);

	// Publish sheet state to the shared map store so the map controls can sit
	// just above the panel and hide when it's full. Only the swipeable panels
	// (handle=true) publish here; the fixed bar (handle=false) publishes its measured height above.
	$effect(() => {
		if (handle) mapView.panelSnap = snap;
	});
	$effect(() => {
		if (handle) mapView.panelFraction = currentFrac;
	});

	function onHandlePointerDown(e: PointerEvent) {
		if (!handle) return;
		armed = true;
		moved = false;
		startFrac = SNAP[snap];
		startY = lastY = e.clientY;
		lastT = e.timeStamp;
		velocity = 0;
		activeEl = e.currentTarget as HTMLElement;
	}

	function onPointerMove(e: PointerEvent) {
		if (!armed) return;
		const movedPx = Math.abs(e.clientY - startY);
		// Promote to a real drag only once past the threshold; capture the
		// pointer then so the rest of the gesture tracks even off the element.
		if (!dragging) {
			if (movedPx < MOVE_THRESHOLD) return;
			dragging = true;
			moved = true;
			dragFrac = startFrac;
			activeEl?.setPointerCapture(e.pointerId);
		}
		const h = containerHeight();
		// Dragging up (clientY decreases) grows the panel.
		const delta = (startY - e.clientY) / h;
		dragFrac = Math.min(SNAP.full, Math.max(SNAP.collapsed, startFrac + delta));

		const dt = e.timeStamp - lastT || 1;
		velocity = (e.clientY - lastY) / h / dt; // + when moving down
		lastY = e.clientY;
		lastT = e.timeStamp;
	}

	function endDrag() {
		if (!armed) return;
		armed = false;
		if (dragging) {
			dragging = false;
			snap = resolveSnap(dragFrac ?? SNAP[snap], velocity);
			dragFrac = null; // hand back to CSS transition toward the snap height
		}
		activeEl = null;
	}

	/** Pick the snap state from the released height and flick velocity. */
	function resolveSnap(frac: number, v: number): SnapState {
		const idx = ORDER.indexOf(snap);
		// A decisive flick jumps one step in its direction.
		const FLICK = 0.0016; // fraction per ms
		if (v < -FLICK) return ORDER[Math.min(ORDER.length - 1, idx + 1)]; // flick up
		if (v > FLICK) return ORDER[Math.max(0, idx - 1)]; // flick down
		// Otherwise snap to the nearest height.
		let nearest: SnapState = 'default';
		let best = Infinity;
		for (const s of ORDER) {
			const d = Math.abs(SNAP[s] - frac);
			if (d < best) {
				best = d;
				nearest = s;
			}
		}
		return nearest;
	}

	// Swipe down inside the body collapses the panel, but only when the body is
	// already scrolled to the top — otherwise the gesture scrolls content.
	// Attached imperatively (not as markup handlers) since the body is a plain
	// scroll container, not an interactive control — the handle is the a11y path.
	function onBodyPointerDown(e: PointerEvent) {
		if (!handle || !body || body.scrollTop > 0) return;
		onHandlePointerDown(e);
	}

	$effect(() => {
		const el = body;
		if (!el || !handle) return;
		el.addEventListener('pointerdown', onBodyPointerDown);
		el.addEventListener('pointermove', onPointerMove);
		el.addEventListener('pointerup', endDrag);
		el.addEventListener('pointercancel', endDrag);
		return () => {
			el.removeEventListener('pointerdown', onBodyPointerDown);
			el.removeEventListener('pointermove', onPointerMove);
			el.removeEventListener('pointerup', endDrag);
			el.removeEventListener('pointercancel', endDrag);
		};
	});

	function cycle() {
		// A click is synthesised after a handle pointerup; if that gesture was
		// actually a drag, don't also step the snap state.
		if (moved) {
			moved = false;
			return;
		}
		// Tapping the handle steps up, wrapping from full back to collapsed.
		const idx = ORDER.indexOf(snap);
		snap = ORDER[(idx + 1) % ORDER.length];
	}
</script>

<section
	bind:this={section}
	class="panel"
	class:dragging
	class:sheet={handle}
	style={handle ? `height: ${currentFrac * 100}%` : ''}
>
	{#if handle}
		<button
			type="button"
			class="handle-btn"
			aria-label="Resize panel"
			onpointerdown={onHandlePointerDown}
			onpointermove={onPointerMove}
			onpointerup={endDrag}
			onpointercancel={endDrag}
			onclick={cycle}
		>
			<span class="handle" aria-hidden="true"></span>
		</button>
	{/if}
	<div bind:this={body} class="body">
		{@render children()}
	</div>
</section>

<style>
	.panel {
		position: absolute;
		bottom: 0;
		left: 0;
		right: 0;
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-top: 1.5px solid var(--border-strong);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		z-index: 10;
	}
	/* Non-draggable (handle=false): keep the original auto-height behaviour. */
	.panel:not(.sheet) {
		max-height: 55%;
	}
	/* Draggable sheet: height is driven by the snap state / live drag. */
	.panel.sheet {
		max-height: 94%;
		transition: height 0.28s cubic-bezier(0.22, 1, 0.36, 1);
		touch-action: none; /* let us own the vertical gesture */
	}
	.panel.sheet.dragging {
		transition: none; /* follow the finger 1:1 while dragging */
	}
	.handle-btn {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		padding: var(--sp-2) 0 var(--sp-1);
		border: none;
		background: none;
		cursor: grab;
		touch-action: none;
	}
	.handle-btn:active {
		cursor: grabbing;
	}
	.handle {
		width: 72px;
		height: 4px;
		border-radius: 2px;
		background: var(--border-strong);
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: var(--sp-2) var(--sp-4) var(--sp-4);
	}
</style>
