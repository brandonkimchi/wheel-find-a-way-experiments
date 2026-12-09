<script lang="ts">
	// The fields that describe a route: name, description, tags and who can see it.
	// Shared by the route page's Edit form and the Upload Recording page, so both
	// always look and behave the same. The parent owns the <form> and its buttons.
	import { Globe, Lock, Users } from '@lucide/svelte';
	import {
		DESCRIPTION_MAX,
		NAME_MAX,
		ROUTE_TAGS,
		TAGS_MAX,
		VISIBILITY,
		type RouteTag,
		type Visibility
	} from '#lib/services/routes.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	let {
		name = $bindable(),
		description = $bindable(),
		tags = $bindable(),
		visibility = $bindable()
	}: {
		name: string;
		description: string;
		tags: RouteTag[];
		visibility: Visibility;
	} = $props();

	function toggleTag(id: RouteTag) {
		if (tags.includes(id)) tags = tags.filter((t) => t !== id);
		else if (tags.length >= TAGS_MAX) toast.show(`Up to ${TAGS_MAX} tags`);
		else tags = [...tags, id];
	}
</script>

<label class="field">
	<span>Name</span>
	<input bind:value={name} maxlength={NAME_MAX} required autocomplete="off" />
</label>
<label class="field">
	<span>Description <small>(optional)</small></span>
	<textarea
		bind:value={description}
		maxlength={DESCRIPTION_MAX}
		rows="3"
		placeholder="What's it like? Shade, slopes, good stops…"></textarea>
	<small class="count">{description.length}/{DESCRIPTION_MAX}</small>
</label>
<fieldset class="tag-pick">
	<legend>Tags <small>(optional, up to {TAGS_MAX})</small></legend>
	<div class="tag-options">
		{#each ROUTE_TAGS as t (t.id)}
			<button
				type="button"
				class:on={tags.includes(t.id)}
				aria-pressed={tags.includes(t.id)}
				onclick={() => toggleTag(t.id)}
			>
				{t.label}
			</button>
		{/each}
	</div>
</fieldset>
<fieldset class="audience">
	<legend>Who can see this route</legend>
	<div class="audience-options">
		{#each VISIBILITY as v (v.value)}
			<label class:on={visibility === v.value}>
				<input
					type="radio"
					name="visibility"
					value={v.value}
					checked={visibility === v.value}
					onchange={() => (visibility = v.value)}
				/>
				{#if v.value === 'private'}<Lock size={15} />{:else if v.value === 'followers'}<Users
						size={15}
					/>{:else}<Globe size={15} />{/if}
				{v.label}
			</label>
		{/each}
	</div>
	<p class="audience-hint">{VISIBILITY.find((v) => v.value === visibility)?.hint}</p>
</fieldset>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	small {
		color: var(--text-muted);
		font-weight: 500;
	}
	.count {
		align-self: flex-end;
	}
	input,
	textarea {
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-weight: 400;
		/* 16px stops iOS zooming in on focus */
		font-size: 16px;
		resize: vertical;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: none;
		min-width: 0;
	}
	legend {
		padding: 0;
		font-size: var(--fs-sm);
	}
	.tag-pick legend {
		margin-bottom: var(--sp-1);
		font-weight: 600;
	}
	.tag-options {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}
	.tag-options button {
		min-height: 34px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 600;
		cursor: pointer;
	}
	.tag-options button.on {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.audience legend {
		margin-bottom: var(--sp-2);
		font-weight: 700;
	}
	/* segmented control: Only me | Followers | Public */
	.audience-options {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		overflow: hidden;
	}
	.audience-options label {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 40px;
		padding: 0 var(--sp-1);
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
		white-space: nowrap;
	}
	.audience-options label + label {
		border-left: 1.5px solid var(--border-strong);
	}
	.audience-options label.on {
		background: var(--accent);
		color: var(--accent-ink);
	}
	.audience-options input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.audience-options label:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -4px;
	}
	.audience-hint {
		margin: var(--sp-1) 0 0;
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
</style>
