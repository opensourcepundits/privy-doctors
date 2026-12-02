<script lang="ts">
	import IncomingMenu from '#lib/components/IncomingMenu.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { ageLabel, initials } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let opened = $state(false);
	let sex = $state(form?.sex === 'Female' || form?.sex === 'Male' ? form.sex : '');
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
		<h1 class="display text-2xl font-bold lg:text-3xl">{data.intent === 'consult' ? 'Start a consultation' : 'Find a patient'}</h1>
		<p class="mt-1 max-w-2xl text-sm text-[#64748B]">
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
				<span class="material-symbols-outlined text-lg">qr_code_scanner</span>
				Scan QR
			</a>
			{#if data.intent === 'consult'}
				<button class="btn-line" type="button" onclick={() => (opened = true)}>
					<span class="material-symbols-outlined text-lg">person_add</span>
					New patient without an account
				</button>
			{/if}
		</div>
	</div>
</header>

{#if data.intent === 'consult' && showNew}
	<form class="card mx-4 mt-4 space-y-3 lg:mx-0 lg:max-w-xl" method="POST" action="?intent=consult&/register">
		<div>
			<h2 class="display text-base font-bold">New patient</h2>
			<p class="mt-1 text-sm text-[#64748B]">No portal account is created. A clinic chart is saved for this visit. After the consultation, copy the signup link from the chart and send it to the patient. A NIC or passport number keeps every visit on one timeline until they sign up. Fields marked with a red asterisk are required.</p>
		</div>
		{#if form?.message && form?.offerNew}
			<p class="text-sm text-red-600">{form.message}</p>
		{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold" for="first-name">
				First name <span class="text-red-600" aria-hidden="true">*</span>
				<input class="field mt-1" id="first-name" name="first_name" required autocomplete="off" value={form?.firstName ?? ''} />
			</label>
			<label class="block text-sm font-semibold" for="last-name">
				Last name <span class="text-red-600" aria-hidden="true">*</span>
				<input class="field mt-1" id="last-name" name="last_name" required autocomplete="off" value={form?.lastName ?? ''} />
			</label>
		</div>
		<label class="block text-sm font-semibold" for="other-names">
			Other names
			<input class="field mt-1" id="other-names" name="other_names" maxlength="120" autocomplete="off" value={form?.otherNames ?? ''} />
			<p class="mt-1 text-xs font-normal text-[#64748B]">Maiden name, nickname, or any other name. Optional.</p>
		</label>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold" for="dob">
				Date of birth
				<input class="field mt-1" id="dob" name="dob" type="date" value={form?.dob ?? ''} />
			</label>
			<label class="block text-sm font-semibold" for="sex">
				Sex <span class="text-red-600" aria-hidden="true">*</span>
				<Select class="mt-1" id="sex" name="sex" required placeholder="Select" bind:value={sex} options={[{ value: 'Female', label: 'Female' }, { value: 'Male', label: 'Male' }]} />
			</label>
		</div>
		<div>
			<p class="text-sm font-semibold">NIC or passport <span class="text-red-600" aria-hidden="true">*</span></p>
			<p class="mt-1 text-sm text-[#64748B]">Enter at least one. The same number attaches later consultations to this chart.</p>
		</div>
		<label class="block text-sm font-semibold" for="nic">
			NIC
			<input class="field mt-1" id="nic" name="nic" autocomplete="off" value={form?.nic ?? ''} placeholder="National identity card" />
		</label>
		<label class="block text-sm font-semibold" for="passport">
			Passport number
			<input class="field mt-1" id="passport" name="passport" autocomplete="off" value={form?.passport ?? ''} placeholder="Passport number" />
		</label>
		<label class="block text-sm font-semibold" for="phone">
			Phone <span class="text-red-600" aria-hidden="true">*</span>
			<input class="field mt-1" id="phone" name="phone" type="tel" required autocomplete="off" value={form?.phone ?? ''} />
		</label>
		<button class="btn btn-block" type="submit">
			<span class="material-symbols-outlined text-lg">person_add</span>
			Register and start consultation
		</button>
	</form>
{/if}

{#if data.intent === 'consult'}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET">
		<input type="hidden" name="intent" value="consult" />
		<label class="relative block">
			<span class="material-symbols-outlined field-icon text-[#64748B]" aria-hidden="true">search</span>
			<input class="field field-search" name="q" value={data.q} autocomplete="off" placeholder="Search by name, NIC, passport, or PID" />
			<button class="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-brand px-3.5 text-xs font-semibold text-white" type="submit">Find</button>
		</label>
	</form>
	{#if form?.message && !form?.offerNew}
		<p class="mx-4 mt-3 text-sm text-red-600 lg:mx-0">{form.message}</p>
	{/if}
	<p class="mx-4 mt-3 text-sm text-[#64748B] lg:mx-0">{searched ? 'Matching patients' : 'Patients you can open'}</p>
	{#if !searched}
		<p class="mx-4 text-xs text-[#64748B] lg:mx-0">Patients you can ask for access appear only after you search their name, NIC, passport, or PID.</p>
	{/if}
	{#await data.patients}
		<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
	{:then patients}
		<p class="mx-4 text-sm text-[#64748B] lg:mx-0">{patients.length} {patients.length === 1 ? 'patient' : 'patients'}</p>
		<section class="cards-2 px-4 py-4 lg:px-0">
		{#each patients as patient}
			<form class="card lg:flex lg:items-center lg:justify-between lg:gap-6" method="POST" action="?intent=consult&/start">
				<input type="hidden" name="pid" value={patient.pid} />
				<div class="flex min-w-0 items-center gap-3">
					<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
						{initials(patient.first_name, patient.last_name)}
					</div>
					<div class="min-w-0">
						<p class="font-semibold">{patient.first_name} {patient.last_name}</p>
						<p class="text-sm text-[#64748B]">{[ageLabel(patient.dob), patient.sex, patient.pid].filter(Boolean).join(' · ')}</p>
						<p class="text-sm">{identity(patient)}</p>
					</div>
				</div>
				{#if patient.access === 'granted'}
				<button class="btn mt-3 shrink-0 lg:mt-0" type="submit">
					<span class="material-symbols-outlined text-lg">play_arrow</span>
					Select and start consultation
				</button>
			{:else if patient.access === 'pending'}
				<p class="mt-3 shrink-0 text-sm text-[#64748B] lg:mt-0 lg:max-w-56">Waiting for the patient to allow access.</p>
			{:else if patient.access === 'revoked'}
				<a class="btn mt-3 shrink-0 lg:mt-0" href="/doctor/access/{patient.pid}">Scan QR or enter a code</a>
			{:else if patient.has_portal}
				<button class="btn mt-3 shrink-0 lg:mt-0" type="submit" formaction="?intent=consult&/request">Ask the patient for access</button>
			{:else}
				<a class="btn mt-3 shrink-0 lg:mt-0" href="/doctor/access/{patient.pid}">Scan QR or enter a code</a>
			{/if}
			</form>
		{:else}
			<p class="text-sm text-[#64748B]">{searched ? 'No patient matches that search.' : 'No patients have shared their record with you yet.'}</p>
		{/each}
	</section>
	{:catch}
		<p class="px-4 text-sm text-[#64748B] lg:px-0">The patient list could not be loaded.</p>
	{/await}
{:else}
	<form class="px-4 pt-4 lg:max-w-xl lg:px-0" method="GET">
		<label class="relative block">
			<span class="material-symbols-outlined field-icon text-[#64748B]" aria-hidden="true">search</span>
			<input class="field field-search" name="q" value={data.q} placeholder="Name, PID, NIC, or passport" />
			<button class="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-brand px-3.5 text-xs font-semibold text-white" type="submit">Find</button>
		</label>
	</form>

	<section class="cards-2 px-4 py-4 lg:px-0">
		{#await data.patients}
			<Skeleton count={4} />
		{:then patients}
		{#each patients as patient}
			<a class="card block" href={patient.access === 'granted' ? `/doctor/patients/${patient.pid}` : `/doctor/access/${patient.pid}`}>
				<div class="flex items-center gap-3">
					<div class="grid h-11 w-11 place-items-center rounded-full bg-brand-soft font-bold text-brand">
						{initials(patient.first_name, patient.last_name)}
					</div>
					<div>
						<p class="font-semibold">{patient.first_name} {patient.last_name}</p>
						<p class="text-sm text-[#64748B]">{[patient.pid, ageLabel(patient.dob), patient.sex].filter(Boolean).join(' • ')}</p>
						{#if patient.access === 'granted'}
							{#if patient.nic || patient.passport}
								<p class="text-sm text-[#64748B]">{patient.nic ? `NIC ${patient.nic}` : ''}{patient.nic && patient.passport ? ' · ' : ''}{patient.passport ? `Passport ${patient.passport}` : ''}</p>
							{/if}
							{#if patient.conditions[0]}<p class="text-sm">{patient.conditions[0]}</p>{/if}
						{:else if patient.access === 'pending'}
							<p class="text-sm text-[#64748B]">Waiting for the patient to allow access</p>
						{:else if patient.access === 'revoked'}
							<p class="text-sm text-[#64748B]">Access revoked. Scan the QR code or enter an access code.</p>
						{:else}
							<p class="text-sm text-[#64748B]">Record locked</p>
						{/if}
					</div>
				</div>
			</a>
		{:else}
			<p class="text-sm text-[#64748B]">No patients match that search.</p>
		{/each}
		{:catch}
			<p class="text-sm text-[#64748B]">The patient list could not be loaded.</p>
		{/await}
	</section>
{/if}
