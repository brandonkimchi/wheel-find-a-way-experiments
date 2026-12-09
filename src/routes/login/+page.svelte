<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AuthForm from '#lib/components/AuthForm.svelte';
	import { supabase } from '#lib/supabase.ts';

	let email = $state('');
	let password = $state('');
	let busy = $state(false);
	let error = $state<string | null>(supabase ? null : 'Accounts are not set up yet.');

	async function login() {
		if (!supabase) return;
		busy = true;
		error = null;
		const res = await supabase.auth.signInWithPassword({ email: email.trim(), password });
		busy = false;
		if (res.error) {
			error =
				res.error.code === 'email_not_confirmed'
					? 'Please confirm your email first. Check your inbox.'
					: 'Wrong email or password.';
			return;
		}
		await goto(resolve('/profile'), { replaceState: true });
	}
</script>

<AuthForm submitLabel="Login" {busy} {error} onsubmit={login}>
	<label class="visually-hidden" for="email">Email</label>
	<input
		id="email"
		type="email"
		placeholder="Email"
		autocomplete="email"
		required
		bind:value={email}
	/>
	<label class="visually-hidden" for="password">Password</label>
	<input
		id="password"
		type="password"
		placeholder="Password"
		autocomplete="current-password"
		required
		bind:value={password}
	/>
	<a class="forgot" href={resolve('/forgot')}>Forgot password?</a>

	{#snippet footer()}
		Don't have an account? <a href={resolve('/signup')}>Create one</a>
	{/snippet}
</AuthForm>

<style>
	.forgot {
		align-self: flex-end;
		margin-top: calc(-1 * var(--sp-1));
		color: var(--accent);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
</style>
