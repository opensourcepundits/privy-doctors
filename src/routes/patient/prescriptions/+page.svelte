<script lang="ts">
	import { enhance } from '$app/forms';
	import Badge from '#lib/components/Badge.svelte';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import DayPlan from '#lib/components/DayPlan.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import { eyesOn } from '#lib/eyes';
	import { formatDate, liveCopy } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let rxView = $state<'today' | 'orders' | 'calendar'>('today');
	const rxViewOptions = [
		{ value: 'today', label: 'Today' },
		{ value: 'orders', label: 'Orders' },
		{ value: 'calendar', label: 'Calendar' }
	] as const;

	let confirmRemoveOpen = $state(false);
	let removingSelf = $state(false);
	let removeTarget = $state<{ id: number; label: string } | null>(null);
	let removeSelfForm: HTMLFormElement | null = null;

	const active = $derived(data.prescriptions.filter((item) => item.status === 'active'));
	const activeMeds = $derived(active.flatMap((order) => order.items));
	const past = $derived(data.prescriptions.filter((item) => item.status !== 'active'));
	const activeCount = $derived(active.reduce((sum, order) => sum + order.items.length, 0));
	const pageError = $derived(
		form && 'noteMessage' in form && !('noteItem' in form) ? (form.noteMessage ?? '') : ''
	);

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

	function requestRemoveSelf(id: number, label: string) {
		removeTarget = { id, label };
		confirmRemoveOpen = true;
	}
</script>

