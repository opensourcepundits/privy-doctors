<script lang="ts">
	import { enhance } from '$app/forms';
	import Badge from '#lib/components/Badge.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { formatDate, liveCopy } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let renewing = $state(false);
	const order = $derived(data.prescription);
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctor/patients/{data.patient.pid}?tab=prescriptions">
		<Icon name="arrow_back" class="text-base" />
		Prescriptions
	</a>
	<div class="mt-3 flex items-center justify-between gap-3">
		<h1 class="display nums text-2xl font-bold text-ink">#{order.code}</h1>
		<Badge>{order.status}</Badge>
	</div>
	<p class="text-sm text-muted">{data.patient.first_name} {data.patient.last_name} · {data.patient.pid}</p>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<article class="card text-sm text-ink">
		<p>{formatDate(order.ordered_at)}</p>
		{#if order.completes_on}<p>Completes {formatDate(order.completes_on)}</p>{/if}
		<p class="mt-2 font-semibold"><Mention text={order.prescriber} /></p>
		<p>{order.specialty} · NPI on file for e-sign</p>
		<p class="mt-2">{order.facility}</p>
		{#if order.course_label}<p class="mt-2 text-muted">{liveCopy(order.course_label)}</p>{/if}
	</article>
	{#each order.photos as photo (photo.id)}
		<a class="card block overflow-hidden hover:border-brand" href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
			<img class="max-h-80 w-full object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} loading="lazy" decoding="async" />
			<p class="mt-2 text-xs text-muted">{photo.file_name}</p>
		</a>
	{/each}
	{#each order.items as item (item.id)}
		<article class="card">
			<h2 class="font-semibold text-ink">{item.name} {item.strength}</h2>
			<p class="text-sm text-muted">{item.form} · {item.frequency}</p>
			<DoseMarks {item} />
			<p class="mt-2 text-sm text-ink">{item.sig}</p>
			<p class="mt-2 text-xs text-muted">Dispense {item.quantity ?? '—'} · {item.supply_label} · {item.refills}</p>
			{#if item.completes_on}<p class="mt-1 text-xs text-muted">Completes {formatDate(item.completes_on)}</p>{/if}
			<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} />
		</article>
	{/each}
	{#if form?.sent}
		<p class="rounded-xl border border-success-border bg-success-soft px-3 py-2 text-sm text-success-fg" role="status">Renewal request transmitted.</p>
	{/if}
	<form
		method="POST"
		action="?/renew"
		use:enhance={() => {
			renewing = true;
			return async ({ update }) => {
				renewing = false;
				await update();
			};
		}}
	>
		<button class="btn" type="submit" disabled={renewing}>
			{renewing ? 'Sending renewal…' : 'Renew prescription'}
		</button>
	</form>
</section>
