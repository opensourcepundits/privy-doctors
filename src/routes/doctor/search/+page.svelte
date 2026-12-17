<script lang="ts">
	import { enhance } from '$app/forms';
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { onDestroy, untrack } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IncomingMenu from '#lib/components/IncomingMenu.svelte';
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
	let searchQuery = $state(untrack(() => data.q));
	let loadedPatients = $state.raw<ListedPatient[] | null>(null);
	let cachedGranted = $state.raw<ListedPatient[] | null>(null);
	let loadedForQ = $state('');
	let loadedForIntent = $state<string | null>(null);
	let loadError = $state(false);
	let searching = $state(false);

	let previousUrlQ = untrack(() => data.q);
	let ownNavigations: string[] = [];
	let requestSeq = 0;
	let debounceTimer: ReturnType<typeof setTimeout> | undefined;

	const showNew = $derived(opened || Boolean(form?.offerNew));
	const searched = $derived(searchQuery.trim().length > 0);

	function consumeCurrentPatients() {
		const seq = ++requestSeq;
		const promise = data.patients;
		const reqQ = data.q.trim().toLowerCase();
		const reqIntent = data.intent;
		searching = true;
		loadError = false;
		promise.then(
			(rows) => {
				if (seq !== requestSeq) return;
				loadedPatients = rows;
				loadedForQ = reqQ;
				loadedForIntent = reqIntent;
				if (reqQ === '' && reqIntent === 'consult') {
					cachedGranted = rows.filter((row: ListedPatient) => row.access === 'granted');
				}
				searching = false;
			},
			() => {
				if (seq !== requestSeq) return;
				loadError = true;
				searching = false;
			}
		);
	}

	afterNavigate(() => {
		const urlQ = data.q;
		if (urlQ !== previousUrlQ) {
			previousUrlQ = urlQ;
			const ownIdx = ownNavigations.indexOf(urlQ);
			if (ownIdx !== -1) {
				ownNavigations.splice(ownIdx, 1);
			} else {
				searchQuery = urlQ;
			}
		}
		consumeCurrentPatients();
	});

	onDestroy(() => {
		requestSeq++;
		clearTimeout(debounceTimer);
	});

	function matchesPatient(patient: ListedPatient, needle: string) {
		if (!needle) return true;
		return [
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
			.includes(needle);
	}

	function sortAlphabetically(rows: ListedPatient[]) {
		return [...rows].sort(
			(a, b) =>
				a.last_name.trim().localeCompare(b.last_name.trim(), undefined, { sensitivity: 'base' }) ||
				a.first_name.trim().localeCompare(b.first_name.trim(), undefined, { sensitivity: 'base' }) ||
				a.id - b.id
		);
	}

	function filterList(rows: ListedPatient[]): ListedPatient[] {
		const needle = searchQuery.trim().toLowerCase();
		const genericPid = /^(p|pi|pid|pid-)$/.test(needle);

		if (data.intent === 'consult') {
			const grantedByPid: Record<string, ListedPatient> = {};
			for (const row of cachedGranted ?? []) {
				if (row.access === 'granted') grantedByPid[row.pid] = row;
			}
			for (const row of rows) {
				if (row.access === 'granted') grantedByPid[row.pid] = row;
			}
			const granted = Object.values(grantedByPid).filter((row) => matchesPatient(row, needle));
			if (!needle || needle.length < 2 || genericPid) {
				return sortAlphabetically(granted);
			}
			const lockedSource = rows.filter((row) => row.access !== 'granted');
			const exactServerMatch = loadedForIntent === 'consult' && loadedForQ === needle;
			const locked = exactServerMatch
				? lockedSource
				: lockedSource.filter((row) => matchesPatient(row, needle));
			return sortAlphabetically([...granted, ...locked]);
		}

		if (loadedForIntent !== 'consult' && loadedForQ === needle) {
			return rows;
		}
		return rows.filter((row) => matchesPatient(row, needle));
	}

	const visiblePatients = $derived(loadedPatients !== null ? filterList(loadedPatients) : []);

	function buildSearchHref(raw: string) {
		const params = new URLSearchParams();
		if (data.intent) params.set('intent', data.intent);
		const trimmed = raw.trim();
		if (trimmed) params.set('q', trimmed);
		const qs = params.toString();
		return qs ? `/doctor/search?${qs}` : '/doctor/search';
	}

	function syncServerSearch(raw: string) {
		clearTimeout(debounceTimer);
		const trimmed = raw.trim();
		const currentUrlQ = data.q.trim();
		const needle = trimmed.toLowerCase();
		const genericPid = /^(p|pi|pid|pid-)$/.test(needle);

		if (data.intent === 'consult' && currentUrlQ === '' && (needle.length < 2 || genericPid)) {
			return;
		}
		if (trimmed === currentUrlQ) return;

		ownNavigations.push(trimmed);
		void goto(buildSearchHref(trimmed), { replace: true, reset: false });
	}

	function handleSearchInput(event: Event & { currentTarget: HTMLInputElement }) {
		const next = event.currentTarget.value;
		searchQuery = next;
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => syncServerSearch(next), 220);
	}

	function handleSearchSubmit(event: SubmitEvent) {
		event.preventDefault();
		syncServerSearch(searchQuery);
	}

	function clearSearch() {
		searchQuery = '';
		syncServerSearch('');
	}

	function retryLoad() {
		void invalidateAll().then(() => consumeCurrentPatients());
	}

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
		class="card mx-4 mt-4 space-y-3 lg:mx-auto lg:max-w-xl"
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
				Surname <span class="text-danger-fg" aria-hidden="true">*</span>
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
				<DatePicker class="mt-1" id="dob" name="dob" max={liveDay()} value={form?.dob ?? ''} />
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

