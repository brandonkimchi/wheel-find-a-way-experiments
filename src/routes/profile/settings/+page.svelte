<script lang="ts">
	// Settings — profile photo, username, navigation preferences, and logging out.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Camera, ChevronLeft, LogOut } from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import {
		deleteAccount,
		removeAvatar,
		setAvatar,
		setUsername,
		USERNAME_RULE
	} from '#lib/services/account.ts';
	import { isJpgOrPng, PHOTO_ACCEPT, PHOTO_TYPE_MESSAGE } from '#lib/photos.ts';
	import { clearRecentPlaces } from '#lib/services/places.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { navSettings } from '#lib/stores/navSettings.svelte.ts';

	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	let photoBusy = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);

	let username = $state('');
	let nameBusy = $state(false);
	let nameError = $state<string | null>(null);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	// start the field from the current username once it has loaded
	$effect(() => {
		if (auth.profile && !username) username = auth.profile.username;
	});

	const nameChanged = $derived(
		!!auth.profile && username.trim() !== '' && username.trim() !== auth.profile.username
	);

	async function pickPhoto(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = ''; // so picking the same file again still triggers
		if (!file) return;
		if (!isJpgOrPng(file)) return toast.show(PHOTO_TYPE_MESSAGE, 3000);
		photoBusy = true;
		try {
			await setAvatar(file);
			toast.show('Photo updated');
		} catch (err) {
			console.error('Photo upload failed:', err);
			toast.show('Could not update your photo');
		} finally {
			photoBusy = false;
		}
	}

	async function clearPhoto() {
		photoBusy = true;
		try {
			await removeAvatar();
		} catch (err) {
			console.error('Removing photo failed:', err);
			toast.show('Could not remove your photo');
		} finally {
			photoBusy = false;
		}
	}

	async function saveName() {
		const name = username.trim();
		nameError = USERNAME_RULE.test(name) ? null : 'Use 3–20 letters, numbers, dots or underscores.';
		if (nameError) return;
		nameBusy = true;
		try {
			await setUsername(name);
			toast.show('Username updated');
		} catch (err) {
			if ((err as Error).message === 'taken') nameError = 'That username is taken.';
			else {
				console.error('Username change failed:', err);
				toast.show('Could not change your username');
			}
		} finally {
			nameBusy = false;
		}
	}

	function setPref(key: 'showParking' | 'avoidRoads' | 'autoRecord', on: boolean) {
		navSettings[key] = on;
		navSettings.save();
	}

	/** On → the map layout parks the rider at SUTD; off → back to real GPS. */
	function setSimulate(on: boolean) {
		navSettings.simulate = on;
		navSettings.save();
		if (!on) location.startGps();
		toast.show(on ? 'Simulate ride on — rides start at SUTD' : 'Simulate ride off');
	}

	async function clearHistory() {
		if (!confirm('Clear all your recent places? This can’t be undone.')) return;
		try {
			await clearRecentPlaces();
			toast.show('Recent places cleared');
		} catch (err) {
			console.error('Clearing history failed:', err);
			toast.show('Could not clear your recent places');
		}
	}

	let deleting = $state(false);
	async function removeAccount() {
		if (
			!confirm(
				'Delete your account?\n\nThis permanently deletes your profile, photo, rides, planned routes, reviews, hazard reports, bookmarks, follows and history. It can’t be undone.'
			)
		)
			return;
		deleting = true;
		try {
			await deleteAccount();
			toast.show('Your account was deleted');
			await goto(resolve('/'), { replaceState: true });
		} catch (err) {
			console.error('Deleting account failed:', err);
			toast.show('Could not delete your account');
			deleting = false;
		}
	}

	async function logOut() {
		await auth.signOut();
		await goto(resolve('/login'), { replaceState: true });
	}
</script>

