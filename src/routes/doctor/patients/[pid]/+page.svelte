<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import SignupLink from '#lib/components/SignupLink.svelte';
	import TaskChecklist from '#lib/components/TaskChecklist.svelte';
	import VaxxList from '#lib/components/VaxxList.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { buildFullCalendarEvents, doctorCalendarLinks, filterCalendarEventsBySlice } from '#lib/care-calendar';
	import { ageLabel, formatDate, toLive } from '#lib/format';
	import { byRecent, historyEvents, type HistorySlice, type TimelineEvent } from '#lib/history';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let modeOverride = $state<'timeline' | 'calendar' | null>(null);
	const visibleUrl = $derived(page.shallow?.url ?? page.url);
	const rawTab = $derived(visibleUrl.searchParams.get('tab'));
	const displayMode = $derived(
		modeOverride ?? (rawTab === 'calendar' || visibleUrl.searchParams.get('mode') === 'calendar' ? 'calendar' : 'timeline')
	);
	const tab = $derived.by(() => {
		if (rawTab === 'checkups') return 'consults';
		if (rawTab === 'calendar') return 'timeline';
		return rawTab ?? 'timeline';
	});

	function selectTab(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
		event.preventDefault();
		const next = new URL(event.currentTarget.href);
		goto(`${next.pathname}${next.search}${next.hash}`, { shallow: true, replace: true });
	}
	const tabs = [
		['timeline', 'All'],
		['consults', 'Consults'],
		['prescriptions', 'Prescriptions'],
		['images', 'Images'],
		['labs', 'Labs'],
		['tasks', 'Tasks']
	] as const;

	type Chart = Awaited<PageProps['data']['chart']>;

	function needsBanner(loaded: Chart) {
		return loaded.consultations.filter(
			(consult) =>
				consult.status === 'in_session' &&
				consult.doctor_id === data.doctor.id &&
				!data.openConsults.some((open) => open.id === consult.id)
		);
	}

	function chartEventsFor(loaded: Chart) {
		const slice: HistorySlice | '' =
			tab === 'timeline' ? 'all' : tab === 'consults' ? 'consultations' : tab === 'images' ? 'images' : tab === 'labs' ? 'diagnostics' : '';
		if (!slice) return [];
		const links = {
			lab: (id: number) => `/doctor/patients/${data.patient.pid}/labs/${id}`,
			image: (id: number) => `/doctor/patients/${data.patient.pid}/imaging/${id}`,
			visit: (id: number) => `/doctor/patients/${data.patient.pid}/visits/${id}`,
			report: (id: number) => `/doctor/patients/${data.patient.pid}/reports/${id}`,
			procedure: (item: { year: string; name: string }) =>
				`/doctor/patients/${data.patient.pid}/procedures?year=${encodeURIComponent(item.year)}&name=${encodeURIComponent(item.name)}`,
			vaccine: () => `/doctor/patients/${data.patient.pid}?tab=tasks`,
			tasks: () => `/doctor/patients/${data.patient.pid}?tab=tasks`,
			monitoring: (planId: number) => `/doctor/patients/${data.patient.pid}/monitoring?plan=${planId}`,
			prescriptions: (id: number) => `/doctor/patients/${data.patient.pid}/prescriptions/${id}`
		};
		const events = historyEvents(
			{
				encounters: loaded.encounters,
				reports: loaded.reports,
				labs: loaded.labs,
				imaging: loaded.imaging,
				surgeries: data.patient.surgeries,
				vaccinations: loaded.vaccinations,
				tasks: loaded.tasks,
				monitoringPlans: loaded.monitoringPlans,
				monitoringEntries: loaded.monitoringEntries,
				vitals: loaded.vitals,
				prescriptions: loaded.prescriptions
			},
			slice,
			links
		);
		if (slice === 'all' || slice === 'consultations') {
			const covered = new Set(loaded.encounters.map((visit) => visit.consultation_id).filter(Boolean));
			for (const consult of loaded.consultations) {
				if (covered.has(consult.id)) continue;
				if (loaded.encounters.some((visit) => visit.focus === 'Signed consultation' && consult.narrative && visit.findings === consult.narrative)) continue;
				const date = consult.started_at instanceof Date ? consult.started_at : new Date(consult.started_at);
				const note = (consult.narrative ?? '').trim();
				const live = consult.status === 'in_session' && consult.doctor_id === data.doctor.id;
				events.push({
					at: date.getTime(),
					rank: consult.id,
					day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
					year: String(date.getFullYear()),
					kind: 'Consultation',
					tone: 'bg-brand',
					title: note.split('\n')[0]?.slice(0, 80) || 'Consultation in progress',
					meta: [[consult.doctor_name, consult.credentials].filter(Boolean).join(', '), consult.status === 'in_session' ? 'In progress' : consult.status].filter(Boolean).join(' · '),
					body: '',
					note: '',
					href: live ? `/doctor/patients/${data.patient.pid}/consult` : `/doctor/patients/${data.patient.pid}/consults/${consult.id}`,
					link: live ? 'Resume consultation' : 'Open consultation',
					image: ''
				});
			}
			events.sort((a, b) => b.at - a.at);
		}
		return events;
	}

	function calendarEventsFor(loaded: Chart) {
		const all = buildFullCalendarEvents({
			prescriptions: loaded.prescriptions,
			doseLogs: loaded.doseLogs,
			monitoringPlans: loaded.monitoringPlans,
			monitoringEntries: loaded.monitoringEntries,
			selfReports: loaded.reports,
			appointments: loaded.appointments,
			encounters: loaded.encounters,
			consultations: loaded.consultations,
			currentDoctorId: data.doctor.id,
			labs: loaded.labs,
			imaging: loaded.imaging,
			vaccinations: loaded.vaccinations,
			vitals: loaded.vitals,
			tasks: loaded.tasks,
			certificates: loaded.certificates,
			today: data.today,
			links: doctorCalendarLinks(data.patient.pid)
		});
		return filterCalendarEventsBySlice(all, tab);
	}

	function prescriptionEventsFor(loaded: Chart) {
		return loaded.prescriptions.map((order) => {
			const date = order.ordered_at instanceof Date ? order.ordered_at : new Date(order.ordered_at);
			return {
				at: date.getTime(),
				day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
				year: String(date.getFullYear()),
				kind: 'Prescription',
				tone: order.status === 'completed' ? 'bg-emerald-600' : order.status === 'ceased' ? 'bg-slate-400' : 'bg-sky-700',
				title: `Order #${order.code}`,
				meta: [order.prescriber, order.specialty, order.status].filter(Boolean).join(' · '),
				body: order.items.length
					? order.items.map((item) => [item.name, item.strength].filter(Boolean).join(' ')).join(' · ')
					: order.photos.length
						? 'Photograph of the written prescription'
						: (order.course_label ?? ''),
				note: [order.facility, order.completes_on ? `Completes ${formatDate(order.completes_on)}` : ''].filter(Boolean).join(' · '),
				href: `/doctor/patients/${data.patient.pid}/prescriptions/${order.id}`,
				link: 'Open prescription',
				image: order.photos[0] ? `/files/prescriptions/${order.photos[0].id}` : ''
			} satisfies TimelineEvent;
		});
	}
