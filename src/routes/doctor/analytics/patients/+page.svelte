<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import PatientAccessDialog from '#lib/components/PatientAccessDialog.svelte';
	import { ageLabel, initials } from '#lib/format';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Data</p>
	<h1 class="display text-2xl font-bold text-ink lg:text-3xl">My patients</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">Everyone who has granted you access. Open a chart to see the full history.</p>
	<div class="action-row mt-4">
		<PatientAccessDialog variant="primary" />
	</div>
</header>

<form class="px-4 pt-4 lg:px-0" method="GET" role="search">
	<label class="relative block lg:max-w-xl" for="analytics-patient-search">
		<span class="sr-only">Search your patients by name, PID, NIC, or passport</span>
		<Icon name="search" class="field-icon text-muted" />
		<input class="field field-search" id="analytics-patient-search" name="q" value={data.q} placeholder="Name, PID, NIC, or passport" />
		<button class="field-search-btn" type="submit">Find</button>
	</label>
</form>

<p class="px-4 pt-3 text-sm text-muted lg:px-0">People who have granted you access</p>

{#await data.patients}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
{:then patients}
	<p class="px-4 text-sm text-muted lg:px-0">{patients.length} {patients.length === 1 ? 'patient' : 'patients'}</p>
	<section class="cards-2 px-4 py-4 lg:px-0">
		{#each patients as patient (patient.pid)}
			<a class="card card-fill card-interactive" href="/doctor/patients/{patient.pid}">
				<div class="flex items-center gap-3">
					<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
						{initials(patient.first_name, patient.last_name)}
					</div>
					<div class="min-w-0">
						<p class="truncate font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
						<p class="truncate text-sm text-muted">{[ageLabel(patient.dob), patient.sex, patient.pid].filter(Boolean).join(' · ')}</p>
					</div>
				</div>
				{#if patient.conditions.length}
					<p class="mt-3 line-clamp-2 text-sm text-muted">{patient.conditions.join(' · ')}</p>
				{/if}
				<div class="card-footer">
					<span class="btn-sm">Open chart</span>
				</div>
			</a>
		{:else}
			<p class="text-sm text-muted">
				{data.q ? 'No patients match that search.' : 'No patients are on your list yet. They appear here once access is granted.'}
			</p>
		{/each}
	</section>
{:catch}
	<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
		<p>The patient list could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
