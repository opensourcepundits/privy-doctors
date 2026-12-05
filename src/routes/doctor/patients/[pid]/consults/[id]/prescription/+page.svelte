<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PrescriptionPhotoField from '#lib/components/PrescriptionPhotoField.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { frequencyTags, mealTags, tagsFrom } from '#lib/doses';
	import { formatDate, isoDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let open = $state(false);
	let medQuery = $state('');
	let medList = $state(false);
	let frequency = $state('');
	let meals = $state<string[]>([]);
	let editingId = $state<number | null>(null);
	let medicineCompletes = $state('');
	let medicineInstruction = $state('');
	let completesOn = $state('');
	let photoPicked = $state(false);
	let savingMed = $state(false);
	let loadedId = 0;

	let confirmOpen = $state(false);
	let confirmTitle = $state('');
	let confirmDescription = $state('');
	let confirmLabel = $state('Remove');
	let pendingConfirmForm = $state<HTMLFormElement | null>(null);
	let confirmedForm: HTMLFormElement | null = null;

	function confirmingRemove(options: { title: string; description: string; confirmLabel: string }): SubmitFunction {
		return (input) => {
			if (confirmedForm !== input.formElement) {
				input.cancel();
				pendingConfirmForm = input.formElement;
				confirmTitle = options.title;
				confirmDescription = options.description;
				confirmLabel = options.confirmLabel;
				confirmOpen = true;
				return;
			}
			confirmedForm = null;
			return async ({ update }) => {
				await update();
			};
		};
	}

	function executeConfirmedForm() {
		const target = pendingConfirmForm;
		confirmOpen = false;
		pendingConfirmForm = null;
		if (!target) return;
		confirmedForm = target;
		target.requestSubmit();
	}

	function blankMedication() {
		editingId = null;
		medQuery = '';
		frequency = '';
		meals = [];
		medicineCompletes = '';
		medicineInstruction = '';
		medList = false;
	}

	function editMedication(order: { id: number; title: string; note?: string | null; tags: string | null; completes_on: Date | string | null }) {
		const marks = tagsFrom(order.tags);
		editingId = order.id;
		medQuery = order.title;
		frequency = marks.frequency;
		meals = [...marks.meals];
		medicineCompletes = isoDate(order.completes_on);
		medicineInstruction = order.note ?? '';
		medList = false;
		open = true;
	}

	function timesFor(med: { doctors: Record<string, { times: number }> }) {
		return med.doctors[String(data.doctor.id)]?.times ?? 0;
	}

	const medMatches = $derived.by(() => {
		const needle = medQuery.trim().toLowerCase();
		if (!needle) return [];
		return data.medicines
			.filter((med) => [med.name, med.description].join(' ').toLowerCase().includes(needle))
			.sort((a, b) => timesFor(b) - timesFor(a) || a.name.localeCompare(b.name))
			.slice(0, 8);
	});

	function chooseMedicine(med: (typeof data.medicines)[number]) {
		medQuery = med.name;
		medList = false;
	}

	$effect.pre(() => {
		const next = isoDate(data.consult.completes_on);
		if (loadedId === data.consult.id) return;
		loadedId = data.consult.id;
		completesOn = next;
	});

	const meds = $derived(data.consult.orders.filter((order) => order.kind === 'medication'));
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctor/patients/{data.patient.pid}/consults/{data.consult.id}">
		<Icon name="arrow_back" class="text-base" /> Consultation
	</a>
	<p class="kicker mt-3">Signed · {data.consult.code}</p>
	<h1 class="display text-2xl font-bold text-ink">Edit prescription</h1>
	<p class="text-sm text-muted">{data.patient.first_name} {data.patient.last_name} · {data.patient.pid}</p>

	{#if data.patient.allergies.length}
		<div class="mt-3 flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-fg" role="status">
			<Icon name="warning" class="shrink-0 text-[16px]" />
			<p class="min-w-0">Allergies: <span class="font-normal">{data.patient.allergies.join(', ')}</span></p>
		</div>
	{:else}
		<p class="mt-3 flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary">
			<Icon name="verified_user" class="shrink-0 text-[15px] text-muted" />
			No known allergies on file
		</p>
	{/if}
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	{#if form?.message}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
	{/if}

	<article class="card space-y-3">
		<div class="flex items-center justify-between gap-2">
			<h2 class="display text-sm font-bold text-ink">Typed medicines</h2>
			<button
				class="btn-sm"
				type="button"
				onclick={() => {
					if (open && editingId == null) {
						open = false;
						return;
					}
					blankMedication();
					open = true;
				}}
			>
				<Icon name="add" class="text-base" />
				Add medication
			</button>
		</div>
		{#each meds as order (order.id)}
			<div class="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5">
				<div class="min-w-0">
					<p class="text-sm font-bold text-ink">{order.title}</p>
					{#if order.tags}
						{@const marks = tagsFrom(order.tags)}
						<div class="mt-1"><DoseMarks item={{ name: order.title, frequency: marks.frequency, schedule_detail: marks.meal }} /></div>
					{/if}
					{#if order.note}<p class="mt-1 text-xs text-ink-secondary">{order.note}</p>{/if}
					{#if order.completes_on}<p class="text-[11px] text-muted">Completes {formatDate(order.completes_on)}</p>{/if}
				</div>
				<div class="flex shrink-0 items-center gap-1">
					<button
						class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						type="button"
						aria-label="Edit {order.title}"
						onclick={() => editMedication(order)}
					>
						<Icon name="edit" class="text-[18px]" />
					</button>
					<form
						method="POST"
						action="?/remove"
						use:enhance={confirmingRemove({
							title: 'Remove medication?',
							description: `Remove ${order.title} from this prescription?`,
							confirmLabel: 'Remove medication'
						})}
					>
						<input type="hidden" name="id" value={order.id} />
						<button
							class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
							type="submit"
							aria-label="Remove {order.title}"
						>
							<Icon name="delete_outline" class="text-[18px]" />
						</button>
					</form>
				</div>
			</div>
		{:else}
			<p class="text-sm text-muted">No medicines typed on this consultation yet.</p>
		{/each}
		{#if open}
			<form
				class="space-y-3 rounded-xl border border-dashed border-line-strong p-3"
				method="POST"
				action="?/medication"
				use:enhance={() => {
					savingMed = true;
					return async ({ result, update }) => {
						savingMed = false;
						if (result.type === 'success' && !result.data?.message) {
							blankMedication();
							open = false;
						}
						await update();
					};
				}}
			>
				{#if editingId}<input type="hidden" name="id" value={editingId} />{/if}
				<div class="relative">
					<label class="block text-sm font-semibold text-ink" for="edit-med-title">
						Medication <span class="text-danger-fg" aria-hidden="true">*</span>
					</label>
					<input
						class="field mt-1"
						id="edit-med-title"
						name="title"
						placeholder="e.g. Amoxicillin 500 mg capsules"
						required
						autocomplete="off"
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={medList && medQuery.trim().length > 0}
						aria-controls="medicine-matches"
						bind:value={medQuery}
						oninput={() => (medList = true)}
						onfocus={() => (medList = true)}
						onblur={() => (medList = false)}
					/>
					{#if medList && medQuery.trim()}
						<ul id="medicine-matches" class="picker-menu" role="listbox">
							{#each medMatches as med (med.name)}
								<li>
									<button
										class="picker-option picker-option-block"
										type="button"
										role="option"
										aria-selected="false"
										onmousedown={(event) => event.preventDefault()}
										onclick={() => chooseMedicine(med)}
									>
										<span class="block text-sm font-semibold text-ink">{med.name}</span>
										{#if med.description}<span class="block text-xs text-muted">{med.description}</span>{/if}
										{#if timesFor(med)}
											<span class="block text-xs text-brand">Prescribed by you {timesFor(med) === 1 ? '1 time' : `${timesFor(med)} times`}</span>
										{/if}
									</button>
								</li>
							{:else}
								<li class="px-3 py-2 text-sm text-muted">No saved medicine matches. This name will be added when you save.</li>
							{/each}
						</ul>
					{/if}
				</div>
				<fieldset>
					<legend class="text-sm font-semibold text-ink">How often</legend>
					<div class="mt-1.5 grid gap-1.5 sm:grid-cols-2">
						<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-ink pointer-coarse:min-h-11">
							<input
								name="frequency"
								type="radio"
								value=""
								checked={frequency === ''}
								onchange={() => (frequency = '')}
							/>
							Custom / None
						</label>
						{#each frequencyTags as tag (tag)}
							<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-ink pointer-coarse:min-h-11">
								<input
									name="frequency"
									type="radio"
									value={tag}
									checked={frequency === tag}
									onchange={() => (frequency = tag)}
								/>
								{tag}
							</label>
						{/each}
					</div>
				</fieldset>
				<fieldset>
					<legend class="text-sm font-semibold text-ink">With meals</legend>
					<div class="mt-1.5 grid gap-1.5 sm:grid-cols-2">
						{#each mealTags as tag (tag)}
							<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-ink pointer-coarse:min-h-11">
								<input
									name="meal"
									type="checkbox"
									value={tag}
									checked={meals.includes(tag)}
									onchange={(event) => {
										const picked = event.currentTarget.checked;
										meals = picked ? [...meals, tag] : meals.filter((item) => item !== tag);
									}}
								/>
								{tag}
							</label>
						{/each}
					</div>
				</fieldset>
				<label class="block text-sm font-semibold text-ink" for="edit-med-note">
					Instruction
					<span class="font-normal text-muted">optional</span>
					<input
						class="field mt-1"
						id="edit-med-note"
						name="note"
						maxlength="300"
						autocomplete="off"
						bind:value={medicineInstruction}
						placeholder="e.g. 1 tab 30 minutes before food, finish full course"
					/>
				</label>
				<div class="block">
					<label class="block text-sm font-semibold text-ink" for="edit-med-complete">
						Medicine completion date
						<span class="font-normal text-muted">optional</span>
					</label>
					<DatePicker class="mt-1" id="edit-med-complete" name="completes_on" bind:value={medicineCompletes} />
				</div>
				<div class="block">
					<label class="block text-sm font-semibold text-ink" for="edit-rx-complete">
						Prescription completion date
						<span class="font-normal text-muted">optional</span>
					</label>
					<DatePicker class="mt-1" id="edit-rx-complete" name="prescription_completes_on" bind:value={completesOn} />
				</div>
				<div class="flex flex-wrap gap-2 [&>button]:w-auto">
					<button class="btn" type="submit" disabled={savingMed}>{savingMed ? 'Saving…' : 'Save medication'}</button>
					<button class="btn-line" type="button" onclick={() => { blankMedication(); open = false; }}>Cancel</button>
				</div>
			</form>
		{/if}
	</article>

	<article class="card space-y-3">
		<h2 class="display text-sm font-bold text-ink">Photograph of the written prescription</h2>
		<p class="text-xs text-muted">Upload a photo instead of typing each medicine.</p>
		{#each data.consult.photos as photo (photo.id)}
			<div class="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5">
				<a href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
					<img class="max-h-48 rounded-lg border border-line bg-surface object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} loading="lazy" decoding="async" />
					<span class="mt-1 block text-xs text-muted">{photo.file_name}</span>
				</a>
				<form
					method="POST"
					action="?/removePhoto"
					use:enhance={confirmingRemove({
						title: 'Remove prescription photo?',
						description: `Remove "${photo.file_name}" from this prescription?`,
						confirmLabel: 'Remove photo'
					})}
				>
					<input type="hidden" name="id" value={photo.id} />
					<button
						class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						type="submit"
						aria-label="Remove prescription photo {photo.file_name}"
					>
						<Icon name="delete_outline" class="text-[18px]" />
					</button>
				</form>
			</div>
		{:else}
			{#if !photoPicked}
				<p class="text-sm text-muted">No photo attached.</p>
			{/if}
		{/each}
		<PrescriptionPhotoField inputId="prescription-photo-edit" bind:selected={photoPicked} />
	</article>
</section>

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmTitle}
	description={confirmDescription}
	confirmLabel={confirmLabel}
	cancelLabel="Cancel"
	tone="danger"
	onconfirm={executeConfirmedForm}
	oncancel={() => (pendingConfirmForm = null)}
/>
