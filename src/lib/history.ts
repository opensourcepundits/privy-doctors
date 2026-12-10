import { eyesOn } from '#lib/eyes';
import { formatDate, formatTime, isoDate, liveProcedureYear, toLive } from '#lib/format';
import {
	describeMonitoringPlan,
	entryIsoDate,
	formatEntrySummary,
	isMedicinePlan,
	type MonitoringEntryRecord,
	type MonitoringPlanRecord
} from '#lib/monitoring';
import { priorityOf } from '#lib/priority';
import { doctorsLabel, medsLabel, reportKindLabel, reportShows } from '#lib/report-form';

export type TimelineEvent = {
	at: number;
	day: string;
	year: string;
	kind: string;
	tone: string;
	title: string;
	meta: string;
	body: string;
	note: string;
	href: string;
	link: string;
	download?: string;
	image: string;
	rank?: number;
	log?: string[];
	files?: { href: string; name: string; image: boolean }[];
	privacy?: {
		kind: 'encounter' | 'prescription' | 'report' | 'lab' | 'imaging' | 'vaccination' | 'procedure' | 'monitoring';
		id?: number;
		year?: string;
		name?: string;
		on: boolean;
	};
	removable?: {
		kind: 'report' | 'vaccination' | 'monitoring' | 'otc_item' | 'vital' | 'scan';
		id: number;
		label: string;
	};
	share?: {
		kind: 'encounter' | 'consultation' | 'report';
		id: number;
		pid?: string;
		title?: string;
	};
};

export function byRecent(a: { at: number; rank?: number }, b: { at: number; rank?: number }) {
	return b.at - a.at || (b.rank ?? 0) - (a.rank ?? 0);
}

type Encounter = {
	id: number;
	occurred_on: Date | string;
	started_at?: Date | string | null;
	focus: string | null;
	doctor_name: string | null;
	kind: string | null;
	findings: string | null;
	plan: string | null;
	eyes_only?: unknown;
};

export type ReportChange = { field: string; from: string; to: string };

export type ReportEdit = {
	changed_at: Date | string;
	changes: ReportChange[];
};

type Report = {
	id: number;
	occurred_on: Date | string;
	severity: string | null;
	duration: string | null;
	ongoing: boolean;
	title: string;
	detail: string | null;
	meds_taken: string | null;
	kind?: string | null;
	location?: string | null;
	doctors_seen?: string | null;
	ended_on?: Date | string | null;
	edits?: ReportEdit[];
	files?: { id: number; file_name: string; content_type: string }[];
	alerted?: string[];
	added_by?: string;
	eyes_only?: unknown;
};

const reportFields: Record<string, string> = {
	kind: 'What you reported',
	title: 'Title',
	occurred_on: 'When it happened',
	location: 'Where it happened',
	doctors_seen: 'Doctor(s)',
	duration: 'How long it lasted',
	severity: 'How strong it felt',
	meds_taken: 'Medicines taken',
	ongoing: 'Still going on',
	detail: 'Notes',
	ended_on: 'Ended'
};

function reportValue(field: string, value: string) {
	if (field === 'kind') return reportKindLabel(value) || 'empty';
	if (field === 'ongoing') return value === 'true' ? 'Yes' : 'No';
	if (field === 'severity') return value === 'mild' ? 'Mild' : value === 'moderate' ? 'Moderate' : value === 'severe' ? 'Severe' : 'Not sure';
	if (field === 'occurred_on' || field === 'ended_on') return value ? formatDate(value) : 'empty';
	if (field === 'meds_taken') return medsLabel(value) || 'empty';
	if (field === 'doctors_seen') return doctorsLabel(value) || 'empty';
	return value || 'empty';
}

export function reportChangeLines(edits: ReportEdit[] | undefined) {
	return (edits ?? []).map((edit) => {
		const when = `${formatDate(edit.changed_at)} · ${formatTime(edit.changed_at)}`;
		const bits = (edit.changes ?? []).map((change) => `${reportFields[change.field] ?? change.field}: ${reportValue(change.field, change.from)} → ${reportValue(change.field, change.to)}`);
		return `${when} — ${bits.join('; ')}`;
	});
}

