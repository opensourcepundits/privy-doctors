<script lang="ts">
	import { enhance } from '$app/forms';
	import ConsultTimer from '#lib/components/ConsultTimer.svelte';
	import Select from '#lib/components/Select.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SignupLink from '#lib/components/SignupLink.svelte';
	import { ageOn, formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let modality = $state('in_person');
	let kind = $state('Vital Sign');
	let narrative = $state('');
	let loadedId = 0;
	let modalityToast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	function chooseModality(value: 'in_person' | 'telehealth') {
		if (modality === value) return;
		modality = value;
		modalityToast = value === 'telehealth' ? 'Telehealth selected' : 'In person consultation selected';
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			modalityToast = '';
		}, 2200);
	}

	$effect.pre(() => {
		if (loadedId === data.consult.id) return;
		loadedId = data.consult.id;
		modality = data.consult.modality === 'telehealth' ? 'telehealth' : 'in_person';
		narrative = data.consult.narrative ?? '';
	});

	const modes = [
		['in_person', 'In-Person', 'stethoscope'],
		['telehealth', 'Telehealth', 'videocam']
	] as const;

	const chips = ['Symptom', 'Vital Sign', 'Observation'] as const;

	function tagClass(value: string) {
		if (value === 'Symptom') return 'bg-amber-100 text-amber-900 border-amber-200';
		if (value === 'Vital Sign') return 'bg-teal-50 text-teal-800 border-teal-200';
		return 'bg-slate-200 text-slate-700 border-slate-300';
	}

	function rowClass(value: string) {
		if (value === 'Symptom') return 'border-amber-200 bg-amber-50/70';
		return 'border-[#E2E8F0] bg-[#F8FAFC]';
	}
</script>

