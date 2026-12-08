<script lang="ts">
	import { enhance } from '$app/forms';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import DayPlan from '#lib/components/DayPlan.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let rxView = $state<'today' | 'list' | 'calendar'>('today');
	const rxViewOptions = [
		{ value: 'today', label: 'Today' },
		{ value: 'list', label: 'List' },
		{ value: 'calendar', label: 'Calendar' }
	] as const;

	let savingOtc = $state(false);
	let removingOtc = $state(false);
	let confirmRemoveOpen = $state(false);
	let removeTarget = $state<{ id: number; name: string } | null>(null);
	let removeOtcForm: HTMLFormElement | null = null;

	const current = $derived(
		data.prescriptions
			.filter((order) => order.status === 'active')
			.flatMap((order) =>
				order.items.map((item) => ({
					...item,
					prescriber: order.prescriber,
					code: order.code,
					prescription_completes: order.completes_on,
					isSelf: order.code === 'OTC-SELF' || order.prescriber === 'Self-reported'
				}))
			)
	);
	const past = $derived(
		data.prescriptions
			.filter((order) => order.status !== 'active')
			.flatMap((order) =>
				order.items.map((item) => ({
					...item,
					prescriber: order.prescriber,
					status: order.status,
					isSelf: order.code === 'OTC-SELF' || order.prescriber === 'Self-reported'
				}))
			)
	);

	function noteError(id: number) {
		if (!form || !('noteItem' in form) || form.noteItem !== id) return '';
		return 'noteMessage' in form ? (form.noteMessage ?? '') : '';
	}

	function requestRemoveOtc(id: number, name: string) {
		removeTarget = { id, name };
		confirmRemoveOpen = true;
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		{data.circle ? 'Chart' : 'Home'}
	</a>
	<p class="kicker mt-3">Active care plan</p>
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<div>
			<h1 class="display text-2xl font-bold text-ink">{data.patient.first_name} {data.patient.last_name}</h1>
			<p class="text-sm text-muted">Medications and supplements on your current care plan.</p>
		</div>
		<a class="btn-sm-line" href="/patient/prescriptions">
			<Icon name="prescriptions" class="text-[16px]" />
			View prescription orders
		</a>
	</div>
</header>

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	<SegmentedControl
		options={rxViewOptions}
		bind:value={rxView}
		ariaLabel="Medication view"
		mode="group"
		tone="ink"
		size="md"
		fullWidth
	/>

	{#if rxView === 'calendar'}
		<CareCalendar
			events={data.calendarEvents}
			today={data.today}
			title="Medicine calendar"
			subtitle="Active medications, courses, logged doses, and self-reported treatments."
		/>
	{:else if rxView === 'today'}
		<p class="text-xs text-ink-secondary">Each dose is listed in the order you take it today.</p>
		<DayPlan items={current} />
		{#if current.length}
			<div class="space-y-3">
				<h2 class="display text-lg font-semibold text-ink">Notes for your doctors</h2>
				<p class="text-xs text-muted">Leave a note on a medicine or treatment, such as drowsiness, an allergic reaction, or that it was not effective.</p>
				{#each current as med (med.id)}
					<article class="card">
						<h3 class="font-semibold text-ink">{med.name}</h3>
						<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable={!data.circle} message={noteError(med.id)} />
					</article>
				{/each}
			</div>
		{/if}
	{:else}
		{#each current as med (med.id)}
			<article class="card">
				<p class="text-xs text-muted"><Mention text={med.prescriber} /> · <span class="nums">{med.code}</span></p>
				<h2 class="font-semibold text-ink">{med.name}</h2>
				<p class="text-sm text-ink-secondary">{med.strength} {med.form}</p>
				<DoseMarks item={med} />
				<p class="mt-2 text-sm text-muted">{med.schedule_detail}</p>
				<p class="text-xs text-muted">{med.remaining_label} · {med.refills}</p>
				{#if med.prescription_completes}<p class="text-xs text-muted">Prescription completes {formatDate(med.prescription_completes)}</p>{/if}
				{#if med.completes_on}<p class="text-xs text-muted">This medicine completes {formatDate(med.completes_on)}</p>{/if}
				{#if med.isSelf && !data.readOnly}
					<div class="mt-2">
						<button
							class="btn-icon-danger"
							type="button"
							aria-label="Remove from chart"
							title="Remove from chart"
							disabled={removingOtc}
							onclick={() => requestRemoveOtc(med.id, med.name)}
						>
							<Icon name="delete_outline" class="text-[18px]" />
						</button>
					</div>
				{/if}
				<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable={!data.circle} message={noteError(med.id)} />
			</article>
		{:else}
			<p class="card text-sm text-muted">No active medications on file.</p>
		{/each}
	{/if}

	{#if !data.circle}
		<form
			class="card space-y-3"
			method="POST"
			action="?/otc"
			use:enhance={() => {
				savingOtc = true;
				return async ({ update }) => {
					savingOtc = false;
					await update();
				};
			}}
		>
			<h2 class="font-semibold text-ink">Add an over-the-counter supplement</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1">
					<label class="block text-sm font-medium text-ink" for="otc-name">Supplement or medicine name</label>
					<input class="field" id="otc-name" name="name" placeholder="e.g. Vitamin D3" required />
				</div>
				<div class="space-y-1">
					<label class="block text-sm font-medium text-ink" for="otc-detail">Dosage and frequency</label>
					<input class="field" id="otc-detail" name="detail" placeholder="e.g. 1000 IU once daily with food" />
				</div>
			</div>
			{#if form?.message}
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
			{/if}
			<button class="btn" type="submit" disabled={savingOtc} aria-busy={savingOtc}>
				{savingOtc ? 'Saving…' : 'Save to my records'}
			</button>
		</form>
	{/if}

	<h2 class="display text-lg font-semibold text-ink">Past and discontinued</h2>
	{#each past as med (med.id)}
		<article class="card">
			<p class="font-semibold text-ink">{med.name} {med.strength}</p>
			<p class="text-sm text-ink-secondary capitalize">{med.status} · <Mention text={med.prescriber} /></p>
			{#if med.isSelf && !data.readOnly}
				<div class="mt-2">
					<button
						class="btn-icon-danger"
						type="button"
						aria-label="Remove from chart"
						title="Remove from chart"
						disabled={removingOtc}
						onclick={() => requestRemoveOtc(med.id, med.name)}
					>
						<Icon name="delete_outline" class="text-[18px]" />
					</button>
				</div>
			{/if}
			<MedicineNotes itemId={med.id} notes={med.notes} earlier={med.earlier} editable={!data.circle} message={noteError(med.id)} />
		</article>
	{:else}
		<p class="text-sm text-muted">No past or discontinued medications.</p>
	{/each}
</section>

<form
	{@attach (node) => {
		removeOtcForm = node;
		return () => {
			removeOtcForm = null;
		};
	}}
	class="hidden"
	method="POST"
	action="?/removeOtc"
	use:enhance={() => {
		removingOtc = true;
		return async ({ update }) => {
			removingOtc = false;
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
	title={removeTarget ? `Remove ${removeTarget.name}?` : 'Remove supplement?'}
	description="This removes the self-reported supplement from your chart."
	confirmLabel="Remove from chart"
	cancelLabel="Cancel"
	tone="danger"
	busy={removingOtc}
	onconfirm={() => removeOtcForm?.requestSubmit()}
/>
