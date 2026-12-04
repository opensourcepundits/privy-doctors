<script lang="ts">
	import ReportMedCards from '#lib/components/ReportMedCards.svelte';
	import Select from '#lib/components/Select.svelte';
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
			duration: values.duration,
			severity: values.severity,
			detail: values.detail,
			ongoing: values.ongoing,
			systolic: values.systolic ?? '',
			diastolic: values.diastolic ?? '',
			heartRate: values.heartRate ?? '',
			meds: values.meds.map((med: MedEntry) => ({ name: med.name, dose: med.dose }))
		};
	}
	const draft = snapshot();
	let kind = $state(isReportKind(draft.kind) ? draft.kind : '');
	let title = $state(draft.title);
	let occurredOn = $state(draft.occurredOn);
	let endedOn = $state(draft.endedOn);
	let location = $state(draft.location);
	let ongoing = $state(draft.ongoing);
	let duration = $state(draft.duration);
	let severity = $state(draft.severity);
	let systolic = $state(draft.systolic);
	let diastolic = $state(draft.diastolic);
	let heartRate = $state(draft.heartRate);
	let detail = $state(draft.detail);
	let cards = $state(draft.meds.map((med: MedEntry, index: number) => ({ id: index + 1, name: med.name, dose: med.dose })));
	let showPhysicians = $state(false);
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

<form class="card space-y-3" method="POST" action={action || undefined} enctype={attachments ? 'multipart/form-data' : undefined}>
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
		<label class="block text-sm font-semibold" for="occurred-on">
			Started
			<input class="field mt-1" id="occurred-on" name="occurred_on" type="date" required max={today} bind:value={occurredOn} />
		</label>
		<label class="block text-sm font-semibold" for="ended-on">
			Until when
			<input class="field mt-1" id="ended-on" name="ended_on" type="date" required={!ongoing} min={occurredOn} bind:value={endedOn} />
			<span class="mt-1 block text-xs font-normal text-[#64748B]">The last day you are taking it. This can be a future day.</span>
		</label>
	{:else}
		<label class="block text-sm font-semibold" for="occurred-on">
			{modules.bp ? 'Date checked' : 'When it happened'}
			<input class="field mt-1" id="occurred-on" name="occurred_on" type="date" required max={today} bind:value={occurredOn} />
		</label>
	{/if}
	{#if modules.ongoing}
		<label class="flex items-center gap-2 text-sm font-semibold">
			<input type="checkbox" name="ongoing" value="yes" bind:checked={ongoing} />
			It is still going on
		</label>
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
		<ReportMedCards bind:cards />
	{/if}
	<label class="block text-sm font-semibold" for="detail">
		Notes
		<textarea class="field mt-1 min-h-28" id="detail" name="detail" maxlength="1000" placeholder="Anything a clinician should know" bind:value={detail}></textarea>
	</label>
	{#if attachments}
		<label class="block text-sm font-semibold" for="files">
			Lab report or supporting document
			<input class="mt-1 block w-full text-sm" id="files" name="files" type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf" />
			<span class="mt-1 block text-xs font-normal text-[#64748B]">Images or PDFs. Up to 4 files, 8 MB each.</span>
		</label>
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
	<button class="btn" type="submit">
		{#if submitIcon}
			<span class="material-symbols-outlined text-lg">{submitIcon}</span>
		{/if}
		{submitLabel}
	</button>
</form>
