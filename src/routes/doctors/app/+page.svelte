<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Badge from '#lib/components/Badge.svelte';
	import BookingActions from '#lib/components/BookingActions.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { CLINIC_DAY, ageLabel, appointmentStatus, dayRelation, formatLongDate, formatTime, toLive } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let scheduleOpened = $state(false);
	let scheduling = $state(false);
	let selectedPid = $derived(form && 'pid' in form && typeof form.pid === 'string' ? form.pid : '');
	let visitKind = $derived<'clinic' | 'home'>(
		form && 'kind' in form && (form.kind === 'clinic' || form.kind === 'home') ? form.kind : 'clinic'
	);
	let visitDate = $derived(
		form && 'date' in form && typeof form.date === 'string' && form.date ? form.date : data.clinicDay
	);
	let visitTime = $derived(
		form && 'time' in form && typeof form.time === 'string' && form.time ? form.time : '09:30'
	);

	const showScheduleForm = $derived(scheduleOpened || Boolean(form && 'scheduleOpen' in form && form.scheduleOpen));
	const practice = $derived(
		data.doctor.practice.includes(data.doctor.specialty)
			? data.doctor.practice
			: `${data.doctor.practice} · ${data.doctor.specialty}`
	);

	const dayParts = (value: Date | string) => {
		const date = toLive(value);
		return {
			weekday: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date),
			day: new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(date),
			month: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)
		};
	};
</script>

<header class="px-4 pt-5 lg:px-0 lg:pt-6">
	<p class="kicker">{formatLongDate(CLINIC_DAY)}</p>
	<div class="mt-1 flex flex-col gap-4">
		<div class="min-w-0">
			<h1 class="display text-2xl text-ink lg:text-[1.75rem]">{data.doctor.name}</h1>
			<p class="text-sm text-muted">{practice}</p>
		</div>
		<div class="grid gap-2 lg:flex lg:flex-wrap lg:items-stretch">
			<a class="btn btn-block lg:w-auto lg:whitespace-nowrap" href="/doctors/app/search?intent=consult">
				<Icon name="play_arrow" class="text-lg" />
				Start consultation
			</a>
			<div class="grid grid-cols-2 gap-2 lg:flex lg:items-stretch">
				<a class="btn-line btn-block lg:w-auto lg:whitespace-nowrap" href="/doctors/app/patients">
					<Icon name="group" class="text-lg" />
					My patients
				</a>
				<button
					class="btn-line btn-block lg:w-auto lg:whitespace-nowrap"
					type="button"
					aria-expanded={showScheduleForm}
					onclick={() => (scheduleOpened = !showScheduleForm)}
				>
					<Icon name={showScheduleForm ? 'close' : 'calendar_add_on'} class="text-lg" />
					{showScheduleForm ? 'Close form' : 'Schedule visit'}
				</button>
			</div>
		</div>
	</div>
</header>

<form class="px-4 pt-4 lg:px-0 lg:pt-5" action="/doctors/app/patients" role="search">
	<label class="relative block" for="solo-home-patient-search">
		<span class="sr-only">Find one of your patients</span>
		<Icon name="search" class="field-icon text-muted" />
		<input
			class="field field-search"
			id="solo-home-patient-search"
			name="q"
			placeholder="Search your patients by name, PID, NIC, or passport"
		/>
		<button class="field-search-btn" type="submit">Find</button>
	</label>
</form>

