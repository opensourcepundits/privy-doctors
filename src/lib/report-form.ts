import { isoDate } from '#lib/format';

const severities = ['', 'mild', 'moderate', 'severe'] as const;

export const reportKinds = [
	['third_party_consultation', 'Consultation from 3rd party'],
	['symptom', 'Symptom'],
	['blood_pressure', 'Blood pressure check'],
	['treatment', 'Treatment'],
	['medicine', 'Medicine'],
	['scan', 'Scan'],
	['laboratory', 'Laboratory'],
	['vaccination', 'Vaccination'],
	['procedure', 'Procedure'],
	['observation', 'Observation'],
	['other', 'Other']
] as const;

export type ReportKind = (typeof reportKinds)[number][0];

const retiredKinds: Record<string, string> = {
	vital: 'Vital sign'
};

const kindIds = new Set<string>(reportKinds.map(([id]) => id));

export type MedEntry = { name: string; dose: string; instruction?: string };

export type BpReportValues = {
	systolic: number;
	diastolic: number;
	heartRate: number | null;
};

export type SelfReportDraft = {
	kind: string;
	title: string;
	occurredOn: string;
	endedOn: string;
	location: string;
	doctors?: string[];
	duration: string;
	severity: string;
	meds: MedEntry[];
	detail: string;
	ongoing: boolean;
	systolic?: string;
	diastolic?: string;
	heartRate?: string;
};

export function isReportKind(value: string | null | undefined): value is ReportKind {
	return typeof value === 'string' && kindIds.has(value);
}

export function reportKindLabel(value: string | null | undefined) {
	if (!value) return '';
	return reportKinds.find(([id]) => id === value)?.[1] ?? retiredKinds[value] ?? '';
}

export function formatBpReportTitle(systolic: number, diastolic: number, heartRate: number | null) {
	return heartRate != null
		? `Blood pressure ${systolic}/${diastolic} mmHg · ${heartRate} bpm`
		: `Blood pressure ${systolic}/${diastolic} mmHg`;
}

export function parseBpReportTitle(title: string | null | undefined): { systolic: string; diastolic: string; heartRate: string } {
	const text = title ?? '';
	const bp = /(\d{2,3})\s*\/\s*(\d{2,3})\s*mmHg/i.exec(text);
	const hr = /(\d{2,3})\s*bpm/i.exec(text);
	return {
		systolic: bp?.[1] ?? '',
		diastolic: bp?.[2] ?? '',
		heartRate: hr?.[1] ?? ''
	};
}

export function reportShows(kind: string | null | undefined, legacy = false) {
	return {
		range: kind === 'treatment' || kind === 'medicine',
		symptom: kind === 'symptom' || (legacy && !kind),
		bp: kind === 'blood_pressure',
		doctors: kind === 'third_party_consultation',
		location:
			kind === 'third_party_consultation' ||
			kind === 'scan' ||
			kind === 'laboratory' ||
			kind === 'vaccination' ||
			kind === 'procedure' ||
			kind === 'treatment' ||
			kind === 'other',
		ongoing: kind !== 'blood_pressure' && kind !== 'third_party_consultation',
		meds: kind !== 'blood_pressure'
	};
}

export function parseDoctors(raw: string | null | undefined): string[] {
	const text = raw?.trim() ?? '';
	if (!text) return [];
	if (text.startsWith('[')) {
		try {
			const parsed = JSON.parse(text) as unknown;
			if (Array.isArray(parsed)) {
				return parsed
					.map((item) => (typeof item === 'string' ? item.trim() : ''))
					.filter(Boolean);
			}
		} catch {
			// Fall back to plain string.
		}
	}
	return [text];
}

export function doctorsLabel(raw: string | null | undefined) {
	return parseDoctors(raw).join(', ');
}

function packDoctors(doctors: string[]) {
	return doctors.length ? JSON.stringify(doctors) : '';
}

function readDoctors(data: FormData): { doctors: string[]; message: string } {
	const entries = [
		...data.getAll('doctor_name').map((value) => String(value).replace(/\s+/g, ' ').trim()),
		String(data.get('doctor_pending') ?? '').replace(/\s+/g, ' ').trim()
	].filter(Boolean);
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const name of entries) {
		const key = name.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		unique.push(name);
	}
	if (unique.length > 10) return { doctors: unique, message: 'Add at most 10 doctors.' };
	for (const name of unique) {
		if (name.length > 100) return { doctors: unique, message: 'Use a shorter doctor name.' };
	}
	return { doctors: unique, message: '' };
}

export function parseMeds(raw: string | null | undefined): MedEntry[] {
	const text = raw?.trim() ?? '';
	if (!text) return [];
	if (text.startsWith('[')) {
		try {
			const parsed = JSON.parse(text) as unknown;
			if (Array.isArray(parsed)) {
				return parsed.flatMap((item) => {
					if (!item || typeof item !== 'object') return [];
					const record = item as { name?: unknown; dose?: unknown; instruction?: unknown };
					const name = typeof record.name === 'string' ? record.name.trim() : '';
					const dose = typeof record.dose === 'string' ? record.dose.trim() : '';
					const instruction = typeof record.instruction === 'string' ? record.instruction.trim() : '';
					return name ? [{ name, dose, ...(instruction ? { instruction } : {}) }] : [];
				});
			}
		} catch {
			// Older reports stored this as a single sentence.
		}
	}
	return [{ name: text, dose: '' }];
}

export function medsLabel(raw: string | null | undefined) {
	return parseMeds(raw)
		.map((med) => [med.name, med.dose, med.instruction].filter(Boolean).join(' · '))
		.join(', ');
}

function packMeds(meds: MedEntry[]) {
	return meds.length ? JSON.stringify(meds) : '';
}

