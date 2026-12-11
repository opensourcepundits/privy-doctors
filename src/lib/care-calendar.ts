import { eyesOn } from '#lib/eyes';
import { formatDate, formatTime, isoDate } from '#lib/format';
import { buildMedGraphData, type MedGraphInput, type MedPoint, type MedSeries } from '#lib/med-graphs';
import {
	describeMonitoringPlan,
	entryIsoDate,
	formatEntrySummary,
	isMedicinePlan,
	type MonitoringPlanRecord
} from '#lib/monitoring';
import { doctorsLabel, parseMeds, reportKindLabel } from '#lib/report-form';

export type CalendarCategory =
	| 'medicine'
	| 'treatment'
	| 'tracking'
	| 'visit'
	| 'diagnostic'
	| 'vaccination'
	| 'vital'
	| 'task'
	| 'report'
	| 'certificate';

export type CalendarEvent = {
	id: string;
	title: string;
	subtitle?: string;
	category: CalendarCategory;
	categoryLabel: string;
	color: string;
	startDate: string;
	endDate: string;
	ongoing?: boolean;
	isRange: boolean;
	timeLabel?: string;
	where?: string;
	detail?: string;
	status?: string;
	href?: string;
	slices?: string[];
};

export function filterCalendarEventsBySlice(
	events: CalendarEvent[],
	slice: string | readonly string[]
): CalendarEvent[] {
	const rawList = Array.isArray(slice) ? slice : [slice];
	const active = rawList.filter(Boolean);
	if (!active.length || active.includes('all') || active.includes('timeline')) return events;
	const normalized = new Set(
		active
			.filter((s) => s !== 'hospital')
			.map((s) => (s === 'consults' ? 'consultations' : s === 'labs' ? 'diagnostics' : s))
	);
	if (!normalized.size) return [];
	return events.filter((ev) => ev.slices?.some((s) => normalized.has(s)));
}

export const CALENDAR_CATEGORY_META: Record<
	CalendarCategory,
	{ label: string; color: string }
> = {
	medicine: { label: 'Medicines', color: '#26487a' },
	treatment: { label: 'Treatments', color: '#7c3aed' },
	tracking: { label: 'Tracking', color: '#17605a' },
	visit: { label: 'Visits', color: '#0369a1' },
	diagnostic: { label: 'Labs & scans', color: '#047857' },
	vaccination: { label: 'Vaccinations', color: '#0f766e' },
	vital: { label: 'Vitals', color: '#0e7490' },
	task: { label: 'Tasks', color: '#475569' },
	report: { label: 'Self reports', color: '#be123c' },
	certificate: { label: 'Certificates', color: '#b45309' }
};

export type CalendarLinks = {
	visit?: (id: number) => string;
	consult?: (id: number, live: boolean) => string;
	appointment?: () => string;
	lab?: (id: number) => string;
	image?: (id: number) => string;
	report?: (id: number) => string;
	monitoring?: (planId: number) => string;
	prescription?: (orderId: number) => string;
	vaccination?: () => string;
	vital?: () => string;
	task?: (taskId: number, hasPdf: boolean) => string;
	certificate?: (id: number) => string;
};

export function patientCalendarLinks(): CalendarLinks {
	return {
		visit: (id) => `/patient/visits/${id}`,
		appointment: () => '/patient/tasks#visits',
		lab: (id) => `/patient/labs/${id}`,
		image: (id) => `/patient/imaging/${id}`,
		report: (id) => `/patient/reports/${id}`,
		monitoring: (planId) => `/patient/monitoring?plan=${planId}`,
		prescription: () => '/patient/prescriptions',
		vaccination: () => '/patient/vaccinations',
		vital: () => '/patient/vitals',
		task: (id, hasPdf) => (hasPdf ? `/files/tasks/${id}` : '/patient/tasks'),
		certificate: (id) => `/patient/certificates/${id}`
	};
}

export function doctorCalendarLinks(pid: string, basePath = '/doctor'): CalendarLinks {
	const fileBase = basePath === '/doctor' ? '/files' : `${basePath}/files`;
	return {
		visit: (id) => `${basePath}/patients/${pid}/visits/${id}`,
		consult: (id, live) =>
			live ? `${basePath}/patients/${pid}/consult` : `${basePath}/patients/${pid}/consults/${id}`,
		lab: (id) => `${basePath}/patients/${pid}/labs/${id}`,
		image: (id) => `${basePath}/patients/${pid}/imaging/${id}`,
		report: (id) => `${basePath}/patients/${pid}/reports/${id}`,
		monitoring: (planId) => `${basePath}/patients/${pid}/monitoring?plan=${planId}`,
		prescription: (orderId) => `${basePath}/patients/${pid}/prescriptions/${orderId}`,
		vaccination: () => `${basePath}/patients/${pid}?tab=tasks`,
		task: (id, hasPdf) => (hasPdf ? `${fileBase}/tasks/${id}` : `${basePath}/patients/${pid}?tab=tasks`),
		certificate: (id) => `${basePath}/patients/${pid}/certificates/${id}`
	};
}

