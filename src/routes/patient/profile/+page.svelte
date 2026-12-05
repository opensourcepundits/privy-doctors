<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { ageLabel, formatDate, formatTime, initials, liveProcedureYear } from '#lib/format';
	import { describeMonitoringPlan, formatEntrySummary } from '#lib/monitoring';
	import OfflineStatusCard from '#lib/components/OfflineStatusCard.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { pwa } from '#lib/pwa.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const patient = $derived(data.patient);
	let pass = $state<null | Awaited<PageProps['data']['pass']>>(null);
	let editing = $state<string | null>(null);
	let draft = $state('');
	let review = $state<{ field: string; value: string } | null>(null);
	let localMessage = $state('');
	let shredDialog = $state<HTMLDialogElement | null>(null);
	let understood = $state(false);
	let typed = $state('');
	let reportId = $state('');
	let censored = $state(false);
	const shredReady = $derived(understood && typed.trim().toLowerCase() === 'confirm');

	onMount(() => {
		censored = localStorage.getItem('careos-profile-censor') === '1';
	});

	function toggleCensor() {
		censored = !censored;
		localStorage.setItem('careos-profile-censor', censored ? '1' : '0');
		if (censored) {
			editing = null;
			review = null;
			draft = '';
		}
	}

	function openShred() {
		resetShred();
		shredDialog?.showModal();
	}

	function resetShred() {
		understood = false;
		typed = '';
	}

	const raw = $derived({
		first_name: patient.first_name,
		last_name: patient.last_name,
		other_names: patient.other_names ?? '',
		dob: patient.dob ? String(patient.dob).slice(0, 10) : '',
		sex: patient.sex,
		blood_type: patient.blood_type ?? '',
		nic: patient.nic ?? '',
		passport: patient.passport ?? '',
		phone: patient.phone ?? '',
		email: pass?.email ?? '',
		conditions: patient.conditions.join('\n'),
		allergies: patient.allergies.join('\n'),
		surgeries: patient.surgeries.map((item) => `${item.year} — ${item.name}`).join('\n'),
		insurance_name: patient.insurance_name ?? '',
		insurance_group: patient.insurance_group ?? '',
		insurance_member: patient.insurance_member ?? ''
	});

	$effect(() => {
		let on = true;
		pass = null;
		data.pass.then((value) => {
			if (on) pass = value;
		});
		return () => {
			on = false;
		};
	});

	function reveal(field: keyof typeof raw, value = raw[field]) {
		const text = value.trim();
		if (!text) return field === 'conditions' || field === 'allergies' || field === 'surgeries' ? 'None filed' : '—';
		if (field === 'dob') return formatDate(text);
		if (field === 'conditions' || field === 'allergies') {
			return text.split(/\n/).map((line) => line.trim()).filter(Boolean).join(' · ');
		}
		if (field === 'surgeries') {
			return text.split(/\n/).map((line) => line.trim()).filter(Boolean).join(' · ');
		}
		return text;
	}

	function shown(field: keyof typeof raw, value = raw[field]) {
		const text = reveal(field, value);
		return censored ? '••••••' : text;
	}

	function begin(field: keyof typeof raw) {
		editing = field;
		draft = raw[field];
		review = null;
		localMessage = '';
	}

	function ask(field: keyof typeof raw) {
		if (reveal(field, draft) === reveal(field)) {
			localMessage = 'That is already on file.';
			review = null;
			return;
		}
		localMessage = '';
		review = { field, value: draft };
	}

	$effect(() => {
		if (!form?.field) return;
		editing = form.field;
		draft = form.value ?? '';
		review = null;
	});
</script>

