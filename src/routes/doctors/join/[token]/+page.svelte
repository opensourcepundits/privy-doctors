<script lang="ts">
	import { enhance } from '$app/forms';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import Select from '#lib/components/Select.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let gender = $derived(form?.gender === 'Female' || form?.gender === 'Male' ? form.gender : '');
	let busy = $state(false);
	const preview = $derived(data.preview);
</script>

<main class="scheme-doctor flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
	<div class="w-full max-w-[480px] rounded-xl border border-line bg-surface px-6 py-8 shadow-lg lg:px-10 lg:py-10">
		<p class="kicker text-brand">Clinic</p>
		<h1 class="display mt-2 text-3xl font-bold text-ink">Join as a colleague</h1>
		{#if !preview}
			<p class="mt-2 text-sm text-muted">This invite link is no longer valid. If you already created an account, sign in.</p>
			{#if form?.message}<p class="mt-4 text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
			<p class="mt-6 text-sm text-muted">
				<a class="font-semibold text-brand hover:underline" href="/doctors/login">Doctor sign in</a>
			</p>
		{:else}
			<p class="mt-2 text-sm text-muted">
				{preview.name} invited you to careOS{#if preview.specialty}, {preview.specialty}{/if}. This link opens your clinic account.
			</p>
			{#if data.signedIn}
				<p class="mt-6 text-sm text-danger-fg" role="alert">Sign out of the current account, then open this link again.</p>
				<form class="mt-4" method="POST" action="/logout">
					<button class="btn" type="submit">Sign out</button>
				</form>
			{:else}
				<form
					method="POST"
					class="mt-8 space-y-3"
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
					<div>
						<label class="block text-sm font-semibold text-ink" for="name">Name</label>
						<input class="field mt-1" id="name" name="name" autocomplete="name" required maxlength="80" value={form?.name ?? ''} placeholder="Dr. Ada Lovelace" />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="credentials">Credentials</label>
						<input class="field mt-1" id="credentials" name="credentials" required maxlength="40" value={form?.credentials ?? ''} placeholder="MD, FACC" />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="specialty">Specialty</label>
						<input class="field mt-1" id="specialty" name="specialty" required maxlength="80" value={form?.specialty ?? ''} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="gender">Gender</label>
						<Select
							class="mt-1"
							id="gender"
							name="gender"
							required
							placeholder="Choose"
							bind:value={gender}
							options={[
								{ value: 'Female', label: 'Female' },
								{ value: 'Male', label: 'Male' }
							]}
						/>
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="practice">Practice</label>
						<input class="field mt-1" id="practice" name="practice" required maxlength="160" value={form?.practice ?? preview.practice} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="location">Location</label>
						<input class="field mt-1" id="location" name="location" required maxlength="160" value={form?.location ?? preview.location} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="phone">
							Phone <span class="font-normal text-muted">(optional)</span>
						</label>
						<input class="field mt-1" id="phone" name="phone" type="tel" autocomplete="tel" maxlength="40" value={form?.phone ?? ''} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="email">Email</label>
						<input class="field mt-1" id="email" name="email" type="email" autocomplete="email" required maxlength="120" value={form?.email ?? ''} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="password">Password</label>
						<PasswordField
							class="mt-1"
							id="password"
							name="password"
							autocomplete="new-password"
							minlength={8}
							required
							describedBy="join-doc-password-hint"
						/>
						<p class="mt-1 text-xs text-muted" id="join-doc-password-hint">At least 8 characters.</p>
					</div>
					{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
					<div class="pt-1">
						<button class="btn btn-block" type="submit" disabled={busy}>
							{busy ? 'Creating account…' : 'Create account'}
						</button>
					</div>
				</form>
			{/if}
			<p class="mt-6 text-sm text-muted">
				Already have a clinic account? <a class="font-semibold text-brand hover:underline" href="/doctors/login">Sign in</a>
			</p>
		{/if}
	</div>
</main>
