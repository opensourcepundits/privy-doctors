<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import IncomingMenu from '#lib/components/IncomingMenu.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { ageLabel, initials } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let opened = $state(false);
	let sex = $derived(form?.sex === 'Female' || form?.sex === 'Male' ? form.sex : '');
	let registering = $state(false);
	const showNew = $derived(opened || Boolean(form?.offerNew));
	const searched = $derived(data.q.trim().length > 0);

	function identity(patient: { access: string; nic: string | null; passport: string | null }) {
		if (patient.access !== 'granted') return 'Record locked';
		const parts = [
			patient.nic ? `NIC ${patient.nic}` : '',
			patient.passport ? `Passport ${patient.passport}` : ''
		].filter(Boolean);
		return parts.join(' · ') || 'NIC / passport not on file';
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<div>
		<p class="kicker">Patient index</p>
		<h1 class="display text-2xl font-bold text-ink lg:text-3xl">{data.intent === 'consult' ? 'Start a consultation' : 'Find a patient'}</h1>
		<p class="mt-1 max-w-2xl text-sm text-muted">
			{#if data.intent === 'consult'}
				Patients who already share their record can be opened now. Search by name, NIC, passport, or PID to find anyone else. A locked record stays hidden until that search.
			{:else}
				Search finds a name and record number. The chart stays locked until the patient allows access, or you scan their QR code or enter an access code.
			{/if}
		</p>
	</div>
	<div class="action-row mt-4">
		{#if data.intent === 'consult'}
			<IncomingMenu referrals={data.incoming} />
		{/if}
		<div class="action-pair">
			<a class="btn" href="/doctor/scan">
				<Icon name="qr_code_scanner" class="text-lg" />
				Scan QR
			</a>
			{#if data.intent === 'consult'}
				<button class="btn-line" type="button" onclick={() => (opened = true)}>
					<Icon name="person_add" class="text-lg" />
					New patient without an account
				</button>
			{/if}
		</div>
	</div>
</header>

{#if data.intent === 'consult' && showNew}
	<form
		class="card mx-4 mt-4 space-y-3 lg:mx-0 lg:max-w-xl"
		method="POST"
		action="?intent=consult&/register"
		use:enhance={() => {
			registering = true;
			return async ({ update }) => {
				registering = false;
				await update();
			};
		}}
	>
		<div>
			<h2 class="display text-base font-bold text-ink">New patient</h2>
			<p class="mt-1 text-sm text-muted">No portal account is created. A clinic chart is saved for this visit. After the consultation, copy the signup link from the chart and send it to the patient. A NIC or passport number keeps every visit on one timeline until they sign up. Fields marked with a red asterisk are required.</p>
		</div>
		{#if form?.message && form?.offerNew}
			<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
		{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold text-ink" for="first-name">
				First name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input class="field mt-1" id="first-name" name="first_name" required autocomplete="off" value={form?.firstName ?? ''} />
			</label>
			<label class="block text-sm font-semibold text-ink" for="last-name">
				Last name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input class="field mt-1" id="last-name" name="last_name" required autocomplete="off" value={form?.lastName ?? ''} />
			</label>
		</div>
		<label class="block text-sm font-semibold text-ink" for="other-names">
			Other names
			<input class="field mt-1" id="other-names" name="other_names" maxlength="120" autocomplete="off" value={form?.otherNames ?? ''} />
			<span class="mt-1 block text-xs font-normal text-muted">Maiden name, nickname, or any other name. Optional.</span>
		</label>
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="dob">Date of birth</label>
				<DatePicker class="mt-1" id="dob" name="dob" value={form?.dob ?? ''} />
			</div>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="sex">
					Sex <span class="text-danger-fg" aria-hidden="true">*</span>
				</label>
				<Select class="mt-1" id="sex" name="sex" required placeholder="Select" bind:value={sex} options={[{ value: 'Female', label: 'Female' }, { value: 'Male', label: 'Male' }]} />
			</div>
		</div>
		<div>
			<p class="text-sm font-semibold text-ink">NIC or passport <span class="text-danger-fg" aria-hidden="true">*</span></p>
			<p class="mt-1 text-sm text-muted">Enter at least one. The same number attaches later consultations to this chart.</p>
		</div>
		<label class="block text-sm font-semibold text-ink" for="nic">
			NIC
			<input class="field mt-1" id="nic" name="nic" autocomplete="off" value={form?.nic ?? ''} placeholder="National identity card" />
		</label>
		<label class="block text-sm font-semibold text-ink" for="passport">
			Passport number
			<input class="field mt-1" id="passport" name="passport" autocomplete="off" value={form?.passport ?? ''} placeholder="Passport number" />
		</label>
		<label class="block text-sm font-semibold text-ink" for="phone">
			Phone <span class="text-danger-fg" aria-hidden="true">*</span>
			<input class="field mt-1" id="phone" name="phone" type="tel" required autocomplete="off" value={form?.phone ?? ''} />
		</label>
		<button class="btn btn-block" type="submit" disabled={registering}>
			<Icon name="person_add" class="text-lg" />
			{registering ? 'Registering…' : 'Register and start consultation'}
		</button>
	</form>
{/if}

{#if data.intent === 'consult'}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET" role="search">
		<input type="hidden" name="intent" value="consult" />
		<label class="relative block" for="consult-patient-search">
			<span class="sr-only">Search patients by name, NIC, passport, or PID</span>
			<Icon name="search" class="field-icon text-muted" />
			<input class="field field-search" id="consult-patient-search" name="q" value={data.q} autocomplete="off" placeholder="Search by name, NIC, passport, or PID" />
			<button class="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-brand px-3.5 text-xs font-semibold text-surface hover:bg-brand-strong pointer-coarse:min-h-10" type="submit">Find</button>
		</label>
	</form>
	{#if form?.message && !form?.offerNew}
		<p class="mx-4 mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg lg:mx-0" role="alert">{form.message}</p>
	{/if}
	<p class="mx-4 mt-3 text-sm text-muted lg:mx-0">{searched ? 'Matching patients' : 'Patients you can open'}</p>
	{#if !searched}
		<p class="mx-4 text-xs text-muted lg:mx-0">Patients you can ask for access appear only after you search their name, NIC, passport, or PID.</p>
	{/if}
	{#await data.patients}
		<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
	{:then patients}
		<p class="mx-4 text-sm text-muted lg:mx-0">{patients.length} {patients.length === 1 ? 'patient' : 'patients'}</p>
		<section class="cards-2 px-4 py-4 lg:px-0">
			{#each patients as patient (patient.pid)}
				<form class="card lg:flex lg:items-center lg:justify-between lg:gap-6" method="POST" action="?intent=consult&/start">
					<input type="hidden" name="pid" value={patient.pid} />
					<div class="flex min-w-0 items-center gap-3">
						<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
							{initials(patient.first_name, patient.last_name)}
						</div>
						<div class="min-w-0">
							<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
							<p class="text-sm text-muted">{[ageLabel(patient.dob), patient.sex, patient.pid].filter(Boolean).join(' · ')}</p>
							<p class="text-sm text-ink-secondary">{identity(patient)}</p>
						</div>
					</div>
					{#if patient.access === 'granted'}
						<button class="btn mt-3 shrink-0 lg:mt-0" type="submit">
							<Icon name="play_arrow" class="text-lg" />
							Select and start consultation
						</button>
					{:else if patient.access === 'pending'}
						<p class="mt-3 shrink-0 text-sm text-muted lg:mt-0 lg:max-w-56">Waiting for the patient to allow access.</p>
					{:else if patient.access === 'revoked'}
						<a class="btn mt-3 shrink-0 lg:mt-0" href="/doctor/access/{patient.pid}">Scan QR or enter a code</a>
					{:else if patient.has_portal}
						<button class="btn mt-3 shrink-0 lg:mt-0" type="submit" formaction="?intent=consult&/request">Ask the patient for access</button>
					{:else}
						<a class="btn mt-3 shrink-0 lg:mt-0" href="/doctor/access/{patient.pid}">Scan QR or enter a code</a>
					{/if}
				</form>
			{:else}
				<p class="text-sm text-muted">{searched ? 'No patient matches that search.' : 'No patients have shared their record with you yet.'}</p>
			{/each}
		</section>
	{:catch}
		<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
			<p>The patient list could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</div>
	{/await}
{:else}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET" role="search">
		<label class="relative block" for="directory-patient-search">
			<span class="sr-only">Search patients by name, PID, NIC, or passport</span>
			<Icon name="search" class="field-icon text-muted" />
			<input class="field field-search" id="directory-patient-search" name="q" value={data.q} placeholder="Name, PID, NIC, or passport" />
			<button class="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-brand px-3.5 text-xs font-semibold text-surface hover:bg-brand-strong pointer-coarse:min-h-10" type="submit">Find</button>
		</label>
	</form>

	<section class="cards-2 px-4 py-4 lg:px-0">
		{#await data.patients}
			<Skeleton count={4} />
		{:then patients}
			{#each patients as patient (patient.pid)}
				<a class="card block hover:border-brand" href={patient.access === 'granted' ? `/doctor/patients/${patient.pid}` : `/doctor/access/${patient.pid}`}>
					<div class="flex items-center gap-3">
						<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
							{initials(patient.first_name, patient.last_name)}
						</div>
						<div class="min-w-0">
							<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
							<p class="text-sm text-muted">{[patient.pid, ageLabel(patient.dob), patient.sex].filter(Boolean).join(' · ')}</p>
							{#if patient.access === 'granted'}
								{#if patient.nic || patient.passport}
									<p class="text-sm text-muted">{patient.nic ? `NIC ${patient.nic}` : ''}{patient.nic && patient.passport ? ' · ' : ''}{patient.passport ? `Passport ${patient.passport}` : ''}</p>
								{/if}
								{#if patient.conditions[0]}<p class="text-sm text-ink-secondary">{patient.conditions[0]}</p>{/if}
							{:else if patient.access === 'pending'}
								<p class="text-sm text-muted">Waiting for the patient to allow access</p>
							{:else if patient.access === 'revoked'}
								<p class="text-sm text-muted">Access revoked. Scan the QR code or enter an access code.</p>
							{:else}
								<p class="text-sm text-muted">Record locked</p>
							{/if}
						</div>
					</div>
				</a>
			{:else}
				<p class="text-sm text-muted">No patients match that search.</p>
			{/each}
		{:catch}
			<div class="span-2 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted" role="alert">
				<p>The patient list could not be loaded.</p>
				<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
			</div>
		{/await}
	</section>
{/if}
