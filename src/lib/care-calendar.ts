import { eyesOn } from '#lib/eyes';
import { formatDate, formatTime, isoDate } from '#lib/format';
import { buildMedGraphData, type MedGraphInput, type MedPoint, type MedSeries } from '#lib/med-graphs';
import {
	describeMonitoringPlan,
	entryIsoDate,
	formatEntrySummary,
	isMedicinePlan,
	type MonitoringEntryRecord,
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
};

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
	report: { label: 'Self reports', color: '#be123c' },
	certificate: { label: 'Certificates', color: '#b45309' }
};

export function calendarEventsFromMedGraph(
	series: MedSeries[],
	points: MedPoint[],
	today: string
): CalendarEvent[] {
	const events: CalendarEvent[] = [];

	for (const item of series) {
		if (!item.fromDate) continue;
		const end = item.toDate || (item.ongoing ? today : item.fromDate);
		const safeEnd = end >= item.fromDate ? end : item.fromDate;
		const isTreatment =
			item.sourceKind === 'self_reported' &&
			item.schedule.toLowerCase().includes('treatment');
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
			status: item.status
		});
	}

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
			status: pt.kind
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
		occurred_on: Date | string;
		started_at?: Date | string | null;
		focus?: string | null;
		doctor_name?: string | null;
		kind?: string | null;
		findings?: string | null;
	}>;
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
	certificates?: Array<{
		id: number;
		reason: string;
		code?: string | null;
		rest_from?: Date | string | null;
		rest_until?: Date | string | null;
		doctor_name?: string | null;
		specialty?: string | null;
	}>;
	linkPrefix?: '/patient';
};

export function buildFullCalendarEvents(input: FullCalendarInput): CalendarEvent[] {
	const medData = buildMedGraphData(input);
	const events: CalendarEvent[] = calendarEventsFromMedGraph(
		medData.series,
		medData.points,
		input.today
	);
	const prefix = input.linkPrefix ?? '/patient';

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
			href: `${prefix}/monitoring?plan=${plan.id}`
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
			href: `${prefix}/monitoring?plan=${plan.id}`
		});
	}

	// Self reports (treatments already in medData only if meds_taken; include ALL non-medicine reports + treatments)
	for (const report of input.selfReports) {
		const parsedMeds = parseMeds(report.meds_taken);
		const isMedicine = report.kind === 'medicine' || parsedMeds.length > 0;
		const isTreatment = report.kind === 'treatment';
		if (isMedicine || isTreatment) continue; // Already included in medData above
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
			href: `${prefix}/reports/${report.id}`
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
			href: `${prefix}/tasks#visits`
		});
	}

	// Past consultations / encounters
	for (const visit of input.encounters ?? []) {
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
			href: `${prefix}/visits/${visit.id}`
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
			href: `${prefix}/labs/${lab.id}`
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
			href: `${prefix}/imaging/${study.id}`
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
			href: `${prefix}/vaccinations`
		});
	}

	// Medical certificates (date ranges!)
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
			href: `${prefix}/certificates/${cert.id}`
		});
	}

	return events;
}