{#snippet editor(field: keyof typeof raw, label: string, kind: 'text' | 'date' | 'tel' | 'email' | 'sex' | 'lines')}
	<div>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="text-[#64748B]">{label}</p>
				{#if editing !== field}
					<p class="mt-0.5">{field === 'surgeries' ? shown(field).replace(/\b(20\d{2})\b/g, (year) => liveProcedureYear(year).label) : shown(field)}</p>
				{/if}
			</div>
			{#if !patient.shredded && !censored && editing !== field}
				<button class="btn-sm shrink-0" type="button" onclick={() => begin(field)}>Edit</button>
			{/if}
		</div>

		{#if !patient.shredded && !censored && editing === field && review?.field !== field}
			<div class="mt-2 space-y-2">
				{#if form?.message && form.field === field}
					<p class="text-sm text-red-600">{form.message}</p>
				{:else if localMessage}
					<p class="text-sm text-red-600">{localMessage}</p>
				{/if}
				{#if kind === 'lines'}
					<textarea class="field !min-h-24" bind:value={draft}></textarea>
					{#if field === 'surgeries'}
						<p class="text-xs text-[#64748B]">One procedure on each line, such as 1998 — Appendectomy.</p>
					{:else}
						<p class="text-xs text-[#64748B]">One item on each line.</p>
					{/if}
				{:else if kind === 'sex'}
					<Select bind:value={draft} options={[{ value: 'Female', label: 'Female' }, { value: 'Male', label: 'Male' }]} />
				{:else}
					<input class="field" type={kind} bind:value={draft} autocomplete="off" />
				{/if}
				<div class="grid grid-cols-2 gap-2">
					<button class="btn" type="button" onclick={() => ask(field)}>Review change</button>
					<button class="btn-line" type="button" onclick={() => (editing = null)}>Cancel</button>
				</div>
			</div>
		{/if}

		{#if !censored && review?.field === field}
			<div class="mt-2 rounded-xl bg-[#F8FAFC] p-3">
				<p class="font-semibold">Confirm this update to {label.toLowerCase()}?</p>
				<p class="mt-2 text-[#64748B]">Now</p>
				<p>{shown(field)}</p>
				<p class="mt-2 text-[#64748B]">After confirmation</p>
				<p>{shown(field, review.value)}</p>
				<form class="mt-3 grid grid-cols-2 gap-2" method="POST" action="?/update">
					<input type="hidden" name="field" value={field} />
					<input type="hidden" name="value" value={review.value} />
					<input type="hidden" name="confirmed" value="yes" />
					<button class="btn" type="submit">Confirm update</button>
					<button class="btn-line" type="button" onclick={() => (review = null)}>Go back</button>
				</form>
			</div>
		{/if}
	</div>
{/snippet}

<header class="px-4 pt-6 lg:px-0">
	<div class="flex items-start justify-between gap-3">
		<p class="kicker">Your account</p>
		<div class="flex items-center gap-2">
			<button
				class="grid h-8 w-8 place-items-center rounded-lg border {censored ? 'border-brand bg-brand-wash text-brand' : 'border-[#E2E8F0] bg-white text-[#64748B]'}"
				type="button"
				aria-pressed={censored}
				title={censored ? 'Show your information on this screen' : 'Hide your information on this screen'}
				aria-label={censored ? 'Show your information on this screen' : 'Hide your information on this screen'}
				onclick={toggleCensor}
			>
				<span class="material-symbols-outlined text-[18px]">{censored ? 'visibility_off' : 'visibility'}</span>
			</button>
			{#if !data.preview}
				<form method="POST" action="/logout" onsubmit={() => void pwa.clearOfflineData()}>
					<button class="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700" type="submit">
						<span class="material-symbols-outlined text-[16px]">logout</span>
						Sign out
					</button>
				</form>
			{/if}
		</div>
	</div>
	<div class="mt-3 flex items-center gap-4">
		<div class="grid h-16 w-16 place-items-center rounded-full bg-brand text-lg font-bold text-white">
			{censored ? '••' : initials(patient.first_name, patient.last_name)}
		</div>
		<div>
			<h1 class="display text-2xl font-bold lg:text-3xl">{censored ? '•••• ••••' : `${patient.first_name} ${patient.last_name}`}</h1>
			<p class="text-sm text-[#64748B]">{censored ? '••••' : [ageLabel(patient.dob, 'years'), patient.sex, patient.pid].filter(Boolean).join(' · ')}</p>
		</div>
	</div>
	<div class="mt-4 flex flex-wrap gap-2">
		<a class="btn" href="/patient/prescriptions">
			<span class="material-symbols-outlined text-lg">medication</span>
			Prescriptions
		</a>
		<a class="btn" href="/patient/billing">
			<span class="material-symbols-outlined text-lg">receipt_long</span>
			Billing
		</a>
		<a class="btn" href="/patient/physicians">
			<span class="material-symbols-outlined text-lg">stethoscope</span>
			My physicians
		</a>
		<a class="btn" href="/patient/certificates">
			<span class="material-symbols-outlined text-lg">article</span>
			My certificates
		</a>
		<a class="btn" href="/patient/vaccinations">
			<span class="material-symbols-outlined text-lg">vaccines</span>
			Vaxx card
		</a>
		<a class="btn" href="/patient/circle">
			<span class="material-symbols-outlined text-lg">diversity_3</span>
			My circle
		</a>
		<a class="btn" href="/patient/monitoring">
			<span class="material-symbols-outlined text-lg">stacked_line_chart</span>
			Health trends
		</a>
		<a class="btn-line" href="/demo?from=/patient/profile">
			<span class="material-symbols-outlined text-lg">play_circle</span>
			Feature walkthrough
		</a>
	</div>

	{#if !censored}
		{#await data.graphs then graphs}
			<section class="mt-4 rounded-lg border border-line bg-white p-4" aria-labelledby="profile-graphs-heading">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 id="profile-graphs-heading" class="display text-base font-semibold text-ink">Health trends</h2>
						<p class="text-xs text-[#64748B]">All of your tracking plans and health trends.</p>
					</div>
					<a class="btn-sm" href="/patient/monitoring">
						<span class="material-symbols-outlined text-[16px]">stacked_line_chart</span>
						Open health trends
					</a>
				</div>
				{#if graphs.length}
					<ul class="mt-3 divide-y divide-line border-t border-line">
						{#each graphs as item (item.plan.id)}
							<li class="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-2">
										<a class="font-semibold text-ink hover:text-brand hover:underline" href="/patient/monitoring?plan={item.plan.id}">
											{item.plan.title}
										</a>
										<span
											class="rounded-full border px-2 py-0.5 text-[11px] font-semibold {item.plan.status === 'completed'
												? 'border-emerald-200 bg-emerald-50 text-emerald-800'
												: item.plan.status === 'paused'
													? 'border-slate-200 bg-slate-100 text-slate-700'
													: 'border-brand-tint bg-brand-soft text-brand'}"
										>
											{item.plan.status}
										</span>
									</div>
									<p class="mt-0.5 text-xs text-brand">
										{describeMonitoringPlan(item.plan.formula, item.plan.starts_on, item.plan.ends_on)}
									</p>
									<p class="mt-0.5 text-xs text-[#64748B]">
										<strong class="nums text-ink">{item.count}</strong> {item.count === 1 ? 'reading' : 'readings'}
										{#if item.latest}
											· Latest <strong class="nums text-ink">{formatEntrySummary(item.plan.formula, item.latest.readings)}</strong>
											({formatDate(item.latest.recorded_at)})
										{/if}
									</p>
								</div>
								<a class="btn-sm-line shrink-0" href="/patient/monitoring?plan={item.plan.id}">View graph</a>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="mt-3 text-sm text-[#64748B]">
						No graphs yet. <a class="font-semibold text-brand hover:underline" href="/patient/tasks?new=monitoring">Start a monitoring plan</a> to begin tracking.
					</p>
				{/if}
			</section>
		{/await}
	{/if}
	{#await data.consultations then consultations}
		{#if consultations.length && !censored}
			<div class="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
				<label class="block text-sm font-semibold" for="report-consult">
					Consultation
					<Select
						class="mt-1"
						id="report-consult"
						placeholder="Choose a consultation"
						bind:value={reportId}
						options={consultations.map((visit) => ({ value: String(visit.id), label: visit.label }))}
					/>
				</label>
				<a
					class="btn {!reportId ? 'pointer-events-none opacity-50' : ''}"
					href={reportId ? `/patient/visits/${reportId}/report` : undefined}
					aria-disabled={!reportId}
					onclick={(event) => {
						if (!reportId) event.preventDefault();
					}}
				>
					<span class="material-symbols-outlined text-lg">download</span>
					Generate report
				</a>
			</div>
		{/if}
	{/await}
</header>

<section class="cards-2 px-4 py-4 text-sm lg:px-0">
	{#if !pass}
		<article class="card span-2">
			<p class="kicker">Record access</p>
			<p class="mt-2">Show this code to a clinician. Scanning it adds them to My physicians and opens your full history. You are notified when that happens.</p>
			<div class="mt-4"><Skeleton count={1} /></div>
		</article>
	{:else}
		<article class="card span-2">
			<p class="kicker">Record access</p>
			<p class="mt-2">Show this code to a clinician. Scanning it adds them to My physicians and opens your full history. You are notified when that happens.</p>
			{#if censored}
				<p class="mx-auto mt-4 grid h-52 w-52 place-items-center rounded-xl bg-[#F8FAFC] text-sm text-[#64748B]">Hidden on this screen</p>
			{:else if pass.qr}
				<img class="mx-auto mt-4 w-52 rounded-xl bg-white p-2" src={pass.qr} width="208" height="208" alt="QR code for {patient.first_name} {patient.last_name}'s medical record" />
			{/if}
			{#if !data.preview}
				{#if censored && pass.code}
					<p class="mt-4 text-[#64748B]">Access code</p>
					<p class="nums font-mono text-2xl tracking-widest">••••••</p>
				{:else if pass.code}
					<p class="mt-4 text-[#64748B]">Access code</p>
					<p class="nums font-mono text-2xl tracking-widest">{pass.code.code}</p>
					<p class="text-[#64748B]">Expires {formatDate(pass.code.expires_at)} · {formatTime(pass.code.expires_at)}. It works once.</p>
				{:else}
					<p class="mt-4 text-[#64748B]">If a camera is not available, generate a code the clinician can type. It works once and expires in 24 hours.</p>
				{/if}
				<form class="mt-4" method="POST" action="?/code">
					<button class="btn" type="submit">{pass.code ? 'Generate a new code' : 'Generate code'}</button>
				</form>
				{#if pass.code}
					<p class="mt-2 text-[#64748B]">Generating a new code replaces the one above.</p>
				{/if}
			{/if}
		</article>
	{/if}
	<article class="card space-y-3">
		<p class="kicker">Identity</p>
		{@render editor('first_name', 'First name', 'text')}
		{@render editor('last_name', 'Last name', 'text')}
		{@render editor('other_names', 'Other names', 'text')}
		{@render editor('dob', 'Date of birth', 'date')}
		{@render editor('sex', 'Sex', 'sex')}
		{@render editor('blood_type', 'Blood type', 'text')}
		{@render editor('nic', 'NIC', 'text')}
		{@render editor('passport', 'Passport', 'text')}
		{@render editor('phone', 'Phone', 'tel')}
		{@render editor('email', 'Email', 'email')}
	</article>

	<article class="card space-y-3">
		<p class="kicker">Clinical profile</p>
		{@render editor('conditions', 'Conditions', 'lines')}
		{@render editor('allergies', 'Allergies', 'lines')}
		{@render editor('surgeries', 'Procedures', 'lines')}
	</article>

	<article class="card space-y-3">
		<p class="kicker">Insurance</p>
		{@render editor('insurance_name', 'Plan', 'text')}
		{@render editor('insurance_group', 'Group', 'text')}
		{@render editor('insurance_member', 'Member', 'text')}
	</article>

	{#if !pass}
		<article class="card span-2">
			<p class="kicker">Care team</p>
			<div class="mt-3"><Skeleton count={1} /></div>
		</article>
	{:else if pass.clinician}
		<article class="card span-2">
			<p class="kicker">Care team</p>
			{#if censored}
				<p class="mt-3">••••••</p>
			{:else}
				<p class="mt-3 font-semibold">{pass.clinician.name}, {pass.clinician.credentials}</p>
				<p>{pass.clinician.specialty} · {pass.clinician.practice}</p>
				<p class="text-[#64748B]">{pass.clinician.location}</p>
				{#if pass.clinician.phone}<p class="mt-1">Concierge line {pass.clinician.phone}</p>{/if}
			{/if}
		</article>
	{/if}

	<div class="span-2">
		<a class="btn" href="/patient/help">Contact care team</a>
	</div>

	{#if !data.preview}
		<OfflineStatusCard scheme="patient" />
	{/if}

	{#if patient.shredded}
		<article class="card span-2">
			<p class="kicker">Medical record</p>
			<p class="mt-2">This medical record was deleted. Clinical notes, results, and files can no longer be opened. The account, appointments, and invoices remain.</p>
		</article>
	{:else if !data.preview}
		<article class="card span-2">
			<p class="kicker">Delete medical record</p>
			<p class="mt-2">Permanently lock your chart so no one, including you, can read it again. Appointments, invoices, and this login remain.</p>
			<button class="btn-danger mt-4" type="button" onclick={openShred}>Delete medical record</button>
		</article>

		<dialog
			class="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-[#0F172A] shadow-xl backdrop:bg-[#0F172A]/50"
			aria-labelledby="shred-title"
			bind:this={shredDialog}
			onclose={resetShred}
		>
			<form
				class="space-y-4 p-5 text-sm"
				method="POST"
				action="?/shred"
				use:enhance={() => {
					return async ({ update }) => {
						await update({ reset: false });
					};
				}}
			>
				<div class="flex items-start gap-3">
					<span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
						<span class="material-symbols-outlined">warning</span>
					</span>
					<div>
						<h2 id="shred-title" class="display text-lg font-bold">Delete your medical record?</h2>
						<p class="mt-1 text-[#64748B]">This deletes the encryption key that unlocks your chart.</p>
					</div>
				</div>
				<div>
					<p class="font-semibold">What happens</p>
					<ul class="mt-1 list-disc space-y-1 pl-5">
						<li>Clinical notes, prescriptions, results, vaccinations, certificates, and uploaded files can no longer be opened by you or by any clinician.</li>
						<li>Your chart shows as a deleted record, and clinicians cannot add anything new to it.</li>
						<li>Your login, appointments, and invoices remain.</li>
					</ul>
				</div>
				<p class="rounded-xl bg-red-50 px-3 py-2 font-semibold text-red-700">This cannot be undone. The clinic cannot recover the record.</p>
				{#if form && 'shred' in form && form.shred}
					<p class="text-sm text-red-600">{form.message}</p>
				{/if}
				<label class="flex items-center gap-2 font-semibold">
					<input type="checkbox" name="understood" value="yes" bind:checked={understood} onchange={() => (typed = '')} />
					I understand
				</label>
				{#if understood}
					<label class="block" for="shred-confirm">
						Type <span class="font-mono font-semibold">confirm</span> to proceed
						<input id="shred-confirm" class="field mt-1" name="confirm" autocomplete="off" spellcheck="false" bind:value={typed} />
					</label>
				{/if}
				<div class="grid grid-cols-2 gap-2">
					<button class="btn-line" type="button" onclick={() => shredDialog?.close()}>Cancel</button>
					<button class="btn-danger" type="submit" disabled={!shredReady}>Delete medical record</button>
				</div>
			</form>
		</dialog>
	{/if}
</section>