type Lab = {
	id: number;
	collected_on: Date | string | null;
	name: string;
	facility: string | null;
	ordering_md: string | null;
	note: string | null;
	eyes_only?: unknown;
};

type Study = {
	id: number;
	performed_on: Date | string | null;
	modality: string | null;
	title: string;
	facility: string | null;
	summary: string | null;
	image_path: string | null;
	added_by?: string;
	eyes_only?: unknown;
};

type Surgery = { year: string; name: string; eyes_only?: unknown };

type Vaccine = {
	id: number;
	name: string;
	given_on: Date | string | null;
	source: string;
	note: string | null;
	lot: string | null;
	site: string | null;
	proof_name: string | null;
	doctor_name: string | null;
	credentials: string | null;
	eyes_only?: unknown;
};

type TimelineTask = {
	id: number;
	title: string;
	detail: string | null;
	note: string | null;
	status: string;
	order_kind?: string | null;
	doctor_name?: string | null;
	started_at?: Date | string | null;
	uploaded_at?: Date | string | null;
	stored_name?: string | null;
	file_name?: string | null;
	monitoring_plan_id?: number | null;
};

type TimelineVital = {
	id: number;
	recorded_at: Date | string;
	systolic: number | string | null;
	diastolic: number | string | null;
	heart_rate: number | string | null;
	source: string | null;
	note: string | null;
};

type TimelinePrescription = {
	id: number;
	code: string;
	prescriber: string;
	ordered_at: Date | string;
	status: string;
	eyes_only?: unknown;
	items?: {
		id: number;
		name: string;
		strength?: string | null;
		form?: string | null;
		schedule_detail?: string | null;
		sig?: string | null;
		notes?: { id: number; body: string; created_at: Date | string }[];
	}[];
};

export type HistorySource = {
	encounters: Encounter[];
	reports: Report[];
	labs: Lab[];
	imaging: Study[];
	surgeries: Surgery[];
	vaccinations?: Vaccine[];
	tasks?: TimelineTask[];
	monitoringPlans?: MonitoringPlanRecord[];
	monitoringEntries?: MonitoringEntryRecord[];
	vitals?: TimelineVital[];
	prescriptions?: TimelinePrescription[];
};

export type HistorySlice = 'all' | 'consultations' | 'reports' | 'tasks' | 'diagnostics' | 'images' | 'procedures' | 'vaccinations';

type HistoryPart =
	| 'consultations'
	| 'reports'
	| 'self_prescriptions'
	| 'self_monitoring'
	| 'self_vaccinations'
	| 'self_images'
	| 'tasks'
	| 'monitoring'
	| 'vitals'
	| 'diagnostics'
	| 'images'
	| 'procedures'
	| 'vaccinations';

const parts: Record<HistorySlice, Array<HistoryPart>> = {
	all: ['consultations', 'reports', 'self_prescriptions', 'tasks', 'monitoring', 'vitals', 'diagnostics', 'images', 'procedures', 'vaccinations'],
	consultations: ['consultations'],
	reports: ['reports', 'vitals', 'self_monitoring', 'self_vaccinations', 'self_images', 'self_prescriptions'],
	tasks: ['tasks', 'monitoring'],
	diagnostics: ['diagnostics'],
	images: ['images'],
	procedures: ['procedures'],
	vaccinations: ['vaccinations']
};

function vaccineWhen(value: Date | string | null) {
	const iso = isoDate(value);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { at: 0, day: 'Recorded', year: '' };
	const [year, month, day] = iso.split('-').map(Number);
	const date = new Date(year, month - 1, day);
	return {
		at: date.getTime(),
		day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
		year: String(year)
	};
}

function stamped(value: Date | string) {
	const date = toLive(value);
	return {
		at: date.getTime(),
		day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
		year: String(date.getFullYear())
	};
}

