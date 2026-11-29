import { eyesOn } from '#lib/eyes';
import { formatDate, formatTime, isoDate, liveProcedureYear, toLive } from '#lib/format';
import { medsLabel, reportKindLabel, reportShows } from '#lib/report-form';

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
		kind: 'encounter' | 'report' | 'lab' | 'imaging' | 'vaccination' | 'procedure';
		id?: number;
		year?: string;
		name?: string;
		on: boolean;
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

export type HistorySource = {
	encounters: Encounter[];
	reports: Report[];
	labs: Lab[];
	imaging: Study[];
	surgeries: Surgery[];
	vaccinations?: Vaccine[];
};

export type HistorySlice = 'all' | 'consultations' | 'reports' | 'diagnostics' | 'images' | 'procedures' | 'vaccinations';

const parts: Record<HistorySlice, Array<'consultations' | 'reports' | 'diagnostics' | 'images' | 'procedures' | 'vaccinations'>> = {
	all: ['consultations', 'reports', 'diagnostics', 'images', 'procedures', 'vaccinations'],
	consultations: ['consultations'],
	reports: ['reports'],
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
	slice: HistorySlice,
	links: {
		lab: (id: number) => string;
		image: (id: number) => string;
		visit?: (id: number) => string;
		download?: (id: number) => string;
		report?: (id: number) => string;
		procedure?: (item: Surgery) => string;
		vaccine?: (id: number) => string;
		privacy?: boolean;
	}
) {
	const include = new Set(parts[slice]);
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
				privacy: links.privacy ? { kind: 'encounter', id: visit.id, on: eyesOn(visit.eyes_only) } : undefined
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
			items.push({
				...when,
				at: when.at + report.id,
				kind: reportKindLabel(report.kind) ? `Self report · ${reportKindLabel(report.kind)}` : 'Self report',
				tone: 'bg-rose-600',
				title: report.title,
				meta: [report.location, ended, strength, modules.symptom ? report.duration : '', report.ongoing ? 'Still going on' : ''].filter(Boolean).join(' · ') || 'Filed by the patient',
				body: report.detail ?? '',
				note: [report.meds_taken ? `Medicines taken: ${medsLabel(report.meds_taken)}` : '', alerted ? `Alerted ${alerted}` : '', report.added_by ? `Added by ${report.added_by}` : ''].filter(Boolean).join(' '),
				href: links.report ? links.report(report.id) : '',
				link: links.report ? 'Open report' : '',
				image: '',
				log: reportChangeLines(report.edits),
				files: (report.files ?? []).map((file) => ({
					href: `/files/reports/${file.id}`,
					name: file.file_name,
					image: file.content_type.startsWith('image/')
				})),
				privacy: links.privacy ? { kind: 'report', id: report.id, on: eyesOn(report.eyes_only) } : undefined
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
	if (include.has('images')) {
		for (const study of source.imaging ?? []) {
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
				privacy: links.privacy ? { kind: 'imaging', id: study.id, on: eyesOn(study.eyes_only) } : undefined
			});
		}
	}
	if (include.has('vaccinations')) {
		for (const shot of source.vaccinations ?? []) {
			const when = vaccineWhen(shot.given_on);
			const sourceLabel = shot.source === 'given' ? 'Given in clinic' : shot.source === 'self' ? 'Added by the patient' : shot.source === 'ordered' ? 'Ordered, then recorded' : 'Recorded';
			const clinician = [shot.doctor_name, shot.credentials].filter(Boolean).join(', ');
			items.push({
				...when,
				at: when.at + shot.id,
				kind: 'Vaccination',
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
				privacy: links.privacy ? { kind: 'vaccination', id: shot.id, on: eyesOn(shot.eyes_only) } : undefined
			});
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