{#snippet prescription(order: (typeof data.prescriptions)[number], startOpen: boolean)}
	{@const marker = flag(order.status)}
	<div class="flex items-start gap-2 border-t border-line pr-3">
		<details class="group min-w-0 flex-1" open={startOpen}>
			<summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
				<div class="min-w-0">
					<p class="font-semibold text-ink"><Mention text={order.prescriber} /> · {formatDate(order.ordered_at)}</p>
					<p class="truncate text-sm text-muted">{order.items.length ? order.items.map((item) => item.name).join(', ') : order.photos.length ? 'Photograph of the written prescription' : order.course_label}</p>
				</div>
				<span class="flex shrink-0 items-center gap-2">
					<Badge tone={marker.tone}>{marker.label}</Badge>
					<Icon name="expand_more" class="text-muted transition-transform group-open:rotate-180" />
				</span>
			</summary>
			<div class="space-y-3 border-t border-line bg-surface-subtle px-4 py-3">
				<p class="text-xs text-muted"><span class="nums">{order.code}</span>{#if order.course_label} · {liveCopy(order.course_label)}{/if}{#if order.completes_on} · Completes {formatDate(order.completes_on)}{/if}</p>
				{#each order.items as item (item.id)}
					<div class="rounded-lg border border-line bg-surface px-3 py-2.5">
						<p class="font-semibold text-ink">{item.name}</p>
						<p class="text-sm text-ink-secondary">{item.strength} {item.form}</p>
						<DoseMarks {item} />
						{#if item.sig}<p class="mt-1 text-sm text-ink">{item.sig}</p>{/if}
						<p class="mt-1 text-xs text-muted">{[item.supply_label, item.refills, item.completes_on ? `Completes ${formatDate(item.completes_on)}` : ''].filter(Boolean).join(' · ')}</p>
						<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} editable={!data.circle} message={noteError(item.id)} />
					</div>
				{/each}
				{#each order.photos as photo (photo.id)}
					<a class="block overflow-hidden rounded-lg border border-line bg-surface" href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
						<img class="max-h-64 w-full object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} loading="lazy" decoding="async" />
					</a>
				{/each}
				{#if !data.readOnly && (order.code === 'OTC-SELF' || order.prescriber === 'Self-reported')}
					<div>
						<button
							class="btn-icon-danger"
							type="button"
							aria-label="Remove from chart"
							title="Remove from chart"
							disabled={removingSelf}
							onclick={() =>
								requestRemoveSelf(
									Number(order.id),
									order.items.length ? order.items.map((item) => item.name).join(', ') : 'this self-reported supplement'
								)}
						>
							<Icon name="delete_outline" class="text-[18px]" />
						</button>
					</div>
				{/if}
			</div>
		</details>
		{#if !data.readOnly}
			<div class="pt-2">
				<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back="/patient/prescriptions" />
			</div>
		{/if}
	</div>
{/snippet}

<header class="px-4 pt-5 lg:px-0">
	<p class="kicker nums">{data.patient.pid}</p>
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<div>
			<h1 class="display text-2xl font-bold text-ink">{data.patient.first_name} {data.patient.last_name}</h1>
			<p class="text-sm text-muted"><span class="nums">{activeCount}</span> active medications · <span class="nums">{past.length}</span> past orders</p>
		</div>
		<a class="btn-sm-line" href="/patient/medications">
			<Icon name="medication" class="text-[16px]" />
			Care plan &amp; OTC
		</a>
	</div>
</header>

{#if pageError}
	<p class="mx-4 mt-4 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:mx-0" role="alert">{pageError}</p>
{/if}

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	<div class="overflow-hidden rounded-xl border border-line bg-surface">
		<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
			<h2 class="display text-lg font-semibold text-ink">Active prescriptions</h2>
			<div class="flex items-center gap-2">
				<SegmentedControl
					options={rxViewOptions}
					bind:value={rxView}
					ariaLabel="Prescription view"
					mode="group"
					tone="ink"
					size="sm"
				/>
				<p class="nums text-sm text-muted">{active.length}</p>
			</div>
		</div>
		{#if rxView === 'calendar'}
			<div class="border-t border-line bg-surface-subtle p-3">
				<CareCalendar
					events={data.calendarEvents}
					today={data.today}
					title="Prescriptions & treatments calendar"
					subtitle="Prescription courses, logged doses, and self-reported medicines by date."
				/>
			</div>
		{:else if rxView === 'today'}
			{#if !data.readOnly}
				{#each active as order (order.id)}
					<div class="flex items-center justify-between gap-3 border-t border-line px-4 py-2">
						<p class="min-w-0 truncate text-sm font-semibold text-ink">{order.items.length ? order.items.map((item) => item.name).join(', ') : order.code}</p>
						<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back="/patient/prescriptions" />
					</div>
				{/each}
			{/if}
			<div class="border-t border-line bg-surface-subtle px-4 py-3">
				<p class="mb-2 text-xs text-ink-secondary">Each dose is listed in the order you take it today. A medicine taken more than once appears once for each dose.</p>
				<DayPlan items={activeMeds} />
				{#if activeMeds.length}
					<div class="mt-4 space-y-3">
						<h3 class="text-sm font-semibold text-ink">Notes on these medicines</h3>
						{#each activeMeds as item (item.id)}
							<article class="rounded-lg border border-line bg-surface px-3 py-2.5">
								<p class="font-semibold text-ink">{item.name}</p>
								<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} editable={!data.circle} message={noteError(item.id)} />
							</article>
						{/each}
					</div>
				{/if}
			</div>
		{:else}
			{#each active as order, index (order.id)}
				{@render prescription(order, index === 0)}
			{:else}
				<p class="border-t border-line px-4 py-4 text-sm text-muted">No active prescriptions.</p>
			{/each}
		{/if}
	</div>

	<div class="overflow-hidden rounded-xl border border-line bg-surface">
		<div class="flex items-center justify-between gap-3 px-4 py-3">
			<h2 class="display text-lg font-semibold text-ink">Past prescriptions</h2>
			<p class="nums text-sm text-muted">{past.length}</p>
		</div>
		{#each past as order (order.id)}
			{@render prescription(order, false)}
		{:else}
			<p class="border-t border-line px-4 py-4 text-sm text-muted">No past prescriptions.</p>
		{/each}
	</div>
</section>

<form
	{@attach (node) => {
		removeSelfForm = node;
		return () => {
			removeSelfForm = null;
		};
	}}
	class="hidden"
	method="POST"
	action="?/removeSelf"
	use:enhance={() => {
		removingSelf = true;
		return async ({ update }) => {
			removingSelf = false;
			confirmRemoveOpen = false;
			removeTarget = null;
			await update();
		};
	}}
>
	<input type="hidden" name="id" value={removeTarget?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmRemoveOpen}
	title="Remove self-reported supplement?"
	description={removeTarget ? `This removes ${removeTarget.label} from your chart.` : 'This removes the self-reported supplement from your chart.'}
	confirmLabel="Remove from chart"
	cancelLabel="Cancel"
	tone="danger"
	busy={removingSelf}
	onconfirm={() => removeSelfForm?.requestSubmit()}
/>