function calendarDate(value: string) {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`));
}

function pastDate(value: string) {
	return calendarDate(value) && value <= isoDate(new Date());
}

function readMeds(data: FormData): { meds: MedEntry[]; message: string } {
	const names = data.getAll('med_name').map((value) => String(value).trim());
	const doses = data.getAll('med_dose').map((value) => String(value).trim());
	const instructions = data.getAll('med_instruction').map((value) => String(value).trim());
	const meds: MedEntry[] = [];
	for (let index = 0; index < Math.max(names.length, doses.length, instructions.length); index += 1) {
		const name = names[index] ?? '';
		const dose = doses[index] ?? '';
		const instruction = instructions[index] ?? '';
		if (!name && !dose && !instruction) continue;
		meds.push({ name, dose, ...(instruction ? { instruction } : {}) });
	}
	if (meds.length > 12) return { meds, message: 'Add at most 12 medicines.' };
	for (const med of meds) {
		if (!med.name) return { meds, message: 'Name each medicine.' };
		if (med.name.length > 80) return { meds, message: 'Use a shorter medicine name.' };
		if (med.dose.length > 80) return { meds, message: 'Use a shorter dose.' };
		if ((med.instruction ?? '').length > 240) return { meds, message: 'Keep instructions to 240 characters or fewer.' };
	}
	return { meds, message: '' };
}

export function readSelfReport(data: FormData) {
	const kind = String(data.get('kind') ?? '').trim();
	const title = String(data.get('title') ?? '').trim();
	const occurredOn = String(data.get('occurred_on') ?? '').trim();
	const endedOn = String(data.get('ended_on') ?? '').trim();
	const location = String(data.get('location') ?? '').trim();
	const duration = String(data.get('duration') ?? '').trim();
	const severity = String(data.get('severity') ?? '').trim();
	const detail = String(data.get('detail') ?? '').trim();
	const ongoing = data.get('ongoing') === 'yes';
	const systolic = String(data.get('systolic') ?? '').trim();
	const diastolic = String(data.get('diastolic') ?? '').trim();
	const heartRate = String(data.get('heart_rate') ?? '').trim();
	const read = readMeds(data);
	const readDocs = readDoctors(data);
	const modules = reportShows(kind);
	const entered: SelfReportDraft = {
		kind,
		title,
		occurredOn,
		endedOn,
		location,
		doctors: readDocs.doctors,
		duration,
		severity,
		meds: read.meds,
		detail,
		ongoing,
		systolic,
		diastolic,
		heartRate
	};
	if (!kindIds.has(kind)) return { ...entered, message: 'Choose what you are reporting.' };

	let resolvedTitle = title;
	let bp: BpReportValues | null = null;
	if (modules.bp) {
		const sysNum = Number(systolic);
		const diaNum = Number(diastolic);
		if (!systolic || !diastolic || !Number.isFinite(sysNum) || !Number.isFinite(diaNum) || sysNum < 40 || sysNum > 300 || diaNum < 20 || diaNum > 200) {
			return { ...entered, message: 'Enter valid systolic and diastolic blood pressure numbers.' };
		}
		if (diaNum >= sysNum) {
			return { ...entered, message: 'Systolic blood pressure must be higher than diastolic.' };
		}
		let hrNum: number | null = null;
		if (heartRate) {
			const parsedHr = Number(heartRate);
			if (!Number.isFinite(parsedHr) || parsedHr < 30 || parsedHr > 240) {
				return { ...entered, message: 'Enter a valid heart rate between 30 and 240 bpm.' };
			}
			hrNum = Math.round(parsedHr);
		}
		bp = { systolic: Math.round(sysNum), diastolic: Math.round(diaNum), heartRate: hrNum };
		resolvedTitle = formatBpReportTitle(bp.systolic, bp.diastolic, bp.heartRate);
	} else {
		if (!title) return { ...entered, message: 'Name what happened.' };
		if (title.length > 120) return { ...entered, message: 'Use a shorter title.' };
	}

	if (!pastDate(occurredOn)) {
		return { ...entered, message: modules.range ? 'Choose a start date of today or earlier.' : 'Choose today or an earlier day.' };
	}
	let storedEnded = '';
	if (modules.range) {
		if (endedOn) {
			if (!calendarDate(endedOn)) return { ...entered, message: 'Choose a valid day for until when.' };
			if (endedOn < occurredOn) return { ...entered, message: 'Until when has to be on or after the day it started.' };
			storedEnded = endedOn;
		} else if (!ongoing) {
			return { ...entered, message: 'Choose until when.' };
		}
	}
	if (modules.location && location.length > 160) return { ...entered, message: 'Use a shorter location.' };
	if (modules.doctors && readDocs.message) return { ...entered, message: readDocs.message };
	if (modules.symptom && duration.length > 80) return { ...entered, message: 'Use a shorter length.' };
	if (modules.symptom && !severities.includes(severity as (typeof severities)[number])) {
		return { ...entered, message: 'Choose how strong it felt.' };
	}
	if (modules.meds && read.message) return { ...entered, message: read.message };
	if (detail.length > 1000) return { ...entered, message: 'Shorten the notes.' };
	return {
		...entered,
		message: '',
		value: {
			kind,
			title: resolvedTitle,
			occurredOn,
			endedOn: storedEnded,
			location: modules.location ? location.slice(0, 160) : '',
			doctors: modules.doctors ? packDoctors(readDocs.doctors) : '',
			detail,
			duration: modules.symptom ? duration.slice(0, 80) : '',
			severity: modules.symptom ? severity : '',
			meds: modules.meds ? packMeds(read.meds) : '',
			ongoing: modules.ongoing ? ongoing : false,
			bp
		}
	};
}
