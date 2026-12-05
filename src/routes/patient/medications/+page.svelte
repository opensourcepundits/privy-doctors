<script lang="ts">
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import DayPlan from '#lib/components/DayPlan.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let rxView = $state<'today' | 'list' | 'calendar'>('today');
	const current = $derived(data.prescriptions.filter((order) => order.status === 'active').flatMap((order) => order.items.map((item) => ({ ...item, prescriber: order.prescriber, code: order.code, prescription_completes: order.completes_on, isSelf: order.code === 'OTC-SELF' || order.prescriber === 'Self-reported' }))));
	const past = $derived(data.prescriptions.filter((order) => order.status !== 'active').flatMap((order) => order.items.map((item) => ({ ...item, prescriber: order.prescriber, status: order.status, isSelf: order.code === 'OTC-SELF' || order.prescriber === 'Self-reported' }))));

	function noteError(id: number) {
		if (!form || !('noteItem' in form) || form.noteItem !== id) return '';
		return 'noteMessage' in form ? (form.noteMessage ?? '') : '';
	}
</script>

<header class="px-4 pt-5">
	<a class="text-sm font-semibold text-brand" href="/patient">Home</a>
	<p class="kicker mt-3">Cardiology care plan</p>
	<h1 class="display text-2xl font-bold">{data.patient.first_name} {data.patient.last_name}</h1>
	<p class="text-sm">Medications on your current care plan.</p>
</header>

<section class="space-y-3 px-4 py-4">
	<div class="flex rounded-full border border-[#CBD5E1] bg-white p-0.5 text-xs font-semibold">
		<button class="flex-1 rounded-full px-3 py-1.5 {rxView === 'today' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'today'} onclick={() => (rxView = 'today')}>Today</button>
		<button class="flex-1 rounded-full px-3 py-1.5 {rxView === 'list' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'list'} onclick={() => (rxView = 'list')}>List</button>
		<button class="flex-1 rounded-full px-3 py-1.5 {rxView === 'calendar' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'calendar'} onclick={() => (rxView = 'calendar')}>Calendar</button>
	</div>
	{#if rxView === 'calendar'}
		<CareCalendar
			events={data.calendarEvents}
			today={data.today}
			title="Medicine calendar"
			subtitle="Active medications, courses, logged doses, and self-reported treatments."
		/>
	{:else if rxView === 'today'}
		<p class="text-xs text-[#334155]">Each dose is listed in the order you take it today.</p>
		<DayPlan items={current} />
		{#if current.length}
			<div class="space-y-3">
				<h2 class="display text-lg font-semibold">Notes for your doctors</h2>
				<p class="text-xs text-[#64748B]">Leave a note on a medicine or treatment, such as drowsiness, an allergic reaction, or that it was not effective.</p>
				{#each current as med (med.id)}
					<article class="card">
						<h3 class="font-semibold">{med.name}</h3>
						<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable message={noteError(med.id)} />
					</article>
				{/each}
			</div>
		{/if}
	{:else}
	{#each current as med (med.id)}
		<article class="card">
			<p class="text-xs text-[#64748B]"><Mention text={med.prescriber} /> · {med.code}</p>
			<h2 class="font-semibold">{med.name}</h2>
			<p class="text-sm">{med.strength} {med.form}</p>
			<DoseMarks item={med} />
			<p class="mt-2 text-sm text-[#64748B]">{med.schedule_detail}</p>
			<p class="text-xs text-[#64748B]">{med.remaining_label} · {med.refills}</p>
			{#if med.prescription_completes}<p class="text-xs text-[#64748B]">Prescription completes {formatDate(med.prescription_completes)}</p>{/if}
			{#if med.completes_on}<p class="text-xs text-[#64748B]">This medicine completes {formatDate(med.completes_on)}</p>{/if}
			{#if med.isSelf && !data.preview}
				<form
					class="mt-2"
					method="POST"
					action="?/removeOtc"
					onsubmit={(event) => {
						if (!confirm(`Remove ${med.name} from your chart?`)) event.preventDefault();
					}}
				>
					<input type="hidden" name="id" value={med.id} />
					<button class="btn-sm-danger" type="submit">
						<span class="material-symbols-outlined text-[15px]">delete_outline</span>
						Remove from chart
					</button>
				</form>
			{/if}
			<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable message={noteError(med.id)} />
		</article>
	{/each}
	{/if}
	<form class="card space-y-2" method="POST" action="?/otc">
		<p class="font-semibold">Add an over-the-counter supplement</p>
		<input class="field" name="name" placeholder="Name" required />
		<input class="field" name="detail" placeholder="Dosage and frequency" />
		{#if form?.message}<p class="text-sm text-red-600">{form.message}</p>{/if}
		<button class="btn" type="submit">Save to my records</button>
	</form>
	<h2 class="display text-lg font-semibold">Past and discontinued</h2>
	{#each past as med (med.id)}
		<article class="card">
			<p class="font-semibold">{med.name} {med.strength}</p>
			<p class="text-sm capitalize">{med.status} · <Mention text={med.prescriber} /></p>
			{#if med.isSelf && !data.preview}
				<form
					class="mt-2"
					method="POST"
					action="?/removeOtc"
					onsubmit={(event) => {
						if (!confirm(`Remove ${med.name} from your chart?`)) event.preventDefault();
					}}
				>
					<input type="hidden" name="id" value={med.id} />
					<button class="btn-sm-danger" type="submit">
						<span class="material-symbols-outlined text-[15px]">delete_outline</span>
						Remove from chart
					</button>
				</form>
			{/if}
			<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable message={noteError(med.id)} />
		</article>
	{/each}
</section>
