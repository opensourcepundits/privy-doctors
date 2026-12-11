<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Badge from '#lib/components/Badge.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { ageLabel, formatDate, initials } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let addOpen = $state(false);
	let adding = $state(false);
	let sex = $derived(form && 'sex' in form && (form.sex === 'Female' || form.sex === 'Male') ? form.sex : '');
	let expanded = $state<Record<string, boolean>>({});

	const showAddForm = $derived(addOpen || Boolean(form && 'offerNew' in form && form.offerNew));

	function togglePatient(pid: string) {
		expanded = { ...expanded, [pid]: !expanded[pid] };
	}

	function statusLabel(value: string) {
		if (value === 'in_session') return 'In progress';
		if (value === 'signed') return 'Signed';
		if (value === 'finalized') return 'Finalized';
		return value;
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Directory · A–Z</p>
	<div class="mt-1 flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="display text-2xl font-bold text-ink lg:text-3xl">My patients</h1>
			<p class="mt-1 max-w-2xl text-sm text-muted">
				Your private patient records in alphabetical order. Expand any patient to review your charts and prescriptions for them.
			</p>
		</div>
		<button
			class={showAddForm ? 'btn-line' : 'btn'}
			type="button"
			aria-expanded={showAddForm}
			onclick={() => (addOpen = !showAddForm)}
		>
			<Icon name={showAddForm ? 'close' : 'person_add'} class="text-lg" />
			{showAddForm ? 'Close form' : 'Add patient'}
		</button>
	</div>
</header>

{#if showAddForm}
	<form
		class="card mx-4 mt-4 space-y-3 lg:mx-0 lg:max-w-2xl"
		method="POST"
		action="?/addPatient"
		use:enhance={() => {
			adding = true;
			return async ({ result, update }) => {
				adding = false;
				if (result.type === 'redirect') addOpen = false;
				await update();
			};
		}}
	>
		<div>
			<h2 class="display text-base font-bold text-ink">New patient record</h2>
			<p class="mt-1 text-sm text-muted">
				Saved privately in your practice records only. No patient portal account is created or linked.
			</p>
		</div>
		{#if form && 'message' in form && form.message && 'offerNew' in form && form.offerNew}
			<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
				{form.message}
			</p>
		{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold text-ink" for="solo-first-name">
				First name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input
					class="field mt-1"
					id="solo-first-name"
					name="first_name"
					required
					autocomplete="off"
					value={form && 'firstName' in form ? form.firstName : ''}
				/>
			</label>
			<label class="block text-sm font-semibold text-ink" for="solo-last-name">
				Last name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input
					class="field mt-1"
					id="solo-last-name"
					name="last_name"
					required
					autocomplete="off"
					value={form && 'lastName' in form ? form.lastName : ''}
				/>
			</label>
		</div>
		<label class="block text-sm font-semibold text-ink" for="solo-other-names">
			Other names <span class="font-normal text-muted">optional</span>
			<input
				class="field mt-1"
				id="solo-other-names"
				name="other_names"
				maxlength="120"
				autocomplete="off"
				value={form && 'otherNames' in form ? form.otherNames : ''}
			/>
		</label>
		<div class="grid gap-3 sm:grid-cols-3">
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="solo-dob">Date of birth</label>
				<DatePicker class="mt-1" id="solo-dob" name="dob" value={form && 'dob' in form ? String(form.dob) : ''} />
			</div>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="solo-sex">
					Sex <span class="text-danger-fg" aria-hidden="true">*</span>
				</label>
				<Select
					class="mt-1"
					id="solo-sex"
					name="sex"
					required
					placeholder="Select"
					bind:value={sex}
					options={[
						{ value: 'Female', label: 'Female' },
						{ value: 'Male', label: 'Male' }
					]}
				/>
			</div>
			<label class="block text-sm font-semibold text-ink" for="solo-blood">
				Blood type <span class="font-normal text-muted">optional</span>
				<input
					class="field mt-1"
					id="solo-blood"
					name="blood_type"
					placeholder="e.g. O+"
					autocomplete="off"
					value={form && 'bloodType' in form ? form.bloodType : ''}
				/>
			</label>
		</div>
		<div class="grid gap-3 sm:grid-cols-3">
			<label class="block text-sm font-semibold text-ink" for="solo-phone">
				Phone <span class="font-normal text-muted">optional</span>
				<input
					class="field mt-1"
					id="solo-phone"
					name="phone"
					type="tel"
					autocomplete="off"
					value={form && 'phone' in form ? form.phone : ''}
				/>
			</label>
			<label class="block text-sm font-semibold text-ink" for="solo-nic">
				NIC <span class="font-normal text-muted">optional</span>
				<input
					class="field mt-1"
					id="solo-nic"
					name="nic"
					autocomplete="off"
					value={form && 'nic' in form ? form.nic : ''}
				/>
			</label>
			<label class="block text-sm font-semibold text-ink" for="solo-passport">
				Passport <span class="font-normal text-muted">optional</span>
				<input
					class="field mt-1"
					id="solo-passport"
					name="passport"
					autocomplete="off"
					value={form && 'passport' in form ? form.passport : ''}
				/>
			</label>
		</div>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block text-sm font-semibold text-ink" for="solo-allergies">
				Allergies <span class="font-normal text-muted">comma-separated, optional</span>
				<input
					class="field mt-1"
					id="solo-allergies"
					name="allergies"
					placeholder="e.g. Penicillin, Latex"
					autocomplete="off"
					value={form && 'allergies' in form ? form.allergies : ''}
				/>
			</label>
			<label class="block text-sm font-semibold text-ink" for="solo-conditions">
				Conditions <span class="font-normal text-muted">comma-separated, optional</span>
				<input
					class="field mt-1"
					id="solo-conditions"
					name="conditions"
					placeholder="e.g. Hypertension, Asthma"
					autocomplete="off"
					value={form && 'conditions' in form ? form.conditions : ''}
				/>
			</label>
		</div>
		<div class="flex flex-wrap gap-2 pt-1">
			<button class="btn" type="submit" disabled={adding}>
				<Icon name="person_add" class="text-lg" />
				{adding ? 'Saving…' : 'Save patient'}
			</button>
			<button class="btn-line" type="submit" name="start_consult" value="1" disabled={adding}>
				<Icon name="play_arrow" class="text-lg" />
				Save and start consultation
			</button>
		</div>
	</form>
{/if}

<form class="px-4 pt-4 lg:px-0" method="GET" role="search">
	<label class="relative block lg:max-w-xl" for="solo-patient-search">
		<span class="sr-only">Search your patients by name, PID, NIC, or passport</span>
		<Icon name="search" class="field-icon text-muted" />
		<input
			class="field field-search"
			id="solo-patient-search"
			name="q"
			value={data.q}
			placeholder="Search by name, PID, NIC, passport, or phone"
		/>
		<button class="field-search-btn" type="submit">Find</button>
	</label>
</form>

{#if form && 'message' in form && form.message && !('offerNew' in form && form.offerNew)}
	<p class="mx-4 mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg lg:mx-0" role="alert">
		{form.message}
	</p>
{/if}

{#await data.patients}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
{:then patients}
	<div class="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 text-sm text-muted lg:px-0">
		<p>
			<span class="nums font-semibold text-ink">{patients.length}</span>
			{patients.length === 1 ? 'patient' : 'patients'} · Alphabetical order
		</p>
		{#if data.q.trim()}
			<a class="font-semibold text-brand hover:underline" href="/doctors/app/patients">Clear search</a>
		{/if}
	</div>

	<section class="space-y-3 px-4 py-4 pb-8 lg:px-0" aria-label="Patient list">
		{#each patients as patient (patient.pid)}
			{@const isOpen = Boolean(expanded[patient.pid])}
			<article class="card overflow-hidden p-0">
				<button
					type="button"
					class="flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
					aria-expanded={isOpen}
					aria-controls="patient-panel-{patient.pid}"
					onclick={() => togglePatient(patient.pid)}
				>
					<div class="flex min-w-0 items-center gap-3">
						<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
							{initials(patient.first_name, patient.last_name)}
						</div>
						<div class="min-w-0">
							<p class="truncate font-semibold text-ink">
								{patient.first_name} {patient.last_name}
							</p>
							<p class="nums truncate text-sm text-muted">
								{[patient.pid, ageLabel(patient.dob), patient.sex].filter(Boolean).join(' · ')}
							</p>
							{#if patient.conditions.length}
								<p class="truncate text-xs text-ink-secondary">{patient.conditions.join(' · ')}</p>
							{/if}
						</div>
					</div>
					<div class="flex shrink-0 items-center gap-2">
						<span class="hidden items-center gap-1.5 sm:flex">
							<Badge tone="brand">
								<span class="nums">{patient.charts.length}</span> {patient.charts.length === 1 ? 'visit' : 'visits'}
							</Badge>
							<Badge tone="muted">
								<span class="nums">{patient.prescriptions.length}</span> Rx
							</Badge>
						</span>
						<Icon
							name="expand_more"
							class="shrink-0 text-[22px] text-muted transition-transform duration-150 motion-reduce:transition-none {isOpen ? 'rotate-180' : ''}"
						/>
					</div>
				</button>

				{#if isOpen}
					<div id="patient-panel-{patient.pid}" class="space-y-4 border-t border-line bg-surface-subtle/50 p-4">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
								{#if patient.dob}<span>DOB {formatDate(patient.dob)}</span>{/if}
								{#if patient.blood_type}<span>Blood {patient.blood_type}</span>{/if}
								{#if patient.phone}<span>{patient.phone}</span>{/if}
								{#if patient.labCount > 0}
									<a class="font-semibold text-brand hover:underline" href="/doctors/app/patients/{patient.pid}?tab=labs">
										{patient.labCount} {patient.labCount === 1 ? 'lab' : 'labs'}
									</a>
								{/if}
								{#if patient.certificateCount > 0}
									<span>{patient.certificateCount} {patient.certificateCount === 1 ? 'certificate' : 'certificates'}</span>
								{/if}
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<a class="btn-sm-line" href="/doctors/app/patients/{patient.pid}">
									<Icon name="folder_open" class="text-[16px]" />
									Open full chart
								</a>
								<form method="POST" action="?/startConsult">
									<input type="hidden" name="pid" value={patient.pid} />
									<button class="btn-sm" type="submit">
										<Icon name="play_arrow" class="text-[16px]" />
										Start consultation
									</button>
								</form>
							</div>
						</div>

						{#if patient.allergies.length}
							<div class="flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-fg" role="status">
								<Icon name="warning" class="shrink-0 text-[16px]" />
								<span>Allergies: <span class="font-normal">{patient.allergies.join(', ')}</span></span>
							</div>
						{/if}

						<div class="grid gap-4 lg:grid-cols-2">
							<section class="space-y-2" aria-label="Charts and visits for {patient.first_name} {patient.last_name}">
								<div class="flex items-center justify-between gap-2">
									<h3 class="kicker flex items-center gap-1.5 text-brand">
										<Icon name="stethoscope" class="text-[15px]" />
										Charts &amp; visits ({patient.charts.length})
									</h3>
									<a class="text-xs font-semibold text-brand hover:underline" href="/doctors/app/patients/{patient.pid}?tab=consults">
										View all
									</a>
								</div>
								{#if patient.charts.length}
									<ul class="space-y-2">
										{#each patient.charts as visit (`${visit.kind}-${visit.id}`)}
											<li>
												<a
													class="block rounded-lg border border-line bg-surface p-3 transition-colors hover:border-brand"
													href={visit.href}
												>
													<div class="flex items-start justify-between gap-2">
														<p class="font-semibold text-ink">{visit.title}</p>
														<span class="nums shrink-0 text-xs text-muted">{formatDate(visit.when)}</span>
													</div>
													<p class="nums mt-0.5 text-xs text-muted">
														{[statusLabel(visit.status), visit.code].filter(Boolean).join(' · ')}
													</p>
													{#if visit.summary}
														<p class="mt-1 line-clamp-2 text-xs text-ink-secondary">{visit.summary}</p>
													{/if}
												</a>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="rounded-lg border border-dashed border-line bg-surface px-3 py-3 text-xs text-muted">
										No consultations recorded by you for this patient yet.
									</p>
								{/if}
							</section>

							<section class="space-y-2" aria-label="Prescriptions for {patient.first_name} {patient.last_name}">
								<div class="flex items-center justify-between gap-2">
									<h3 class="kicker flex items-center gap-1.5 text-brand">
										<Icon name="medication" class="text-[15px]" />
										Prescriptions ({patient.prescriptions.length})
									</h3>
									<a class="text-xs font-semibold text-brand hover:underline" href="/doctors/app/patients/{patient.pid}?tab=prescriptions">
										View all
									</a>
								</div>
								{#if patient.prescriptions.length}
									<ul class="space-y-2">
										{#each patient.prescriptions as rx (rx.id)}
											<li>
												<a
													class="block rounded-lg border border-line bg-surface p-3 transition-colors hover:border-brand"
													href={rx.href}
												>
													<div class="flex items-start justify-between gap-2">
														<p class="nums font-semibold text-ink">Order #{rx.code}</p>
														<span class="nums shrink-0 text-xs text-muted">{formatDate(rx.ordered_at)}</span>
													</div>
													<p class="mt-0.5 text-xs text-muted">
														{[rx.status, rx.completes_on ? `Completes ${formatDate(rx.completes_on)}` : '']
															.filter(Boolean)
															.join(' · ')}
													</p>
													{#if rx.items.length}
														<ul class="mt-2 space-y-1.5 border-t border-line pt-2">
															{#each rx.items as item (item.id)}
																<li class="text-xs text-ink">
																	<p class="font-semibold">
																		{item.name}{item.strength ? ` ${item.strength}` : ''}
																	</p>
																	{#if item.frequency || item.schedule_detail}
																		<div class="mt-0.5">
																			<DoseMarks item={item} />
																		</div>
																	{:else if item.sig}
																		<p class="text-muted">{item.sig}</p>
																	{/if}
																</li>
															{/each}
														</ul>
													{:else if rx.photoCount > 0}
														<p class="mt-1.5 text-xs text-ink-secondary">
															Written prescription photo ({rx.photoCount})
														</p>
													{:else if rx.course_label}
														<p class="mt-1.5 text-xs text-muted">{rx.course_label}</p>
													{/if}
												</a>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="rounded-lg border border-dashed border-line bg-surface px-3 py-3 text-xs text-muted">
										No prescriptions written by you for this patient yet.
									</p>
								{/if}
							</section>
						</div>
					</div>
				{/if}
			</article>
		{:else}
			<div class="card text-sm text-muted">
				{#if data.q.trim()}
					No patients in your directory match &ldquo;{data.q.trim()}&rdquo;.
				{:else}
					No patients are in your practice directory yet. Click <strong>Add patient</strong> above to create your first record.
				{/if}
			</div>
		{/each}
	</section>
{:catch}
	<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
		<p>The patient list could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