export function historyEvents(
	source: HistorySource,
	slice: HistorySlice | readonly HistorySlice[],
	links: {
		lab: (id: number) => string;
		image: (id: number) => string;
		visit?: (id: number) => string;
		download?: (id: number) => string;
		report?: (id: number) => string;
		procedure?: (item: Surgery) => string;
		vaccine?: (id: number) => string;
		tasks?: () => string;
		monitoring?: (planId: number) => string;
		vitals?: () => string;
		prescriptions?: (id: number) => string;
		medications?: () => string;
		privacy?: boolean;
		removable?: boolean;
		share?: boolean;
		pid?: string;
	}
) {
	const sliceList: readonly HistorySlice[] = Array.isArray(slice) ? slice : [slice];
	const include = new Set<HistoryPart>();
	for (const key of sliceList.length ? sliceList : (['all'] as const)) {
		for (const part of parts[key] ?? []) include.add(part);
	}
	const items: TimelineEvent[] = [];
	if (include.has('consultations')) {
		for (const visit of source.encounters ?? []) {
			const shown = stamped(visit.occurred_on);
			const clock = visit.started_at ? stamped(visit.started_at) : shown;
			items.push({
				...shown,
				at: clock.at,
				rank: visit.id,
				kind: 'Consultation',
				tone: 'bg-brand',
				title: visit.focus ?? 'Consultation',
				meta: [visit.doctor_name, visit.kind].filter(Boolean).join(' · '),
				body: visit.findings ?? '',
				note: visit.plan ?? '',
				href: links.visit ? links.visit(visit.id) : '',
				link: links.visit ? 'Open consultation' : '',
				download: links.download ? links.download(visit.id) : '',
				image: '',
				privacy: links.privacy ? { kind: 'encounter', id: visit.id, on: eyesOn(visit.eyes_only) } : undefined,
				share: links.share
					? { kind: 'encounter', id: visit.id, pid: links.pid, title: visit.focus ?? 'Consultation' }
					: undefined
			});
		}
	}
	if (include.has('reports')) {
		for (const report of source.reports ?? []) {
			const when = stamped(report.occurred_on);
			const modules = reportShows(report.kind, true);
			const strength = !modules.symptom ? '' : report.severity === 'mild' ? 'Mild' : report.severity === 'moderate' ? 'Moderate' : report.severity === 'severe' ? 'Severe' : '';
			const alerted = (report.alerted ?? []).join(', ');
			const ended = modules.range && report.ended_on ? `Until ${formatDate(report.ended_on)}` : '';
			const doctors = doctorsLabel(report.doctors_seen);
			items.push({
				...when,
				at: when.at + report.id,
				kind: reportKindLabel(report.kind) ? `Self report · ${reportKindLabel(report.kind)}` : 'Self report',
				tone: 'bg-rose-600',
				title: report.title,
				meta: [doctors, report.location, ended, strength, modules.symptom ? report.duration : '', report.ongoing ? 'Still going on' : ''].filter(Boolean).join(' · ') || 'Filed by the patient',
				body: report.detail ?? '',
				note: [
					report.meds_taken
						? `${report.kind === 'third_party_consultation' ? 'Medicines prescribed' : 'Medicines taken'}: ${medsLabel(report.meds_taken)}`
						: '',
					alerted ? `Alerted ${alerted}` : '',
					report.added_by ? `Added by ${report.added_by}` : ''
				].filter(Boolean).join(' '),
				href: links.report ? links.report(report.id) : '',
				link: links.report ? 'Open report' : '',
				image: '',
				log: reportChangeLines(report.edits),
				files: (report.files ?? []).map((file) => ({
					href: `/files/reports/${file.id}`,
					name: file.file_name,
					image: file.content_type.startsWith('image/')
				})),
				privacy: links.privacy ? { kind: 'report', id: report.id, on: eyesOn(report.eyes_only) } : undefined,
				removable: links.removable ? { kind: 'report', id: report.id, label: report.title } : undefined,
				share: links.share
					? { kind: 'report', id: report.id, pid: links.pid, title: report.title }
					: undefined
			});
		}
	}
	if (include.has('diagnostics')) {
		for (const lab of source.labs ?? []) {
			const when = lab.collected_on ? stamped(lab.collected_on) : { at: 0, day: 'Pending', year: '' };
			items.push({
				...when,
				kind: 'Laboratory',
				tone: 'bg-emerald-600',
				title: lab.name,
				meta: [lab.facility, lab.ordering_md].filter(Boolean).join(' · '),
				body: lab.note ?? '',
				note: '',
				href: links.lab(lab.id),
				link: 'View the lab report',
				image: '',
				privacy: links.privacy ? { kind: 'lab', id: lab.id, on: eyesOn(lab.eyes_only) } : undefined
			});
		}
	}
	if (include.has('images') || include.has('self_images')) {
		const onlySelfImages = !include.has('images');
		for (const study of source.imaging ?? []) {
			if (onlySelfImages && !study.added_by) continue;
			const when = study.performed_on ? stamped(study.performed_on) : { at: 0, day: 'Pending', year: '' };
			items.push({
				...when,
				kind: study.modality || 'Imaging',
				tone: 'bg-violet-600',
				title: study.title,
				meta: study.facility ?? '',
				body: study.summary ?? '',
				note: study.added_by ? `Added by ${study.added_by}` : '',
				href: links.image(study.id),
				link: 'View the scan',
				image: study.image_path ?? '',
				privacy: links.privacy ? { kind: 'imaging', id: study.id, on: eyesOn(study.eyes_only) } : undefined,
				removable: links.removable && study.added_by ? { kind: 'scan', id: study.id, label: study.title } : undefined
			});
		}
	}
	if (include.has('vaccinations') || include.has('self_vaccinations')) {
		const onlySelfVaxx = !include.has('vaccinations');
		for (const shot of source.vaccinations ?? []) {
			if (onlySelfVaxx && shot.source !== 'self') continue;
			const when = vaccineWhen(shot.given_on);
			const sourceLabel = shot.source === 'given' ? 'Given in clinic' : shot.source === 'self' ? 'Added by the patient' : shot.source === 'ordered' ? 'Ordered, then recorded' : 'Recorded';
			const clinician = [shot.doctor_name, shot.credentials].filter(Boolean).join(', ');
			items.push({
				...when,
				at: when.at + shot.id,
				kind: shot.source === 'self' ? 'Self-reported · Vaccination' : 'Vaccination',
				tone: 'bg-teal-600',
				title: shot.name,
				meta: [sourceLabel, clinician].filter(Boolean).join(' · '),
				body: [shot.site, shot.lot ? `Lot ${shot.lot}` : ''].filter(Boolean).join(' · '),
				note: shot.note ?? '',
				href: links.vaccine ? links.vaccine(shot.id) : '',
				link: links.vaccine ? 'Open vaccination card' : '',
				image: '',
				files: shot.proof_name
					? [{ href: `/files/vaccinations/${shot.id}`, name: shot.proof_name, image: true }]
					: [],
				privacy: links.privacy ? { kind: 'vaccination', id: shot.id, on: eyesOn(shot.eyes_only) } : undefined,
				removable: links.removable && shot.source === 'self' ? { kind: 'vaccination', id: shot.id, label: shot.name } : undefined
			});
		}
	}
	if (include.has('tasks')) {
		for (const task of source.tasks ?? []) {
			if (task.order_kind === 'monitoring') continue;
			if (task.order_kind === 'vaccine' && task.status === 'received') continue;
			const whenSource = task.uploaded_at ?? task.started_at;
			const when = whenSource ? stamped(whenSource) : { at: 0, day: 'Pending', year: '' };
			const isVaccine = task.order_kind === 'vaccine';
			const done = isVaccine ? task.status === 'received' : Boolean(task.stored_name);
			const priority = priorityOf(task.detail);
			const statusMeta = isVaccine
				? 'Pending vaccination'
				: done
					? `Result PDF received${task.file_name ? ` · ${task.file_name}` : ''}`
					: 'Pending on to-do list';
			items.push({
				...when,
				at: when.at + task.id,
				kind: isVaccine ? 'Task · Vaccination' : 'Task · Diagnostic',
				tone: done ? 'bg-emerald-600' : 'bg-sky-700',
				title: task.title,
				meta: [statusMeta, priority, task.doctor_name].filter(Boolean).join(' · '),
				body: task.note ?? (!priority && task.detail ? task.detail : ''),
				note: '',
				href: done && !isVaccine ? `/files/tasks/${task.id}` : links.tasks ? links.tasks() : '',
				link: done && !isVaccine ? 'View result PDF' : links.tasks ? 'Open task' : '',
				image: ''
			});
		}
	}
	if (include.has('monitoring') || include.has('self_monitoring')) {
		const onlySelfPlans = !include.has('monitoring');
		const plans = source.monitoringPlans ?? [];
		const entries = source.monitoringEntries ?? [];
		const planMap = new Map(plans.map((plan) => [plan.id, plan]));

		for (const plan of plans) {
			if (onlySelfPlans && plan.source !== 'self') continue;
			const planEntries = entries.filter((entry) => entry.plan_id === plan.id);
			const when = stamped(plan.starts_on || plan.created_at);
			const statusLabel =
				plan.status === 'completed' ? 'Completed' : plan.status === 'paused' ? 'Paused' : 'Active';
			const isMedicine = isMedicinePlan(plan.formula);
			const unitLabel = isMedicine
				? planEntries.length === 1 ? 'dose' : 'doses'
				: planEntries.length === 1 ? 'reading' : 'readings';
			items.push({
				...when,
				at: when.at + plan.id,
				kind:
					plan.source === 'self'
						? isMedicine
							? 'Self-tracked · Medicine'
							: 'Self-tracked task'
						: isMedicine
							? 'Task · Medicine'
							: 'Task · Monitoring',
				tone: 'bg-indigo-600',
				title: plan.title,
				meta: [
					statusLabel,
					plan.doctor_name,
					`${planEntries.length} ${unitLabel} logged`
				]
					.filter(Boolean)
					.join(' · '),
				body: describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on),
				note: plan.instructions ?? '',
				href: links.monitoring ? links.monitoring(plan.id) : '',
				link: links.monitoring ? 'Open graph' : '',
				image: '',
				privacy:
					links.privacy && plan.source === 'self'
						? { kind: 'monitoring', id: plan.id, on: eyesOn(plan.eyes_only) }
						: undefined,
				removable:
					links.removable && plan.source === 'self'
						? { kind: 'monitoring', id: plan.id, label: plan.title }
						: undefined
			});
		}

		// Group logged readings by (plan_id, recorded_date) for clean daily timeline cards.
		const dailyGroups = new Map<string, { plan: MonitoringPlanRecord; day: string; entries: MonitoringEntryRecord[] }>();
		for (const entry of entries) {
			const plan = planMap.get(entry.plan_id);
			if (!plan) continue;
			const day = entryIsoDate(entry);
			if (!day) continue;
			const key = `${plan.id}:${day}`;
			const bucket = dailyGroups.get(key) ?? { plan, day, entries: [] };
			bucket.entries.push(entry);
			dailyGroups.set(key, bucket);
		}
		for (const group of dailyGroups.values()) {
			const latestEntry = group.entries.at(-1)!;
			const when = stamped(latestEntry.recorded_at || group.day);
			const isMedicine = isMedicinePlan(group.plan.formula);
			const slotNames = [
				...new Set(
					group.entries.map((entry) => {
						const slot = group.plan.formula.slots.find((s) => s.id === entry.slot_id);
						return slot?.label ?? entry.slot_label ?? 'Check-in';
					})
				)
			];
			const readingLines = group.entries.map((entry) => {
				const slot = group.plan.formula.slots.find((s) => s.id === entry.slot_id);
				const label = slot?.label ?? entry.slot_label ?? (isMedicine ? 'Dose' : 'Reading');
				return `${label}: ${formatEntrySummary(group.plan.formula, entry.readings)}`;
			});
			const notes = group.entries.map((entry) => entry.note?.trim()).filter(Boolean);
			const unitLabel = isMedicine
				? group.entries.length === 1 ? 'dose' : 'doses'
				: group.entries.length === 1 ? 'reading' : 'readings';
			items.push({
				...when,
				at: when.at + latestEntry.id,
				kind: isMedicine ? 'Self-logged · Medicine' : 'Self-logged · Monitoring',
				tone: 'bg-teal-600',
				title: `${group.plan.title} (${group.entries.length} ${unitLabel})`,
				meta: slotNames.join(' · '),
				body: readingLines.join(' · '),
				note: notes.join(' · '),
				href: links.monitoring ? links.monitoring(group.plan.id) : '',
				link: links.monitoring ? 'Open graph' : '',
				image: ''
			});
		}
	}
	if (include.has('vitals')) {
		const planTitles = new Set(
			(source.monitoringPlans ?? []).map((plan) => plan.title.slice(0, 80).trim().toLowerCase())
		);
		for (const vital of source.vitals ?? []) {
			const sourceNorm = String(vital.source ?? '').trim().toLowerCase();
			if (sourceNorm && (planTitles.has(sourceNorm) || sourceNorm.startsWith('self-report:'))) continue;
			const when = stamped(vital.recorded_at);
			const bp = vital.systolic != null && vital.diastolic != null ? `${vital.systolic}/${vital.diastolic} mmHg` : '';
			const hr = vital.heart_rate != null ? `${vital.heart_rate} bpm` : '';
			if (!bp && !hr) continue;
			const displaySource =
				sourceNorm && sourceNorm !== 'self-reported' && sourceNorm !== 'patient portal'
					? vital.source
					: '';
			items.push({
				...when,
				at: when.at + vital.id,
				kind: 'Self-logged · Vitals',
				tone: 'bg-cyan-700',
				title: bp ? `Blood pressure ${bp}` : `Heart rate ${hr}`,
				meta: [bp && hr ? `Heart rate ${hr}` : '', displaySource].filter(Boolean).join(' · '),
				body: vital.note ?? '',
				note: '',
				href: links.vitals ? links.vitals() : '',
				link: links.vitals ? 'Open vitals' : '',
				image: '',
				removable:
					links.removable && (!sourceNorm || sourceNorm === 'self-reported' || sourceNorm === 'patient portal')
						? { kind: 'vital', id: vital.id, label: bp ? `Blood pressure ${bp}` : `Heart rate ${hr}` }
						: undefined
			});
		}
	}
	if (include.has('self_prescriptions')) {
		for (const order of source.prescriptions ?? []) {
			const isSelfOtc = order.code === 'OTC-SELF' || order.prescriber === 'Self-reported';
			if (isSelfOtc) {
				const when = stamped(order.ordered_at);
				for (const item of order.items ?? []) {
					items.push({
						...when,
						at: when.at + item.id,
						kind: 'Self-reported · Supplement',
						tone: 'bg-rose-600',
						title: item.name,
						meta: [item.strength || item.schedule_detail || 'Over-the-counter supplement', item.form === 'OTC' ? 'OTC' : ''].filter(Boolean).join(' · '),
						body: item.sig && item.sig !== item.strength ? item.sig : '',
						note: '',
						href: links.medications ? links.medications() : links.prescriptions ? links.prescriptions(order.id) : '',
						link: links.medications ? 'Open medicines' : links.prescriptions ? 'Open prescription' : '',
						image: '',
						privacy: links.privacy ? { kind: 'prescription', id: order.id, on: eyesOn(order.eyes_only) } : undefined,
						removable: links.removable ? { kind: 'otc_item', id: item.id, label: item.name } : undefined
					});
				}
			}
			for (const item of order.items ?? []) {
				for (const note of item.notes ?? []) {
					const when = stamped(note.created_at);
					items.push({
						...when,
						at: when.at + note.id,
						kind: 'Self-reported · Medicine note',
						tone: 'bg-rose-600',
						title: item.name,
						meta: [order.prescriber, order.code].filter(Boolean).join(' · '),
						body: note.body,
						note: '',
						href: links.prescriptions ? links.prescriptions(order.id) : '',
						link: links.prescriptions ? 'Open prescription' : '',
						image: ''
					});
				}
			}
		}
	}
	if (include.has('procedures')) {
		for (const item of source.surgeries ?? []) {
			const shifted = liveProcedureYear(item.year);
			items.push({
				at: shifted.at,
				day: shifted.label,
				year: '',
				kind: 'Procedure',
				tone: 'bg-amber-600',
				title: item.name,
				meta: 'Procedure on file',
				body: '',
				note: '',
				href: links.procedure ? links.procedure(item) : '',
				link: links.procedure ? 'Open procedure' : '',
				image: '',
				privacy: links.privacy ? { kind: 'procedure', year: item.year, name: item.name, on: eyesOn(item.eyes_only) } : undefined
			});
		}
	}
	return items.sort(byRecent);
}
