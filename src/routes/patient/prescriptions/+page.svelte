<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import DayPlan from '#lib/components/DayPlan.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { eyesOn } from '#lib/eyes';
	import { formatDate, liveCopy } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let rxView = $state<'today' | 'orders' | 'calendar'>('today');
	const active = $derived(data.prescriptions.filter((item) => item.status === 'active'));
	const activeMeds = $derived(active.flatMap((order) => order.items));
	const past = $derived(data.prescriptions.filter((item) => item.status !== 'active'));
	const activeCount = $derived(active.reduce((sum, order) => sum + order.items.length, 0));

	function flag(status: string): { label: string; tone: 'brand' | 'success' | 'ceased' | 'warning' } {
		if (status === 'active') return { label: 'Ongoing', tone: 'brand' };
		if (status === 'completed') return { label: 'Completed', tone: 'success' };
		if (status === 'ceased') return { label: 'Ceased', tone: 'ceased' };
		return { label: status, tone: 'warning' };
	}

	function noteError(id: number) {
		if (!form || !('noteItem' in form) || form.noteItem !== id) return '';
		return 'noteMessage' in form ? (form.noteMessage ?? '') : '';
	}
</script>

{#snippet prescription(order: (typeof data.prescriptions)[number], startOpen: boolean)}
	{@const marker = flag(order.status)}
	<div class="flex items-start gap-2 border-t border-[#E2E8F0] pr-3">
	<details class="group min-w-0 flex-1" open={startOpen}>
		<summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
			<div class="min-w-0">
				<p class="font-semibold"><Mention text={order.prescriber} /> · {formatDate(order.ordered_at)}</p>
				<p class="truncate text-sm text-[#64748B]">{order.items.length ? order.items.map((item) => item.name).join(', ') : order.photos.length ? 'Photograph of the written prescription' : order.course_label}</p>
			</div>
			<span class="flex shrink-0 items-center gap-2">
				<Badge tone={marker.tone}>{marker.label}</Badge>
				<span class="material-symbols-outlined text-[#64748B] transition-transform group-open:rotate-180">expand_more</span>
			</span>
		</summary>
		<div class="space-y-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
			<p class="text-xs text-[#64748B]">{order.code}{#if order.course_label} · {liveCopy(order.course_label)}{/if}{#if order.completes_on} · Completes {formatDate(order.completes_on)}{/if}</p>
			{#each order.items as item (item.id)}
				<div class="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
					<p class="font-semibold">{item.name}</p>
					<p class="text-sm text-[#334155]">{item.strength} {item.form}</p>
					<DoseMarks {item} />
					{#if item.sig}<p class="mt-1 text-sm">{item.sig}</p>{/if}
					<p class="mt-1 text-xs text-[#64748B]">{[item.supply_label, item.refills, item.completes_on ? `Completes ${formatDate(item.completes_on)}` : ''].filter(Boolean).join(' · ')}</p>
					<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} editable message={noteError(item.id)} />
				</div>
			{/each}
			{#each order.photos as photo (photo.id)}
				<a class="block overflow-hidden rounded-xl border border-[#E2E8F0] bg-white" href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
					<img class="max-h-64 w-full object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} />
				</a>
			{/each}
			{#if !data.preview && (order.code === 'OTC-SELF' || order.prescriber === 'Self-reported')}
				<form
					method="POST"
					action="?/removeSelf"
					onsubmit={(event) => {
						if (!confirm('Remove this self-reported supplement from your chart?')) event.preventDefault();
					}}
				>
					<input type="hidden" name="id" value={order.id} />
					<button class="btn-sm-danger" type="submit">
						<span class="material-symbols-outlined text-[15px]">delete_outline</span>
						Remove from chart
					</button>
				</form>
			{/if}
		</div>
	</details>
	<div class="pt-2">
		<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back="/patient/prescriptions" />
	</div>
	</div>
{/snippet}

<header class="px-4 pt-5 lg:px-0">
	<p class="kicker">{data.patient.pid}</p>
	<h1 class="display text-2xl font-bold">{data.patient.first_name} {data.patient.last_name}</h1>
	<p class="text-sm text-[#64748B]">{activeCount} active medications · {past.length} past orders</p>
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	<div class="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
		<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
			<h2 class="display text-lg font-semibold">Active prescriptions</h2>
			<div class="flex items-center gap-2">
				<div class="flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-xs font-semibold">
					<button class="rounded-full px-3 py-1 {rxView === 'today' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'today'} onclick={() => (rxView = 'today')}>Today</button>
					<button class="rounded-full px-3 py-1 {rxView === 'orders' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'orders'} onclick={() => (rxView = 'orders')}>Orders</button>
					<button class="rounded-full px-3 py-1 {rxView === 'calendar' ? 'bg-[#0F172A] text-white' : 'text-[#334155]'}" type="button" aria-pressed={rxView === 'calendar'} onclick={() => (rxView = 'calendar')}>Calendar</button>
				</div>
				<p class="text-sm text-[#64748B]">{active.length}</p>
			</div>
		</div>
		{#if rxView === 'calendar'}
			<div class="border-t border-[#E2E8F0] bg-[#F8FAFC] p-3">
				<CareCalendar
					events={data.calendarEvents}
					today={data.today}
					title="Prescriptions & treatments calendar"
					subtitle="Prescription courses, logged doses, and self-reported medicines by date."
				/>
			</div>
		{:else if rxView === 'today'}
			{#each active as order (order.id)}
				<div class="flex items-center justify-between gap-3 border-t border-[#E2E8F0] px-4 py-2">
					<p class="min-w-0 truncate text-sm font-semibold">{order.items.length ? order.items.map((item) => item.name).join(', ') : order.code}</p>
					<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back="/patient/prescriptions" />
				</div>
			{/each}
			<div class="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
				<p class="mb-2 text-xs text-[#334155]">Each dose is listed in the order you take it today. A medicine taken more than once appears once for each dose.</p>
				<DayPlan items={activeMeds} />
				{#if activeMeds.length}
					<div class="mt-4 space-y-3">
						<h3 class="text-sm font-semibold">Notes on these medicines</h3>
						{#each activeMeds as item (item.id)}
							<article class="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
								<p class="font-semibold">{item.name}</p>
								<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} editable message={noteError(item.id)} />
							</article>
						{/each}
					</div>
				{/if}
			</div>
		{:else}
			{#each active as order, index (order.id)}
				{@render prescription(order, index === 0)}
			{:else}
				<p class="border-t border-[#E2E8F0] px-4 py-4 text-sm text-[#64748B]">No active prescriptions.</p>
			{/each}
		{/if}
	</div>

	<div class="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
		<div class="flex items-center justify-between gap-3 px-4 py-3">
			<h2 class="display text-lg font-semibold">Past prescriptions</h2>
			<p class="text-sm text-[#64748B]">{past.length}</p>
		</div>
		{#each past as order (order.id)}
			{@render prescription(order, false)}
		{:else}
			<p class="border-t border-[#E2E8F0] px-4 py-4 text-sm text-[#64748B]">No past prescriptions.</p>
		{/each}
	</div>
</section>