<header class="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-canvas/95 px-4 py-3 backdrop-blur lg:bg-shell-desk/95 lg:px-0">
	<div class="flex min-w-0 items-center gap-2">
		<a class="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#64748B] hover:bg-white" href="/doctor/patients/{data.patient.pid}" aria-label="Back to chart">
			<span class="material-symbols-outlined text-[22px]">arrow_back</span>
		</a>
		<div class="min-w-0">
			<h1 class="display truncate text-base font-bold lg:text-xl">Clinical intake and notes</h1>
			<p class="text-[11px] font-medium text-[#64748B]">Active consultation session</p>
		</div>
	</div>
	<div class="flex items-center gap-2">
		<form method="POST" action="/doctor/session?/cancel" onsubmit={(event) => { if (!confirm(`Cancel this consultation with ${data.patient.first_name} ${data.patient.last_name}? Notes from this session will be discarded.`)) event.preventDefault(); }}>
			<input type="hidden" name="id" value={data.consult.id} />
			<input type="hidden" name="return" value="/doctor/patients/{data.patient.pid}" />
			<button class="btn-sm-danger" type="submit">Cancel consultation</button>
		</form>
		<ConsultTimer startedAt={data.consult.started_at} />
	</div>
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	<SignupLink link={data.signupLink} name={data.patient.first_name} />
	<article class="card">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="display text-lg font-bold">{data.patient.first_name} {data.patient.last_name}</h2>
			<span class="rounded-full border border-brand-tint bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">{data.patient.pid}</span>
			<span class="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">{data.consult.code}</span>
		</div>
		<p class="mt-1 text-xs font-medium text-[#64748B]">
			{[
				data.patient.dob ? `Age ${ageOn(data.patient.dob)}` : '',
				data.patient.sex,
				data.patient.dob ? `DOB ${formatDate(data.patient.dob)}` : '',
				data.patient.nic ? `NIC ${data.patient.nic}` : '',
				data.patient.passport ? `Passport ${data.patient.passport}` : ''
			]
				.filter(Boolean)
				.join(' · ')}
		</p>
		{#if data.referral}
			<p class="mt-3 rounded-xl bg-brand-wash px-3 py-2 text-sm">
				This visit follows a referral from <Mention text={data.referral.from_name} />.
				{#if data.referral.note}<span class="text-[#64748B]"> {data.referral.note}</span>{/if}
			</p>
		{/if}
		<div class="mt-3 grid grid-cols-2 gap-2 text-center text-sm">
			{#each modes as [value, label, icon]}
				<label
					class="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-3 font-semibold {modality === value
						? value === 'telehealth'
							? 'border-indigo-700 bg-indigo-600 text-white shadow-sm'
							: 'border-teal-700 bg-teal-600 text-white shadow-sm'
						: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'}"
				>
					<input class="sr-only" type="radio" name="modality" value={value} form="continue" checked={modality === value} onchange={() => chooseModality(value)} />
					<span class="material-symbols-outlined text-[18px]">{icon}</span>
					{label}
				</label>
			{/each}
		</div>
		{#if modalityToast}
			<p class="mt-2 rounded-full bg-[#0F172A] px-3 py-1 text-center text-sm text-white" role="status">{modalityToast}</p>
		{/if}
	</article>

	<div class="grid items-start gap-4 lg:grid-cols-2">
		<div class="space-y-4">
			<article class="card">
				<div class="flex items-start justify-between gap-3">
					<div>
						<h3 class="display text-[15px] font-bold">Consultation entries</h3>
						<p class="text-[11px] text-[#64748B]">Log vitals, symptoms, and exam findings</p>
					</div>
					<span class="shrink-0 rounded-full border border-brand-tint bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
						{data.consult.entries.length} items recorded
					</span>
				</div>
				<div class="mt-3 flex gap-2 overflow-x-auto">
					{#each chips as chip}
						<button class="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-medium text-[#334155]" type="button" onclick={() => (kind = chip)}>
							<span class="material-symbols-outlined text-[14px] text-brand">add</span>
							{chip}
						</button>
					{/each}
				</div>
				<form class="mt-3 space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3" method="POST" action="?/add" use:enhance>
					<p class="kicker">Add new log item</p>
					<div class="grid gap-2 sm:grid-cols-3">
						<Select
							class="sm:col-span-1"
							name="kind"
							bind:value={kind}
							options={['Vital Sign', 'Symptom', 'Observation'].map((item) => ({ value: item, label: item }))}
						/>
						<input class="field sm:col-span-2" name="label" placeholder="e.g. SpO2 98% or mild dyspnea" required />
					</div>
					<input class="field" name="detail" placeholder="Context, such as sitting or post-exertion" />
					<div class="flex justify-end">
						<button class="btn" type="submit">
							<span class="material-symbols-outlined text-base">add</span>
							Add to log
						</button>
					</div>
					{#if form?.message}<p class="text-sm text-red-600">{form.message}</p>{/if}
				</form>
			</article>

			<article class="card">
				<h4 class="kicker">Recorded entries</h4>
				<div class="mt-3 space-y-2">
					{#each data.consult.entries as entry}
						<div class="flex items-center justify-between gap-2 rounded-xl border p-2.5 {rowClass(entry.kind)}">
							<div class="flex min-w-0 items-center gap-2">
								<span class="shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold {tagClass(entry.kind)}">{entry.kind}</span>
								<div class="min-w-0">
									<p class="truncate text-sm font-semibold">{entry.label}</p>
									{#if entry.detail}<p class="truncate text-[11px] text-[#64748B]">{entry.detail}</p>{/if}
								</div>
							</div>
							<form method="POST" action="?/remove" use:enhance>
								<input type="hidden" name="id" value={entry.id} />
								<button class="grid h-7 w-7 place-items-center rounded-lg text-[#94A3B8] hover:bg-rose-50 hover:text-rose-600" type="submit" aria-label="Remove entry">
									<span class="material-symbols-outlined text-base">close</span>
								</button>
							</form>
						</div>
					{:else}
						<p class="text-sm text-[#64748B]">Nothing recorded yet. Add a vital, symptom, or observation.</p>
					{/each}
				</div>
			</article>
		</div>

		<article class="card">
			<div class="flex items-center justify-between gap-3">
				<h3 class="display flex items-center gap-1.5 text-[15px] font-bold">
					<span class="material-symbols-outlined text-brand">edit_note</span>
					Clinical impressions and notes
				</h3>
			</div>
			<textarea class="field mt-3" id="narrative" name="narrative" form="continue" rows="8" bind:value={narrative} placeholder="Enter the clinical narrative"></textarea>
			<div class="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
				<span>Saved when you proceed to orders</span>
				<span class="nums">{narrative.length} characters</span>
			</div>
		</article>
	</div>

	<form id="continue" method="POST" action="?/continue">
		<button class="btn btn-block" type="submit">
			Proceed to orders and disposition
			<span class="material-symbols-outlined text-xl">arrow_forward</span>
		</button>
	</form>
</section>
