<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import ConsultTimer from '#lib/components/ConsultTimer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import PrescriptionPhotoField from '#lib/components/PrescriptionPhotoField.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { frequencyTags, mealTags, tagsFrom } from '#lib/doses';
	import { formatDate, isoDate, money, restDays } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import { priorities, priorityClass, priorityOf, prioritySwatch } from '#lib/priority';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let open = $state<'medication' | 'referral' | 'test' | 'give' | 'order' | 'monitoring' | null>(null);
	let sentFrom = $state('');
	let busyKey = $state('');

	let confirmOpen = $state(false);
	let confirmTitle = $state('');
	let confirmDescription = $state('');
	let confirmLabel = $state('Remove');
	let confirmCancelLabel = $state('Cancel');
	let pendingConfirmForm = $state<HTMLFormElement | null>(null);
	let confirmedForm: HTMLFormElement | null = null;

	function requestFormConfirm(
		formEl: HTMLFormElement,
		options: { title: string; description: string; confirmLabel?: string; cancelLabel?: string }
	) {
		pendingConfirmForm = formEl;
		confirmTitle = options.title;
		confirmDescription = options.description;
		confirmLabel = options.confirmLabel ?? 'Remove';
		confirmCancelLabel = options.cancelLabel ?? 'Cancel';
		confirmOpen = true;
	}

	function executeConfirmedForm() {
		const target = pendingConfirmForm;
		confirmOpen = false;
		pendingConfirmForm = null;
		if (!target) return;
		confirmedForm = target;
		target.requestSubmit();
	}

	function handleCancelSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		if (confirmedForm === event.currentTarget) {
			confirmedForm = null;
			return;
		}
		event.preventDefault();
		requestFormConfirm(event.currentTarget, {
			title: 'Cancel consultation?',
			description: `Cancel this consultation with ${data.patient.first_name} ${data.patient.last_name}? Notes and drafted orders from this session will be discarded.`,
			confirmLabel: 'Cancel consultation',
			cancelLabel: 'Keep session'
		});
	}

	function saving(key: string, after?: () => void): SubmitFunction {
		return () => {
			sentFrom = key;
			busyKey = key || 'remove';
			return async ({ result, update }) => {
				busyKey = '';
				const failed = result.type === 'failure' || result.type === 'error' || (result.type === 'success' && Boolean(result.data?.message));
				if (!failed) after?.();
				await update({ reset: !failed });
			};
		};
	}

	function confirmingRemove(
		options: { title: string; description: string; confirmLabel?: string },
		key = ''
	): SubmitFunction {
		return (input) => {
			if (confirmedForm !== input.formElement) {
				input.cancel();
				requestFormConfirm(input.formElement, options);
				return;
			}
			confirmedForm = null;
			return saving(key)(input);
		};
	}

	let proofName = $state('');
	let certOpen = $state(false);
	let certReason = $state('');
	let certFrom = $state('');
	let certUntil = $state('');
	let certDate = $state('');
	let certReady = false;
	let closedSavedCertificate = false;
	let specialist = $state('');
	let picked = $state<number | null>(null);
	let medQuery = $state('');
	let medList = $state(false);
	let testPriority = $state<string>('Low');
	let priorityOpen = $state(false);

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

	const specialistMatches = $derived.by(() => {
		const needle = specialist.trim().toLowerCase();
		const rows = data.doctors.filter((doctor) => {
			if (!needle) return true;
			return [doctor.name, doctor.credentials, doctor.specialty, doctor.practice, doctor.location]
				.join(' ')
				.toLowerCase()
				.includes(needle);
		});
		return rows.slice(0, 8);
	});
	const chosen = $derived(data.doctors.find((doctor) => doctor.id === picked) ?? null);

	function closeReferral() {
		specialist = '';
		picked = null;
		open = null;
	}

	$effect.pre(() => {
		if (form && 'referral' in form && form.referral) open = 'referral';
		if (form && 'vaccine' in form && (form.vaccine === 'give' || form.vaccine === 'order')) open = form.vaccine;
		if (form && 'monitoring' in form && form.monitoring) open = 'monitoring';
	});

	function postedCertificate() {
		if (!form || !('certificateDraft' in form) || !form.certificateDraft) return null;
		const draft = form.certificateDraft;
		if (!draft || typeof draft !== 'object') return null;
		return {
			reason: String('reason' in draft ? draft.reason : ''),
			restFrom: String('restFrom' in draft ? draft.restFrom : ''),
			restUntil: String('restUntil' in draft ? draft.restUntil : ''),
			issuedOn: String('issuedOn' in draft ? draft.issuedOn : '')
		};
	}

	$effect.pre(() => {
		const posted = postedCertificate();
		const saved = Boolean(form && 'certificateSaved' in form && form.certificateSaved);
		if (!saved) closedSavedCertificate = false;
		if (posted) {
			certReason = posted.reason;
			certFrom = posted.restFrom;
			certUntil = posted.restUntil;
			certDate = posted.issuedOn;
			certOpen = true;
			certReady = true;
			return;
		}
		if (saved && !closedSavedCertificate) {
			closedSavedCertificate = true;
			certOpen = false;
			certReady = true;
			if (data.certificate) {
				certReason = data.certificate.reason;
				certFrom = data.certificate.restFrom;
				certUntil = data.certificate.restUntil;
				certDate = data.certificate.issuedOn;
			}
			return;
		}
		if (certReady) return;
		certReady = true;
		if (data.certificate) {
			certReason = data.certificate.reason;
			certFrom = data.certificate.restFrom;
			certUntil = data.certificate.restUntil;
			certDate = data.certificate.issuedOn;
			return;
		}
		certDate = data.today;
		certFrom = data.today;
	});

	const certifiedDays = $derived(restDays(certFrom, certUntil));
	let completesOn = $state('');
	let frequency = $state('');
	let meals = $state<string[]>([]);
	let editingId = $state<number | null>(null);
	let medicineCompletes = $state('');
	let medicineInstruction = $state('');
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
		open = 'medication';
	}

	function postedCompletion() {
		if (form && 'completesOn' in form && typeof form.completesOn === 'string') return form.completesOn;
		return '';
	}

	$effect.pre(() => {
		const next = postedCompletion() || isoDate(data.consult.completes_on);
		if (loadedId === data.consult.id && !postedCompletion()) return;
		loadedId = data.consult.id;
		completesOn = next;
	});

	let itemized = $state(false);
	let billTotal = $state('');
	let billLines = $state([{ description: '', amount: '' }]);
	let billReady = false;
	let consultTitle = $state('');

	$effect.pre(() => {
		if (!form || !('billMode' in form) || billReady) return;
		billReady = true;
		itemized = form.billMode === 'items';
		billTotal = typeof form.billTotal === 'string' ? form.billTotal : '';
		if ('consultTitle' in form && typeof form.consultTitle === 'string') {
			consultTitle = form.consultTitle;
		}
		if (!Array.isArray(form.items)) return;
		const next = form.items.flatMap((item) => {
			if (!item || typeof item !== 'object') return [];
			const row = item as { description?: unknown; amount?: unknown };
			return [{ description: String(row.description ?? ''), amount: String(row.amount ?? '') }];
		});
		if (next.length) billLines = next;
	});

	const itemSum = $derived(
		billLines.reduce((sum, line) => {
			const text = String(line.amount ?? '').trim();
			if (!/^\d+(\.\d{0,2})?$/.test(text)) return sum;
			return sum + Number(text);
		}, 0)
	);

	const meds = $derived(data.consult.orders.filter((order) => order.kind === 'medication'));
	const referrals = $derived(data.consult.orders.filter((order) => order.kind === 'referral'));
	const tests = $derived(data.consult.orders.filter((order) => order.kind === 'test'));
	const vaccines = $derived(data.consult.orders.filter((order) => order.kind === 'vaccine'));
	const monitoringOrders = $derived(data.consult.orders.filter((order) => order.kind === 'monitoring'));

	const sectionLinks = $derived([
		{ id: 'section-rx', label: 'Rx', count: meds.length + data.photos.length },
		{ id: 'section-referrals', label: 'Referrals', count: referrals.length },
		{ id: 'section-diagnostics', label: 'Diagnostics', count: tests.length },
		{ id: 'section-vaccines', label: 'Vaccines', count: vaccines.length },
		{ id: 'section-monitoring', label: 'Monitoring', count: monitoringOrders.length },
		{ id: 'section-billing', label: 'Bill & Cert', count: data.certificate ? 1 : 0 },
		{ id: 'section-finalize', label: 'Finalize', count: 0 }
	]);

	const dispositionSummary = $derived.by(() => {
		const parts: string[] = [];
		if (meds.length) parts.push(`${meds.length} ${meds.length === 1 ? 'med' : 'meds'}`);
		if (data.photos.length) parts.push(`${data.photos.length} Rx ${data.photos.length === 1 ? 'photo' : 'photos'}`);
		if (referrals.length) parts.push(`${referrals.length} ${referrals.length === 1 ? 'referral' : 'referrals'}`);
		if (tests.length) parts.push(`${tests.length} ${tests.length === 1 ? 'diagnostic' : 'diagnostics'}`);
		if (vaccines.length) parts.push(`${vaccines.length} ${vaccines.length === 1 ? 'vaccine' : 'vaccines'}`);
		if (monitoringOrders.length) parts.push(`${monitoringOrders.length} monitoring`);
		if (data.certificate) parts.push('medical cert');
		return parts.length ? parts.join(' · ') : 'No orders drafted yet';
	});

	function rememberCompletion() {
		const body = new FormData();
		body.set('completes_on', completesOn);
		fetch('?/completion', { method: 'POST', body });
	}