</script>

{#await data.chart then loaded}
	{#each needsBanner(loaded) as consult (consult.id)}
		<div class="mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm lg:mx-0">
			<p class="min-w-0 flex-1">Consultation in progress with <span class="font-semibold">{data.patient.first_name} {data.patient.last_name}</span>.</p>
			<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/consult">Resume</a>
			<form method="POST" action="/doctor/session?/cancel" onsubmit={(event) => { if (!confirm(`Cancel the consultation with ${data.patient.first_name} ${data.patient.last_name}? Notes from this session will be discarded.`)) event.preventDefault(); }}>
				<input type="hidden" name="id" value={consult.id} />
				<input type="hidden" name="return" value={page.url.pathname} />
				<button class="btn-sm-danger" type="submit">Cancel</button>
			</form>
		</div>
	{/each}
{:catch}{/await}

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand" href="/doctor">
		<span class="material-symbols-outlined text-base">arrow_back</span> Schedule
	</a>
	<div class="mt-3 flex items-center gap-3">
		<div class="grid h-12 w-12 place-items-center rounded-full bg-brand font-bold text-white">
			{data.patient.first_name[0]}{data.patient.last_name[0]}
		</div>
		<div>
			<h1 class="display text-2xl font-bold">{data.patient.first_name} {data.patient.last_name}</h1>
			{#if data.patient.other_names}
				<p class="text-sm text-[#64748B]">Other names: {data.patient.other_names}</p>
			{/if}
			{#if data.patient.shredded}
				<p class="text-sm text-[#64748B]">This medical record was deleted.</p>
			{/if}
			<p class="text-sm text-[#64748B]">{[
				data.patient.pid,
				ageLabel(data.patient.dob),
				data.patient.sex,
				data.patient.blood_type ? `Blood ${data.patient.blood_type}` : '',
				data.patient.nic ? `NIC ${data.patient.nic}` : '',
				data.patient.passport ? `Passport ${data.patient.passport}` : ''
			].filter(Boolean).join(' · ')}</p>
		</div>
	</div>
	<div class="mt-4">
		<SignupLink link={data.signupLink} name={data.patient.first_name} />
	</div>
	<a class="btn mt-4" href="/doctor/patients/{data.patient.pid}/consult">
		<span class="material-symbols-outlined text-lg">play_arrow</span>
		Start consultation
	</a>
	{#if data.patient.dob}<p class="mt-3 text-sm">DOB {formatDate(data.patient.dob)}</p>{/if}
	{#if data.patient.allergies.length}
		<p class="mt-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700">Critical allergies: {data.patient.allergies.join(', ')}</p>
	{/if}
</header>

<div class="mt-4 flex flex-wrap items-center justify-between gap-2 px-4 lg:px-0">
	<nav class="flex gap-2 overflow-x-auto pb-0.5" aria-label="Chart sections">
		{#each tabs as [id, label] (id)}
			<a
				class="shrink-0 rounded-full px-3 py-2 text-sm font-semibold {tab === id ? 'bg-brand text-white' : 'bg-white text-[#64748B]'}"
				href="?tab={id}{displayMode === 'calendar' ? '&mode=calendar' : ''}"
				aria-current={tab === id ? 'page' : undefined}
				data-sveltekit-preload-data="off"
				onclick={selectTab}>{label}</a>
		{/each}
	</nav>
	<div class="inline-flex shrink-0 rounded-full border border-line bg-white p-0.5 text-xs font-semibold" role="group" aria-label="Chart display mode">
		<button
			class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 {displayMode === 'timeline' ? 'bg-ink text-white' : 'text-muted hover:text-ink'}"
			type="button"
			aria-pressed={displayMode === 'timeline'}
			onclick={() => (modeOverride = 'timeline')}
		>
			<span class="material-symbols-outlined text-[15px]">view_timeline</span>
			Timeline
		</button>
		<button
			class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 {displayMode === 'calendar' ? 'bg-ink text-white' : 'text-muted hover:text-ink'}"
			type="button"
			aria-pressed={displayMode === 'calendar'}
			onclick={() => (modeOverride = 'calendar')}
		>
			<span class="material-symbols-outlined text-[15px]">calendar_month</span>
			Calendar
		</button>
	</div>
</div>

<section class="px-3 py-4 sm:px-4 lg:px-0">
	{#if tab === 'labs'}
		<form class="card mb-6 max-w-3xl space-y-2" method="POST" action="?/orderLab">
			<p class="font-semibold">Order a laboratory panel</p>
			<input class="field" name="name" placeholder="Panel name" required />
			<input class="field" name="facility" placeholder="Facility" />
			<button class="btn" type="submit">Save order</button>
		</form>
	{:else if tab === 'tasks' && displayMode === 'timeline'}
		<p class="mb-3 max-w-2xl text-sm text-[#64748B]">Tests, vaccinations, and monitoring plans ordered during a consultation (plus visible self-started tracking plans). Open tracking data to compare progress across check-ins.</p>
	{/if}
	{#await data.chart}
		<Skeleton count={4} />
	{:then loaded}
		{#if displayMode === 'calendar'}
			<div class="max-w-3xl">
				<CareCalendar events={calendarEventsFor(loaded)} today={data.today} />
			</div>
		{:else if tab === 'timeline' || tab === 'consults' || tab === 'images' || tab === 'labs'}
			<Timeline events={chartEventsFor(loaded)} />
		{:else if tab === 'prescriptions'}
			<Timeline events={prescriptionEventsFor(loaded)} />
		{:else if tab === 'tasks'}
			{#if loaded.monitoringPlans.length}
				<div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-tint bg-brand-wash px-4 py-3">
					<div>
						<p class="text-xs font-semibold text-brand">Patient monitoring</p>
						<p class="text-sm font-semibold text-ink">
							{loaded.monitoringPlans.length} {loaded.monitoringPlans.length === 1 ? 'tracking plan' : 'tracking plans'} · {loaded.monitoringEntries.length} logged {loaded.monitoringEntries.length === 1 ? 'reading' : 'readings'}
						</p>
					</div>
					<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/monitoring">
						<span class="material-symbols-outlined text-[16px]">stacked_line_chart</span>
						View data
					</a>
				</div>
			{/if}
			<div class="mb-6 max-w-3xl space-y-3">
				<div>
					<h2 class="display text-lg font-semibold">Vaccination card</h2>
					<p class="mt-1 text-sm text-[#64748B]">Vaccinations given in clinic, recorded after an order, or added by the patient.</p>
				</div>
				<VaxxList shots={loaded.vaccinations} viewer="doctor" />
			</div>
			<div class="span-2">
				<TaskChecklist
					tasks={loaded.tasks}
					plans={loaded.monitoringPlans}
					entries={loaded.monitoringEntries}
					today={data.today}
					monitorBaseHref="/doctor/patients/{data.patient.pid}/monitoring"
				/>
			</div>
		{/if}
	{:catch}
		<p class="text-sm text-[#64748B]">The chart could not be loaded.</p>
	{/await}
	{#if tab === 'prescriptions'}
		<a class="btn mt-2 max-w-3xl" href="/doctor/patients/{data.patient.pid}/consult/orders">Create prescription order</a>
	{/if}
</section>
