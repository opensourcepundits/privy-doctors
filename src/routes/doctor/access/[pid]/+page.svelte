<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { ageLabel } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let requesting = $state(false);
	const patient = $derived(data.patient);
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Record locked</p>
	<h1 class="display text-2xl font-bold text-ink lg:text-3xl">{patient.first_name} {patient.last_name}</h1>
	<p class="text-sm text-muted">{[patient.pid, ageLabel(patient.dob, 'years'), patient.sex].filter(Boolean).join(' · ')}</p>
</header>

<section class="mx-4 max-w-xl py-4 lg:mx-0">
	<article class="card text-ink-secondary">
		{#if data.status === 'pending'}
			<p>Waiting for {patient.first_name} to allow access. They have a notification in the patient portal.</p>
		{:else if data.status === 'revoked'}
			<p>{patient.first_name} turned off your access to this record. Scan their QR code or enter their access code to open it again. They can also turn the switch back on from My physicians.</p>
		{:else if patient.has_portal}
			<p>Searching does not open this chart. Ask {patient.first_name} to allow access, or use the QR code or access code on their profile.</p>
			<form
				class="mt-4"
				method="POST"
				action="?/request"
				use:enhance={() => {
					requesting = true;
					return async ({ update }) => {
						requesting = false;
						await update();
					};
				}}
			>
				<button class="btn" type="submit" disabled={requesting}>
					{requesting ? 'Sending request…' : `Ask ${patient.first_name} to allow access`}
				</button>
			</form>
		{:else}
			<p>{patient.first_name} has no portal account, so a request cannot be approved there. Scan the QR code or enter the access code from the clinic.</p>
		{/if}
		<a class="btn mt-3" href="/doctor/scan">
			<Icon name="qr_code_scanner" class="text-lg" />
			Scan QR or enter a code
		</a>
	</article>
</section>