export function calendarEventsFromMedGraph(
	series: MedSeries[],
	points: MedPoint[],
	today: string,
	links?: CalendarLinks
): CalendarEvent[] {
	const events: CalendarEvent[] = [];

	function hrefForSeriesId(seriesId: string) {
		if (!links) return undefined;
		if (seriesId.startsWith('rx-')) {
			const orderId = Number(seriesId.split('-')[1]);
			return Number.isFinite(orderId) ? links.prescription?.(orderId) : undefined;
		}
		if (seriesId.startsWith('plan-')) {
			const planId = Number(seriesId.slice(5));
			return Number.isFinite(planId) ? links.monitoring?.(planId) : undefined;
		}
		if (seriesId.startsWith('self-')) {
			const reportId = Number(seriesId.split('-')[1]);
			return Number.isFinite(reportId) ? links.report?.(reportId) : undefined;
		}
		return undefined;
	}

	for (const item of series) {
		if (!item.fromDate) continue;
		const end = item.toDate || (item.ongoing ? today : item.fromDate);
		const safeEnd = end >= item.fromDate ? end : item.fromDate;
		const isTreatment =
			item.sourceKind === 'self_reported' &&
			item.schedule.toLowerCase().includes('treatment');
		const slices: string[] = [];
		if (item.sourceKind === 'prescribed') slices.push('prescriptions');
		else if (item.sourceKind === 'tracked') {
			slices.push('tasks', 'prescriptions');
			if (item.sourceLabel === 'Self-tracked') slices.push('reports');
		} else {
			slices.push('reports');
			if (item.id.startsWith('rx-')) slices.push('prescriptions');
		}
		events.push({
			id: `med-range-${item.id}`,
			title: item.name,
			subtitle: item.dose || undefined,
			category: isTreatment ? 'treatment' : 'medicine',
			categoryLabel: item.sourceLabel,
			color: item.color,
			startDate: item.fromDate,
			endDate: safeEnd,
			ongoing: item.ongoing,
			isRange: safeEnd > item.fromDate || item.ongoing,
			where: item.where,
			detail: item.schedule || item.fromWhenLabel,
			status: item.status,
			href: hrefForSeriesId(item.id),
			slices
		});
	}

	const slicesBySeries = new Map(events.map((ev) => [ev.id.replace(/^med-range-/, ''), ev.slices ?? ['prescriptions']]));

	for (const pt of points) {
		if (!pt.dateIso || (pt.kind !== 'taken' && pt.kind !== 'skipped')) continue;
		events.push({
			id: `med-pt-${pt.id}`,
			title: pt.medicineName,
			subtitle: [pt.dose, pt.slotLabel].filter(Boolean).join(' · ') || undefined,
			category: 'medicine',
			categoryLabel: pt.kindLabel,
			color: pt.color,
			startDate: pt.dateIso,
			endDate: pt.dateIso,
			isRange: false,
			timeLabel: pt.timeLabel || undefined,
			where: pt.where,
			detail: pt.detail || pt.fromWhen,
			status: pt.kind,
			href: hrefForSeriesId(pt.seriesId),
			slices: slicesBySeries.get(pt.seriesId) ?? ['prescriptions']
		});
	}

	return events;
}

