<script lang="ts">
	// Report flow: pick a type → take a photo (required) → optional description → Report.
	// The description has a visible label, an example for the chosen type, and one-tap
	// phrases: at the presentation people asked for "a description on hazards" without
	// noticing the unlabelled box that was already there.
	// The photo came out of usability testing: text alone didn't say what the hazard
	// was or how bad, and a photo lets other riders check it for themselves.
	// The report is pinned where the rider is (or the map centre without GPS).
	import { Camera, X } from '@lucide/svelte';
	import {
		deleteHazard,
		DESCRIPTION_MAX,
		DESCRIPTION_MIN,
		HAZARD_KINDS,
		ReportError,
		reportHazard,
		type HazardKind,
		type ReportStep
	} from '#lib/services/hazards.ts';
	import { isJpgOrPng, PHOTO_ACCEPT, PHOTO_TYPE_MESSAGE } from '#lib/photos.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { network } from '#lib/stores/network.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import type { LngLat } from '#lib/types.ts';
	import { reportTimer, UNDO_MS } from '#lib/usability.ts';

	interface Props {
		open?: boolean;
		/** where to pin the report, read when it's sent */
		at: () => LngLat | null;
	}

	let { open = $bindable(false), at }: Props = $props();

	let kind = $state<HazardKind | null>(null);
	let description = $state('');
	let sending = $state(false);
	/** what sending is doing right now, for the button label */
	let step = $state<ReportStep | null>(null);
	/** why the last attempt failed, shown in the sheet (the form is kept for a retry) */
	let failure = $state<string | null>(null);
	let photo = $state<File | null>(null);
	/** local preview of `photo` (an object URL, released when replaced or closed) */
	let preview = $state<string | null>(null);

	const chosen = $derived(HAZARD_KINDS.find((k) => k.kind === kind));

	/** Plain-words reason a report didn't go through, and what to do about it. */
	function explain(e: unknown): string {
		if (!network.online) {
			return "You're offline. Your photo and note are kept — tap Report again when you have signal.";
		}
		const step = e instanceof ReportError ? e.step : 'save';
		const cause = e instanceof ReportError ? e.cause : e;
		const message =
			cause instanceof Error
				? cause.message
				: String((cause as { message?: string })?.message ?? '');
		if (step === 'guest')
			return "Couldn't start reporting. Check your signal and tap Report again.";
		if (step === 'photo') return "Couldn't read that photo. Retake it and try again.";
		if (step === 'upload') {
			return 'The photo didn’t upload — the signal may be weak. Tap Report to try again.';
		}
		if (/fetch|network|load failed/i.test(message)) {
			return "Couldn't reach the server — check your signal and tap Report again.";
		}
		return 'The report didn’t save. Tap Report to try again.';
	}

	function setPhoto(file: File | null) {
		failure = null;
		if (preview) URL.revokeObjectURL(preview);
		photo = file;
		preview = file ? URL.createObjectURL(file) : null;
	}

	function onPhoto(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0] ?? null;
		e.currentTarget.value = ''; // so picking the same photo again still fires
		if (!file) return;
		if (!isJpgOrPng(file)) return toast.show(PHOTO_TYPE_MESSAGE, 3000);
		setPhoto(file);
	}

	/** a description is required: at least a few characters (a quick phrase is enough) */
	const described = $derived(description.trim().length >= DESCRIPTION_MIN);

	const hasPhrase = (phrase: string) => description.toLowerCase().includes(phrase.toLowerCase());

	/** Tap a quick phrase to add it to the description; tap it again to take it out. */
	function togglePhrase(phrase: string) {
		failure = null;
		if (hasPhrase(phrase)) {
			const at = description.toLowerCase().indexOf(phrase.toLowerCase());
			description = (description.slice(0, at) + description.slice(at + phrase.length))
				.replace(/\.\s*\./g, '.') // "A. . B" → "A. B"
				.replace(/^[\s.]+|[\s.]+$/g, ''); // no stray dots at either end
			return;
		}
		const now = description.trim();
		const next = now ? `${now.replace(/\.$/, '')}. ${phrase}` : phrase;
		if (next.length > DESCRIPTION_MAX) return toast.show('The description is full');
		description = next;
	}

	function close() {
		if (open) reportTimer.cancelled();
		open = false;
		kind = null;
		description = '';
		setPhoto(null);
		failure = null;
	}

	// Anyone can report, logged in or not: a guest gets a guest session when they
	// send (auth.ensureRider), so the report is theirs and Undo works for them too.
	function pick(k: HazardKind) {
		kind = k;
	}

	async function send() {
		const where = at();
		if (!kind) return;
		// TEMPORARY (usability study): the photo is optional
		if (!described) return toast.show('Add a short description first');
		if (!where) return toast.show('Waiting for your location…');
		sending = true;
		failure = null;
		try {
			// close() clears the form, so keep what was sent before calling it
			const sentKind = kind;
			const sentDescription = description.trim();
			try {
				await auth.ensureRider();
			} catch (e) {
				throw new ReportError('guest', e);
			}
			const { id, photo_url } = await reportHazard(
				sentKind,
				sentDescription,
				where,
				photo,
				(s) => (step = s)
			);
			const now = new Date().toISOString();
			reportTimer.sent(id, sentKind);
			close();
			hazards.reported({
				id,
				user_id: auth.user?.id ?? '',
				kind: sentKind,
				description: sentDescription,
				photo_url,
				lng: where[0],
				lat: where[1],
				created_at: now,
				yes_votes: 0,
				no_votes: 0,
				last_seen_at: now,
				active: true
			});
			// Wrong type or wrong spot? One tap takes it back before anyone acts on it.
			// If Navigate picked the report up for its reroute card (it clears
			// justReported when it does), the card offers Undo instead, and the toast
			// waits until Reroute / Keep going is chosen.
			setTimeout(() => {
				if (hazards.justReported?.id !== id) return;
				hazards.justReported = null;
				toast.show('Reported. Other riders will see this.', UNDO_MS, {
					label: 'Undo',
					onclick: () => undo(id)
				});
			}, 0);
		} catch (e) {
			console.error('Report failed:', e);
			// keep the sheet open with the photo and note, and say what went wrong
			failure = explain(e);
		} finally {
			sending = false;
			step = null;
		}
	}

	/** Take back a report you just sent. */
	async function undo(id: string) {
		try {
			await deleteHazard(id);
			hazards.withdrawn(id);
			toast.show('Report removed');
			reportTimer.undone(id, 'toast');
		} catch (e) {
			console.error('Undo failed:', e);
			toast.show('Could not remove the report — delete it under Profile → Reported hazards', 4000);
		}
	}
