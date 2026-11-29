<script lang="ts">
	import AuthShell from '#lib/components/AuthShell.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<AuthShell role={data.role} title="Choose a new password" intro={data.valid ? 'Use at least 8 characters. This signs you out of other sessions.' : ''}>
	{#if !data.valid}
		<p class="text-sm">This reset link is invalid or has expired.</p>
	{:else}
		<form method="POST" class="space-y-2">
			<label class="block text-sm font-semibold" for="password">New password</label>
			<input class="field" id="password" name="password" type="password" autocomplete="new-password" minlength="8" required />
			<label class="block pt-2 text-sm font-semibold" for="confirm">Confirm password</label>
			<input class="field" id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="8" required />
			{#if form?.message}<p class="text-sm text-red-700" role="alert">{form.message}</p>{/if}
			<div class="pt-3"><button class="btn btn-block" type="submit">Update password</button></div>
		</form>
	{/if}
	{#snippet footer()}
		{#if !data.valid}
			<p><a class="font-semibold text-brand" href="/login/forgot">Request a patient link</a></p>
			<p class="mt-2"><a class="font-semibold text-brand" href="/doctors/login/forgot">Request a clinic link</a></p>
		{:else if data.role === 'doctor'}
			<a class="font-semibold text-brand" href="/doctors/login/forgot">Request a new link</a>
		{:else}
			<a class="font-semibold text-brand" href="/login/forgot">Request a new link</a>
		{/if}
	{/snippet}
</AuthShell>
