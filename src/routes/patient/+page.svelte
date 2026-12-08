<script lang="ts">
	import { browser } from '$app/environment';
	import { invalidateAll } from '$app/navigation';
	import AccessRequests from '#lib/components/AccessRequests.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import DayPlan from '#lib/components/DayPlan.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { appointmentStatus, dayRelation, formatDate, formatLongDate, formatTime, initials, isoDate, liveCopy, liveDay, restDays, toLive } from '#lib/format';
	import { entryIsoDate, formatDateRange, formatMedicineSchedule, isMedicinePlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let rxView = $state<'today' | 'list' | 'calendar'>('today');
	const rxViewOptions = [
		{ value: 'today', label: 'Today' },
		{ value: 'list', label: 'List' },
		{ value: 'calendar', label: 'Calendar' }
	] as const;
	const activeToday = $derived(browser ? liveDay() : data.today);
	const canLogMonitoring = $derived(
		data.circle ? data.circle.view_chart && data.circle.add_records : !data.preview
	);
	const clock = (value: Date | string) => formatTime(value).replace(/\s+/g, ' ');
	const dayParts = (value: Date | string) => {
		const date = toLive(value);
		return {
			weekday: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date),
			day: new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(date),
			month: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)
		};
	};
</script>

<header class="flex flex-col gap-4 px-4 pt-5 lg:flex-row lg:items-end lg:justify-between lg:px-0 lg:pt-6">
	<div class="flex min-w-0 items-center gap-3">
		{#if data.circle}
			<div class="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-brand font-mono text-sm font-medium text-surface" aria-hidden="true">
				{initials(data.patient.first_name, data.patient.last_name)}
			</div>
		{:else}
			<a class="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-brand font-mono text-sm font-medium text-surface" href="/patient/profile" aria-label="Your profile">
				{initials(data.patient.first_name, data.patient.last_name)}
			</a>
		{/if}
		<div class="min-w-0">
			<p class="kicker">{data.circle ? 'Circle chart' : 'Patient'} · <span class="nums">{data.patient.pid}</span></p>
			<h1 class="display truncate text-2xl lg:text-[1.75rem]">{data.patient.first_name} {data.patient.last_name}</h1>
		</div>
	</div>
	{#if data.circle}
		{#if data.circle.add_records}
			<div class="flex flex-wrap gap-2">
				<a class="btn-line" href="/patient/circle/add">
					<Icon name="note_add" class="text-lg" />
					Add treatment or scan
				</a>
			</div>
		{/if}
	{:else}
		<div class="grid grid-cols-2 gap-2 lg:flex lg:flex-row-reverse">
			<a class="btn" href="/patient/book">
				<Icon name="calendar_month" class="text-lg" />
				<span class="lg:hidden">Book a visit</span><span class="hidden lg:inline">Book an appointment</span>
			</a>
			<a class="btn-line" href="/patient/report">
				<Icon name="edit_note" class="text-lg" />
				<span class="lg:hidden">Report</span><span class="hidden lg:inline">Report something</span>
			</a>
		</div>
	{/if}
</header>

{#await data.home}
	<div class="space-y-4 px-4 pt-6 lg:px-0">
		<Skeleton kind="stats" count={2} />
		<Skeleton count={3} />
	</div>
{:then home}
	{@const prescribedMeds = home.active.flatMap((order) => order.items.map((item) => ({ ...item, prescriber: order.prescriber, date_range: item.completes_on ? `Until ${formatDate(item.completes_on)}` : null })))}
	{@const todayMeds = [...prescribedMeds, ...home.reported, ...home.trackedMedsToday]}
	{@const listMeds = [...prescribedMeds, ...home.reported, ...home.trackedMedsAll]}
	{@const checked = home.vital ? `${clock(home.vital.recorded_at)} · ${formatDate(home.vital.recorded_at)}` : 'No reading filed'}
	{@const visits = [...home.today, ...home.upcoming]}
	{@const next = visits[0]}

	{#if home.requests.length}
		<section class="grid gap-3 px-4 pt-5 lg:px-0">
			<h2 class="display text-lg">Allow record access</h2>
			<AccessRequests requests={home.requests} preview={data.preview} />
		</section>
	{/if}

	{#if data.circle && !data.circle.view_chart}
		<section class="px-4 pt-5 pb-8 lg:px-0">
			<article class="card space-y-2 text-sm text-muted">
				<p class="font-semibold text-ink">Chart viewing is turned off</p>
				<p>
					{data.patient.first_name} {data.patient.last_name} has not turned on <strong class="font-medium text-ink">View chart</strong> for you in My circle.
					{#if data.circle.accept_access && !home.requests.length}
						No doctor access requests are waiting right now.
					{/if}
				</p>
			</article>
		</section>
	{:else}
	{#if home.certificates.length}
		<section class="px-4 pt-5 lg:px-0">
			<div class="flex items-baseline justify-between gap-3 pb-2">
				<h2 class="display text-lg">Medical certificate</h2>
				<a class="inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/certificates">My certificates</a>
			</div>
			<div class="overflow-hidden rounded-lg border border-line bg-surface">
				{#each home.certificates as certificate (certificate.id)}
					{@const days = restDays(isoDate(certificate.rest_from), isoDate(certificate.rest_until))}
					<a class="block border-b border-line px-4 py-3 last:border-b-0 hover:bg-brand-wash" href="/patient/certificates/{certificate.id}">
						<p class="kicker">Active{certificate.code ? ` · ${certificate.code}` : ''}</p>
						<p class="mt-0.5 font-semibold text-ink">{certificate.reason}</p>
						<p class="text-sm text-muted">
							Rest {formatDate(certificate.rest_from)} – {formatDate(certificate.rest_until)}{#if days} · {days} {days === 1 ? 'day' : 'days'}{/if}
						</p>
						<p class="text-sm text-muted">{certificate.doctor_name}{certificate.credentials ? `, ${certificate.credentials}` : ''} · {certificate.specialty}</p>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	<div class="grid items-start gap-6 px-4 pt-5 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:px-0">
		<div class="grid min-w-0 gap-6">
			<section aria-labelledby="visit-heading">
				<h2 id="visit-heading" class="display pb-2 text-lg">{next ? 'Next visit' : 'Visits'}</h2>
				{#if next}
					{@const date = dayParts(next.starts_at)}
					{@const marker = appointmentStatus(next.status)}
					<article class="grid grid-cols-[4.5rem_minmax(0,1fr)] overflow-hidden rounded-lg border border-line bg-surface">
						<div class="flex flex-col items-center justify-center border-r border-line bg-brand py-4 text-surface">
							<p class="font-mono text-[11px] tracking-wide uppercase opacity-80">{date.weekday}</p>
							<p class="nums text-3xl leading-tight font-medium">{date.day}</p>
							<p class="font-mono text-[11px] tracking-wide uppercase opacity-80">{date.month}</p>
						</div>
						<div class="min-w-0 px-4 py-3.5">
							<div class="flex items-start justify-between gap-3">
								<p class="kicker text-brand">{dayRelation(next.starts_at)}</p>
								<Badge tone={marker.tone}>{marker.label}</Badge>
							</div>
							<p class="mt-0.5 text-lg font-semibold text-ink"><span class="nums">{clock(next.starts_at)}</span> · {next.duration_min} min</p>
							<p class="text-sm text-ink-secondary">{next.title}</p>
							<p class="mt-2 text-sm font-semibold text-ink"><Mention text={next.doctor_name} />, {next.credentials}</p>
							<p class="text-sm text-muted">{next.location}</p>
							{#if next.location_pin_url && next.location !== 'At home'}
								<a
									class="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
									href={next.location_pin_url}
									target="_blank"
									rel="noopener noreferrer"
								>
									<Icon name="location_on" class="text-[15px]" />
									Open practice in Google Maps
								</a>
							{/if}
							{#if next.response_note}<p class="mt-1 text-sm text-muted">{next.response_note}</p>{/if}
						</div>
					</article>
					{#if visits.length > 1}
						<ol class="mt-3 overflow-hidden rounded-lg border border-line bg-surface">
							{#each visits.slice(1) as visit (visit.id)}
								{@const marker = appointmentStatus(visit.status)}
								<li class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-line px-4 py-3 last:border-b-0">
									<div class="min-w-0">
										<p class="text-sm text-ink-secondary"><span class="nums">{clock(visit.starts_at)}</span> · {formatLongDate(visit.starts_at)}</p>
										<p class="truncate font-semibold text-ink">{visit.title}</p>
										<p class="text-sm text-muted"><Mention text={visit.doctor_name} />, {visit.credentials}</p>
									</div>
									<Badge tone={marker.tone}>{marker.label}</Badge>
								</li>
							{/each}
						</ol>
					{/if}
				{:else}
					<p class="rounded-lg border border-dashed border-line-strong bg-surface-subtle px-4 py-5 text-sm text-muted">
						No visits are booked.{#if !data.circle} <a class="font-semibold text-brand hover:text-brand-strong" href="/patient/book">Book an appointment</a>{/if}
					</p>
				{/if}
			</section>

			<section aria-labelledby="todo-heading">
				<div class="flex items-baseline justify-between gap-3 pb-2">
					<h2 id="todo-heading" class="display text-lg">To do</h2>
					<a class="inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/tasks">Open list</a>
				</div>
				{#if home.visitTasks.length || home.tasks.length}
					<ul class="overflow-hidden rounded-lg border border-line bg-surface">
						{#each home.visitTasks as visit (visit.id)}
							{@const marker = appointmentStatus(visit.status)}
							<li class="border-b border-line px-4 py-3 last:border-b-0">
								<div class="flex items-start justify-between gap-3">
									<p class="font-semibold text-ink">{visit.title}</p>
									<Badge tone={marker.tone}>{marker.label}</Badge>
								</div>
								<p class="text-sm text-ink-secondary">{dayRelation(visit.starts_at)} · {formatLongDate(visit.starts_at)} · <span class="nums">{clock(visit.starts_at)}</span></p>
								<p class="text-sm text-muted"><Mention text={visit.doctor_name} /></p>
								{#if !data.circle && (visit.status === 'accepted' || visit.status === 'confirmed' || visit.status === 'rescheduled')}
									<a class="mt-1 inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/tasks#visits">Reschedule</a>
								{/if}
							</li>
						{/each}
						{#each home.tasks as task (task.id)}
							{@const isVaccine = task.order_kind === 'vaccine'}
							{@const isMonitoring = task.order_kind === 'monitoring'}
							{@const plan = isMonitoring ? home.monitoringPlans.find((p) => p.id === task.monitoring_plan_id) : null}
							{@const isMedicine = Boolean(plan && isMedicinePlan(plan.formula))}
							{@const planRange = plan ? formatDateRange(plan.starts_on, plan.ends_on) : ''}
							{@const medSchedule = plan && isMedicine ? formatMedicineSchedule(plan.formula.medicine) : ''}
							{@const done = isVaccine || isMonitoring ? task.status === 'received' : Boolean(task.stored_name)}
							{@const todayLogged = plan ? home.monitoringEntries.filter((e) => e.plan_id === plan.id && entryIsoDate(e) === activeToday).length : 0}
							{@const todayTarget = plan?.formula.cadence === 'daily' ? plan.formula.slots.length : 0}
							<li class="flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0">
								<Icon
									name={done ? 'check_box' : isMedicine ? 'medication' : isMonitoring ? 'monitoring' : 'check_box_outline_blank'}
									class={['mt-0.5 text-xl', done ? 'text-success-fg' : isMonitoring ? 'text-brand' : 'text-muted']}
								/>
								<div class="min-w-0 flex-1">
									<p class="font-semibold text-ink">{task.title}</p>
									{#if task.consultation_uid || task.consultation_code || task.doctor_name}
										<p class="text-sm text-muted">
											{#if task.consultation_uid || task.consultation_code}Consultation <span class="nums">{task.consultation_uid ?? task.consultation_code}</span>{/if}
											{#if (task.consultation_uid || task.consultation_code) && task.doctor_name} · {/if}
											{#if task.doctor_name}<Mention text={task.doctor_name} />{/if}
										</p>
									{:else if isMedicine}
										<p class="text-sm text-muted">Self-tracked medicine</p>
									{:else if isMonitoring}
										<p class="text-sm text-muted">Self-started monitoring plan</p>
									{/if}
									{#if task.order_uid}<p class="nums text-xs text-muted">Order {task.order_uid}</p>{/if}
									{#if isMonitoring && plan}
										{#if medSchedule}
											<p class="mt-0.5 text-xs font-medium text-ink">{medSchedule}</p>
										{/if}
										{#if planRange}
											<p class="nums mt-0.5 text-xs text-brand">{planRange}</p>
										{/if}
										<p class="mt-0.5 text-xs text-muted">
											{#if done}
												Completed
											{:else if todayTarget > 0}
												<span class="nums font-semibold text-ink">{todayLogged} of {todayTarget}</span> {isMedicine ? 'doses' : 'check-ins'} logged today
											{:else}
												<span class="nums font-semibold text-ink">{todayLogged}</span> logged today
											{/if}
										</p>
										<div class="mt-2 flex flex-wrap items-center gap-2">
											{#if !done && canLogMonitoring}
												<a class="btn-sm" href="/patient/tasks">
													<Icon name={isMedicine ? 'medication' : 'add'} class="text-[16px]" />
													{isMedicine ? 'Log dose' : 'Log reading'}
												</a>
											{/if}
											<a class="btn-sm-line" href="/patient/monitoring?plan={plan.id}">
												<Icon name="stacked_line_chart" class="text-[16px]" />
												View data
											</a>
										</div>
									{:else if isVaccine}
										{#if done}
											<p class="text-sm text-success-fg">Recorded on vaccination card</p>
										{:else if !data.readOnly}
											<a class="mt-1 inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/tasks">Record vaccination</a>
										{:else}
											<p class="text-sm text-muted">Pending vaccination</p>
										{/if}
									{:else if task.stored_name}
										<p class="text-sm text-success-fg">Result PDF received</p>
									{:else if !data.readOnly}
										<a class="mt-1 inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/tasks">Upload the result PDF</a>
									{:else}
										<p class="text-sm text-muted">Awaiting result PDF</p>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-muted">Nothing is waiting on your list.</p>
				{/if}
			</section>

			{#if home.orders.length}
				<section aria-labelledby="tests-heading">
					<h2 id="tests-heading" class="display pb-2 text-lg">Pending tests <span class="nums text-sm font-normal text-muted">· {home.orders.length}</span></h2>
					<ul class="overflow-hidden rounded-lg border border-line bg-surface">
						{#each home.orders as order (order.id)}
							<li class="border-b border-line px-4 py-3 last:border-b-0">
								<p class="font-semibold text-ink">{order.title}</p>
								<p class="text-sm text-muted">Ordered by <Mention text={order.ordered_by} /> · {order.status}</p>
								{#if order.consultation_uid}<p class="nums text-xs text-muted">Consultation {order.consultation_uid}{#if order.order_uid} · Order {order.order_uid}{/if}</p>{/if}
								<p class="mt-1 text-sm text-ink">{liveCopy(order.schedule_label)}</p>
								<p class="text-sm text-ink-secondary">{order.instructions}</p>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>

		<div class="grid min-w-0 gap-6">
			<a class="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface hover:border-line-strong" href="/patient/vitals" aria-label="Vitals, last checked {checked}">
				<div class="border-r border-line px-4 py-3">
					<p class="kicker">Resting HR</p>
					<p class="nums text-2xl font-medium text-ink">{home.vital?.heart_rate ?? '—'}<span class="ml-1 text-sm text-muted">bpm</span></p>
				</div>
				<div class="px-4 py-3">
					<p class="kicker">Blood pressure</p>
					<p class="nums text-2xl font-medium text-ink">{home.vital ? `${home.vital.systolic}/${home.vital.diastolic}` : '—'}</p>
				</div>
				<p class="col-span-2 border-t border-line px-4 py-2 text-xs text-muted">Last checked <span class="nums">{checked}</span></p>
			</a>

			<section aria-labelledby="rx-heading">
				<div class="flex flex-wrap items-center justify-between gap-2 pb-2">
					<h2 id="rx-heading" class="display text-lg">Medicines <span class="nums text-sm font-normal text-muted">· {listMeds.length}</span></h2>
					<div class="flex flex-wrap items-center gap-3">
						<SegmentedControl
							options={rxViewOptions}
							bind:value={rxView}
							ariaLabel="Prescription view"
							mode="group"
							tone="ink"
							size="sm"
						/>
						<a class="inline-flex items-center text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient/prescriptions">All</a>
					</div>
				</div>
				{#if rxView === 'calendar'}
					<CareCalendar
						events={home.medCalendarEvents}
						today={activeToday}
						title="Medicines & treatments"
						subtitle="Active courses, logged doses, and self-reported medicines."
					/>
				{:else if rxView === 'today'}
					<p class="mb-2 text-xs text-muted">Each dose in the order you take it today.</p>
					<DayPlan items={todayMeds} />
				{:else}
					<div class="overflow-hidden rounded-lg border border-line bg-surface">
						{#each listMeds as med, index (`${med.name}-${med.prescriber}-${med.date_range ?? ''}-${index}`)}
							<div class="grid gap-1 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:items-start sm:gap-4">
								<div class="min-w-0">
									<p class="font-semibold text-ink">{med.name}</p>
									<p class="text-xs text-muted">{med.strength} · <Mention text={med.prescriber} /></p>
									{#if med.date_range}<p class="nums mt-0.5 text-xs text-brand">{med.date_range}</p>{/if}
									<DoseMarks item={med} />
								</div>
								{#if 'report_id' in med && med.report_id}
									<div class="sm:justify-self-end">
										<a class="btn-sm-line" href="/patient/reports/{med.report_id}">View full event</a>
									</div>
								{:else}
									<p class="text-sm text-ink-secondary">{med.schedule_detail}</p>
								{/if}
							</div>
						{:else}
							<p class="px-4 py-3 text-sm text-muted">No medicines on file.</p>
						{/each}
					</div>
				{/if}
			</section>
		</div>
	</div>
	{/if}
{:catch}
	<div class="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:mx-0" role="alert">
		<p>The home page could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
