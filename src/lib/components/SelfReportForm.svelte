<script lang="ts">
	import { enhance } from '$app/forms';
	import ReportMedCards from '#lib/components/ReportMedCards.svelte';
	import Select from '#lib/components/Select.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { isReportKind, reportKinds, reportShows, type MedEntry, type SelfReportDraft } from '#lib/report-form';

	let {
		today,
		values,
		message = '',
		clinicians,
		attachments = false,
		submitLabel,
		submitIcon = '',
		kicker = '',
		action = ''
	}: {
		today: string;
		values: SelfReportDraft;
		message?: string;
		clinicians?: { id: number; name: string; credentials: string; specialty: string }[];
		attachments?: boolean;
		submitLabel: string;
		submitIcon?: string;
		kicker?: string;
		action?: string;
	} = $props();

	const severityLabel = { mild: 'Mild', moderate: 'Moderate', severe: 'Severe' } as const;
	function snapshot() {
		return {
			kind: values.kind,
			title: values.title,
			occurredOn: values.occurredOn,
			endedOn: values.endedOn,
			location: values.location,
			doctors: [...(values.doctors ?? [])],
			duration: values.duration,
			severity: values.severity,
			detail: values.detail,
			ongoing: values.ongoing,
			systolic: values.systolic ?? '',
			diastolic: values.diastolic ?? '',
			heartRate: values.heartRate ?? '',
			meds: values.meds.map((med: MedEntry) => ({
				name: med.name,
				dose: med.dose,
				instruction: med.instruction ?? ''
			}))
		};
	}
	const draft = snapshot();
	let kind = $state(isReportKind(draft.kind) ? draft.kind : '');
	let title = $state(draft.title);
	let occurredOn = $state(draft.occurredOn);
	let endedOn = $state(draft.endedOn);
	let location = $state(draft.location);
	let doctors = $state<string[]>(draft.doctors);
	let doctorInput = $state('');
	let ongoing = $state(draft.ongoing);
	let duration = $state(draft.duration);
	let severity = $state(draft.severity);
	let systolic = $state(draft.systolic);
	let diastolic = $state(draft.diastolic);
	let heartRate = $state(draft.heartRate);
	let detail = $state(draft.detail);
	let cards = $state(
		draft.meds.map((med: MedEntry, index: number) => ({
			id: index + 1,
			name: med.name,
			dose: med.dose,
			instruction: med.instruction ?? ''
		}))
	);
	let showPhysicians = $state(false);
	let submitting = $state(false);
	let selectedFiles = $state<File[]>([]);
	let fileError = $state('');
	let draggingFiles = $state(false);
	const MAX_FILES = 4;
	const MAX_FILE_BYTES = 8 * 1024 * 1024;

	function formatFileSize(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function isPdfFile(file: File) {
		return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
	}

	function syncInputFiles(input: HTMLInputElement | null, files: File[]) {
		if (!input || typeof DataTransfer === 'undefined') return;
		const dt = new DataTransfer();
		for (const file of files) dt.items.add(file);
		input.files = dt.files;
	}

	function appendFiles(incoming: FileList | File[], input: HTMLInputElement | null) {
		fileError = '';
		const next = [...selectedFiles];
		for (const file of Array.from(incoming)) {
			if (next.length >= MAX_FILES) {
				fileError = `You can attach at most ${MAX_FILES} files.`;
				break;
			}
			if (file.size > MAX_FILE_BYTES) {
				fileError = `“${file.name}” is larger than 8 MB.`;
				continue;
			}
			const duplicate = next.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified);
			if (!duplicate) next.push(file);
		}
		selectedFiles = next;
		syncInputFiles(input, next);
	}

	function handleFileChange(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		if (input.files?.length) appendFiles(input.files, input);
	}

	function handleFileDrop(event: DragEvent) {
		event.preventDefault();
		draggingFiles = false;
		const input = document.getElementById('files') as HTMLInputElement | null;
		if (event.dataTransfer?.files?.length) appendFiles(event.dataTransfer.files, input);
	}

	function removeFile(index: number) {
		fileError = '';
		const next = selectedFiles.filter((_, idx) => idx !== index);
		selectedFiles = next;
		const input = document.getElementById('files') as HTMLInputElement | null;
		syncInputFiles(input, next);
	}

	function addDoctor() {
		const cleaned = doctorInput.replace(/\s+/g, ' ').trim().slice(0, 100);
		if (!cleaned || doctors.length >= 10) return;
		if (!doctors.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
			doctors = [...doctors, cleaned];
		}
		doctorInput = '';
	}

	function removeDoctor(index: number) {
		doctors = doctors.filter((_, idx) => idx !== index);
	}

	const modules = $derived(reportShows(kind));
	const locationHint = $derived(
		kind === 'third_party_consultation'
			? 'Optional. Clinic, hospital, or doctor’s office where you were seen.'
			: kind === 'scan'
				? 'Optional. Clinic or hospital where the scan was done.'
				: kind === 'laboratory'
					? 'Optional. Lab or clinic where the test was done.'
					: kind === 'vaccination'
						? 'Optional. Pharmacy, clinic, or hospital where it was given.'
						: kind === 'procedure'
							? 'Optional. Clinic or hospital where the procedure was done.'
							: 'Optional. Clinic, hospital, or place where it happened.'
	);
