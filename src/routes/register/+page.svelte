<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import Select from '#lib/components/Select.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { liveDay } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let sex = $derived(form?.sex === 'Female' || form?.sex === 'Male' ? form.sex : '');
	let busy = $state(false);
	const loginHref = $derived(data.next ? `/login?next=${encodeURIComponent(data.next)}` : '/login');
</script>

<AuthShell
	role="patient"
	title="Create an account"
	intro={data.next
		? 'Create a careOS account to unlock full medical history and return to your shared event.'
		: 'This opens your chart. Doctor accounts are issued after verification.'}
>
	<form
		method="POST"
		class="space-y-3"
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
		{#if data.next}
			<input type="hidden" name="next" value={data.next} />
		{/if}
		<p class="text-xs text-muted">Fields marked <span class="font-semibold text-danger-fg" aria-hidden="true">*</span> are required.</p>
		<div class="grid gap-3 sm:grid-cols-2">
			<div>
				<label class="block text-sm font-semibold text-ink" for="firstName">
					First name <span class="text-danger-fg" aria-hidden="true">*</span>
				</label>
				<input class="field mt-1" id="firstName" name="firstName" autocomplete="given-name" required value={form?.firstName ?? ''} />
			</div>
			<div>
				<label class="block text-sm font-semibold text-ink" for="lastName">
					Surname <span class="text-danger-fg" aria-hidden="true">*</span>
				</label>
				<input class="field mt-1" id="lastName" name="lastName" autocomplete="family-name" required value={form?.lastName ?? ''} />
			</div>
		</div>
		<div>
			<label class="block text-sm font-semibold text-ink" for="otherNames">
				Other names <span class="font-normal text-muted">(optional)</span>
			</label>
			<input class="field mt-1" id="otherNames" name="otherNames" maxlength="120" autocomplete="off" aria-describedby="other-names-hint" value={form?.otherNames ?? ''} />
			<p class="mt-1 text-xs text-muted" id="other-names-hint">Maiden name, nickname, or any other name you use.</p>
		</div>
		<div>
			<label class="block text-sm font-semibold text-ink" for="email">
				Email <span class="text-danger-fg" aria-hidden="true">*</span>
			</label>
			<input class="field mt-1" id="email" name="email" type="email" autocomplete="email" required value={form?.email ?? ''} />
		</div>
		<div>
			<label class="block text-sm font-semibold text-ink" for="password">
				Password <span class="text-danger-fg" aria-hidden="true">*</span>
			</label>
			<PasswordField
				class="mt-1"
				id="password"
				name="password"
				autocomplete="new-password"
				minlength={8}
				required
				describedBy="password-hint"
			/>
			<p class="mt-1 text-xs text-muted" id="password-hint">At least 8 characters.</p>
		</div>
		<div>
			<label class="block text-sm font-semibold text-ink" for="sex">
				Sex <span class="text-danger-fg" aria-hidden="true">*</span>
			</label>
			<Select
				class="mt-1"
				id="sex"
				name="sex"
				required
				placeholder="Choose"
				bind:value={sex}
				options={[
					{ value: 'Female', label: 'Female' },
					{ value: 'Male', label: 'Male' }
				]}
			/>
		</div>
		<div>
			<label class="block text-sm font-semibold text-ink" for="dob">
				Date of birth <span class="font-normal text-muted">(optional)</span>
			</label>
			<DatePicker class="mt-1" id="dob" name="dob" max={liveDay()} value={form?.dob ?? ''} />
		</div>
		<fieldset class="min-w-0 space-y-3 border-0 p-0">
			<legend class="text-sm font-semibold text-ink">
				NIC or passport <span class="text-danger-fg" aria-hidden="true">*</span>
			</legend>
			<p class="text-xs text-muted" id="identity-hint">Enter at least one. The same number keeps clinic visits on this account.</p>
			<div>
				<label class="block text-sm font-semibold text-ink" for="nic">NIC</label>
				<input class="field mt-1" id="nic" name="nic" autocomplete="off" maxlength="32" aria-describedby="identity-hint" value={form?.nic ?? ''} placeholder="National identity card" />
			</div>
			<div>
				<label class="block text-sm font-semibold text-ink" for="passport">Passport number</label>
				<input class="field mt-1" id="passport" name="passport" autocomplete="off" maxlength="32" aria-describedby="identity-hint" value={form?.passport ?? ''} placeholder="Passport number" />
			</div>
		</fieldset>
		<div>
			<label class="block text-sm font-semibold text-ink" for="phone">
				Phone <span class="font-normal text-muted">(optional)</span>
			</label>
			<input class="field mt-1" id="phone" name="phone" type="tel" autocomplete="tel" value={form?.phone ?? ''} />
		</div>
		{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
		<div class="pt-1">
			<button class="btn btn-block" type="submit" disabled={busy}>
				{busy ? 'Creating account…' : 'Create account'}
			</button>
		</div>
	</form>
	{#snippet footer()}
		<p>Already registered? <a class="font-semibold text-brand hover:underline" href={loginHref}>Sign in</a></p>
		<p class="mt-2">Seen at the clinic already? Open the link your clinician sent. It keeps those consultations on your timeline.</p>
	{/snippet}
</AuthShell>
