<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { ageLabel, initials } from '#lib/format';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Data</p>
	<h1 class="display text-2xl font-bold text-ink lg:text-3xl">My patients</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">Everyone who has granted you access. Open a chart to see the full history.</p>
</header>

<form class="px-4 pt-4 lg:px-0" method="GET" role="search">
	<label class="relative block lg:max-w-xl" for="analytics-patient-search">
		<span class="sr-only">Search your patients by name, PID, NIC, or passport</span>
		<Icon name="search" class="field-icon text-muted" />
		<input class="field field-search" id="analytics-patient-search" name="q" value={data.q} placeholder="Name, PID, NIC, or passport" />
		<button class="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-brand px-3.5 text-xs font-semibold text-surface hover:bg-brand-strong pointer-coarse:min-h-10" type="submit">Find</button>
	</label>
</form>

<p class="px-4 pt-3 text-sm text-muted lg:px-0">People who have granted you access</p>

{#await data.patients}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
{:then patients}
	<p class="px-4 text-sm text-muted lg:px-0">{patients.length} {patients.length === 1 ? 'patient' : 'patients'}</p>
	<section class="cards-2 px-4 py-4 lg:px-0">
		{#each patients as patient (patient.pid)}
			<a class="card block hover:border-brand" href="/doctor/patients/{patient.pid}">
				<div class="flex items-center gap-3">
					<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
						{initials(patient.first_name, patient.last_name)}
					</div>
					<div class="min-w-0">
						<p class="font-semibold text-ink">{patient.first_name} {patient.last_name}</p>
						<p class="text-sm text-muted">{[ageLabel(patient.dob), patient.sex, patient.pid].filter(Boolean).join(' · ')}</p>
					</div>
				</div>
				{#if patient.conditions.length}
					<p class="mt-3 line-clamp-2 text-sm text-muted">{patient.conditions.join(' · ')}</p>
				{/if}
				<span class="btn-sm mt-3">Open chart</span>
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
