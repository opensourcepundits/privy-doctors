<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { ageLabel, initials, liveDay } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	type ListedPatient = Awaited<typeof data.patients>[number];

	let opened = $state(false);
	let sex = $derived(form?.sex === 'Female' || form?.sex === 'Male' ? form.sex : '');
	let registering = $state(false);
	let searchQuery = $derived(data.q);

	const showNew = $derived(opened || Boolean(form?.offerNew));
	const searched = $derived(searchQuery.trim().length > 0);

	function filterPatients(rows: ListedPatient[], raw: string) {
		const needle = raw.trim().toLowerCase();
		if (!needle) return rows;
		return rows.filter((patient) =>
			[
				patient.last_name,
				patient.first_name,
				patient.other_names,
				`${patient.first_name} ${patient.last_name}`,
				`${patient.last_name}, ${patient.first_name}`,
				patient.pid,
				patient.nic,
				patient.passport,
				patient.phone
			]
				.filter(Boolean)
				.join('\n')
				.toLowerCase()
				.includes(needle)
		);
	}

	function identity(patient: { nic: string | null; passport: string | null; phone: string | null }) {
		const parts = [
			patient.nic ? `NIC ${patient.nic}` : '',
			patient.passport ? `Passport ${patient.passport}` : '',
			patient.phone ? patient.phone : ''
		].filter(Boolean);
		return parts.join(' · ') || 'No contact or ID on file';
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<div>
		<p class="kicker">Private practice</p>
		<h1 class="display text-2xl font-bold text-ink lg:text-3xl">
			{data.intent === 'consult' ? 'Start a consultation' : 'Find a patient'}
		</h1>
		<p class="mt-1 max-w-2xl text-sm text-muted">
			{#if data.intent === 'consult'}
				Choose one of your patients below to start or resume a consultation, or add a new patient record.
			{:else}
				Search your private patient directory by name, PID, NIC, passport, or phone number.
			{/if}
		</p>
	</div>
	<div class="action-row mt-4">
		<button class="btn" type="button" onclick={() => (opened = !showNew)}>
			<Icon name={showNew ? 'close' : 'person_add'} class="text-lg" />
			{showNew ? 'Close form' : 'New patient'}
		</button>
		<a class="btn-line" href="/doctors/app/patients">
			<Icon name="group" class="text-lg" />
			My patients (A–Z)
		</a>
	</div>
</header>

{#if showNew}
	<form
		class="card mx-4 mt-4 space-y-3 lg:mx-auto lg:max-w-xl"
		method="POST"
		action="?{data.intent === 'consult' ? 'intent=consult&' : ''}/register"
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
			<p class="mt-1 text-sm text-muted">
				Creates a standalone record in your practice directory and opens a consultation immediately. No patient portal account is created or linked.
			</p>
		</div>
		{#if form?.message && form?.offerNew}
			<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
				{form.message}
			</p>
		{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold text-ink" for="first-name">
				First name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input class="field mt-1" id="first-name" name="first_name" required autocomplete="off" value={form?.firstName ?? ''} />
			</label>
			<label class="block text-sm font-semibold text-ink" for="last-name">
				Surname <span class="text-danger-fg" aria-hidden="true">*</span>
				<input class="field mt-1" id="last-name" name="last_name" required autocomplete="off" value={form?.lastName ?? ''} />
			</label>
		</div>
		<label class="block text-sm font-semibold text-ink" for="other-names">
			Other names <span class="font-normal text-muted">optional</span>
			<input class="field mt-1" id="other-names" name="other_names" maxlength="120" autocomplete="off" value={form?.otherNames ?? ''} />
		</label>
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="dob">Date of birth</label>
				<DatePicker class="mt-1" id="dob" name="dob" max={liveDay()} value={form?.dob ?? ''} />
			</div>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="sex">
					Sex <span class="text-danger-fg" aria-hidden="true">*</span>
				</label>
				<Select
					class="mt-1"
					id="sex"
					name="sex"
					required
					placeholder="Select"
					bind:value={sex}
					options={[
						{ value: 'Female', label: 'Female' },
						{ value: 'Male', label: 'Male' }
					]}
				/>
			</div>
		</div>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold text-ink" for="nic">
				NIC <span class="font-normal text-muted">optional</span>
				<input class="field mt-1" id="nic" name="nic" autocomplete="off" value={form?.nic ?? ''} placeholder="National identity card" />
			</label>
			<label class="block text-sm font-semibold text-ink" for="passport">
				Passport <span class="font-normal text-muted">optional</span>
				<input class="field mt-1" id="passport" name="passport" autocomplete="off" value={form?.passport ?? ''} placeholder="Passport number" />
			</label>
		</div>
		<label class="block text-sm font-semibold text-ink" for="phone">
			Phone <span class="font-normal text-muted">optional</span>
			<input class="field mt-1" id="phone" name="phone" type="tel" autocomplete="off" value={form?.phone ?? ''} />
		</label>
		<button class="btn btn-block" type="submit" disabled={registering}>
			<Icon name="person_add" class="text-lg" />
			{registering ? 'Saving…' : 'Create record and start consultation'}
		</button>
	</form>
{/if}

<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET" role="search" onsubmit={(event) => event.preventDefault()}>
	{#if data.intent === 'consult'}
		<input type="hidden" name="intent" value="consult" />
	{/if}
	<label class="relative block" for="solo-consult-patient-search">
		<span class="sr-only">Search your patients by name, NIC, passport, or PID</span>
		<Icon name="search" class="field-icon text-muted" />
		<input
			class="field field-search"
			id="solo-consult-patient-search"
			name="q"
			bind:value={searchQuery}
			autocomplete="off"
			placeholder="Search by name, PID, NIC, passport, or phone"
		/>
		<button class="field-search-btn" type="submit">Find</button>
	</label>
</form>

{#if form?.message && !form?.offerNew}
	<p class="mx-4 mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg lg:mx-0" role="alert">
		{form.message}
	</p>
{/if}

{#await data.patients}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
{:then patients}
	{@const filtered = filterPatients(patients, searchQuery)}
	<div class="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted lg:mx-0">
		<p>
			{searched ? 'Matching patients' : 'Your patients'} · <span class="nums">{filtered.length}</span> {filtered.length === 1 ? 'patient' : 'patients'}
		</p>
		{#if searched}
			<button class="font-semibold text-brand hover:underline" type="button" onclick={() => (searchQuery = '')}>
				Clear search
			</button>
		{/if}
	</div>

	{#if data.intent === 'consult'}
		<section class="cards-2 px-4 py-4 lg:px-0">
			{#each filtered as patient (patient.pid)}
				<form class="card lg:flex lg:items-center lg:justify-between lg:gap-6" method="POST" action="?intent=consult&/start">
					<input type="hidden" name="pid" value={patient.pid} />
					<div class="flex min-w-0 items-center gap-3">
						<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
							{initials(patient.first_name, patient.last_name)}
						</div>
						<div class="min-w-0">
							<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
							<p class="nums text-sm text-muted">
								{[ageLabel(patient.dob), patient.sex, patient.pid].filter(Boolean).join(' · ')}
							</p>
							<p class="text-sm text-ink-secondary">{identity(patient)}</p>
						</div>
					</div>
					<button class="btn mt-3 shrink-0 lg:mt-0" type="submit">
						<Icon name="play_arrow" class="text-lg" />
						Start consultation
					</button>
				</form>
			{:else}
				<p class="text-sm text-muted">
					{searched ? 'No patient matches that search.' : 'No patients in your directory yet. Click New patient above to begin.'}
				</p>
			{/each}
		</section>
	{:else}
		<section class="cards-2 px-4 py-4 lg:px-0">
			{#each filtered as patient (patient.pid)}
				<a class="card card-fill card-interactive" href="/doctors/app/patients/{patient.pid}">
					<div class="flex items-center gap-3">
						<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
							{initials(patient.first_name, patient.last_name)}
						</div>
						<div class="min-w-0">
							<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
							<p class="nums text-sm text-muted">
								{[patient.pid, ageLabel(patient.dob), patient.sex].filter(Boolean).join(' · ')}
							</p>
							{#if patient.conditions[0]}
								<p class="text-sm text-ink-secondary">{patient.conditions[0]}</p>
							{/if}
						</div>
					</div>
				</a>
			{:else}
				<p class="text-sm text-muted">No patients match that search.</p>
			{/each}
		</section>
	{/if}
{:catch}
	<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
		<p>The patient list could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