<div class="page">
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={() => goto(resolve('/profile'))}>
			<ChevronLeft size={26} />
		</button>
	</div>

	{#if auth.member}
		<div class="scroll">
			<section>
				<h3>Profile photo</h3>
				<div class="photo-row">
					<Avatar url={auth.profile?.avatar_url} size={72} stroke={1.2} />
					<div class="photo-actions">
						<button
							type="button"
							class="btn"
							disabled={photoBusy}
							onclick={() => fileInput?.click()}
						>
							<Camera size={18} />
							{photoBusy ? 'Saving…' : auth.profile?.avatar_url ? 'Change photo' : 'Add photo'}
						</button>
						{#if auth.profile?.avatar_url}
							<button type="button" class="link" disabled={photoBusy} onclick={clearPhoto}>
								Remove
							</button>
						{/if}
					</div>
					<input
						bind:this={fileInput}
						class="visually-hidden"
						type="file"
						accept={PHOTO_ACCEPT}
						tabindex="-1"
						aria-hidden="true"
						onchange={pickPhoto}
					/>
				</div>
			</section>

			<section>
				<h3><label for="username">Username</label></h3>
				<div class="name-row">
					<input
						id="username"
						autocomplete="username"
						autocapitalize="none"
						maxlength="20"
						bind:value={username}
					/>
					<button type="button" class="btn" disabled={!nameChanged || nameBusy} onclick={saveName}>
						{nameBusy ? 'Saving…' : 'Save'}
					</button>
				</div>
				{#if nameError}<p class="error" role="alert">{nameError}</p>{/if}
			</section>

			<section>
				<h3>Navigation</h3>
				<label class="setting">
					<span>Show nearby bicycle parking at destination</span>
					<input
						type="checkbox"
						role="switch"
						checked={navSettings.showParking}
						onchange={(e) => setPref('showParking', e.currentTarget.checked)}
					/>
				</label>
				<label class="setting">
					<span>
						Prefer park connectors, avoid roads
						<small>Puts routes with the most riding on PCN and paths first</small>
					</span>
					<input
						type="checkbox"
						role="switch"
						checked={navSettings.avoidRoads}
						onchange={(e) => setPref('avoidRoads', e.currentTarget.checked)}
					/>
				</label>
				<label class="setting">
					<span>
						Record route
						<small>Start recording the ride automatically when navigation starts</small>
					</span>
					<input
						type="checkbox"
						role="switch"
						checked={navSettings.autoRecord}
						onchange={(e) => setPref('autoRecord', e.currentTarget.checked)}
					/>
				</label>
			</section>

			<section class="demo">
				<h3>Demo</h3>
				<label class="setting">
					<span>
						Simulate ride
						<small>
							Start at SUTD and play each route as a pretend ride, without GPS. For demos and
							presentations. Turn it off before a real ride.
						</small>
					</span>
					<input
						type="checkbox"
						role="switch"
						checked={navSettings.simulate}
						onchange={(e) => setSimulate(e.currentTarget.checked)}
					/>
				</label>
			</section>

			<section>
				<h3>Account</h3>
				<p class="email">Signed in as <strong>{auth.user?.email}</strong></p>
				<button type="button" class="logout" onclick={logOut}>
					<LogOut size={18} /> Log out
				</button>
			</section>

			<section>
				<h3>Your data</h3>
				<div class="data-row">
					<span>
						Recent places
						<small>Places you’ve navigated to, used for your Recent list.</small>
					</span>
					<button type="button" class="btn" onclick={clearHistory}>Clear</button>
				</div>
				<div class="data-row">
					<span>
						Delete account
						<small>Permanently removes your account and everything you’ve added.</small>
					</span>
					<button type="button" class="btn danger" disabled={deleting} onclick={removeAccount}>
						{deleting ? 'Deleting…' : 'Delete'}
					</button>
				</div>
			</section>
		</div>
	{/if}
</div>

<style>
	.page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.top {
		padding: var(--sp-2) var(--sp-1);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.icon {
		display: flex;
		padding: var(--sp-1);
		border: none;
		background: none;
		cursor: pointer;
	}
	.scroll {
		flex: 1;
		overflow-y: auto;
	}
	section {
		padding: var(--sp-4);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	h3 {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-sm);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	.photo-row {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
	}
	.photo-actions {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}
	.btn {
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		padding: 0 var(--sp-4);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-weight: 700;
		cursor: pointer;
	}
	.btn:disabled {
		opacity: 0.5;
	}
	.link {
		border: none;
		background: none;
		color: var(--danger);
		font-weight: 600;
		cursor: pointer;
	}
	.name-row {
		display: flex;
		gap: var(--sp-2);
	}
	.name-row input {
		flex: 1;
		min-width: 0;
		min-height: 40px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		font: inherit;
	}
	.error {
		margin: var(--sp-2) 0 0;
		color: var(--danger);
		font-size: var(--fs-sm);
	}
	.setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		min-height: var(--tap);
		padding: var(--sp-2) 0;
		font-weight: 600;
	}
	.setting + .setting {
		border-top: 1px solid var(--border);
	}
	/* Demo section: orange edge so it isn't mistaken for an everyday setting */
	section.demo {
		border-left: 4px solid var(--warn);
	}
	.setting small {
		display: block;
		font-weight: 400;
		font-size: var(--fs-xs);
		color: var(--text-muted);
	}
	/* checkbox drawn as an on/off switch, same as Navigation Settings on the map */
	.setting input {
		flex: none;
		appearance: none;
		width: 52px;
		height: 30px;
		margin: 0;
		border: 2px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		position: relative;
		cursor: pointer;
		transition: background 0.15s;
	}
	.setting input::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--border-strong);
		transition: transform 0.15s;
	}
	.setting input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.setting input:checked::after {
		background: var(--surface);
		transform: translateX(22px);
	}
	.setting input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.data-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		padding: var(--sp-2) 0;
		font-weight: 600;
	}
	.data-row + .data-row {
		border-top: 1px solid var(--border);
	}
	.data-row small {
		display: block;
		font-weight: 400;
		font-size: var(--fs-xs);
		color: var(--text-muted);
	}
	.btn.danger {
		border-color: var(--danger);
		color: var(--danger);
	}
	.email {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.logout {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: 0;
		border: none;
		background: none;
		color: var(--danger);
		font-weight: 700;
		cursor: pointer;
	}
</style>
