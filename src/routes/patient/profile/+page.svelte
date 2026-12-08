<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { ageLabel, formatDate, formatTime, initials, liveProcedureYear } from '#lib/format';
	import { describeMonitoringPlan, formatEntrySummary } from '#lib/monitoring';
	import Badge from '#lib/components/Badge.svelte';
	import CollapsibleCard from '#lib/components/CollapsibleCard.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NotificationSettingsCard from '#lib/components/NotificationSettingsCard.svelte';
	import OfflineStatusCard from '#lib/components/OfflineStatusCard.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { pwa } from '#lib/pwa.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const patient = $derived(data.patient);
	let pass = $state<null | Awaited<PageProps['data']['pass']>>(null);
	let editing = $state<string | null>(null);
	let draft = $state('');
	let review = $state<{ field: string; value: string } | null>(null);
	let localMessage = $state('');
	let savingUpdate = $state(false);
	let generatingCode = $state(false);
	let shredding = $state(false);
	let shredDialog = $state<HTMLDialogElement | null>(null);
	let understood = $state(false);
	let typed = $state('');
	let reportId = $state('');
	let censored = $state(false);
	const shredReady = $derived(understood && typed.trim().toLowerCase() === 'confirm');

	const clinicalFields = new Set(['conditions', 'allergies', 'surgeries']);
	const insuranceFields = new Set(['insurance_name', 'insurance_group', 'insurance_member']);

	let checkInOpen = $derived(page.url.searchParams.get('notice') === 'Access code created');
	let notificationsOpen = $derived(
		page.url.searchParams.get('notice') === 'Notification preferences saved' ||
			Boolean(form && 'notifications' in form && form.notifications)
	);
	let identityOpen = $derived(
		Boolean(form?.field && !clinicalFields.has(form.field) && !insuranceFields.has(form.field))
	);
	let clinicalOpen = $derived(Boolean(form?.field && clinicalFields.has(form.field)));
	let insuranceOpen = $derived(Boolean(form?.field && insuranceFields.has(form.field)));
	let shredSectionOpen = $derived(Boolean(form && 'shred' in form && form.shred));

	const recordLinks = [
		{ href: '/patient/prescriptions', icon: 'medication', label: 'Prescriptions', detail: 'Active scripts & pharmacy refills' },
		{ href: '/patient/billing', icon: 'receipt_long', label: 'Billing', detail: 'Statements & insurance responsibility' },
		{ href: '/patient/certificates', icon: 'article', label: 'Certificates', detail: 'Issued medical & rest certificates' },
		{ href: '/patient/vaccinations', icon: 'vaccines', label: 'Vaccination card', detail: 'Clinic and self-recorded doses' }
	] as const;

	const privacyLinks = [
		{ href: '/patient/physicians', icon: 'stethoscope', label: 'My physicians', detail: 'Control clinician chart access' },
		{ href: '/patient/circle', icon: 'diversity_3', label: 'My circle', detail: 'Trusted caregivers & family access' },
		{ href: '/demo?from=/patient/profile', icon: 'play_circle', label: 'Feature walkthrough', detail: 'Explore patient & clinic guides' }
	] as const;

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

	function closeShred() {
		if (shredding) return;
		shredDialog?.close();
	}

	function onShredBackdropClick(event: MouseEvent) {
		if (event.target === shredDialog) closeShred();
	}

	function onShredCancel(event: Event) {
		if (shredding) event.preventDefault();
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
	{@const inputId = `profile-field-${field}`}
	{@const isEditing = !patient.shredded && !censored && editing === field && review?.field !== field}
	<div>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				{#if isEditing}
					<label class="block font-medium text-muted" for={inputId}>{label}</label>
				{:else}
					<p class="text-muted">{label}</p>
				{/if}
				{#if editing !== field}
					<p class="mt-0.5 text-ink">
						{field === 'surgeries'
							? shown(field).replace(/\b(20\d{2})\b/g, (year) => liveProcedureYear(year).label)
							: shown(field)}
					</p>
				{/if}
			</div>
			{#if !patient.shredded && !censored && editing !== field}
				<button class="btn-sm shrink-0" type="button" onclick={() => begin(field)}>Edit</button>
			{/if}
		</div>

		{#if isEditing}
			<div class="mt-2 space-y-2">
				{#if form?.message && form.field === field}
					<p class="text-sm text-danger-fg" role="alert">{form.message}</p>
				{:else if localMessage}
					<p class="text-sm text-danger-fg" role="alert">{localMessage}</p>
				{/if}
				{#if kind === 'lines'}
					<textarea id={inputId} class="field !min-h-24" bind:value={draft}></textarea>
					{#if field === 'surgeries'}
						<p class="text-xs text-muted">One procedure on each line, such as 1998 — Appendectomy.</p>
					{:else}
						<p class="text-xs text-muted">One item on each line.</p>
					{/if}
				{:else if kind === 'sex'}
					<Select
						id={inputId}
						bind:value={draft}
						options={[
							{ value: 'Female', label: 'Female' },
							{ value: 'Male', label: 'Male' }
						]}
					/>
				{:else if kind === 'date'}
					<DatePicker id={inputId} bind:value={draft} />
				{:else}
					<input id={inputId} class="field" type={kind} bind:value={draft} autocomplete="off" />
				{/if}
				<div class="grid grid-cols-2 gap-2">
					<button class="btn" type="button" onclick={() => ask(field)}>Review change</button>
					<button class="btn-line" type="button" onclick={() => (editing = null)}>Cancel</button>
				</div>
			</div>
		{/if}

		{#if !censored && review?.field === field}
			<div class="mt-2 rounded-lg border border-line bg-surface-subtle p-3">
				<p class="font-semibold text-ink">Confirm this update to {label.toLowerCase()}?</p>
				<p class="mt-2 text-xs font-medium text-muted">Now</p>
				<p class="text-ink">{shown(field)}</p>
				<p class="mt-2 text-xs font-medium text-muted">After confirmation</p>
				<p class="text-ink">{shown(field, review.value)}</p>
				<form
					class="mt-3 grid grid-cols-2 gap-2"
					method="POST"
					action="?/update"
					use:enhance={() => {
						savingUpdate = true;
						return async ({ result, update }) => {
							savingUpdate = false;
							if (result.type === 'redirect' || result.type === 'success') {
								editing = null;
								review = null;
							}
							await update();
						};
					}}
				>
					<input type="hidden" name="field" value={field} />
					<input type="hidden" name="value" value={review.value} />
					<input type="hidden" name="confirmed" value="yes" />
					<button class="btn" type="submit" disabled={savingUpdate}>
						{savingUpdate ? 'Saving…' : 'Confirm update'}
					</button>
					<button class="btn-line" type="button" disabled={savingUpdate} onclick={() => (review = null)}>Go back</button>
				</form>
			</div>
		{/if}
	</div>
{/snippet}

<header class="px-4 pt-6 lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex min-w-0 items-center gap-3.5">
			<div class="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand text-base font-bold text-surface sm:h-16 sm:w-16 sm:text-lg">
				{censored ? '••' : initials(patient.first_name, patient.last_name)}
			</div>
			<div class="min-w-0">
				<h1 class="display truncate text-2xl font-bold text-ink lg:text-3xl">
					{censored ? '•••• ••••' : `${patient.first_name} ${patient.last_name}`}
				</h1>
				<p class="nums text-sm text-muted">
					{censored ? '••••' : [ageLabel(patient.dob, 'years'), patient.sex, patient.pid].filter(Boolean).join(' · ')}
				</p>
			</div>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button
				class={[
					'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
					censored
						? 'border-brand bg-brand-wash text-brand-strong'
						: 'border-field-border bg-surface text-ink-secondary hover:border-brand hover:bg-brand-wash hover:text-brand'
				]}
				type="button"
				aria-pressed={censored}
				onclick={toggleCensor}
			>
				<Icon name={censored ? 'visibility_off' : 'visibility'} class="text-[18px]" />
				{censored ? 'Show screen' : 'Hide screen'}
			</button>
			{#if !data.preview}
				<form
					method="POST"
					action="/logout"
					onsubmit={() => {
						void pwa.clearOfflineData();
						void pwa.unsubscribePush();
					}}
				>
					<button class="btn-sm-line shrink-0" type="submit">
						<Icon name="logout" class="text-[16px]" />
						Sign out
					</button>
				</form>
			{/if}
		</div>
	</div>
</header>

<section class="cards-2 px-4 py-4 text-sm lg:items-start lg:px-0">
	<CollapsibleCard
		as="article"
		class="span-2"
		title="Clinic check-in & record access"
		subtitle="QR code and one-time code for clinicians or My circle."
		bind:open={checkInOpen}
	>
		{#snippet badge()}
			{#if pass?.code && !censored}
				<Badge tone="brand">Code active</Badge>
			{/if}
		{/snippet}

		{#if !pass}
			<p class="text-muted">
				Show this code at reception, to a clinician, or to someone adding you to My circle. Scanning it for clinic care adds them to My physicians and opens your full history.
			</p>
			<div class="mt-4"><Skeleton count={1} /></div>
		{:else}
			<div class="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
				<div class="min-w-0 flex-1">
					<p class="max-w-xl text-muted">
						Show this code at reception, to a clinician, or to someone adding you to My circle. Scanning it for clinic care adds them to My physicians and opens your full history. You are notified when that happens.
					</p>

					{#if !data.preview}
						<div class="mt-4 rounded-lg border border-line bg-surface-subtle p-3.5">
							{#if censored && pass.code}
								<p class="text-xs font-medium text-muted">One-time access code</p>
								<p class="nums mt-1 font-mono text-2xl font-semibold tracking-widest text-ink">••••••</p>
							{:else if pass.code}
								<p class="text-xs font-medium text-muted">One-time access code</p>
								<p class="nums mt-1 font-mono text-2xl font-semibold tracking-widest text-ink">{pass.code.code}</p>
								<p class="mt-1 text-xs text-muted">
									Expires {formatDate(pass.code.expires_at)} · {formatTime(pass.code.expires_at)}. Works once.
								</p>
							{:else}
								<p class="text-sm text-muted">
									If a camera is not available, generate a one-time code to type instead. It expires in 24 hours.
								</p>
							{/if}

							<form
								class="mt-3"
								method="POST"
								action="?/code"
								use:enhance={() => {
									generatingCode = true;
									return async ({ update }) => {
										generatingCode = false;
										await update();
									};
								}}
							>
								<button class="btn-sm" type="submit" disabled={generatingCode}>
									{generatingCode ? 'Generating…' : pass.code ? 'Generate a new code' : 'Generate code'}
								</button>
							</form>
							{#if pass.code}
								<p class="mt-2 text-xs text-muted">Generating a new code replaces the one above.</p>
							{/if}
						</div>
					{/if}
				</div>

				<div class="shrink-0 self-center sm:self-start">
					{#if censored}
						<p class="grid h-48 w-48 place-items-center rounded-lg border border-line bg-surface-subtle text-center text-sm text-muted">
							Hidden on this screen
						</p>
					{:else if pass.qr}
						<img
							class="h-48 w-48 rounded-lg border border-line bg-surface p-2"
							src={pass.qr}
							width="192"
							height="192"
							loading="lazy"
							decoding="async"
							alt="QR code for {patient.first_name} {patient.last_name}'s medical record"
						/>
					{/if}
				</div>
			</div>
		{/if}
	</CollapsibleCard>

	{#if !data.preview}
		{#await data.pushSettings}
			<CollapsibleCard
				as="article"
				class="span-2"
				kicker="Notifications"
				title="Push notification settings"
				bind:open={notificationsOpen}
			>
				<Skeleton count={2} />
			</CollapsibleCard>
		{:then pushSettings}
			{#if pushSettings}
				<NotificationSettingsCard
					scheme="patient"
					settings={pushSettings}
					formMessage={form && 'notifications' in form && form.notifications && 'message' in form && typeof form.message === 'string' ? form.message : ''}
					bind:open={notificationsOpen}
				/>
			{/if}
		{:catch}
			<CollapsibleCard
				as="article"
				class="span-2"
				kicker="Notifications"
				title="Push notification settings"
				bind:open={notificationsOpen}
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<p class="text-sm text-muted">Notification settings could not be loaded.</p>
					<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
				</div>
			</CollapsibleCard>
		{/await}
	{/if}

	<CollapsibleCard
		as="nav"
		headingId="dir-records-heading"
		title="Records & care"
		subtitle="Prescriptions, billing, certificates, and vaccinations"
		flush
	>
		<ul class="divide-y divide-line">
			{#each recordLinks as item (item.href)}
				<li>
					<a
						class="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-subtle pointer-coarse:min-h-12"
						href={item.href}
					>
						<div class="flex min-w-0 items-center gap-3">
							<Icon name={item.icon} class="shrink-0 text-[20px] text-brand" />
							<div class="min-w-0">
								<p class="font-semibold text-ink">{item.label}</p>
								<p class="text-xs text-muted">{item.detail}</p>
							</div>
						</div>
						<Icon name="chevron_right" class="shrink-0 text-[20px] text-muted" />
					</a>
				</li>
			{/each}
		</ul>
	</CollapsibleCard>

	<CollapsibleCard
		as="nav"
		headingId="dir-privacy-heading"
		title="Privacy & sharing"
		subtitle="Physicians, My circle, and walkthroughs"
		flush
	>
		<ul class="divide-y divide-line">
			{#each privacyLinks as item (item.href)}
				<li>
					<a
						class="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-subtle pointer-coarse:min-h-12"
						href={item.href}
					>
						<div class="flex min-w-0 items-center gap-3">
							<Icon name={item.icon} class="shrink-0 text-[20px] text-brand" />
							<div class="min-w-0">
								<p class="font-semibold text-ink">{item.label}</p>
								<p class="text-xs text-muted">{item.detail}</p>
							</div>
						</div>
						<Icon name="chevron_right" class="shrink-0 text-[20px] text-muted" />
					</a>
				</li>
			{/each}
		</ul>
	</CollapsibleCard>

	{#if !censored}
		{#await data.graphs}
			<CollapsibleCard as="article" class="span-2" title="My tracking" subtitle="All of your tracking plans and logged data.">
				<Skeleton count={2} />
			</CollapsibleCard>
		{:then graphs}
			<CollapsibleCard
				as="section"
				class="span-2"
				headingId="profile-graphs-heading"
				title="My tracking"
				subtitle="All of your tracking plans and logged data."
			>
				{#snippet badge()}
					<Badge tone={graphs.length ? 'brand' : 'muted'}>
						{graphs.length} {graphs.length === 1 ? 'plan' : 'plans'}
					</Badge>
				{/snippet}

				<div class="flex flex-wrap items-center justify-end gap-2">
					<a class="btn-sm" href="/patient/monitoring">
						<Icon name="stacked_line_chart" class="text-[16px]" />
						Open my tracking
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
										<Badge
											tone={item.plan.status === 'completed'
												? 'success'
												: item.plan.status === 'paused'
													? 'muted'
													: 'brand'}
										>
											{item.plan.status}
										</Badge>
									</div>
									<p class="mt-0.5 text-xs text-brand">
										{describeMonitoringPlan(item.plan.formula, item.plan.starts_on, item.plan.ends_on)}
									</p>
									<p class="mt-0.5 text-xs text-muted">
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
					<p class="mt-3 text-sm text-muted">
						No graphs yet. <a class="font-semibold text-brand hover:underline" href="/patient/tasks/new">Start a tracking task</a> to begin tracking.
					</p>
				{/if}
			</CollapsibleCard>
		{:catch}
			<CollapsibleCard as="article" class="span-2" title="My tracking">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<p class="text-sm text-muted">Tracking plans could not be loaded.</p>
					<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
				</div>
			</CollapsibleCard>
		{/await}

		{#await data.consultations then consultations}
			{#if consultations.length}
				<CollapsibleCard
					as="article"
					class="span-2"
					title="Consultation summary report"
					subtitle="Download a formatted summary for any past consultation."
				>
					<div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
						<label class="block text-sm font-semibold text-ink" for="report-consult">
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
							download={reportId ? '' : undefined}
							data-sveltekit-preload-data="off"
							aria-disabled={!reportId}
							onclick={(event) => {
								if (!reportId) event.preventDefault();
							}}
						>
							<Icon name="download" class="text-lg" />
							Generate report
						</a>
					</div>
				</CollapsibleCard>
			{/if}
		{/await}
	{/if}

	<CollapsibleCard
		as="article"
		title="Identity"
		subtitle="Name, contact, blood type, and ID details"
		bodyClass="space-y-3"
		bind:open={identityOpen}
	>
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
	</CollapsibleCard>

	<CollapsibleCard
		as="article"
		title="Clinical profile"
		subtitle="Conditions, allergies, and procedures"
		bodyClass="space-y-3"
		bind:open={clinicalOpen}
	>
		{@render editor('conditions', 'Conditions', 'lines')}
		{@render editor('allergies', 'Allergies', 'lines')}
		{@render editor('surgeries', 'Procedures', 'lines')}
	</CollapsibleCard>

	<CollapsibleCard
		as="article"
		title="Insurance"
		subtitle="Plan, group, and member details"
		bodyClass="space-y-3"
		bind:open={insuranceOpen}
	>
		{@render editor('insurance_name', 'Plan', 'text')}
		{@render editor('insurance_group', 'Group', 'text')}
		{@render editor('insurance_member', 'Member', 'text')}
	</CollapsibleCard>

	{#if !pass}
		<CollapsibleCard as="article" class="span-2" title="Care team">
			<Skeleton count={1} />
		</CollapsibleCard>
	{:else if pass.clinician}
		<CollapsibleCard
			as="article"
			class="span-2"
			title="Care team"
			subtitle={censored ? 'Hidden on this screen' : `${pass.clinician.name}, ${pass.clinician.credentials}`}
		>
			{#if censored}
				<p class="text-ink">••••••</p>
			{:else}
				<p class="font-semibold text-ink">{pass.clinician.name}, {pass.clinician.credentials}</p>
				<p class="text-ink-secondary">{pass.clinician.specialty} · {pass.clinician.practice}</p>
				<p class="text-muted">{pass.clinician.location}</p>
				{#if pass.clinician.location_pin_url}
					<a
						class="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
						href={pass.clinician.location_pin_url}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Icon name="location_on" class="text-[15px]" />
						Open practice in Google Maps
					</a>
				{/if}
				{#if pass.clinician.phone}<p class="mt-1 text-ink-secondary">Clinic line {pass.clinician.phone}</p>{/if}
			{/if}
		</CollapsibleCard>
	{/if}

	<div class="span-2">
		<a class="btn-line" href="/patient/help">Support &amp; care team help</a>
	</div>

	{#if !data.preview}
		<OfflineStatusCard scheme="patient" />
	{/if}

	{#if patient.shredded}
		<CollapsibleCard as="article" class="span-2" title="Medical record">
			<p class="text-ink-secondary">
				This medical record was deleted. Clinical notes, results, and files can no longer be opened. The account, appointments, and invoices remain.
			</p>
		</CollapsibleCard>
	{:else if !data.preview}
		<CollapsibleCard
			as="article"
			class="span-2"
			tone="danger"
			title="Delete medical record"
			subtitle="Permanently lock your chart so no one can read it again."
			bind:open={shredSectionOpen}
		>
			<p class="text-muted">
				Permanently lock your chart so no one, including you, can read it again. Appointments, invoices, and this login remain.
			</p>
			<button class="btn-danger mt-4" type="button" onclick={openShred}>Delete medical record</button>
		</CollapsibleCard>

		<dialog
			class="dialog-panel p-0"
			aria-labelledby="shred-title"
			bind:this={shredDialog}
			onclick={onShredBackdropClick}
			oncancel={onShredCancel}
			onclose={resetShred}
		>
			<form
				class="space-y-4 p-5 text-sm"
				method="POST"
				action="?/shred"
				use:enhance={() => {
					shredding = true;
					return async ({ update }) => {
						shredding = false;
						await update({ reset: false });
					};
				}}
			>
				<div class="flex items-start gap-3">
					<span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger-fg">
						<Icon name="warning" />
					</span>
					<div>
						<h2 id="shred-title" class="display text-lg font-bold text-ink">Delete your medical record?</h2>
						<p class="mt-1 text-muted">This deletes the encryption key that unlocks your chart.</p>
					</div>
				</div>
				<div>
					<p class="font-semibold text-ink">What happens</p>
					<ul class="mt-1 list-disc space-y-1 pl-5 text-ink-secondary">
						<li>Clinical notes, prescriptions, results, vaccinations, certificates, and uploaded files can no longer be opened by you or by any clinician.</li>
						<li>Your chart shows as a deleted record, and clinicians cannot add anything new to it.</li>
						<li>Your login, appointments, and invoices remain.</li>
					</ul>
				</div>
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 font-semibold text-danger-fg">
					This cannot be undone. The clinic cannot recover the record.
				</p>
				{#if form && 'shred' in form && form.shred}
					<p class="text-sm text-danger-fg" role="alert">{form.message}</p>
				{/if}
				<label class="flex min-h-9 items-center gap-2 font-semibold text-ink pointer-coarse:min-h-11">
					<input type="checkbox" name="understood" value="yes" bind:checked={understood} onchange={() => (typed = '')} />
					I understand
				</label>
				{#if understood}
					<label class="block font-medium text-ink" for="shred-confirm">
						Type <span class="font-mono font-semibold">confirm</span> to proceed
						<input id="shred-confirm" class="field mt-1" name="confirm" autocomplete="off" spellcheck="false" bind:value={typed} />
					</label>
				{/if}
				<div class="grid grid-cols-2 gap-2">
					<button class="btn-line" type="button" disabled={shredding} onclick={closeShred}>Cancel</button>
					<button class="btn-danger" type="submit" disabled={!shredReady || shredding}>
						{shredding ? 'Deleting…' : 'Delete medical record'}
					</button>
				</div>
			</form>
		</dialog>
	{/if}
</section>