</script>

<form
	class="card space-y-3"
	method="POST"
	action={action || undefined}
	enctype={attachments ? 'multipart/form-data' : undefined}
	use:enhance={() => {
		submitting = true;
		return async ({ result, update }) => {
			try {
				await update({ reset: result.type === 'redirect' });
			} finally {
				submitting = false;
			}
		};
	}}
>
	{#if kicker}
		<p class="kicker">{kicker}</p>
	{/if}
	{#if message}
		<p class="text-sm text-red-600">{message}</p>
	{/if}
	<label class="block text-sm font-semibold" for="kind">
		What you are reporting
		<Select
			class="mt-1"
			id="kind"
			name="kind"
			required
			placeholder="Choose"
			bind:value={kind}
			options={reportKinds.map(([value, label]) => ({ value, label }))}
		/>
	</label>
	{#if modules.bp}
		<div class="grid grid-cols-2 gap-3">
			<label class="block text-sm font-semibold" for="bp-systolic">
				Systolic <span class="font-normal text-[#64748B]">mmHg</span>
				<input class="field mt-1" id="bp-systolic" name="systolic" type="number" inputmode="numeric" min="40" max="300" required bind:value={systolic} placeholder="120" />
			</label>
			<label class="block text-sm font-semibold" for="bp-diastolic">
				Diastolic <span class="font-normal text-[#64748B]">mmHg</span>
				<input class="field mt-1" id="bp-diastolic" name="diastolic" type="number" inputmode="numeric" min="20" max="200" required bind:value={diastolic} placeholder="80" />
			</label>
		</div>
		<label class="block text-sm font-semibold" for="bp-heart-rate">
			Heart rate <span class="font-normal text-[#64748B]">bpm · optional</span>
			<input class="field mt-1" id="bp-heart-rate" name="heart_rate" type="number" inputmode="numeric" min="30" max="240" bind:value={heartRate} placeholder="72" />
		</label>
	{:else}
		<label class="block text-sm font-semibold" for="title">
			Title
			<input
				class="field mt-1"
				id="title"
				name="title"
				required
				maxlength="120"
				autocomplete="off"
				bind:value={title}
				placeholder={kind === 'third_party_consultation'
					? 'Cardiologist follow-up, Urgent care visit'
					: kind === 'scan'
						? 'Chest X-ray, MRI brain'
						: 'Headache, big fall, nausea'}
			/>
		</label>
	{/if}
	{#if modules.range}
		<div class="block">
			<label class="block text-sm font-semibold" for="occurred-on">Started</label>
			<DatePicker class="mt-1" id="occurred-on" name="occurred_on" required max={today} bind:value={occurredOn} />
		</div>
		<div class="block">
			<label class="block text-sm font-semibold" for="ended-on">Until when</label>
			<DatePicker class="mt-1" id="ended-on" name="ended_on" required={!ongoing} min={occurredOn} bind:value={endedOn} />
			<span class="mt-1 block text-xs font-normal text-muted">The last day you are taking it. This can be a future day.</span>
		</div>
	{:else}
		<div class="block">
			<label class="block text-sm font-semibold" for="occurred-on">
				{modules.bp ? 'Date checked' : 'When it happened'}
			</label>
			<DatePicker class="mt-1" id="occurred-on" name="occurred_on" required max={today} bind:value={occurredOn} />
		</div>
	{/if}
	{#if modules.ongoing}
		<label class="flex items-center gap-2 text-sm font-semibold">
			<input type="checkbox" name="ongoing" value="yes" bind:checked={ongoing} />
			It is still going on
		</label>
	{/if}
	{#if modules.doctors}
		<fieldset class="space-y-2">
			<legend class="text-sm font-semibold">
				Doctor(s) <span class="font-normal text-[#64748B]">optional</span>
			</legend>
			<p class="text-xs font-normal text-[#64748B]">Add one doctor at a time. Click Add doctor or press Enter after each name.</p>
			{#if doctors.length}
				<ul class="space-y-1.5">
					{#each doctors as doc, index (`${doc}-${index}`)}
						<li class="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm">
							<input type="hidden" name="doctor_name" value={doc} />
							<span class="flex min-w-0 items-center gap-2">
								<span class="material-symbols-outlined shrink-0 text-[18px] text-brand">stethoscope</span>
								<span class="truncate font-medium text-ink">{doc}</span>
							</span>
							<button
								class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line bg-white px-2 text-xs font-semibold text-[#64748B] hover:border-red-200 hover:bg-red-50 hover:text-red-700"
								type="button"
								aria-label="Remove {doc}"
								onclick={() => removeDoctor(index)}
							>
								<span class="material-symbols-outlined text-[15px]">close</span>
								Remove
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if doctors.length < 10}
				<div class="flex gap-2">
					<input
						class="field flex-1"
						id="doctor-input"
						name="doctor_pending"
						maxlength="100"
						autocomplete="off"
						bind:value={doctorInput}
						placeholder="e.g. Dr. Sarah Lin (Cardiology)"
						aria-label="Doctor name"
						onkeydown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								addDoctor();
							}
						}}
					/>
					<button
						class="btn-sm shrink-0"
						type="button"
						disabled={!doctorInput.trim()}
						onclick={addDoctor}
					>
						<span class="material-symbols-outlined text-[16px]">person_add</span>
						Add doctor
					</button>
				</div>
			{/if}
		</fieldset>
	{/if}
	{#if modules.location}
		<label class="block text-sm font-semibold" for="location">
			Where it happened <span class="font-normal text-[#64748B]">optional</span>
			<input class="field mt-1" id="location" name="location" maxlength="160" autocomplete="off" bind:value={location} placeholder={kind === 'scan' ? 'Clinic or hospital where the scan was done' : 'Clinic, hospital, or another place'} />
			<span class="mt-1 block text-xs font-normal text-[#64748B]">{locationHint}</span>
		</label>
	{/if}
	{#if modules.symptom}
		<label class="block text-sm font-semibold" for="duration">
			How long it lasted
			<input class="field mt-1" id="duration" name="duration" maxlength="80" autocomplete="off" bind:value={duration} placeholder="About 2 hours" />
		</label>
		<label class="block text-sm font-semibold" for="severity">
			How strong it felt
			<Select
				class="mt-1"
				id="severity"
				name="severity"
				bind:value={severity}
				options={[{ value: '', label: 'Not sure' }, ...Object.entries(severityLabel).map(([value, label]) => ({ value, label }))]}
			/>
		</label>
	{/if}
	{#if modules.meds}
		<ReportMedCards bind:cards prescribed={kind === 'third_party_consultation'} />
	{/if}
	<label class="block text-sm font-semibold" for="detail">
		Notes
		<textarea class="field mt-1 min-h-28" id="detail" name="detail" maxlength="1000" placeholder="Anything a clinician should know" bind:value={detail}></textarea>
	</label>
	{#if attachments}
		<fieldset class="space-y-2">
			<div class="flex items-baseline justify-between gap-2">
				<legend class="text-sm font-semibold text-ink">
					Lab report or supporting document <span class="font-normal text-[#64748B]">optional</span>
				</legend>
				<span class="nums text-xs font-medium text-[#64748B]">{selectedFiles.length} / {MAX_FILES} files</span>
			</div>

			<div
				class="rounded-xl border-2 border-dashed p-4 transition {draggingFiles
					? 'border-brand bg-brand-wash'
					: 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-brand/60'}"
				role="region"
				aria-label="Upload supporting documents"
				ondragover={(event) => {
					event.preventDefault();
					draggingFiles = true;
				}}
				ondragleave={() => (draggingFiles = false)}
				ondrop={handleFileDrop}
			>
				<input
					class="sr-only"
					id="files"
					name="files"
					type="file"
					multiple
					accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf"
					onchange={handleFileChange}
				/>
				<div class="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div class="flex items-center gap-3">
						<span class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-brand-tint bg-white text-brand">
							<span class="material-symbols-outlined text-[22px]">upload_file</span>
						</span>
						<div class="min-w-0">
							<p class="text-sm font-semibold text-ink">
								{selectedFiles.length ? 'Add another document or drop files here' : 'Drop files here or browse your device'}
							</p>
							<p class="text-xs text-[#64748B]">Images (JPG, PNG, WebP) or PDFs · Up to {MAX_FILES} files, 8 MB each</p>
						</div>
					</div>
					{#if selectedFiles.length < MAX_FILES}
						<label class="btn-sm shrink-0 cursor-pointer" for="files">
							<span class="material-symbols-outlined text-[16px]">attach_file</span>
							{selectedFiles.length ? 'Add files' : 'Choose files'}
						</label>
					{/if}
				</div>

				{#if selectedFiles.length}
					<ul class="mt-3 space-y-1.5 border-t border-[#E2E8F0] pt-3">
						{#each selectedFiles as file, index (`${file.name}-${file.size}-${file.lastModified}-${index}`)}
							<li class="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
								<div class="flex min-w-0 items-center gap-2.5">
									<span class="grid h-8 w-8 shrink-0 place-items-center rounded-md {isPdfFile(file) ? 'bg-rose-50 text-rose-700' : 'bg-brand-soft text-brand'}">
										<span class="material-symbols-outlined text-[18px]">
											{isPdfFile(file) ? 'picture_as_pdf' : 'image'}
										</span>
									</span>
									<div class="min-w-0">
										<p class="truncate text-sm font-medium text-ink">{file.name}</p>
										<p class="nums text-xs text-[#64748B]">{formatFileSize(file.size)}</p>
									</div>
								</div>
								<button
									class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line px-2 text-xs font-semibold text-[#64748B] hover:border-red-200 hover:bg-red-50 hover:text-red-700"
									type="button"
									aria-label="Remove {file.name}"
									onclick={() => removeFile(index)}
								>
									<span class="material-symbols-outlined text-[15px]">close</span>
									Remove
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			{#if fileError}
				<p class="text-xs font-medium text-red-600" role="alert">{fileError}</p>
			{/if}
		</fieldset>
	{/if}
	{#if clinicians}
		<div>
			<button class="btn-line" type="button" aria-expanded={showPhysicians} onclick={() => (showPhysicians = !showPhysicians)}>
				<span class="material-symbols-outlined text-lg">{showPhysicians ? 'visibility_off' : 'visibility'}</span>
				{showPhysicians ? 'Hide physicians' : 'Tell a physician'}
			</button>
			<div class={showPhysicians ? 'mt-2' : 'hidden'}>
				<fieldset>
					<legend class="text-sm font-semibold">Physicians with access</legend>
					<p class="mt-1 text-xs text-[#64748B]">Only clinicians who can already open your record are listed. Each person you tick gets a notification.</p>
					{#if clinicians.length}
						<div class="mt-2 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#E2E8F0] p-3">
							{#each clinicians as clinician (clinician.id)}
								<label class="flex items-start gap-2 text-sm">
									<input class="mt-1" type="checkbox" name="doctor_id" value={clinician.id} />
									<span>
										<span class="font-semibold">{clinician.name}</span>
										<span class="block text-xs text-[#64748B]">{clinician.credentials} · {clinician.specialty}</span>
									</span>
								</label>
							{/each}
						</div>
					{:else}
						<p class="mt-2 text-sm text-[#64748B]">No physician with access to your record can be told yet. They appear here after you allow access.</p>
					{/if}
				</fieldset>
			</div>
		</div>
	{/if}
	<button class="btn" type="submit" disabled={submitting}>
		{#if submitIcon}
			<span class="material-symbols-outlined text-lg">{submitIcon}</span>
		{/if}
		{submitting ? 'Saving…' : submitLabel}
	</button>
</form>
