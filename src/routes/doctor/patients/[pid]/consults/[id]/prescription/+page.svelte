<script lang="ts">
	import { enhance } from '$app/forms';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import PrescriptionPhotoField from '#lib/components/PrescriptionPhotoField.svelte';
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
	let loadedId = 0;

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
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand" href="/doctor/patients/{data.patient.pid}/consults/{data.consult.id}">
		<span class="material-symbols-outlined text-base">arrow_back</span> Consultation
	</a>
	<p class="kicker mt-3">Signed · {data.consult.code}</p>
	<h1 class="display text-2xl font-bold">Edit prescription</h1>
	<p class="text-sm text-[#64748B]">{data.patient.first_name} {data.patient.last_name} · {data.patient.pid}</p>
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	{#if form?.message}<p class="text-sm text-red-600">{form.message}</p>{/if}

	<article class="card space-y-3">
		<div class="flex items-center justify-between gap-2">
			<h2 class="display text-sm font-bold">Typed medicines</h2>
			<button
				class="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white"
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
				<span class="material-symbols-outlined text-base">add</span>
				Add medication
			</button>
		</div>
		{#each meds as order (order.id)}
			<div class="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
				<div class="min-w-0">
					<p class="text-sm font-bold">{order.title}</p>
					{#if order.tags}
						{@const marks = tagsFrom(order.tags)}
						<div class="mt-1"><DoseMarks item={{ name: order.title, frequency: marks.frequency, schedule_detail: marks.meal }} /></div>
					{/if}
					{#if order.note}<p class="mt-1 text-xs text-[#334155]">{order.note}</p>{/if}
					{#if order.completes_on}<p class="text-[11px] text-[#64748B]">Completes {formatDate(order.completes_on)}</p>{/if}
				</div>
				<div class="flex shrink-0 items-center gap-1">
					<button class="grid h-8 w-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#E2E8F0]" type="button" aria-label="Edit medication" onclick={() => editMedication(order)}>
						<span class="material-symbols-outlined text-[18px]">edit</span>
					</button>
					<form method="POST" action="?/remove" use:enhance>
						<input type="hidden" name="id" value={order.id} />
						<button class="grid h-8 w-8 place-items-center rounded-lg text-[#64748B] hover:bg-red-50 hover:text-red-600" type="submit" aria-label="Remove medication">
							<span class="material-symbols-outlined text-[18px]">delete_outline</span>
						</button>
					</form>
				</div>
			</div>
		{:else}
			<p class="text-sm text-[#64748B]">No medicines typed on this consultation yet.</p>
		{/each}
		{#if open}
			<form
				class="space-y-3 rounded-xl border border-dashed border-[#CBD5E1] p-3"
				method="POST"
				action="?/medication"
				use:enhance={() => {
					return async ({ result, update }) => {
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
					<input
						class="field"
						name="title"
						placeholder="Medication"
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
										<span class="block text-sm font-semibold">{med.name}</span>
										{#if med.description}<span class="block text-xs text-[#64748B]">{med.description}</span>{/if}
										{#if timesFor(med)}
											<span class="block text-xs text-brand">Prescribed by you {timesFor(med) === 1 ? '1 time' : `${timesFor(med)} times`}</span>
										{/if}
									</button>
								</li>
							{:else}
								<li class="px-3 py-2 text-sm text-[#64748B]">No saved medicine matches. This name will be added when you save.</li>
							{/each}
						</ul>
					{/if}
				</div>
				<fieldset>
					<legend class="text-sm font-semibold">How often</legend>
					<div class="mt-1 grid gap-1 sm:grid-cols-2">
						{#each frequencyTags as tag (tag)}
							<label class="flex items-center gap-2 text-sm">
								<input
									name="frequency"
									type="checkbox"
									value={tag}
									checked={frequency === tag}
									onchange={(event) => (frequency = event.currentTarget.checked ? tag : '')}
								/>
								{tag}
							</label>
						{/each}
					</div>
				</fieldset>
				<fieldset>
					<legend class="text-sm font-semibold">With meals</legend>
					<div class="mt-1 grid gap-1 sm:grid-cols-2">
						{#each mealTags as tag (tag)}
							<label class="flex items-center gap-2 text-sm">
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
				<label class="block text-sm font-semibold">
					Instruction
					<span class="font-normal text-[#64748B]">optional</span>
					<input
						class="field mt-1"
						name="note"
						maxlength="300"
						autocomplete="off"
						bind:value={medicineInstruction}
						placeholder="e.g. 1 tab 30 minutes before food, finish full course"
					/>
				</label>
				<label class="block text-sm font-semibold">
					Medicine completion date
					<span class="font-normal text-[#64748B]">optional</span>
					<input class="field mt-1" name="completes_on" type="date" bind:value={medicineCompletes} />
				</label>
				<label class="block text-sm font-semibold">
					Prescription completion date
					<span class="font-normal text-[#64748B]">optional</span>
					<input class="field mt-1" name="prescription_completes_on" type="date" bind:value={completesOn} />
				</label>
				<div class="flex flex-wrap gap-2 [&>button]:w-auto">
					<button class="btn" type="submit">Save medication</button>
					<button class="btn-line" type="button" onclick={() => { blankMedication(); open = false; }}>Cancel</button>
				</div>
			</form>
		{/if}
	</article>

	<article class="card space-y-3">
		<h2 class="display text-sm font-bold">Photograph of the written prescription</h2>
		<p class="text-xs text-[#64748B]">Upload a photo instead of typing each medicine.</p>
		{#each data.consult.photos as photo (photo.id)}
			<div class="flex items-start justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
				<a href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
					<img class="max-h-48 rounded-lg border border-[#E2E8F0] bg-white object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} />
					<span class="mt-1 block text-xs text-[#64748B]">{photo.file_name}</span>
				</a>
				<form method="POST" action="?/removePhoto" use:enhance>
					<input type="hidden" name="id" value={photo.id} />
					<button class="grid h-8 w-8 place-items-center rounded-lg text-[#64748B] hover:bg-red-50 hover:text-red-600" type="submit" aria-label="Remove prescription photo">
						<span class="material-symbols-outlined text-[18px]">delete_outline</span>
					</button>
				</form>
			</div>
		{:else}
			{#if !photoPicked}
				<p class="text-sm text-[#64748B]">No photo attached.</p>
			{/if}
		{/each}
		<PrescriptionPhotoField inputId="prescription-photo-edit" bind:selected={photoPicked} />
	</article>
</section>
