<script lang="ts">
	// The study task, floating under the header for participants only
	// (src/lib/stores/study.svelte.ts). Once the report has been undone, it shows
	// the completion code to enter on CloudResearch Connect.
	import { ClipboardList, ChevronDown, ChevronUp } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { study } from '#lib/stores/study.svelte.ts';

	let copied = $state(false);
	const onMap = $derived(page.url.pathname.startsWith('/map'));
	// On the map the task is open at the top. Anywhere else (Profile → Reported
	// hazards in the old UI) it would cover what the participant needs to tap, so
	// there it's a closed bar above the tab bar that they can open to reread.
	let hiddenOnMap = $state(false);
	let hiddenElsewhere = $state(true);
	const hidden = $derived(onMap ? hiddenOnMap : hiddenElsewhere);
	function toggle() {
		if (onMap) hiddenOnMap = !hiddenOnMap;
		else hiddenElsewhere = !hiddenElsewhere;
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(study.code);
			copied = true;
		} catch {
			// no clipboard access: the code is on screen to copy by hand
		}
	}
</script>

{#if study.participant}
	<section
		class="study"
		class:done={study.participant.done}
		class:docked={!onMap && !study.participant.done}
		aria-label="Study task"
	>
		{#if study.participant.done}
			<h2>Task complete, thank you!</h2>
			<p class="small">Your completion code:</p>
			<button type="button" class="code" onclick={copy}>{study.code}</button>
			{#if copied}<p class="small">Copied</p>{/if}
			<p class="small">Tap the button to finish, or enter this code on CloudResearch Connect.</p>
			<a class="primary" href={study.returnUrl}>Return to CloudResearch Connect</a>
		{:else}
			<button type="button" class="head" onclick={toggle}>
				<ClipboardList size={18} />
				<h2>Your task</h2>
				{#if hidden}<ChevronDown size={18} />{:else}<ChevronUp size={18} />{/if}
			</button>
			{#if !hidden}
				<ol>
					<li>Tap <b>Report</b> on the map and report the hazard at your current location.</li>
					<li>
						Right after, you notice you put it in the wrong place. <b>Remove your report</b>.
					</li>
				</ol>
				<p class="small">Please be as quick and accurate as you can.</p>
				{#if !onMap}
					<a class="primary" href={resolve('/map')}>Go to the map</a>
				{/if}
			{/if}
		{/if}
	</section>
{/if}

<style>
	.study {
		position: absolute;
		top: calc(var(--header-h) + var(--safe-top) + var(--sp-2));
		left: var(--sp-3);
		right: var(--sp-3);
		z-index: 25;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-3);
		border: 1.5px solid var(--accent);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.study.docked {
		top: auto;
		bottom: calc(var(--tabbar-h) + var(--safe-bottom) + var(--sp-2));
	}
	.study.done {
		z-index: 40;
	}
	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: 0;
		border: none;
		background: none;
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.head h2 {
		flex: 1;
		text-align: left;
	}
	h2 {
		margin: 0;
		font-size: var(--fs-md);
	}
	ol {
		margin: 0;
		padding-left: 1.3em;
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
	.small {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.primary {
		display: block;
		padding: var(--sp-3);
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 700;
		text-align: center;
		text-decoration: none;
	}
	/* big enough to read off and type into CloudResearch Connect; tap copies it */
	.code {
		padding: var(--sp-2);
		border: 1.5px dashed var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		font-family: monospace;
		font-size: var(--fs-xl);
		font-weight: 700;
		letter-spacing: 0.1em;
		cursor: pointer;
	}
</style>
