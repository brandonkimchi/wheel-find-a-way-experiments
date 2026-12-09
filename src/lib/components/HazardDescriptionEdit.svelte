<script lang="ts">
	// The reporter changing what their hazard report says (the hazard card on the
	// map, and Profile → Reported hazards).
	import {
		DESCRIPTION_MAX,
		DESCRIPTION_MIN,
		updateHazardDescription,
		type Hazard
	} from '#lib/services/hazards.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	interface Props {
		hazard: Hazard;
		/** called with the new text once it's saved */
		onsaved: (description: string) => void;
		oncancel: () => void;
	}

	let { hazard, onsaved, oncancel }: Props = $props();

	// starts from what the report says now (read once: this is an edit box)
	// svelte-ignore state_referenced_locally
	let text = $state(hazard.description);
	let saving = $state(false);
	const ok = $derived(text.trim().length >= DESCRIPTION_MIN);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!ok) return;
		saving = true;
		try {
			await updateHazardDescription(hazard.id, text);
			onsaved(text.trim());
			hazards.refresh(); // the pin's label shows the description
			toast.show('Description updated');
		} catch (err) {
			console.error('Description update failed:', err);
			toast.show('Could not save the description — try again');
		} finally {
			saving = false;
		}
	}
</script>

<form class="edit" onsubmit={save}>
	<label for="edit-desc-{hazard.id}">Description</label>
	<textarea
		id="edit-desc-{hazard.id}"
		bind:value={text}
		maxlength={DESCRIPTION_MAX}
		rows="3"
		disabled={saving}></textarea>
	<div class="row">
		<small>{ok ? `${text.length}/${DESCRIPTION_MAX}` : 'Add a few words'}</small>
		<button type="button" class="btn" disabled={saving} onclick={oncancel}>Cancel</button>
		<button type="submit" class="btn primary" disabled={saving || !ok}>
			{saving ? 'Saving…' : 'Save'}
		</button>
	</div>
</form>

<style>
	.edit {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
	label {
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	textarea {
		width: 100%;
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		/* 16px stops iOS zooming in on focus */
		font-size: 16px;
		resize: vertical;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	small {
		flex: 1;
		color: var(--text-muted);
	}
	.btn {
		min-height: 36px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		cursor: pointer;
	}
	.btn.primary {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.btn:disabled {
		opacity: 0.6;
	}
</style>