</script>

<header class="sticky top-14 z-sticky space-y-2 border-b border-line bg-canvas px-4 py-3 print:static print:border-b print:bg-white lg:top-16 lg:bg-shell-desk lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex min-w-0 items-center gap-2">
			<a
				class="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink hover:bg-surface pointer-coarse:min-h-11 pointer-coarse:min-w-11"
				href="/doctor/patients/{data.patient.pid}/consult"
				aria-label="Back to notes"
			>
				<Icon name="arrow_back" />
			</a>
			<div class="min-w-0">
				<p class="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-success-fg uppercase">
					<span class="h-2 w-2 rounded-full bg-success" aria-hidden="true"></span>
					In session
				</p>
				<h1 class="display truncate text-base font-bold text-ink lg:text-xl">Orders and disposition</h1>
				<p class="truncate text-xs text-muted">{data.patient.first_name} {data.patient.last_name} · {data.patient.pid}</p>
				{#if data.consult.location_pin_url}
					<a
						class="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
						href={data.consult.location_pin_url}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Icon name="location_on" class="text-[14px]" />
						<span>{data.consult.location_pin_label || 'Pinned location on Google Maps'}</span>
					</a>
				{/if}
			</div>
		</div>
		<div class="flex items-center gap-2">
			<form method="POST" action="/doctor/session?/cancel" onsubmit={handleCancelSubmit}>
				<input type="hidden" name="id" value={data.consult.id} />
				<input type="hidden" name="return" value="/doctor/patients/{data.patient.pid}" />
				<button class="btn-sm-danger" type="submit">Cancel consultation</button>
			</form>
			<ConsultTimer startedAt={data.consult.started_at} />
		</div>
	</div>

	{#if data.patient.allergies.length}
		<div class="flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-fg" role="status">
			<Icon name="warning" class="shrink-0 text-[16px]" />
			<p class="min-w-0 truncate sm:whitespace-normal">
				Allergies: <span class="font-normal">{data.patient.allergies.join(', ')}</span>
			</p>
		</div>
	{:else}
		<p class="flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary">
			<Icon name="verified_user" class="shrink-0 text-[15px] text-muted" />
			No known allergies on file
		</p>
	{/if}

	<nav class="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5" aria-label="Jump to order section">
		{#each sectionLinks as item (item.id)}
			<a
				class="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-secondary transition-colors hover:border-brand hover:bg-brand-wash hover:text-brand pointer-coarse:min-h-11"
				href="#{item.id}"
			>
				<span>{item.label}</span>
				{#if item.count > 0}
					<span class="nums rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] leading-none font-bold text-brand-strong">{item.count}</span>
				{/if}
			</a>
		{/each}
	</nav>
</header>

{#snippet problem(key: string)}
	{#if form?.message && sentFrom === key}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
	{/if}
{/snippet}

<section class="space-y-5 px-4 py-4 lg:px-0">
	{@render problem('')}

	<section id="section-rx" class="scroll-mt-52 space-y-2 lg:scroll-mt-56">
		<div class="flex items-center justify-between gap-2">
			<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
				<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
					<Icon name="prescriptions" class="text-[18px]" />
				</span>
				e-Prescription orders
			</h2>
			<button
				class="btn-sm"
				type="button"
				onclick={() => {
					if (open === 'medication' && editingId == null) {
						open = null;
						return;
					}
					blankMedication();
					open = 'medication';
				}}
			>
				<Icon name="add" class="text-base" />
				Add medication
			</button>
		</div>
		<div class="card space-y-2.5">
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
								description: `Remove ${order.title} from this consultation’s prescription?`,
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
				<p class="text-sm text-muted">No medications typed yet. Type them in, or upload a photo of the written prescription.</p>
			{/each}
			{#if open === 'medication'}
				<form
					class="space-y-3 rounded-xl border border-dashed border-line-strong p-3"
					method="POST"
					action="?/medication"
					use:enhance={saving('medication', () => {
						blankMedication();
						open = null;
					})}
				>
					{@render problem('medication')}
					{#if editingId}<input type="hidden" name="id" value={editingId} />{/if}
					<div class="relative">
						<label class="block text-sm font-semibold text-ink" for="med-title">
							Medication <span class="text-danger-fg" aria-hidden="true">*</span>
						</label>
						<input
							class="field mt-1"
							id="med-title"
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
											const pickedMeal = event.currentTarget.checked;
											meals = pickedMeal ? [...meals, tag] : meals.filter((item) => item !== tag);
										}}
									/>
									{tag}
								</label>
							{/each}
						</div>
					</fieldset>
					<label class="block text-sm font-semibold text-ink" for="med-instruction">
						Instruction
						<span class="font-normal text-muted">optional</span>
						<input
							class="field mt-1"
							id="med-instruction"
							name="note"
							maxlength="300"
							autocomplete="off"
							bind:value={medicineInstruction}
							placeholder="e.g. 1 tab 30 minutes before food, finish full course"
						/>
					</label>
					<div class="block">
						<label class="block text-sm font-semibold text-ink" for="med-complete">
							Completion date
							<span class="font-normal text-muted">optional</span>
						</label>
						<DatePicker class="mt-1" id="med-complete" name="completes_on" bind:value={medicineCompletes} />
					</div>
					<div class="flex flex-wrap gap-2 [&>button]:w-auto">
						<button class="btn" type="submit" disabled={busyKey === 'medication'}>
							{busyKey === 'medication' ? 'Saving…' : 'Save medication'}
						</button>
						<button class="btn-line" type="button" onclick={() => { blankMedication(); open = null; }}>Cancel</button>
					</div>
				</form>
			{/if}
			<div class="space-y-2 border-t border-line pt-3">
				<p class="text-sm font-semibold text-ink">Photograph of the written prescription</p>
				<p class="text-xs text-muted">Upload a photo instead of typing each medicine.</p>
				{#each data.photos as photo (photo.id)}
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
								description: `Remove "${photo.file_name}" from this consultation?`,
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
				{/each}
				<PrescriptionPhotoField onsend={() => (sentFrom = 'photo')} />
			</div>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="rx-complete">
					Prescription completion date
					<span class="font-normal text-muted">optional</span>
				</label>
				<DatePicker
					class="mt-1"
					id="rx-complete"
					name="completes_on"
					form="finalize"
					bind:value={completesOn}
					onchange={rememberCompletion}
				/>
			</div>
		</div>
	</section>

	<div class="grid items-start gap-4 lg:grid-cols-2">
		<section id="section-referrals" class="scroll-mt-52 space-y-2 lg:scroll-mt-56">
			<div class="flex items-center justify-between gap-2">
				<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
					<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
						<Icon name="diversity_1" class="text-[18px]" />
					</span>
					Referrals
				</h2>
				<button class="btn-sm-line" type="button" onclick={() => (open = open === 'referral' ? null : 'referral')}>
					<Icon name={open === 'referral' ? 'close' : 'add'} class="text-base" />
					{open === 'referral' ? 'Close' : 'Add'}
				</button>
			</div>
			{#each referrals as order (order.id)}
				<article class="card">
					<div class="flex items-start justify-between gap-2">
						<div class="min-w-0">
							<h3 class="text-sm font-bold text-ink"><Mention text={order.title} /></h3>
							{#if order.detail}<p class="text-[11px] text-muted">{order.detail}</p>{/if}
						</div>
						<form
							method="POST"
							action="?/remove"
							use:enhance={confirmingRemove({
								title: 'Remove referral?',
								description: `Remove the referral to ${order.title}?`,
								confirmLabel: 'Remove referral'
							})}
						>
							<input type="hidden" name="id" value={order.id} />
							<button class="btn-sm-line" type="submit">Remove</button>
						</form>
					</div>
					{#if order.note}
						<p class="mt-2 rounded-xl border border-line bg-brand-wash p-2.5 text-xs text-ink italic">“{order.note}”</p>
					{/if}
				</article>
			{:else}
				<p class="text-sm text-muted">No referrals yet.</p>
			{/each}
			{#if open === 'referral'}
				<form
					class="card space-y-2.5"
					method="POST"
					action="?/referral"
					use:enhance={saving('referral', closeReferral)}
				>
					{@render problem('referral')}
					<label class="block text-sm font-semibold text-ink" for="specialist-search">
						Specialist <span class="text-danger-fg" aria-hidden="true">*</span>
						<input
							class="field mt-1"
							id="specialist-search"
							bind:value={specialist}
							autocomplete="off"
							placeholder="Search the doctor registry"
							oninput={() => {
								if (chosen && chosen.name !== specialist) picked = null;
							}}
						/>
					</label>
					{#if !chosen}
						<ul class="overflow-hidden rounded-xl border border-line">
							{#each specialistMatches as doctor (doctor.id)}
								<li class="border-t border-line first:border-t-0">
									<button
										class="block min-h-11 w-full px-3 py-2 text-left hover:bg-brand-wash"
										type="button"
										onclick={() => {
											picked = doctor.id;
											specialist = doctor.name;
										}}
									>
										<span class="block text-sm font-semibold text-ink">{doctor.name}</span>
										<span class="block text-xs text-muted">{doctor.credentials} · {doctor.specialty} · {doctor.practice}</span>
									</button>
								</li>
							{:else}
								<li class="px-3 py-2 text-sm text-muted">No clinician matches that search.</li>
							{/each}
						</ul>
					{:else}
						<div class="rounded-xl border border-brand-tint bg-brand-wash px-3 py-2">
							<p class="text-sm font-semibold text-ink">{chosen.name}</p>
							<p class="text-xs text-muted">{chosen.specialty} · {chosen.location}</p>
							{#if !chosen.has_login}
								<p class="mt-1 text-xs text-muted">No clinic login is on file, so this referral is saved on the order and no alert is sent.</p>
							{/if}
							<button class="btn-sm mt-1.5" type="button" onclick={() => (picked = null)}>Choose someone else</button>
						</div>
					{/if}
					<input type="hidden" name="doctor_id" value={picked ?? ''} />
					<label class="block text-sm font-semibold text-ink" for="referral-note">
						Referral note
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="referral-note" name="note" placeholder="Reason for referral or clinical summary" />
					</label>
					<div class="grid grid-cols-2 gap-2">
						<button class="btn" type="submit" disabled={busyKey === 'referral'}>
							{busyKey === 'referral' ? 'Saving…' : 'Save referral'}
						</button>
						<button class="btn-line" type="button" onclick={closeReferral}>Cancel</button>
					</div>
				</form>
			{/if}
		</section>

		<section id="section-diagnostics" class="scroll-mt-52 space-y-2 lg:scroll-mt-56">
			<div class="flex items-center justify-between gap-2">
				<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
					<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
						<Icon name="query_stats" class="text-[18px]" />
					</span>
					Diagnostic tests
				</h2>
				<button class="btn-sm" type="button" onclick={() => (open = open === 'test' ? null : 'test')}>
					<Icon name={open === 'test' ? 'close' : 'add'} class="text-base" />
					{open === 'test' ? 'Close' : 'Order diagnostic'}
				</button>
			</div>
			<p class="text-xs text-muted">Each test is added to this patient’s checklist and stays linked to this consultation. They upload the result PDF there.</p>
			<div class="card space-y-2">
				{#each tests as order (order.id)}
					{@const task = data.consult.tasks.find((item) => item.order_id === order.id)}
					<div class="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5">
						<div class="min-w-0">
							<p class="text-sm font-bold text-ink">{order.title}</p>
							{#if order.uid}<p class="nums text-[11px] text-muted">Order {order.uid}{#if data.consult.uid} · Consultation {data.consult.uid}{/if}</p>{/if}
							{#if priorityOf(order.detail)}
								<span class="mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold {priorityClass(order.detail)}">{priorityOf(order.detail)}</span>
							{:else if order.detail}
								<p class="text-[11px] text-brand">{order.detail}</p>
							{/if}
							{#if task?.stored_name}
								<a class="btn-sm mt-1" href="/files/tasks/{task.id}">Result PDF received</a>
							{:else if task}
								<p class="text-[11px] text-muted">On the patient checklist</p>
							{/if}
						</div>
						<form
							method="POST"
							action="?/remove"
							use:enhance={confirmingRemove({
								title: 'Remove diagnostic test?',
								description: `Remove ${order.title} from this consultation’s orders?`,
								confirmLabel: 'Remove test'
							})}
						>
							<input type="hidden" name="id" value={order.id} />
							<button
								class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
								type="submit"
								aria-label="Remove {order.title}"
							>
								<Icon name="close" class="text-base" />
							</button>
						</form>
					</div>
				{:else}
					<p class="text-sm text-muted">No diagnostics ordered yet.</p>
				{/each}
				{#if open === 'test'}
					<form
						class="space-y-2.5"
						method="POST"
						action="?/test"
						use:enhance={saving('test', () => {
							testPriority = 'Low';
							priorityOpen = false;
							open = null;
						})}
					>
						{@render problem('test')}
						<label class="block text-sm font-semibold text-ink" for="test-title">
							Test name <span class="text-danger-fg" aria-hidden="true">*</span>
							<input class="field mt-1" id="test-title" name="title" placeholder="e.g. Lipid panel, Chest X-ray" required />
						</label>
						<div class="relative">
							<p class="text-sm font-semibold text-ink" id="test-priority-label">Priority</p>
							<div class="picker mt-1">
								<button
									class="picker-trigger"
									type="button"
									aria-haspopup="listbox"
									aria-labelledby="test-priority-label"
									aria-expanded={priorityOpen}
									onclick={() => (priorityOpen = !priorityOpen)}
								>
									<span class="picker-label flex items-center gap-2">
										<span class="h-2.5 w-2.5 shrink-0 rounded-full {prioritySwatch(testPriority)}" aria-hidden="true"></span>
										{testPriority}
									</span>
									<Icon name={priorityOpen ? 'expand_less' : 'expand_more'} class="picker-chevron" />
								</button>
								{#if priorityOpen}
									<ul class="picker-menu" role="listbox">
										{#each priorities as priority (priority)}
											<li>
												<button
													class={['picker-option', testPriority === priority && 'is-current']}
													type="button"
													role="option"
													aria-selected={testPriority === priority}
													onclick={() => {
														testPriority = priority;
														priorityOpen = false;
													}}
												>
													<span class="mr-2 inline-block h-2.5 w-2.5 rounded-full {prioritySwatch(priority)}" aria-hidden="true"></span>{priority}
												</button>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
							<input type="hidden" name="detail" value={testPriority} />
						</div>
						<button class="btn" type="submit" disabled={busyKey === 'test'}>
							{busyKey === 'test' ? 'Saving…' : 'Save diagnostic'}
						</button>
					</form>
				{/if}
			</div>
		</section>
	</div>

	<section id="section-vaccines" class="scroll-mt-52 space-y-2 lg:scroll-mt-56">
		<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
			<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
				<Icon name="vaccines" class="text-[18px]" />
			</span>
			Vaccinations
		</h2>
		<div class="grid gap-2 sm:grid-cols-2">
			<button
				class={[
					'rounded-2xl border p-3 text-left transition-colors',
					open === 'give'
						? 'border-success bg-success text-surface'
						: 'border-success-border bg-success-soft text-success-fg hover:border-success'
				]}
				type="button"
				aria-pressed={open === 'give'}
				onclick={() => {
					proofName = '';
					open = open === 'give' ? null : 'give';
				}}
			>
				<Icon name="vaccines" class="text-[22px]" />
				<span class="mt-1 block text-sm font-bold">Record a dose given now</span>
				<span class={['mt-1 block text-xs', open === 'give' ? 'text-surface/90' : 'text-success-fg']}>
					The patient received it during this visit. It is written on the vaccination card today.
				</span>
			</button>
			<button
				class={[
					'rounded-2xl border p-3 text-left transition-colors',
					open === 'order'
						? 'border-warning-fg bg-warning-fg text-surface'
						: 'border-warning-border bg-warning-soft text-warning-fg hover:border-warning-fg'
				]}
				type="button"
				aria-pressed={open === 'order'}
				onclick={() => (open = open === 'order' ? null : 'order')}
			>
				<Icon name="assignment" class="text-[22px]" />
				<span class="mt-1 block text-sm font-bold">Order a dose for later</span>
				<span class={['mt-1 block text-xs', open === 'order' ? 'text-surface/90' : 'text-warning-fg']}>
					The patient still needs this vaccination. It goes on their to-do list until they record it.
				</span>
			</button>
		</div>
		<div class="card space-y-2">
			{#each vaccines as order (order.id)}
				{@const task = data.consult.tasks.find((item) => item.order_id === order.id)}
				{@const shot = data.vaccines.find((item) => item.order_id === order.id)}
				<div class="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5">
					<div class="min-w-0">
						<p class="text-sm font-bold text-ink">{order.title}</p>
						{#if order.note}<p class="text-[11px] text-muted">{order.note}</p>{/if}
						{#if task && task.status !== 'received'}
							<p class="mt-1 inline-block rounded-full border border-warning-border bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-fg">Ordered for later</p>
						{:else}
							<p class="mt-1 inline-block rounded-full border border-success-border bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success-fg">Dose given in this visit</p>
						{/if}
						{#if shot?.proof_name}
							<a class="mt-2 block overflow-hidden rounded-lg border border-line" href="/files/vaccinations/{shot.id}" target="_blank" rel="noreferrer">
								<img class="max-h-40 w-full bg-surface object-contain" src="/files/vaccinations/{shot.id}" alt="Proof for {order.title}" loading="lazy" decoding="async" />
							</a>
						{/if}
					</div>
					<form
						method="POST"
						action="?/remove"
						use:enhance={confirmingRemove({
							title: 'Remove vaccination?',
							description: `Remove ${order.title} from this consultation?`,
							confirmLabel: 'Remove vaccination'
						})}
					>
						<input type="hidden" name="id" value={order.id} />
						<button
							class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
							type="submit"
							aria-label="Remove {order.title}"
						>
							<Icon name="close" class="text-base" />
						</button>
					</form>
				</div>
			{:else}
				<p class="text-sm text-muted">No vaccinations given or ordered yet.</p>
			{/each}
			{#if open === 'give'}
				<form
					class="space-y-2.5"
					method="POST"
					action="?/give"
					enctype="multipart/form-data"
					use:enhance={saving('give', () => {
						proofName = '';
						open = null;
					})}
				>
					{@render problem('give')}
					<label class="block text-sm font-semibold text-ink" for="vax-give-name">
						Vaccination <span class="text-danger-fg" aria-hidden="true">*</span>
						<input class="field mt-1" id="vax-give-name" name="name" placeholder="e.g. Influenza quadrivalent" required maxlength="120" />
					</label>
					<div class="block">
						<label class="block text-sm font-semibold text-ink" for="vax-given">
							Date given <span class="text-danger-fg" aria-hidden="true">*</span>
						</label>
						<DatePicker class="mt-1" id="vax-given" name="given_on" required max={data.today} value={data.today} />
					</div>
					<label class="block text-sm font-semibold text-ink" for="vax-site">
						Administration site
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="vax-site" name="site" placeholder="e.g. Left deltoid" maxlength="80" />
					</label>
					<label class="block text-sm font-semibold text-ink" for="vax-lot">
						Lot number
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="vax-lot" name="lot" placeholder="Batch or lot code" maxlength="40" />
					</label>
					<label class="block text-sm font-semibold text-ink" for="vax-note">
						Note
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="vax-note" name="note" placeholder="Additional note" maxlength="500" />
					</label>
					<div>
						<p class="text-sm font-semibold text-ink">
							Photo of the record
							<span class="font-normal text-muted">optional</span>
						</p>
						<label class="btn mt-1 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for="vax-proof">
							Choose file
							<input
								class="sr-only"
								id="vax-proof"
								name="proof"
								type="file"
								accept="image/jpeg,image/png,image/gif,image/webp"
								onchange={(event) => (proofName = event.currentTarget.files?.[0]?.name ?? '')}
							/>
						</label>
						{#if proofName}<p class="mt-1 text-xs text-muted">{proofName}</p>{/if}
					</div>
					<button class="btn" type="submit" disabled={busyKey === 'give'}>
						{busyKey === 'give' ? 'Saving…' : 'Save dose on the vaccination card'}
					</button>
				</form>
			{/if}
			{#if open === 'order'}
				<form class="space-y-2.5" method="POST" action="?/orderVaccine" use:enhance={saving('order', () => (open = null))}>
					{@render problem('order')}
					<label class="block text-sm font-semibold text-ink" for="vax-order-name">
						Vaccination <span class="text-danger-fg" aria-hidden="true">*</span>
						<input class="field mt-1" id="vax-order-name" name="name" placeholder="e.g. Tdap booster" required maxlength="120" />
					</label>
					<label class="block text-sm font-semibold text-ink" for="vax-order-note">
						Patient instructions
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="vax-order-note" name="note" placeholder="What the patient should know" maxlength="500" />
					</label>
					<button class="btn" type="submit" disabled={busyKey === 'order'}>
						{busyKey === 'order' ? 'Saving…' : 'Put on the patient to-do list'}
					</button>
				</form>
			{/if}
		</div>
	</section>

	<section id="section-monitoring" class="scroll-mt-52 space-y-2 lg:scroll-mt-56">
		<div class="flex items-center justify-between gap-2">
			<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
				<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
					<Icon name="monitoring" class="text-[18px]" />
				</span>
				Monitoring &amp; tracking tasks
			</h2>
			<button
				class="btn-sm"
				type="button"
				onclick={() => (open = open === 'monitoring' ? null : 'monitoring')}
			>
				<Icon name={open === 'monitoring' ? 'close' : 'add'} class="text-base" />
				{open === 'monitoring' ? 'Close' : 'Order monitoring plan'}
			</button>
		</div>
		<p class="text-xs text-muted">
			Assign a structured monitoring routine (e.g. blood pressure &amp; heart rate 3× daily, glucose, temperature, or symptom tracking). It appears on the patient’s to-do checklist with live stackable graphs.
		</p>
		<div class="card space-y-2">
			{#each monitoringOrders as order (order.id)}
				{@const plan = data.monitoringPlans.find((item) => item.order_id === order.id)}
				<div class="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5">
					<div class="min-w-0">
						<p class="text-sm font-bold text-ink">{order.title}</p>
						{#if order.uid}
							<p class="nums text-[11px] text-muted">Order {order.uid}{#if data.consult.uid} · Consultation {data.consult.uid}{/if}</p>
						{/if}
						<p class="mt-0.5 text-xs font-medium text-brand">
							{plan ? describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on) : (order.detail ?? '')}
						</p>
						{#if order.note}<p class="mt-0.5 text-[11px] text-muted">{order.note}</p>{/if}
						<p class="mt-1 inline-block rounded-full border border-brand-tint bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">On the patient to-do list</p>
					</div>
					<form
						method="POST"
						action="?/remove"
						use:enhance={confirmingRemove({
							title: 'Remove monitoring plan?',
							description: `Remove ${order.title} from this consultation’s orders?`,
							confirmLabel: 'Remove plan'
						})}
					>
						<input type="hidden" name="id" value={order.id} />
						<button
							class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
							type="submit"
							aria-label="Remove {order.title}"
						>
							<Icon name="close" class="text-base" />
						</button>
					</form>
				</div>
			{:else}
				<p class="text-sm text-muted">No monitoring plans ordered yet.</p>
			{/each}

			{#if open === 'monitoring'}
				<MonitoringPlanBuilder
					action="?/orderMonitoring"
					today={data.today}
					role="doctor"
					submitLabel="Add to patient to-do list"
					message={form && 'monitoring' in form && form.monitoring && form.message ? form.message : ''}
					oncancel={() => (open = null)}
					onsaved={() => (open = null)}
				/>
			{/if}
		</div>
	</section>

	<div id="section-billing" class="scroll-mt-52 space-y-4 lg:scroll-mt-56">
		<article class="card space-y-3">
			<div>
				<h2 class="display text-sm font-bold text-ink">Bill</h2>
				<p class="mt-1 text-xs text-muted">Enter the total for this consultation. List each charge only when the patient should see a breakdown.</p>
			</div>
			<input type="hidden" form="finalize" name="bill_mode" value={itemized ? 'items' : 'total'} />
			<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-semibold text-ink pointer-coarse:min-h-11">
				<input type="checkbox" bind:checked={itemized} />
				List each charge
			</label>
			{#if itemized}
				<div class="space-y-2">
					{#each billLines as line, index (index)}
						<div class="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-end gap-2">
							<label class="block text-sm font-semibold text-ink" for="bill-desc-{index}">
								<span class={index === 0 ? '' : 'sr-only'}>Charge {index + 1} <span class="text-danger-fg" aria-hidden="true">*</span></span>
								<input
									class="field mt-1"
									id="bill-desc-{index}"
									form="finalize"
									name="item_description"
									required
									maxlength="120"
									bind:value={line.description}
									placeholder="Consultation fee"
								/>
							</label>
							<label class="block text-sm font-semibold text-ink" for="bill-amt-{index}">
								<span class={index === 0 ? '' : 'sr-only'}>Amount (RS) {index + 1} <span class="text-danger-fg" aria-hidden="true">*</span></span>
								<input
									class="field mt-1"
									id="bill-amt-{index}"
									form="finalize"
									name="item_amount"
									type="number"
									inputmode="decimal"
									min="0"
									max="1000000"
									step="0.01"
									required
									bind:value={line.amount}
									placeholder="0.00"
								/>
							</label>
							<button
								class="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
								type="button"
								aria-label="Remove charge {index + 1}"
								onclick={() => {
									billLines = billLines.filter((_, item) => item !== index);
									if (!billLines.length) billLines = [{ description: '', amount: '' }];
								}}
							>
								<Icon name="close" class="text-[18px]" />
							</button>
						</div>
					{/each}
				</div>
				<div class="flex items-center justify-between gap-3">
					<button class="btn-sm" type="button" onclick={() => (billLines = [...billLines, { description: '', amount: '' }])}>Add a charge</button>
					<p class="text-sm font-semibold text-ink">Total <span class="nums">{money(itemSum)}</span></p>
				</div>
			{:else}
				<label class="block text-sm font-semibold text-ink" for="bill-total">
					Total (RS) <span class="text-danger-fg" aria-hidden="true">*</span>
					<input class="field mt-1" id="bill-total" form="finalize" name="bill_total" type="number" inputmode="decimal" min="0" max="1000000" step="0.01" required bind:value={billTotal} placeholder="0.00" />
				</label>
			{/if}
		</article>

		<article class="card space-y-3">
			<div class="flex items-start justify-between gap-3">
				<div>
					<h2 class="display flex items-center gap-2 text-sm font-bold text-ink">
						<span class="grid h-7 w-7 place-items-center rounded-lg border border-brand-tint bg-brand-soft text-brand">
							<Icon name="article" class="text-[18px]" />
						</span>
						Medical certificate
					</h2>
					<p class="mt-1 text-xs text-muted">Optional. Certify the reason, the rest or sick-leave period, and the date before you end this consultation.</p>
				</div>
				{#if !data.certificate || certOpen}
					<button
						class="btn-sm shrink-0"
						type="button"
						onclick={() => (certOpen = !certOpen)}
					>
						<Icon name={certOpen ? 'close' : 'add'} class="text-base" />
						{certOpen ? 'Close' : 'Issue certificate'}
					</button>
				{/if}
			</div>
			{#if data.certificate && !certOpen}
				<div class="rounded-xl border border-line bg-surface-subtle p-3">
					<p class="text-sm font-bold text-ink">Ready to issue</p>
					<p class="mt-1 text-sm text-ink">{data.certificate.reason}</p>
					<p class="mt-1 text-[11px] text-muted">
						Certified rest {formatDate(data.certificate.restFrom)} – {formatDate(data.certificate.restUntil)}
						{#if restDays(data.certificate.restFrom, data.certificate.restUntil)}
							· {restDays(data.certificate.restFrom, data.certificate.restUntil)} days
						{/if}
					</p>
					<p class="text-[11px] text-muted">Certificate date {formatDate(data.certificate.issuedOn)}</p>
					<p class="mt-1 text-[11px] text-muted">It is filed on the chart when you finalize this consultation.</p>
					<div class="mt-2 flex gap-2">
						<button class="btn-sm" type="button" onclick={() => (certOpen = true)}>Edit</button>
						<form
							method="POST"
							action="?/removeCertificate"
							use:enhance={confirmingRemove({
								title: 'Remove medical certificate?',
								description: 'Remove this medical certificate from the consultation?',
								confirmLabel: 'Remove certificate'
							})}
						>
							<button class="btn-sm-line" type="submit">Remove</button>
						</form>
					</div>
				</div>
			{/if}
			{#if certOpen}
				<form class="space-y-3" method="POST" action="?/certificate" use:enhance={saving('certificate', () => (certOpen = false))}>
					{@render problem('certificate')}
					<label class="block text-sm font-semibold text-ink" for="cert-reason">
						Reason <span class="text-danger-fg" aria-hidden="true">*</span>
						<textarea class="field mt-1" id="cert-reason" name="reason" rows="3" required maxlength="500" bind:value={certReason} placeholder="Unfit for work because of an acute illness"></textarea>
					</label>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="block">
							<label class="block text-sm font-semibold text-ink" for="cert-from">
								Rest starts <span class="text-danger-fg" aria-hidden="true">*</span>
							</label>
							<DatePicker class="mt-1" id="cert-from" name="rest_from" required bind:value={certFrom} />
						</div>
						<div class="block">
							<label class="block text-sm font-semibold text-ink" for="cert-until">
								Rest ends <span class="text-danger-fg" aria-hidden="true">*</span>
							</label>
							<DatePicker class="mt-1" id="cert-until" name="rest_until" required min={certFrom} bind:value={certUntil} />
						</div>
					</div>
					{#if certifiedDays}
						<p class="text-xs text-muted">{certifiedDays} {certifiedDays === 1 ? 'day' : 'days'} of certified rest, including both dates.</p>
					{/if}
					<div class="block">
						<label class="block text-sm font-semibold text-ink" for="cert-date">
							Certificate date <span class="text-danger-fg" aria-hidden="true">*</span>
						</label>
						<DatePicker class="mt-1" id="cert-date" name="issued_on" required bind:value={certDate} />
					</div>
					<button class="btn" type="submit" disabled={busyKey === 'certificate'}>
						{busyKey === 'certificate' ? 'Saving…' : 'Save certificate'}
					</button>
				</form>
			{/if}
		</article>
	</div>

	<section id="section-finalize" class="scroll-mt-52 rounded-2xl border border-line bg-surface p-4 print:hidden lg:scroll-mt-56">
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
			<span class="font-medium text-muted">Ready for final sign-off</span>
			<span class="nums font-semibold text-success-fg">{dispositionSummary}</span>
		</div>
		<form id="finalize" method="POST" action="?/finalize" use:enhance={saving('finalize')}>
			{@render problem('finalize')}
			<label class="mb-3 block text-sm font-semibold text-ink" for="consult-title">
				Consultation title <span class="text-danger-fg" aria-hidden="true">*</span>
				<input
					class="field mt-1"
					id="consult-title"
					name="consult_title"
					required
					maxlength="160"
					bind:value={consultTitle}
					placeholder="e.g. Follow-up for hypertension, acute upper respiratory infection"
				/>
			</label>
			<p class="mb-3 text-xs text-muted">This title appears in the patient history.</p>
			<button class="btn btn-block" type="submit" disabled={busyKey === 'finalize'}>
				<Icon name="lock" class="text-[19px]" />
				{busyKey === 'finalize' ? 'Finalizing consultation…' : 'Authorize orders and finalize consultation'}
			</button>
		</form>
		<button class="btn-line btn-block mt-2" type="button" onclick={() => window.print()}>
			<Icon name="print" class="text-[18px]" />
			Print patient summary
		</button>
	</section>
</section>

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmTitle}
	description={confirmDescription}
	confirmLabel={confirmLabel}
	cancelLabel={confirmCancelLabel}
	tone="danger"
	onconfirm={executeConfirmedForm}
	oncancel={() => (pendingConfirmForm = null)}
/>

<style>
	@media print {
		header :global(a),
		header :global(form),
		header :global(button),
		section :global(form),
		section :global(button),
		:global([role='timer']) {
			display: none !important;
		}
	}
</style>