export type FullCalendarInput = MedGraphInput & {
	appointments?: Array<{
		id: number;
		title: string;
		starts_at: Date | string;
		duration_min?: number | null;
		status?: string | null;
		doctor_name?: string | null;
		location?: string | null;
	}>;
	encounters?: Array<{
		id: number;
		consultation_id?: number | null;
		occurred_on: Date | string;
		started_at?: Date | string | null;
		focus?: string | null;
		doctor_name?: string | null;
		kind?: string | null;
		findings?: string | null;
	}>;
	consultations?: Array<{
		id: number;
		doctor_id?: number | null;
		started_at: Date | string;
		status?: string | null;
		narrative?: string | null;
		doctor_name?: string | null;
		credentials?: string | null;
	}>;
	currentDoctorId?: number | null;
	labs?: Array<{
		id: number;
		name: string;
		collected_on?: Date | string | null;
		facility?: string | null;
		ordering_md?: string | null;
		note?: string | null;
	}>;
	imaging?: Array<{
		id: number;
		title: string;
		modality?: string | null;
		performed_on?: Date | string | null;
		facility?: string | null;
		summary?: string | null;
		added_by?: string | null;
	}>;
	vaccinations?: Array<{
		id: number;
		name: string;
		given_on?: Date | string | null;
		source?: string | null;
		site?: string | null;
		doctor_name?: string | null;
		note?: string | null;
	}>;
	vitals?: Array<{
		id: number;
		recorded_at: Date | string;
		systolic?: number | null;
		diastolic?: number | null;
		heart_rate?: number | null;
		source?: string | null;
		note?: string | null;
	}>;
	tasks?: Array<{
		id: number;
		title: string;
		detail?: string | null;
		note?: string | null;
		status: string;
		order_kind?: string | null;
		doctor_name?: string | null;
		stored_name?: string | null;
		file_name?: string | null;
		uploaded_at?: Date | string | null;
		started_at?: Date | string | null;
	}>;
	certificates?: Array<{
		id: number;
		reason: string;
		code?: string | null;
		rest_from?: Date | string | null;
		rest_until?: Date | string | null;
		doctor_name?: string | null;
		specialty?: string | null;
	}>;
	links?: CalendarLinks;
};

