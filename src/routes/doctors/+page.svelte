<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);

	function carryEmail(event: MouseEvent & { currentTarget: EventTarget & HTMLAnchorElement }) {
		const formEl = event.currentTarget.closest('form');
		const field = formEl instanceof HTMLFormElement ? formEl.elements.namedItem('email') : null;
		const value = field instanceof HTMLInputElement ? field.value.trim() : '';
		event.currentTarget.href =
			value && value.length <= 120 ? `/doctors/forgot?email=${encodeURIComponent(value)}` : '/doctors/forgot';
	}
</script>

<AuthShell
	role="doctor"
	solo
	title="Doctor sign in"
	intro="Sign in to your private patient management workspace."
>
	<form
		method="POST"
		class="space-y-2"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					busy = false;
				}
			};
		}}
	>
		<label class="block text-sm font-semibold text-ink" for="email">Clinic email</label>
		<input
			class="field"
			id="email"
			name="email"
			type="email"
			autocomplete="username"
			required
			value={form?.email ?? ''}
		/>
		<label class="block pt-2 text-sm font-semibold text-ink" for="password">Password</label>
		<PasswordField id="password" name="password" autocomplete="current-password" required />
		<p class="text-right text-sm">
			<a
				class="inline-flex min-h-9 items-center font-semibold text-brand hover:underline pointer-coarse:min-h-11"
				href="/doctors/forgot"
				onclick={carryEmail}
			>
				Forgot password?
			</a>
		</p>
		{#if data.notice}<p class="text-sm text-brand">{data.notice}</p>{/if}
		{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
		<div class="pt-3">
			<button class="btn btn-block" type="submit" disabled={busy}>
				{busy ? 'Signing in…' : 'Sign in'}
			</button>
		</div>
	</form>
	{#snippet footer()}
		Clinician access only. Patient records are stored privately for your practice.
	{/snippet}
</AuthShell>