{#snippet consultResults(patients: ListedPatient[])}
	<div class="mx-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted lg:mx-0">
		<p>
			<span class="nums">{patients.length}</span> {patients.length === 1 ? 'patient' : 'patients'}{#if searching} · Searching…{/if}
		</p>
		{#if searched}
			<button class="font-semibold text-brand hover:underline" type="button" onclick={clearSearch}>Clear search</button>
		{/if}
	</div>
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
{/snippet}

{#snippet directoryResults(patients: ListedPatient[])}
	<section class="cards-2 px-4 py-4 lg:px-0">
		{#each patients as patient (patient.pid)}
			<a class="card card-fill card-interactive" href={patient.access === 'granted' ? `/doctor/patients/${patient.pid}` : `/doctor/access/${patient.pid}`}>
				<div class="flex items-center gap-3">
					<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
						{initials(patient.first_name, patient.last_name)}
					</div>
					<div class="min-w-0">
						<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
						<p class="text-sm text-muted">{[patient.pid, ageLabel(patient.dob), patient.sex].filter(Boolean).join(' · ')}</p>
						{#if patient.access === 'granted'}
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
	</section>
{/snippet}

{#if data.intent === 'consult'}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET" role="search" onsubmit={handleSearchSubmit}>
		<input type="hidden" name="intent" value="consult" />
		<label class="relative block" for="consult-patient-search">
			<span class="sr-only">Search patients by name, NIC, passport, or PID</span>
			<Icon name="search" class="field-icon text-muted" />
			<input
				class="field field-search"
				id="consult-patient-search"
				name="q"
				value={searchQuery}
				oninput={handleSearchInput}
				autocomplete="off"
				placeholder="Search by name, NIC, passport, or PID"
			/>
			<button class="field-search-btn" type="submit">Find</button>
		</label>
	</form>
	{#if form?.message && !form?.offerNew}
		<p class="mx-4 mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg lg:mx-0" role="alert">{form.message}</p>
	{/if}
	<p class="mx-4 mt-3 text-sm text-muted lg:mx-0">{searched ? 'Matching patients' : 'Patients you can open'}</p>
	{#if !searched}
		<p class="mx-4 text-xs text-muted lg:mx-0">Patients you can ask for access appear only after you search their name, NIC, passport, or PID.</p>
	{/if}
	{#if loadError}
		<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
			<p>The patient list could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={retryLoad}>Try again</button>
		</div>
	{:else if loadedPatients !== null}
		{@render consultResults(visiblePatients)}
	{:else}
		{#await data.patients}
			<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
		{:then patients}
			{@render consultResults(filterList(patients))}
		{:catch}
			<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
				<p>The patient list could not be loaded.</p>
				<button class="btn-sm-line" type="button" onclick={retryLoad}>Try again</button>
			</div>
		{/await}
	{/if}
{:else}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET" role="search" onsubmit={handleSearchSubmit}>
		<label class="relative block" for="directory-patient-search">
			<span class="sr-only">Search patients by name, PID, NIC, or passport</span>
			<Icon name="search" class="field-icon text-muted" />
			<input
				class="field field-search"
				id="directory-patient-search"
				name="q"
				value={searchQuery}
				oninput={handleSearchInput}
				autocomplete="off"
				placeholder="Name, PID, NIC, or passport"
			/>
			<button class="field-search-btn" type="submit">Find</button>
		</label>
	</form>

	{#if loadError}
		<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
			<p>The patient list could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={retryLoad}>Try again</button>
		</div>
	{:else if loadedPatients !== null}
		{@render directoryResults(visiblePatients)}
	{:else}
		{#await data.patients}
			<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
		{:then patients}
			{@render directoryResults(filterList(patients))}
		{:catch}
			<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
				<p>The patient list could not be loaded.</p>
				<button class="btn-sm-line" type="button" onclick={retryLoad}>Try again</button>
			</div>
		{/await}
	{/if}
{/if}