</script>

{#if open}
	<div class="backdrop" role="presentation" onclick={close}></div>
	<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="report-title">
		{#if !chosen}
			<div class="head">
				<h2 id="report-title">Report</h2>
				<button class="close" type="button" aria-label="Close" onclick={close}>
					<X size={22} />
				</button>
			</div>
			<div class="grid">
				{#each HAZARD_KINDS as t (t.kind)}
					<button type="button" class="type" onclick={() => pick(t.kind)}>
						<span class="tile"><t.icon size={28} /></span>
						{t.label}
					</button>
				{/each}
			</div>
		{:else}
			<h2 id="report-title" class="detail-title">
				<chosen.icon size={20} /> Report {chosen.label}
			</h2>
			<!-- capture: phones open the back camera straight away; laptops pick a file -->
			<label class="photo" class:has={preview}>
				<input
					class="visually-hidden"
					type="file"
					accept={PHOTO_ACCEPT}
					capture="environment"
					disabled={sending}
					onchange={onPhoto}
				/>
				{#if preview}
					<img src={preview} alt="Your photo of the {chosen.label.toLowerCase()}" />
					<span class="retake"><Camera size={16} /> Retake</span>
				{:else}
					<Camera size={28} />
					<span>Take a photo <small>(optional)</small></span>
				{/if}
			</label>
			<div class="desc-head">
				<label for="hazard-desc">Describe it <small>(required)</small></label>
				<small aria-hidden="true">{description.length}/{DESCRIPTION_MAX}</small>
			</div>
			{#if chosen.phrases.length}
				<div class="phrases" role="group" aria-label="Quick descriptions">
					{#each chosen.phrases as phrase (phrase)}
						<button
							type="button"
							class="phrase"
							class:on={hasPhrase(phrase)}
							aria-pressed={hasPhrase(phrase)}
							disabled={sending}
							onclick={() => togglePhrase(phrase)}
						>
							{phrase}
						</button>
					{/each}
				</div>
			{/if}
			<textarea
				id="hazard-desc"
				placeholder={chosen.hint}
				maxlength={DESCRIPTION_MAX}
				rows="2"
				disabled={sending}
				bind:value={description}></textarea>
			{#if !failure && !sending && !described}
				<!-- why Report is greyed out -->
				<p class="needed">Add a short description — a quick phrase above is enough.</p>
			{/if}
			{#if failure}
				<p class="failure" role="alert">{failure}</p>
			{/if}
			<div class="buttons">
				<button type="button" class="btn primary" disabled={sending || !described} onclick={send}>
					{#if !sending}
						{failure ? 'Try again' : 'Report'}
					{:else if step === 'save'}
						Sending…
					{:else}
						Uploading photo…
					{/if}
				</button>
				<button type="button" class="btn" onclick={close}>Cancel</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		background: rgb(18 26 22 / 0.35);
		z-index: 30;
	}
	.sheet {
		position: absolute;
		left: var(--sp-3);
		right: var(--sp-3);
		bottom: var(--sp-3);
		padding: var(--sp-4);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--shadow);
		z-index: 31;
		/* never taller than the map; scroll inside on a short phone */
		max-height: calc(100% - var(--sp-3) * 2);
		overflow-y: auto;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--sp-3);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-md);
	}
	.close {
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border: none;
		background: none;
		cursor: pointer;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--sp-3) var(--sp-2);
	}
	.type {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--sp-1);
		padding: 0;
		border: none;
		background: none;
		font-size: var(--fs-xs);
		font-weight: 600;
		cursor: pointer;
	}
	.tile {
		width: 60px;
		height: 60px;
		display: grid;
		place-items: center;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.type:active .tile {
		background: var(--surface-2);
	}
	.detail-title {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-bottom: var(--sp-3);
	}
	.photo {
		position: relative;
		height: 150px;
		margin-bottom: var(--sp-3);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-1);
		border: 1.5px dashed var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-weight: 700;
		cursor: pointer;
		overflow: hidden;
	}
	.photo small {
		color: var(--text-muted);
		font-weight: 500;
	}
	.photo.has {
		border-style: solid;
	}
	.photo img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.retake {
		position: absolute;
		right: var(--sp-2);
		bottom: var(--sp-2);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px var(--sp-2);
		border-radius: 999px;
		background: rgb(0 0 0 / 0.6);
		color: #fff;
		font-size: var(--fs-xs);
	}
	.photo:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* "Describe it (optional)" with the character count on the right */
	.desc-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: var(--sp-2);
		font-weight: 700;
	}
	.desc-head small {
		color: var(--text-muted);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	/* one-tap phrases: a single row that scrolls sideways, so the sheet stays short */
	.phrases {
		display: flex;
		gap: var(--sp-2);
		margin-bottom: var(--sp-2);
		padding-bottom: 2px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.phrases::-webkit-scrollbar {
		display: none;
	}
	.phrase {
		flex: none;
		min-height: 36px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}
	.phrase.on {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.phrase:disabled {
		opacity: 0.6;
	}
	textarea {
		width: 100%;
		padding: var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		font: inherit;
		resize: none;
	}
	.needed {
		margin: var(--sp-2) 0 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.failure {
		margin: var(--sp-2) 0 0;
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--danger) 10%, var(--surface));
		color: var(--danger);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.buttons {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-2);
		margin-top: var(--sp-3);
	}
	.btn {
		min-height: 44px;
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-weight: 700;
		cursor: pointer;
	}
	.btn.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
	}
	.btn:disabled {
		opacity: 0.6;
	}
</style>