{#await data.schedule}
	<div class="px-4 pt-6 lg:px-0"><Skeleton count={3} /></div>
{:then schedule}
	{#if showScheduleForm}
		<section class="px-4 pt-4 lg:px-0" aria-labelledby="schedule-visit-heading">
			<form
				class="card max-w-2xl space-y-3"
				method="POST"
				action="?/schedule"
				use:enhance={() => {
					scheduling = true;
					return async ({ result, update }) => {
						scheduling = false;
						if (result.type === 'redirect') scheduleOpened = false;
						await update();
					};
				}}
			>
				<div>
					<p class="kicker">Schedule</p>
					<h2 id="schedule-visit-heading" class="display text-lg font-bold text-ink">Schedule an appointment</h2>
					<p class="mt-0.5 text-xs text-muted">Add a clinic or home visit directly to your calendar.</p>
				</div>
				{#if form && 'scheduleError' in form && form.scheduleError}
					<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
						{form.scheduleError}
					</p>
				{/if}
				{#if !schedule.patients.length}
					<p class="text-sm text-muted">
						Add a patient in <a class="font-semibold text-brand hover:underline" href="/doctors/app/patients">My patients</a> first to schedule a visit.
					</p>
				{:else}
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block text-sm font-semibold text-ink" for="sched-patient">
							Patient <span class="text-danger-fg" aria-hidden="true">*</span>
							<Select
								class="mt-1"
								id="sched-patient"
								name="pid"
								required
								placeholder="Select a patient"
								bind:value={selectedPid}
								options={schedule.patients.map((p) => ({
									value: p.pid,
									label: `${p.first_name} ${p.last_name} (${p.pid})`
								}))}
							/>
						</label>
						<label class="block text-sm font-semibold text-ink" for="sched-kind">
							Visit type
							<Select
								class="mt-1"
								id="sched-kind"
								name="kind"
								bind:value={visitKind}
								options={[
									{ value: 'clinic', label: 'Clinic consultation' },
									{ value: 'home', label: 'At-home visit' }
								]}
							/>
						</label>
					</div>
					<div class="grid gap-3 sm:grid-cols-3">
						<div class="block">
							<label class="block text-sm font-semibold text-ink" for="sched-date">
								Date <span class="text-danger-fg" aria-hidden="true">*</span>
							</label>
							<DatePicker class="mt-1" id="sched-date" name="date" required min={data.clinicDay} bind:value={visitDate} />
						</div>
						<label class="block text-sm font-semibold text-ink" for="sched-time">
							Time <span class="text-danger-fg" aria-hidden="true">*</span>
							<input class="field mt-1" id="sched-time" name="time" type="time" required bind:value={visitTime} />
						</label>
						<label class="block text-sm font-semibold text-ink" for="sched-duration">
							Duration (min)
							<input class="field mt-1" id="sched-duration" name="duration_min" type="number" min="10" max="180" step="5" value="30" />
						</label>
					</div>
					<label class="block text-sm font-semibold text-ink" for="sched-title">
						Title
						<input
							class="field mt-1"
							id="sched-title"
							name="title"
							maxlength="120"
							value={form && 'title' in form && typeof form.title === 'string' ? form.title : ''}
							placeholder="e.g. Follow-up consultation"
						/>
					</label>
					<label class="block text-sm font-semibold text-ink" for="sched-reason">
						Reason / notes
						<input
							class="field mt-1"
							id="sched-reason"
							name="reason"
							maxlength="240"
							value={form && 'reason' in form && typeof form.reason === 'string' ? form.reason : ''}
							placeholder="e.g. Blood pressure review and lab discussion"
						/>
					</label>
					<div class="flex flex-wrap gap-2">
						<button class="btn" type="submit" disabled={scheduling}>
							<Icon name="check" class="text-lg" />
							{scheduling ? 'Scheduling…' : 'Save appointment'}
						</button>
						<button class="btn-line" type="button" onclick={() => (scheduleOpened = false)}>Cancel</button>
					</div>
				{/if}
			</form>
		</section>
	{/if}

	<div class="grid items-start gap-6 px-4 pt-6 pb-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:px-0">
		<section aria-labelledby="today-heading">
			<div class="flex items-baseline justify-between gap-3 pb-2">
				<h2 id="today-heading" class="display text-lg text-ink">
					Today <span class="nums text-sm font-normal text-muted">· {schedule.appointments.length} {schedule.appointments.length === 1 ? 'visit' : 'visits'}</span>
				</h2>
				<a class="text-sm font-semibold text-brand" href="/doctors/app/patients">My patients</a>
			</div>
			{#if form && 'message' in form && form.message}
				<p class="mb-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
			{/if}
			{#if schedule.appointments.length}
				<ol class="overflow-hidden rounded-lg border border-line bg-surface">
					{#each schedule.appointments as visit, index (visit.id)}
						{@const marker = appointmentStatus(visit.status)}
						<li class="relative grid grid-cols-[5.5rem_minmax(0,1fr)] border-b border-line last:border-b-0 {index === 0 ? 'bg-brand-wash' : ''}">
							{#if index === 0}<span class="absolute inset-y-0 left-0 w-[3px] bg-brand" aria-hidden="true"></span>{/if}
							<div class="border-r border-line px-3 py-3.5">
								<p class="nums whitespace-nowrap text-[15px] font-medium {index === 0 ? 'text-brand' : 'text-ink'}">{formatTime(visit.starts_at)}</p>
								{#if index === 0}<p class="kicker mt-0.5 !text-brand">Next</p>{/if}
							</div>
							<div class="min-w-0 px-3.5 py-3.5">
								<div class="flex items-start justify-between gap-3">
									<div class="min-w-0">
										<a class="font-semibold text-ink hover:underline" href="/doctors/app/patients/{visit.pid}">
											{visit.first_name} {visit.last_name}{#if ageLabel(visit.dob)}<span class="font-normal text-muted">, {ageLabel(visit.dob)}</span>{/if}
										</a>
										<p class="text-sm text-ink">{visit.title}</p>
										<p class="nums text-xs text-muted">{visit.pid}</p>
									</div>
									<Badge tone={marker.tone}>{marker.label}</Badge>
								</div>
								<p class="mt-1.5 text-sm text-ink-secondary">{visit.reason}</p>
								{#if visit.last_visit_label}
									<p class="text-xs text-muted">{visit.last_visit_label}</p>
								{/if}
								<div class="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
									<a class="inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctors/app/patients/{visit.pid}">
										Open chart <Icon name="arrow_forward" class="text-base" />
									</a>
									<a class="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-ink-secondary hover:text-ink pointer-coarse:min-h-11" href="/doctors/app/patients/{visit.pid}/consult">
										<Icon name="play_arrow" class="text-base" />
										Consult
									</a>
								</div>
								{#if visit.status === 'requested'}
									<BookingActions id={visit.id} status={visit.status} solo note={visit.response_note} slots={schedule.slots} />
								{:else if visit.status !== 'declined' && visit.status !== 'cancelled'}
									<details class="group mt-1">
										<summary class="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted hover:text-ink pointer-coarse:min-h-11">
											Booking <Icon name="expand_more" class="text-base transition-transform group-open:rotate-180" />
										</summary>
										<BookingActions id={visit.id} status={visit.status} solo note={visit.response_note} slots={schedule.slots} />
									</details>
								{:else if visit.response_note}
									<p class="mt-1 text-sm text-muted">{visit.response_note}</p>
								{/if}
							</div>
						</li>
					{/each}
				</ol>
			{:else}
				<p class="rounded-lg border border-dashed border-line-strong px-4 py-6 text-sm text-muted">Nothing is booked for this clinic day.</p>
			{/if}
		</section>

		<section aria-labelledby="upcoming-heading">
			<h2 id="upcoming-heading" class="display pb-2 text-lg text-ink">
				Upcoming <span class="nums text-sm font-normal text-muted">· {schedule.upcoming.length}</span>
			</h2>
			{#if schedule.upcoming.length}
				<ol class="overflow-hidden rounded-lg border border-line bg-surface">
					{#each schedule.upcoming as visit (visit.id)}
						{@const date = dayParts(visit.starts_at)}
						{@const marker = appointmentStatus(visit.status)}
						<li class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 border-b border-line px-3 py-3 last:border-b-0">
							<div class="rounded-md border border-line py-1 text-center">
								<p class="kicker !text-[10px]">{date.weekday}</p>
								<p class="nums text-lg leading-tight font-medium text-ink">{date.day}</p>
								<p class="kicker !text-[10px]">{date.month}</p>
							</div>
							<div class="min-w-0">
								<div class="flex items-start justify-between gap-2">
									<a class="truncate font-semibold text-ink hover:underline" href="/doctors/app/patients/{visit.pid}">
										{visit.first_name} {visit.last_name}
									</a>
									<span class="nums shrink-0 text-sm text-ink">{formatTime(visit.starts_at)}</span>
								</div>
								<p class="truncate text-sm text-ink">{visit.title}</p>
								<p class="text-xs text-muted">
									{dayRelation(visit.starts_at)} · {visit.duration_min} min · <Badge tone={marker.tone}>{marker.label}</Badge>
								</p>
								<details class="group mt-1">
									<summary class="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted hover:text-ink pointer-coarse:min-h-11">
										Details <Icon name="expand_more" class="text-base transition-transform group-open:rotate-180" />
									</summary>
									<p class="mt-1 text-sm text-muted">{visit.location}</p>
									<p class="text-sm text-ink">Reason: {visit.reason}</p>
									<BookingActions id={visit.id} status={visit.status} solo note={visit.response_note} slots={schedule.slots} />
								</details>
							</div>
						</li>
					{/each}
				</ol>
			{:else}
				<p class="text-sm text-muted">No later visits are booked.</p>
			{/if}
		</section>
	</div>
{:catch}
	<div class="mx-4 mt-6 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
		<p>The schedule could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
