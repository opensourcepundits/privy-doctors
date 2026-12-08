<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
</script>

<AuthShell role={data.role} title="Choose a new password" intro={data.valid ? 'Use at least 8 characters. This signs you out of other sessions.' : ''}>
	{#if !data.valid}
		<p class="text-sm text-ink">This reset link is invalid or has expired.</p>
	{:else}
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
			<label class="block text-sm font-semibold text-ink" for="password">New password</label>
			<PasswordField id="password" name="password" autocomplete="new-password" minlength={8} required describedBy="reset-password-hint" />
			<p class="text-xs text-muted" id="reset-password-hint">At least 8 characters.</p>
			<label class="block pt-2 text-sm font-semibold text-ink" for="confirm">Confirm password</label>
			<PasswordField id="confirm" name="confirm" autocomplete="new-password" minlength={8} required />
			{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
			<div class="pt-3">
				<button class="btn btn-block" type="submit" disabled={busy}>
					{busy ? 'Updating password…' : 'Update password'}
				</button>
			</div>
		</form>
	{/if}
	{#snippet footer()}
		{#if !data.valid}
			<p><a class="font-semibold text-brand hover:underline" href="/login/forgot">Request a patient link</a></p>
			<p class="mt-2"><a class="font-semibold text-brand hover:underline" href="/doctors/login/forgot">Request a clinic link</a></p>
		{:else if data.role === 'doctor'}
			<a class="font-semibold text-brand hover:underline" href="/doctors/login/forgot">Request a new link</a>
		{:else}
			<a class="font-semibold text-brand hover:underline" href="/login/forgot">Request a new link</a>
		{/if}
	{/snippet}
</AuthShell>
