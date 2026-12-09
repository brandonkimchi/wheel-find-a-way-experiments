<script lang="ts">
	// Set a new password. The reset email links here; Supabase reads the one-time
	// login from the link and signs you in, then you choose the new password.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AuthForm from '#lib/components/AuthForm.svelte';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	let password = $state('');
	let confirm = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);

	// An expired or already-used link comes back as #error=…&error_code=otp_expired
	const linkError = (() => {
		const params = new URLSearchParams(location.hash.slice(1));
		if (!params.get('error')) return null;
		return params.get('error_code') === 'otp_expired'
			? 'This reset link has expired or was already used.'
			: (params.get('error_description')?.replace(/\+/g, ' ') ?? 'This reset link is not valid.');
	})();

	async function save() {
		if (!supabase) return;
		if (password.length < 6) return (error = 'Password must be at least 6 characters.');
		if (password !== confirm) return (error = "Passwords don't match.");
		busy = true;
		error = null;
		const res = await supabase.auth.updateUser({ password });
		busy = false;
		if (res.error) {
			error =
				res.error.code === 'same_password'
					? 'Choose a password different from your old one.'
					: 'Could not change your password. Request a new link and try again.';
			return;
		}
		toast.show('Password changed');
		await goto(resolve('/profile'), { replaceState: true });
	}
</script>

{#if !supabase}
	<p class="note">Accounts are not set up yet.</p>
{:else if linkError || (auth.ready && !auth.member)}
	<div class="note">
		<h2>Link not valid</h2>
		<p>
			{linkError ?? 'Open the link from your reset email on this device, or request a new one.'}
		</p>
		<a href={resolve('/forgot')}>Send a new link</a>
	</div>
{:else if !auth.ready}
	<p class="note">Checking your link…</p>
{:else}
	<AuthForm submitLabel="Save new password" {busy} {error} onsubmit={save}>
		<p class="intro">Choose a new password for <strong>{auth.user?.email}</strong>.</p>
		<!-- lets password managers save the new password against the right account -->
		<input
			class="visually-hidden"
			type="email"
			autocomplete="username"
			value={auth.user?.email ?? ''}
			readonly
			tabindex="-1"
			aria-hidden="true"
		/>
		<label class="visually-hidden" for="password">New password</label>
		<input
			id="password"
			type="password"
			placeholder="New password"
			autocomplete="new-password"
			required
			bind:value={password}
		/>
		<label class="visually-hidden" for="confirm">Confirm new password</label>
		<input
			id="confirm"
			type="password"
			placeholder="Confirm new password"
			autocomplete="new-password"
			required
			bind:value={confirm}
		/>

		{#snippet footer()}
			<a href={resolve('/login')}>Back to login</a>
		{/snippet}
	</AuthForm>
{/if}

<style>
	.intro {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
		text-align: center;
	}
	.note {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-3);
		margin: 0;
		padding: var(--sp-5);
		text-align: center;
		color: var(--text-muted);
	}
	.note h2 {
		margin: 0;
		color: var(--text);
	}
	.note p {
		margin: 0;
	}
	.note a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