export function buildFullCalendarEvents(input: FullCalendarInput): CalendarEvent[] {
	const links = input.links ?? patientCalendarLinks();
	const medData = buildMedGraphData(input);
	const events: CalendarEvent[] = calendarEventsFromMedGraph(
		medData.series,
		medData.points,
		input.today,
		links
	);

	// Non-medicine tracking plans & check-in entries
	const nonMedPlans = new Map<number, MonitoringPlanRecord>();
	for (const plan of input.monitoringPlans) {
		if (isMedicinePlan(plan.formula)) continue;
		nonMedPlans.set(plan.id, plan);
		const start = isoDate(plan.starts_on) || isoDate(plan.created_at);
		if (!start) continue;
		const end = isoDate(plan.ends_on) || (plan.status === 'active' ? input.today : start);
		const safeEnd = end >= start ? end : start;
		const ongoing = plan.status === 'active' && (!isoDate(plan.ends_on) || safeEnd >= input.today);
		events.push({
			id: `track-plan-${plan.id}`,
			title: plan.title,
			category: 'tracking',
			categoryLabel: plan.source === 'ordered' ? 'Ordered tracking' : 'Self-tracked',
			color: CALENDAR_CATEGORY_META.tracking.color,
			startDate: start,
			endDate: safeEnd,
			ongoing,
			isRange: safeEnd > start || ongoing,
			where: plan.doctor_name || 'Self-tracked',
			detail: describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on),
			status: plan.status,
			href: links.monitoring?.(plan.id),
			slices: plan.source === 'self' ? ['tasks', 'reports'] : ['tasks']
		});
	}

	for (const entry of input.monitoringEntries) {
		const plan = nonMedPlans.get(entry.plan_id);
		if (!plan) continue;
		const day = entryIsoDate(entry);
		if (!day) continue;
		const matchedSlot = plan.formula.slots.find((s) => s.id === entry.slot_id);
		events.push({
			id: `track-entry-${entry.id}`,
			title: plan.title,
			subtitle: matchedSlot?.label ?? entry.slot_label ?? undefined,
			category: 'tracking',
			categoryLabel: 'Check-in',
			color: CALENDAR_CATEGORY_META.tracking.color,
			startDate: day,
			endDate: day,
			isRange: false,
			timeLabel: formatTime(entry.recorded_at),
			where: plan.doctor_name || 'Self-tracked',
			detail: [formatEntrySummary(plan.formula, entry.readings), entry.note?.trim()]
				.filter(Boolean)
				.join(' · '),
			href: links.monitoring?.(plan.id),
			slices: plan.source === 'self' ? ['tasks', 'reports'] : ['tasks']
		});
	}

	// Self reports (non-medicine/non-treatment reports)
	for (const report of input.selfReports) {
		const parsedMeds = parseMeds(report.meds_taken);
		const isMedicine = report.kind === 'medicine' || parsedMeds.length > 0;
		const isTreatment = report.kind === 'treatment';
		if (isMedicine || isTreatment) continue;
		const start = isoDate(report.occurred_on);
		if (!start) continue;
		const ended = isoDate(report.ended_on);
		const ongoing = eyesOn(report.ongoing) && !ended;
		const end = ended || (ongoing ? input.today : start);
		const safeEnd = end >= start ? end : start;
		const where =
			[
				report.location?.trim(),
				doctorsLabel(report.doctors_seen),
				report.added_by ? `Added by ${report.added_by}` : ''
			]
				.filter(Boolean)
				.join(' · ') || 'Self-reported';
		events.push({
			id: `report-${report.id}`,
			title: report.title,
			category: 'report',
			categoryLabel: reportKindLabel(report.kind) || 'Self report',
			color: CALENDAR_CATEGORY_META.report.color,
			startDate: start,
			endDate: safeEnd,
			ongoing,
			isRange: safeEnd > start || ongoing,
			where,
			detail: report.detail || undefined,
			href: links.report?.(report.id),
			slices: ['reports']
		});
	}

	// Upcoming/scheduled appointments
	for (const appt of input.appointments ?? []) {
		const day = isoDate(appt.starts_at);
		if (!day) continue;
		events.push({
			id: `appt-${appt.id}`,
			title: appt.title || 'Appointment',
			subtitle: appt.duration_min ? `${appt.duration_min} min` : undefined,
			category: 'visit',
			categoryLabel: 'Appointment',
			color: CALENDAR_CATEGORY_META.visit.color,
			startDate: day,
			endDate: day,
			isRange: false,
			timeLabel: formatTime(appt.starts_at),
			where: [appt.doctor_name, appt.location].filter(Boolean).join(' · ') || undefined,
			status: appt.status || undefined,
			href: links.appointment?.(),
			slices: ['consultations']
		});
	}

	// Past consultations / encounters
	const coveredConsultIds = new Set<number>();
	for (const visit of input.encounters ?? []) {
		if (visit.consultation_id != null) coveredConsultIds.add(visit.consultation_id);
		const day = isoDate(visit.occurred_on);
		if (!day) continue;
		events.push({
			id: `visit-${visit.id}`,
			title: visit.focus || 'Consultation',
			category: 'visit',
			categoryLabel: 'Consultation',
			color: CALENDAR_CATEGORY_META.visit.color,
			startDate: day,
			endDate: day,
			isRange: false,
			timeLabel: visit.started_at ? formatTime(visit.started_at) : undefined,
			where: [visit.doctor_name, visit.kind].filter(Boolean).join(' · ') || undefined,
			detail: visit.findings || undefined,
			href: links.visit?.(visit.id),
			slices: ['consultations']
		});
	}

	// Unsigned / in-session consultations not yet represented in encounters (doctor view)
	for (const consult of input.consultations ?? []) {
		if (coveredConsultIds.has(consult.id)) continue;
		if (
			(input.encounters ?? []).some(
				(visit) => visit.focus === 'Signed consultation' && consult.narrative && visit.findings === consult.narrative
			)
		) {
			continue;
		}
		const day = isoDate(consult.started_at);
		if (!day) continue;
		const note = (consult.narrative ?? '').trim();
		const live =
			consult.status === 'in_session' &&
			input.currentDoctorId != null &&
			consult.doctor_id === input.currentDoctorId;
		events.push({
			id: `consult-${consult.id}`,
			title: note.split('\n')[0]?.slice(0, 80) || 'Consultation in progress',
			category: 'visit',
			categoryLabel: consult.status === 'in_session' ? 'In progress' : 'Consultation',
			color: CALENDAR_CATEGORY_META.visit.color,
			startDate: day,
			endDate: day,
			isRange: false,
			timeLabel: formatTime(consult.started_at),
			where: [consult.doctor_name, consult.credentials].filter(Boolean).join(', ') || undefined,
			href: links.consult?.(consult.id, live),
			slices: ['consultations']
		});
	}

	// Labs
	for (const lab of input.labs ?? []) {
		const day = isoDate(lab.collected_on);
		if (!day) continue;
		events.push({
			id: `lab-${lab.id}`,
			title: lab.name,
			category: 'diagnostic',
			categoryLabel: 'Lab',
			color: CALENDAR_CATEGORY_META.diagnostic.color,
			startDate: day,
			endDate: day,
			isRange: false,
			where: [lab.facility, lab.ordering_md].filter(Boolean).join(' · ') || undefined,
			detail: lab.note || undefined,
			href: links.lab?.(lab.id),
			slices: ['diagnostics']
		});
	}

	// Imaging
	for (const study of input.imaging ?? []) {
		const day = isoDate(study.performed_on);
		if (!day) continue;
		events.push({
			id: `img-${study.id}`,
			title: study.title,
			category: 'diagnostic',
			categoryLabel: study.modality || 'Imaging',
			color: '#6d28d9',
			startDate: day,
			endDate: day,
			isRange: false,
			where: study.facility || undefined,
			detail: study.summary || undefined,
			href: links.image?.(study.id),
			slices: study.added_by ? ['images', 'reports'] : ['images']
		});
	}

	// Vaccinations
	for (const shot of input.vaccinations ?? []) {
		const day = isoDate(shot.given_on);
		if (!day) continue;
		events.push({
			id: `vax-${shot.id}`,
			title: shot.name,
			category: 'vaccination',
			categoryLabel: 'Vaccination',
			color: CALENDAR_CATEGORY_META.vaccination.color,
			startDate: day,
			endDate: day,
			isRange: false,
			where: [shot.doctor_name, shot.site].filter(Boolean).join(' · ') || undefined,
			detail: shot.note || undefined,
			href: links.vaccination?.(),
			slices: shot.source === 'self' ? ['vaccinations', 'reports'] : ['vaccinations']
		});
	}

	// Vitals (deduplicated against monitoring plans & self-report BP)
	const planTitles = new Set(
		input.monitoringPlans.map((plan) => plan.title.slice(0, 80).trim().toLowerCase())
	);
	for (const vital of input.vitals ?? []) {
		const sourceNorm = String(vital.source ?? '').trim().toLowerCase();
		if (sourceNorm && (planTitles.has(sourceNorm) || sourceNorm.startsWith('self-report:'))) continue;
		const day = isoDate(vital.recorded_at);
		if (!day) continue;
		const bp =
			vital.systolic != null && vital.diastolic != null
				? `${vital.systolic}/${vital.diastolic} mmHg`
				: '';
		const hr = vital.heart_rate != null ? `${vital.heart_rate} bpm` : '';
		if (!bp && !hr) continue;
		events.push({
			id: `vital-${vital.id}`,
			title: bp ? `Blood pressure ${bp}` : `Heart rate ${hr}`,
			subtitle: bp && hr ? `HR ${hr}` : undefined,
			category: 'vital',
			categoryLabel: 'Vitals',
			color: CALENDAR_CATEGORY_META.vital.color,
			startDate: day,
			endDate: day,
			isRange: false,
			timeLabel: formatTime(vital.recorded_at),
			where: vital.source || 'Self-reported',
			detail: vital.note || undefined,
			href: links.vital?.(),
			slices: ['reports']
		});
	}

	// Ordered diagnostic / pending vaccination tasks
	for (const task of input.tasks ?? []) {
		if (task.order_kind === 'monitoring') continue;
		if (task.order_kind === 'vaccine' && task.status === 'received') continue;
		const when = task.uploaded_at ?? task.started_at;
		const day = isoDate(when);
		if (!day) continue;
		const isVaccine = task.order_kind === 'vaccine';
		const hasPdf = !isVaccine && Boolean(task.stored_name);
		events.push({
			id: `task-${task.id}`,
			title: task.title,
			category: 'task',
			categoryLabel: isVaccine ? 'Vaccination task' : hasPdf ? 'Task result' : 'Diagnostic task',
			color: CALENDAR_CATEGORY_META.task.color,
			startDate: day,
			endDate: day,
			isRange: false,
			where: task.doctor_name || undefined,
			detail:
				(hasPdf && task.file_name ? `Result PDF: ${task.file_name}` : '') ||
				task.note ||
				task.detail ||
				undefined,
			href: links.task?.(task.id, hasPdf),
			slices: ['tasks']
		});
	}

	// Medical certificates (date ranges)
	for (const cert of input.certificates ?? []) {
		const start = isoDate(cert.rest_from);
		const end = isoDate(cert.rest_until) || start;
		if (!start) continue;
		const safeEnd = end >= start ? end : start;
		events.push({
			id: `cert-${cert.id}`,
			title: cert.reason || 'Medical certificate',
			subtitle: cert.code || undefined,
			category: 'certificate',
			categoryLabel: 'Certificate',
			color: CALENDAR_CATEGORY_META.certificate.color,
			startDate: start,
			endDate: safeEnd,
			isRange: safeEnd > start,
			where: [cert.doctor_name, cert.specialty].filter(Boolean).join(' · ') || undefined,
			detail: `Rest ${formatDate(start)} – ${formatDate(safeEnd)}`,
			href: links.certificate?.(cert.id),
			slices: ['consultations']
		});
	}

	return events;
}
