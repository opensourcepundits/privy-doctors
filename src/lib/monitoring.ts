import { asDate, formatDate, isoDate } from '#lib/format';
import { addDays } from '#lib/schedule';

export type MonitoringCadence = 'daily' | 'weekly' | 'as_needed';

export type MonitoringSlot = {
	id: string;
	label: string;
	color: string;
	hint?: string;
};

export type MonitoringMetricKind = 'bp' | 'number' | 'scale' | 'boolean';

export type MonitoringMetric = {
	key: string;
	label: string;
	kind: MonitoringMetricKind;
	unit?: string;
	step?: number;
	min?: number;
	max?: number;
	targetMin?: number | null;
	targetMax?: number | null;
	targetSysMin?: number | null;
	targetSysMax?: number | null;
	targetDiaMin?: number | null;
	targetDiaMax?: number | null;
	lowLabel?: string;
	highLabel?: string;
	yesLabel?: string;
	noLabel?: string;
};

export type MonitoringMedicineMeta = {
	dose?: string;
	frequency?: string;
	mealTiming?: string;
	schedule?: string;
};

export type MonitoringFormula = {
	templateId: string;
	cadence: MonitoringCadence;
	targetPerWeek?: number;
	slots: MonitoringSlot[];
	metrics: MonitoringMetric[];
	medicine?: MonitoringMedicineMeta;
};

export type BpReading = { sys: number; dia: number };
export type MonitoringReadingValue = number | boolean | BpReading;
export type MonitoringReadings = Record<string, MonitoringReadingValue>;

export type MonitoringPlanRecord = {
	id: number;
	patient_id: number;
	consultation_id: number | null;
	order_id: number | null;
	task_id: number | null;
	doctor_id: number | null;
	doctor_name?: string | null;
	consultation_uid?: string | null;
	consultation_code?: string | null;
	task_uid?: string | null;
	order_uid?: string | null;
	source: 'ordered' | 'self' | string;
	status: 'active' | 'paused' | 'completed' | string;
	title: string;
	instructions: string | null;
	formula: MonitoringFormula;
	starts_on: Date | string;
	ends_on: Date | string | null;
	created_at: Date | string;
	completed_at: Date | string | null;
	eyes_only?: boolean;
};

export type MonitoringEntryRecord = {
	id: number;
	plan_id: number;
	patient_id: number;
	recorded_at: Date | string;
	recorded_date: Date | string;
	slot_id: string | null;
	slot_label: string | null;
	readings: MonitoringReadings;
	note: string | null;
	created_at: Date | string;
};

export type MonitoringPreset = {
	id: string;
	name: string;
	short: string;
	icon: string;
	defaultTitle: string;
	defaultInstructions: string;
	defaultDays: number | null;
	formula: MonitoringFormula;
};

export const SLOT_PALETTE = [
	'#26487a', // deep clinical navy
	'#17605a', // clinic teal
	'#b45309', // warm amber
	'#7c3aed', // muted violet
	'#be123c', // clinical rose
	'#0369a1' // slate sky
] as const;

export const SLOT_SHAPES = ['circle', 'diamond', 'square', 'triangle', 'ring', 'cross'] as const;

export const SUGGESTED_SLOTS = [
	{ id: 'morning', label: 'Morning', hint: 'Before breakfast or resting' },
	{ id: 'midday', label: 'Midday', hint: 'Middle of the day' },
	{ id: 'after_exercise', label: 'After exercise', hint: 'After cooldown' },
	{ id: 'evening', label: 'Evening', hint: 'Before dinner or bed' },
	{ id: 'fasting', label: 'Fasting', hint: 'Before first meal' },
	{ id: 'before_meal', label: 'Before meal', hint: 'Pre-prandial' },
	{ id: 'after_meal', label: 'After meal', hint: '2 hours post-meal' },
	{ id: 'afternoon', label: 'Afternoon', hint: 'Midday check' },
	{ id: 'bedtime', label: 'Bedtime', hint: 'Before sleep' },
	{ id: 'daily_session', label: 'Daily session', hint: 'Once per day' }
] as const;

export const MEDICINE_FREQUENCY_OPTIONS = [
	{
		label: 'Once a day',
		slots: [{ id: 'morning', label: 'Morning', hint: 'Daily dose' }]
	},
	{
		label: 'Twice a day',
		slots: [
			{ id: 'morning', label: 'Morning', hint: 'First dose' },
			{ id: 'evening', label: 'Evening', hint: 'Second dose' }
		]
	},
	{
		label: '3 times a day',
		slots: [
			{ id: 'morning', label: 'Morning', hint: 'Morning dose' },
			{ id: 'midday', label: 'Midday', hint: 'Midday dose' },
			{ id: 'evening', label: 'Evening', hint: 'Evening dose' }
		]
	},
	{
		label: '4 times a day',
		slots: [
			{ id: 'morning', label: 'Morning', hint: '1st dose' },
			{ id: 'midday', label: 'Midday', hint: '2nd dose' },
			{ id: 'afternoon', label: 'Afternoon', hint: '3rd dose' },
			{ id: 'evening', label: 'Evening', hint: '4th dose' }
		]
	},
	{
		label: 'At bedtime',
		slots: [{ id: 'bedtime', label: 'Bedtime', hint: 'Before sleep' }]
	}
] as const;

export const MEDICINE_MEAL_OPTIONS = [
	'Before food',
	'After food',
	'With food',
	'Without food',
	'With or without food'
] as const;

export const DURATION_PRESETS = [
	{ label: '5 days', days: 5 },
	{ label: '7 days', days: 7 },
	{ label: '14 days', days: 14 },
	{ label: '30 days', days: 30 },
	{ label: 'Ongoing', days: null }
] as const;

export function slotColorAt(index: number) {
	return SLOT_PALETTE[index % SLOT_PALETTE.length];
}

export function slugifyKey(label: string, fallback = 'item') {
	const clean = label
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 32);
	return clean || fallback;
}

export const MONITORING_PRESETS: MonitoringPreset[] = [
	{
		id: 'bp_hr',
		name: 'Blood pressure & heart rate',
		short: 'BP & HR',
		icon: 'monitor_heart',
		defaultTitle: 'Monitor blood pressure & heart rate',
		defaultInstructions: 'Sit quietly for 5 minutes with arm supported at heart level before each cuff reading.',
		defaultDays: 14,
		formula: {
			templateId: 'bp_hr',
			cadence: 'daily',
			slots: [
				{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0], hint: 'Seated after waking' },
				{ id: 'after_exercise', label: 'After exercise', color: SLOT_PALETTE[1], hint: '5–10 min post-cooldown' },
				{ id: 'evening', label: 'Evening', color: SLOT_PALETTE[2], hint: 'Before dinner or bed' }
			],
			metrics: [
				{
					key: 'bp',
					label: 'Blood pressure',
					kind: 'bp',
					unit: 'mmHg',
					targetSysMin: 90,
					targetSysMax: 125,
					targetDiaMin: 60,
					targetDiaMax: 80
				},
				{
					key: 'hr',
					label: 'Heart rate',
					kind: 'number',
					unit: 'bpm',
					step: 1,
					min: 30,
					max: 240,
					targetMin: 55,
					targetMax: 100
				}
			]
		}
	},
	{
		id: 'medicine',
		name: 'Medicine schedule',
		short: 'Medicine',
		icon: 'medication',
		defaultTitle: '',
		defaultInstructions: 'e.g. Take with a glass of water, 30 minutes before eating.',
		defaultDays: 7,
		formula: {
			templateId: 'medicine',
			cadence: 'daily',
			slots: [
				{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0], hint: 'Morning dose' },
				{ id: 'midday', label: 'Midday', color: SLOT_PALETTE[1], hint: 'Midday dose' },
				{ id: 'evening', label: 'Evening', color: SLOT_PALETTE[2], hint: 'Evening dose' }
			],
			metrics: [
				{
					key: 'taken',
					label: 'Dose taken',
					kind: 'boolean',
					yesLabel: 'Taken',
					noLabel: 'Skipped'
				}
			],
			medicine: {
				dose: '1 tab',
				frequency: '3 times a day',
				mealTiming: 'Before food',
				schedule: '1 tab 3 times a day before food'
			}
		}
	},
	{
		id: 'glucose',
		name: 'Blood glucose log',
		short: 'Glucose',
		icon: 'bloodtype',
		defaultTitle: 'Track blood glucose',
		defaultInstructions: 'Log fasting morning reading, 2 hours after your main meal, and before bedtime.',
		defaultDays: 14,
		formula: {
			templateId: 'glucose',
			cadence: 'daily',
			slots: [
				{ id: 'fasting', label: 'Fasting', color: SLOT_PALETTE[0], hint: 'Before breakfast' },
				{ id: 'after_meal', label: 'After meal', color: SLOT_PALETTE[1], hint: '2 hours post-meal' },
				{ id: 'bedtime', label: 'Bedtime', color: SLOT_PALETTE[2], hint: 'Before sleep' }
			],
			metrics: [
				{
					key: 'glucose',
					label: 'Blood glucose',
					kind: 'number',
					unit: 'mg/dL',
					step: 1,
					min: 20,
					max: 600,
					targetMin: 70,
					targetMax: 140
				}
			]
		}
	},
	{
		id: 'temperature',
		name: 'Fever & temperature',
		short: 'Temperature',
		icon: 'device_thermostat',
		defaultTitle: 'Monitor body temperature',
		defaultInstructions: 'Record oral or forehead temperature and note any fever-reducing medicine taken.',
		defaultDays: 7,
		formula: {
			templateId: 'temperature',
			cadence: 'daily',
			slots: [
				{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0] },
				{ id: 'afternoon', label: 'Afternoon', color: SLOT_PALETTE[1] },
				{ id: 'evening', label: 'Evening', color: SLOT_PALETTE[2] }
			],
			metrics: [
				{
					key: 'temp',
					label: 'Temperature',
					kind: 'number',
					unit: '°C',
					step: 0.1,
					min: 34,
					max: 43,
					targetMin: 36.1,
					targetMax: 37.5
				}
			]
		}
	},
	{
		id: 'pain',
		name: 'Pain & symptom diary',
		short: 'Pain / Symptom',
		icon: 'sentiment_stressed',
		defaultTitle: 'Daily pain & symptom log',
		defaultInstructions: 'Rate intensity from 0 (none) to 10 (worst) and note whether relief measures helped.',
		defaultDays: 14,
		formula: {
			templateId: 'pain',
			cadence: 'daily',
			slots: [
				{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0] },
				{ id: 'afternoon', label: 'Afternoon', color: SLOT_PALETTE[1] },
				{ id: 'evening', label: 'Evening', color: SLOT_PALETTE[2] }
			],
			metrics: [
				{
					key: 'pain',
					label: 'Pain level',
					kind: 'scale',
					min: 0,
					max: 10,
					lowLabel: 'None',
					highLabel: 'Severe',
					targetMax: 3
				},
				{
					key: 'relief',
					label: 'Relief measure used',
					kind: 'boolean',
					yesLabel: 'Yes',
					noLabel: 'No'
				}
			]
		}
	},
	{
		id: 'weight',
		name: 'Weight & fluid balance',
		short: 'Weight',
		icon: 'monitor_weight',
		defaultTitle: 'Daily weight & swelling check',
		defaultInstructions: 'Weigh yourself each morning after using the restroom and before eating.',
		defaultDays: 30,
		formula: {
			templateId: 'weight',
			cadence: 'daily',
			slots: [{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0], hint: 'Before breakfast' }],
			metrics: [
				{
					key: 'weight',
					label: 'Body weight',
					kind: 'number',
					unit: 'kg',
					step: 0.1,
					min: 10,
					max: 300,
					targetMin: null,
					targetMax: null
				},
				{
					key: 'swelling',
					label: 'Ankle / fluid swelling',
					kind: 'scale',
					min: 0,
					max: 10,
					lowLabel: 'None',
					highLabel: 'Marked',
					targetMax: 2
				}
			]
		}
	},
	{
		id: 'respiratory',
		name: 'Peak flow & oxygen',
		short: 'Peak Flow & SpO₂',
		icon: 'pulmonology',
		defaultTitle: 'Peak flow & oxygen monitoring',
		defaultInstructions: 'Log the best of three peak flow blows and resting pulse oximetry reading.',
		defaultDays: 14,
		formula: {
			templateId: 'respiratory',
			cadence: 'daily',
			slots: [
				{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0] },
				{ id: 'evening', label: 'Evening', color: SLOT_PALETTE[2] }
			],
			metrics: [
				{
					key: 'peak_flow',
					label: 'Peak flow',
					kind: 'number',
					unit: 'L/min',
					step: 5,
					min: 50,
					max: 900,
					targetMin: 400,
					targetMax: null
				},
				{
					key: 'spo2',
					label: 'Oxygen saturation (SpO₂)',
					kind: 'number',
					unit: '%',
					step: 1,
					min: 50,
					max: 100,
					targetMin: 95,
					targetMax: 100
				}
			]
		}
	},
	{
		id: 'rehab',
		name: 'Rehab & exercise routine',
		short: 'Rehab / Exercise',
		icon: 'exercise',
		defaultTitle: 'Follow daily rehab routine',
		defaultInstructions: 'Log each completed session, total minutes, and any discomfort during movement.',
		defaultDays: 30,
		formula: {
			templateId: 'rehab',
			cadence: 'daily',
			slots: [{ id: 'daily_session', label: 'Daily session', color: SLOT_PALETTE[1] }],
			metrics: [
				{
					key: 'completed',
					label: 'Session completed',
					kind: 'boolean',
					yesLabel: 'Done',
					noLabel: 'Skipped'
				},
				{
					key: 'minutes',
					label: 'Duration',
					kind: 'number',
					unit: 'min',
					step: 5,
					min: 0,
					max: 300,
					targetMin: 20,
					targetMax: null
				},
				{
					key: 'discomfort',
					label: 'Discomfort',
					kind: 'scale',
					min: 0,
					max: 10,
					lowLabel: 'None',
					highLabel: 'Severe',
					targetMax: 3
				}
			]
		}
	},
	{
		id: 'custom',
		name: 'Custom monitoring plan',
		short: 'Custom',
		icon: 'tune',
		defaultTitle: '',
		defaultInstructions: '',
		defaultDays: 14,
		formula: {
			templateId: 'custom',
			cadence: 'daily',
			slots: [{ id: 'morning', label: 'Morning', color: SLOT_PALETTE[0] }],
			metrics: [
				{
					key: 'reading',
					label: 'Measurement',
					kind: 'number',
					unit: '',
					step: 1,
					targetMin: null,
					targetMax: null
				}
			]
		}
	}
];

export function presetById(id: string) {
	return MONITORING_PRESETS.find((item) => item.id === id) ?? MONITORING_PRESETS[0];
}

export function isMedicinePlan(formula: Pick<MonitoringFormula, 'templateId'> | null | undefined) {
	return formula?.templateId === 'medicine';
}

export function buildMedicineSchedule(medicine: MonitoringMedicineMeta | null | undefined) {
	if (!medicine) return '';
	const parts = [
		medicine.dose?.trim(),
		medicine.frequency?.trim()?.toLowerCase(),
		medicine.mealTiming?.trim()?.toLowerCase()
	].filter(Boolean);
	return parts.join(' ');
}

export function formatMedicineSchedule(medicine: MonitoringMedicineMeta | null | undefined) {
	if (!medicine) return '';
	const explicit = medicine.schedule?.trim();
	if (explicit) return explicit;
	return buildMedicineSchedule(medicine);
}

export function formatDateRange(startsOn?: Date | string | null, endsOn?: Date | string | null) {
	const start = isoDate(startsOn);
	const end = isoDate(endsOn);
	if (start && end) {
		if (start === end) return formatDate(start);
		return `${formatDate(start)} – ${formatDate(end)}`;
	}
	if (start) return `From ${formatDate(start)} · Ongoing`;
	if (end) return `Until ${formatDate(end)}`;
	return '';
}

export function monitoringPlanActiveOn(
	plan: Pick<MonitoringPlanRecord, 'status' | 'starts_on' | 'ends_on'>,
	day: string
) {
	if (plan.status !== 'active') return false;
	const start = isoDate(plan.starts_on);
	const end = isoDate(plan.ends_on);
	if (start && start > day) return false;
	if (end && end < day) return false;
	return true;
}

export function cloneFormula(formula: MonitoringFormula): MonitoringFormula {
	return {
		templateId: formula.templateId,
		cadence: formula.cadence,
		targetPerWeek: formula.targetPerWeek,
		slots: formula.slots.map((slot) => ({ ...slot })),
		metrics: formula.metrics.map((metric) => ({ ...metric })),
		...(formula.medicine ? { medicine: { ...formula.medicine } } : {})
	};
}

function optionalFinite(value: unknown): number | null {
	if (value === null || value === undefined || value === '') return null;
	const num = Number(value);
	return Number.isFinite(num) ? num : null;
}

export function parseMonitoringFormula(raw: unknown): MonitoringFormula | null {
	let source = raw;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			return null;
		}
	}
	if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
	const obj = source as Record<string, unknown>;
	const cadence: MonitoringCadence =
		obj.cadence === 'weekly' || obj.cadence === 'as_needed' ? obj.cadence : 'daily';
	const templateId = typeof obj.templateId === 'string' ? obj.templateId.slice(0, 40) : 'custom';
	const rawSlots = Array.isArray(obj.slots) ? obj.slots : [];
	const usedSlotIds = new Set<string>();
	const slots: MonitoringSlot[] = [];
	for (const [index, entry] of rawSlots.entries()) {
		if (!entry || typeof entry !== 'object') continue;
		const item = entry as Record<string, unknown>;
		const label = String(item.label ?? '').trim().slice(0, 40);
		if (!label) continue;
		let id = slugifyKey(String(item.id ?? label), `slot_${index + 1}`);
		while (usedSlotIds.has(id)) id = `${id}_${index + 1}`;
		usedSlotIds.add(id);
		const color =
			typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color)
				? item.color
				: slotColorAt(slots.length);
		const hint = typeof item.hint === 'string' && item.hint.trim() ? item.hint.trim().slice(0, 80) : undefined;
		slots.push({ id, label, color, hint });
		if (slots.length >= 6) break;
	}

	const rawMetrics = Array.isArray(obj.metrics) ? obj.metrics : [];
	const usedKeys = new Set<string>();
	const metrics: MonitoringMetric[] = [];
	for (const [index, entry] of rawMetrics.entries()) {
		if (!entry || typeof entry !== 'object') continue;
		const item = entry as Record<string, unknown>;
		const kind = item.kind;
		if (kind !== 'bp' && kind !== 'number' && kind !== 'scale' && kind !== 'boolean') continue;
		const label = String(item.label ?? '').trim().slice(0, 60);
		if (!label) continue;
		let key = slugifyKey(String(item.key ?? label), `metric_${index + 1}`);
		while (usedKeys.has(key)) key = `${key}_${index + 1}`;
		usedKeys.add(key);

		const metric: MonitoringMetric = { key, label, kind };
		if (kind === 'bp') {
			metric.unit = 'mmHg';
			metric.targetSysMin = optionalFinite(item.targetSysMin);
			metric.targetSysMax = optionalFinite(item.targetSysMax);
			metric.targetDiaMin = optionalFinite(item.targetDiaMin);
			metric.targetDiaMax = optionalFinite(item.targetDiaMax);
		} else if (kind === 'number') {
			metric.unit = String(item.unit ?? '').trim().slice(0, 20);
			const step = optionalFinite(item.step);
			metric.step = step && step > 0 ? step : 1;
			const min = optionalFinite(item.min);
			const max = optionalFinite(item.max);
			if (min != null) metric.min = min;
			if (max != null) metric.max = max;
			metric.targetMin = optionalFinite(item.targetMin);
			metric.targetMax = optionalFinite(item.targetMax);
		} else if (kind === 'scale') {
			const min = optionalFinite(item.min);
			const max = optionalFinite(item.max);
			metric.min = min != null ? Math.max(0, Math.min(10, Math.round(min))) : 0;
			metric.max = max != null ? Math.max(metric.min + 1, Math.min(10, Math.round(max))) : 10;
			metric.lowLabel = String(item.lowLabel ?? 'Low').trim().slice(0, 24) || 'Low';
			metric.highLabel = String(item.highLabel ?? 'High').trim().slice(0, 24) || 'High';
			metric.targetMax = optionalFinite(item.targetMax);
		} else if (kind === 'boolean') {
			metric.yesLabel = String(item.yesLabel ?? 'Done').trim().slice(0, 24) || 'Done';
			metric.noLabel = String(item.noLabel ?? 'Skipped').trim().slice(0, 24) || 'Skipped';
		}
		metrics.push(metric);
		if (metrics.length >= 6) break;
	}
	if (!metrics.length) return null;

	const targetPerWeekRaw = optionalFinite(obj.targetPerWeek);
	const targetPerWeek =
		cadence === 'weekly'
			? Math.max(1, Math.min(7, Math.round(targetPerWeekRaw ?? 3)))
			: undefined;

	let medicine: MonitoringMedicineMeta | undefined;
	if (obj.medicine && typeof obj.medicine === 'object' && !Array.isArray(obj.medicine)) {
		const rawMed = obj.medicine as Record<string, unknown>;
		const dose = typeof rawMed.dose === 'string' ? rawMed.dose.trim().slice(0, 60) : '';
		const frequency = typeof rawMed.frequency === 'string' ? rawMed.frequency.trim().slice(0, 60) : '';
		const mealTiming = typeof rawMed.mealTiming === 'string' ? rawMed.mealTiming.trim().slice(0, 60) : '';
		const schedule = typeof rawMed.schedule === 'string' ? rawMed.schedule.trim().slice(0, 160) : '';
		if (dose || frequency || mealTiming || schedule) {
			medicine = {
				...(dose ? { dose } : {}),
				...(frequency ? { frequency } : {}),
				...(mealTiming ? { mealTiming } : {}),
				...(schedule ? { schedule } : {})
			};
		}
	}

	return { templateId, cadence, targetPerWeek, slots, metrics, ...(medicine ? { medicine } : {}) };
}

export function isBpReading(value: unknown): value is BpReading {
	if (!value || typeof value !== 'object') return false;
	const row = value as { sys?: unknown; dia?: unknown };
	return typeof row.sys === 'number' && Number.isFinite(row.sys) && typeof row.dia === 'number' && Number.isFinite(row.dia);
}

export function parseMonitoringReadings(raw: unknown): MonitoringReadings {
	let source = raw;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			return {};
		}
	}
	if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
	const out: MonitoringReadings = {};
	for (const [key, value] of Object.entries(source)) {
		if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
		else if (typeof value === 'boolean') out[key] = value;
		else if (isBpReading(value)) out[key] = { sys: value.sys, dia: value.dia };
	}
	return out;
}

function validDate(value: string) {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`));
}

export function readMonitoringPlanForm(data: FormData, today: string) {
	const title = String(data.get('title') ?? '').replace(/\s+/g, ' ').trim();
	const instructions = String(data.get('instructions') ?? '').trim();
	const startsRaw = String(data.get('starts_on') ?? '').trim() || today;
	const endsRaw = String(data.get('ends_on') ?? '').trim();
	const formulaRaw = String(data.get('formula_json') ?? '').trim();

	if (!title) return { error: 'Give this monitoring plan a clear title.' };
	if (title.length > 120) return { error: 'Keep the title to 120 characters or fewer.' };
	if (instructions.length > 500) return { error: 'Keep instructions to 500 characters or fewer.' };
	if (!validDate(startsRaw)) return { error: 'Choose a valid start date.' };
	let endsOn: string | null = null;
	if (endsRaw) {
		if (!validDate(endsRaw)) return { error: 'Choose a valid end date.' };
		if (endsRaw < startsRaw) return { error: 'End date must be on or after the start date.' };
		endsOn = endsRaw;
	}
	const formula = parseMonitoringFormula(formulaRaw);
	if (!formula) return { error: 'Add at least one measurement to track.' };
	if (formula.cadence === 'daily' && formula.slots.length === 0) {
		return { error: 'Choose at least one check-in time or situation, or switch to As needed.' };
	}

	return {
		value: {
			title,
			instructions: instructions || null,
			startsOn: startsRaw,
			endsOn,
			formula
		}
	};
}

export function readMonitoringEntryForm(
	data: FormData,
	formula: MonitoringFormula,
	fallbackDate: string,
	fallbackStamp: string
) {
	const slotIdRaw = String(data.get('slot_id') ?? '').trim();
	const customSlotLabel = String(data.get('slot_label') ?? '').trim().slice(0, 40);
	const matchedSlot = formula.slots.find((slot) => slot.id === slotIdRaw) ?? null;
	const slotId = matchedSlot ? matchedSlot.id : slotIdRaw ? slugifyKey(slotIdRaw, 'extra') : null;
	const slotLabel = matchedSlot?.label ?? (customSlotLabel || (slotId ? 'Extra check-in' : null));

	const recordedDateInput = String(data.get('recorded_date') ?? '').trim();
	const recordedTimeInput = String(data.get('recorded_time') ?? '').trim();
	const recordedAtInput = String(data.get('recorded_at') ?? '').trim();
	let recordedAt = fallbackStamp;
	let recordedDate = fallbackDate;
	if (recordedDateInput) {
		if (!validDate(recordedDateInput)) {
			return { error: 'Enter a valid date for this reading.' };
		}
		recordedDate = recordedDateInput;
		if (recordedTimeInput) {
			if (!/^\d{2}:\d{2}(:\d{2})?$/.test(recordedTimeInput)) {
				return { error: 'Enter a valid time for this reading.' };
			}
			const fullTime = recordedTimeInput.length === 5 ? `${recordedTimeInput}:00` : recordedTimeInput;
			recordedAt = `${recordedDateInput} ${fullTime}`;
		} else {
			const fallbackTime = fallbackStamp.slice(11, 19) || '12:00:00';
			recordedAt = `${recordedDateInput} ${fallbackTime}`;
		}
	} else if (recordedAtInput) {
		const normalized = recordedAtInput.replace('T', ' ');
		if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized)) {
			recordedAt = normalized.length === 16 ? `${normalized}:00` : normalized;
			recordedDate = recordedAt.slice(0, 10);
		} else if (validDate(recordedAtInput)) {
			recordedDate = recordedAtInput;
			recordedAt = `${recordedAtInput} 12:00:00`;
		} else {
			return { error: 'Enter a valid date and time for this reading.' };
		}
	}

	const readings: MonitoringReadings = {};
	let count = 0;
	for (const metric of formula.metrics) {
		if (metric.kind === 'bp') {
			const sysRaw = String(data.get(`metric_${metric.key}_sys`) ?? '').trim();
			const diaRaw = String(data.get(`metric_${metric.key}_dia`) ?? '').trim();
			if (!sysRaw && !diaRaw) continue;
			const sys = Number(sysRaw);
			const dia = Number(diaRaw);
			if (!Number.isFinite(sys) || !Number.isFinite(dia) || sys < 40 || sys > 300 || dia < 20 || dia > 200) {
				return { error: `Enter valid systolic and diastolic numbers for ${metric.label}.` };
			}
			if (dia >= sys) {
				return { error: `${metric.label}: systolic should be higher than diastolic.` };
			}
			readings[metric.key] = { sys: Math.round(sys), dia: Math.round(dia) };
			count += 1;
		} else if (metric.kind === 'number') {
			const raw = String(data.get(`metric_${metric.key}`) ?? '').trim();
			if (!raw) continue;
			const num = Number(raw);
			if (!Number.isFinite(num)) return { error: `Enter a valid number for ${metric.label}.` };
			if (metric.min != null && num < metric.min) return { error: `${metric.label} must be at least ${metric.min}.` };
			if (metric.max != null && num > metric.max) return { error: `${metric.label} must be at most ${metric.max}.` };
			readings[metric.key] = Math.round(num * 100) / 100;
			count += 1;
		} else if (metric.kind === 'scale') {
			const raw = String(data.get(`metric_${metric.key}`) ?? '').trim();
			if (!raw) continue;
			const num = Number(raw);
			const lo = metric.min ?? 0;
			const hi = metric.max ?? 10;
			if (!Number.isFinite(num) || num < lo || num > hi) {
				return { error: `${metric.label} must be between ${lo} and ${hi}.` };
			}
			readings[metric.key] = Math.round(num);
			count += 1;
		} else if (metric.kind === 'boolean') {
			const raw = String(data.get(`metric_${metric.key}`) ?? '').trim().toLowerCase();
			if (raw === 'yes' || raw === 'true' || raw === '1') {
				readings[metric.key] = true;
				count += 1;
			} else if (raw === 'no' || raw === 'false' || raw === '0') {
				readings[metric.key] = false;
				count += 1;
			}
		}
	}

	if (!count) return { error: 'Enter at least one measurement before saving.' };
	const note = String(data.get('note') ?? '').trim().slice(0, 400);

	return {
		value: {
			slotId,
			slotLabel,
			recordedAt,
			recordedDate,
			readings,
			note: note || null
		}
	};
}

export function describeMonitoringPlan(
	formula: MonitoringFormula,
	startsOn?: Date | string | null,
	endsOn?: Date | string | null
) {
	let durationText = 'Ongoing';
	const start = isoDate(startsOn);
	const end = isoDate(endsOn);
	if (start && end && end >= start) {
		const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
		const days = Math.round(ms / 86_400_000) + 1;
		durationText = `${formatDate(start)} – ${formatDate(end)} (${days} ${days === 1 ? 'day' : 'days'})`;
	} else if (start) {
		durationText = `From ${formatDate(start)} · Ongoing`;
	} else if (end) {
		durationText = `Until ${formatDate(end)}`;
	}

	if (isMedicinePlan(formula)) {
		const medSchedule = formatMedicineSchedule(formula.medicine);
		const slotNames = formula.slots.map((slot) => slot.label).join(', ');
		const fallbackCadence =
			formula.cadence === 'daily' && formula.slots.length
				? `${formula.slots.length}× daily (${slotNames})`
				: formula.cadence === 'weekly'
					? `${formula.targetPerWeek ?? 3}× weekly`
					: 'As needed';
		return [medSchedule || fallbackCadence, slotNames && medSchedule ? slotNames : '', durationText]
			.filter(Boolean)
			.join(' · ');
	}

	const metricNames = formula.metrics
		.map((metric) => (metric.unit ? `${metric.label} (${metric.unit})` : metric.label))
		.join(' & ');

	let cadenceText = 'As needed';
	if (formula.cadence === 'daily') {
		const n = formula.slots.length;
		const slotNames = formula.slots.map((slot) => slot.label).join(', ');
		cadenceText =
			n === 0
				? 'Daily (choose check-in times above)'
				: n === 1
					? `Once daily (${slotNames})`
					: `${n}× daily (${slotNames})`;
	} else if (formula.cadence === 'weekly') {
		const perWeek = formula.targetPerWeek ?? 3;
		const slotNames = formula.slots.map((slot) => slot.label).join(', ');
		cadenceText = slotNames ? `${perWeek}× weekly (${slotNames})` : `${perWeek}× weekly`;
	} else if (formula.slots.length) {
		cadenceText = `As needed (${formula.slots.map((slot) => slot.label).join(', ')})`;
	}

	return [metricNames, cadenceText, durationText].filter(Boolean).join(' · ');
}

export function formatReading(metric: MonitoringMetric, value: MonitoringReadingValue | undefined) {
	if (value === undefined) return '—';
	if (metric.kind === 'bp' && isBpReading(value)) {
		return `${value.sys}/${value.dia} mmHg`;
	}
	if (metric.kind === 'number' && typeof value === 'number') {
		return metric.unit ? `${value} ${metric.unit}` : String(value);
	}
	if (metric.kind === 'scale' && typeof value === 'number') {
		return `${value}/${metric.max ?? 10}`;
	}
	if (metric.kind === 'boolean' && typeof value === 'boolean') {
		return value ? (metric.yesLabel ?? 'Done') : (metric.noLabel ?? 'Skipped');
	}
	return '—';
}

export function formatEntrySummary(formula: MonitoringFormula, readings: MonitoringReadings) {
	return formula.metrics
		.map((metric) => {
			const val = readings[metric.key];
			if (val === undefined) return '';
			if (metric.kind === 'bp' && isBpReading(val)) return `${val.sys}/${val.dia} mmHg`;
			if (metric.kind === 'number' && typeof val === 'number') return metric.unit ? `${val} ${metric.unit}` : `${metric.label} ${val}`;
			if (metric.kind === 'scale' && typeof val === 'number') return `${metric.label} ${val}/${metric.max ?? 10}`;
			if (metric.kind === 'boolean' && typeof val === 'boolean') return `${metric.label}: ${val ? (metric.yesLabel ?? 'Done') : (metric.noLabel ?? 'Skipped')}`;
			return '';
		})
		.filter(Boolean)
		.join(' · ');
}

export function isReadingInTarget(metric: MonitoringMetric, value: MonitoringReadingValue | undefined): boolean | null {
	if (value === undefined) return null;
	if (metric.kind === 'bp' && isBpReading(value)) {
		const hasSys = metric.targetSysMin != null || metric.targetSysMax != null;
		const hasDia = metric.targetDiaMin != null || metric.targetDiaMax != null;
		if (!hasSys && !hasDia) return null;
		const sysOk =
			(metric.targetSysMin == null || value.sys >= metric.targetSysMin) &&
			(metric.targetSysMax == null || value.sys <= metric.targetSysMax);
		const diaOk =
			(metric.targetDiaMin == null || value.dia >= metric.targetDiaMin) &&
			(metric.targetDiaMax == null || value.dia <= metric.targetDiaMax);
		return sysOk && diaOk;
	}
	if (metric.kind === 'number' && typeof value === 'number') {
		if (metric.targetMin == null && metric.targetMax == null) return null;
		return (
			(metric.targetMin == null || value >= metric.targetMin) &&
			(metric.targetMax == null || value <= metric.targetMax)
		);
	}
	if (metric.kind === 'scale' && typeof value === 'number') {
		if (metric.targetMax == null) return null;
		return value <= metric.targetMax;
	}
	if (metric.kind === 'boolean' && typeof value === 'boolean') {
		return value;
	}
	return null;
}

export function normalRangeLabel(metric: MonitoringMetric) {
	if (metric.kind === 'bp') {
		const sys =
			metric.targetSysMin != null && metric.targetSysMax != null
				? `${metric.targetSysMin}–${metric.targetSysMax}`
				: metric.targetSysMax != null
					? `≤${metric.targetSysMax}`
					: '';
		const dia =
			metric.targetDiaMin != null && metric.targetDiaMax != null
				? `${metric.targetDiaMin}–${metric.targetDiaMax}`
				: metric.targetDiaMax != null
					? `≤${metric.targetDiaMax}`
					: '';
		if (sys && dia) return `Normal range ${sys} / ${dia} mmHg`;
		if (sys) return `Normal range sys ${sys} mmHg`;
		return '';
	}
	if (metric.kind === 'number') {
		const unit = metric.unit ? ` ${metric.unit}` : '';
		if (metric.targetMin != null && metric.targetMax != null) return `Normal range ${metric.targetMin}–${metric.targetMax}${unit}`;
		if (metric.targetMin != null) return `Normal range ≥${metric.targetMin}${unit}`;
		if (metric.targetMax != null) return `Normal range ≤${metric.targetMax}${unit}`;
		return '';
	}
	if (metric.kind === 'scale' && metric.targetMax != null) {
		return `Normal range ≤${metric.targetMax}/${metric.max ?? 10}`;
	}
	return '';
}

export const targetLabel = normalRangeLabel;

export type TimeRangeKey = 'plan' | '7d' | '14d' | '30d' | 'all';

export function buildDateWindow(
	range: TimeRangeKey,
	entryDates: string[],
	today: string,
	planRanges: { starts_on: Date | string; ends_on: Date | string | null }[] = []
) {
	const starts = planRanges.map((plan) => isoDate(plan.starts_on)).filter(Boolean).sort();
	const ends = planRanges.map((plan) => isoDate(plan.ends_on)).filter(Boolean).sort();
	const hasOngoing = planRanges.some((plan) => !isoDate(plan.ends_on));
	const sortedEntries = [...entryDates].filter(Boolean).sort();
	const earliestEntry = sortedEntries[0] ?? '';
	const latestEntry = sortedEntries.at(-1) ?? '';

	if (range === 'plan' && starts.length) {
		const startIso = starts[0];
		let endIso = ends.at(-1) ?? '';
		if (!endIso || hasOngoing) {
			const candidates = [endIso, today, latestEntry, startIso].filter(Boolean).sort();
			endIso = candidates.at(-1) ?? today;
		}
		if (endIso < startIso) endIso = startIso;
		return enumerateDays(startIso, endIso);
	}

	if (range === 'all') {
		const startCandidates = [starts[0], earliestEntry].filter(Boolean).sort();
		const endCandidates = [ends.at(-1), latestEntry, today].filter(Boolean).sort();
		const endIso = endCandidates.at(-1) ?? today;
		const earliest = startCandidates[0] && startCandidates[0] <= endIso ? startCandidates[0] : addDays(endIso, -6);
		return enumerateDays(earliest, endIso);
	}

	const span = range === '7d' ? 6 : range === '14d' ? 13 : 29;
	return enumerateDays(addDays(today, -span), today);
}

export function enumerateDays(startIso: string, endIso: string) {
	const days: string[] = [];
	const start = Date.parse(`${startIso}T00:00:00Z`);
	const end = Date.parse(`${endIso}T00:00:00Z`);
	if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [endIso];
	const count = Math.min(366, Math.round((end - start) / 86_400_000) + 1);
	for (let i = 0; i < count; i += 1) {
		days.push(addDays(startIso, i));
	}
	return days;
}

export function entryIsoDate(entry: Pick<MonitoringEntryRecord, 'recorded_date' | 'recorded_at'>) {
	return isoDate(entry.recorded_date) || isoDate(entry.recorded_at);
}

export function entryTimeMs(entry: Pick<MonitoringEntryRecord, 'recorded_at' | 'recorded_date'>) {
	if (entry.recorded_at) {
		const ms = asDate(entry.recorded_at).getTime();
		if (!Number.isNaN(ms)) return ms;
	}
	const day = isoDate(entry.recorded_date);
	return day ? asDate(`${day} 12:00:00`).getTime() : 0;
}

export type SlotMetricStat = {
	slotId: string;
	label: string;
	color: string;
	count: number;
	meanText: string;
	rangeText: string;
	meanNum: number | null;
	minNum: number | null;
	maxNum: number | null;
	meanSys?: number | null;
	meanDia?: number | null;
	minSys?: number | null;
	maxSys?: number | null;
	minDia?: number | null;
	maxDia?: number | null;
};

export type MetricSummary = {
	count: number;
	latestText: string;
	meanText: string;
	rangeText: string;
	inTargetPct: number | null;
	slotStats: SlotMetricStat[];
};

export function summarizeMetric(
	metric: MonitoringMetric,
	entries: MonitoringEntryRecord[],
	slots: MonitoringSlot[]
): MetricSummary {
	const matching = entries
		.filter((entry) => entry.readings[metric.key] !== undefined)
		.sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
	if (!matching.length) {
		return { count: 0, latestText: '—', meanText: '—', rangeText: '—', inTargetPct: null, slotStats: [] };
	}

	const latest = matching.at(-1)!;
	const latestText = formatReading(metric, latest.readings[metric.key]);

	let inTargetChecked = 0;
	let inTargetPassed = 0;
	for (const entry of matching) {
		const ok = isReadingInTarget(metric, entry.readings[metric.key]);
		if (ok != null) {
			inTargetChecked += 1;
			if (ok) inTargetPassed += 1;
		}
	}
	const inTargetPct = inTargetChecked > 0 ? Math.round((inTargetPassed / inTargetChecked) * 100) : null;

	const slotLookup = new Map(slots.map((slot) => [slot.id, slot]));
	const grouped = new Map<string, MonitoringEntryRecord[]>();
	for (const entry of matching) {
		const key = entry.slot_id || '_unassigned';
		const bucket = grouped.get(key) ?? [];
		bucket.push(entry);
		grouped.set(key, bucket);
	}

	const orderedSlotKeys = [
		...slots.map((slot) => slot.id).filter((id) => grouped.has(id)),
		...[...grouped.keys()].filter((id) => !slotLookup.has(id))
	];

	if (metric.kind === 'bp') {
		const values = matching.map((entry) => entry.readings[metric.key]).filter(isBpReading);
		const avgSys = Math.round(values.reduce((s, v) => s + v.sys, 0) / values.length);
		const avgDia = Math.round(values.reduce((s, v) => s + v.dia, 0) / values.length);
		const minSys = Math.min(...values.map((v) => v.sys));
		const maxSys = Math.max(...values.map((v) => v.sys));
		const minDia = Math.min(...values.map((v) => v.dia));
		const maxDia = Math.max(...values.map((v) => v.dia));
		const slotStats: SlotMetricStat[] = orderedSlotKeys.map((key, index) => {
			const bucket = (grouped.get(key) ?? []).map((e) => e.readings[metric.key]).filter(isBpReading);
			const meta = slotLookup.get(key);
			const sMean = Math.round(bucket.reduce((s, v) => s + v.sys, 0) / bucket.length);
			const dMean = Math.round(bucket.reduce((s, v) => s + v.dia, 0) / bucket.length);
			const sMin = Math.min(...bucket.map((v) => v.sys));
			const sMax = Math.max(...bucket.map((v) => v.sys));
			const dMin = Math.min(...bucket.map((v) => v.dia));
			const dMax = Math.max(...bucket.map((v) => v.dia));
			return {
				slotId: key,
				label: meta?.label ?? (grouped.get(key)?.[0]?.slot_label || 'Other'),
				color: meta?.color ?? slotColorAt(index),
				count: bucket.length,
				meanText: `${sMean}/${dMean}`,
				rangeText: `${sMin}–${sMax} / ${dMin}–${dMax}`,
				meanNum: sMean,
				minNum: sMin,
				maxNum: sMax,
				meanSys: sMean,
				meanDia: dMean,
				minSys: sMin,
				maxSys: sMax,
				minDia: dMin,
				maxDia: dMax
			};
		});
		return {
			count: values.length,
			latestText,
			meanText: `${avgSys}/${avgDia} mmHg`,
			rangeText: `${minSys}–${maxSys} / ${minDia}–${maxDia}`,
			inTargetPct,
			slotStats
		};
	}

	if (metric.kind === 'boolean') {
		const values = matching.map((entry) => Boolean(entry.readings[metric.key]));
		const yesCount = values.filter(Boolean).length;
		const pct = Math.round((yesCount / values.length) * 100);
		const slotStats: SlotMetricStat[] = orderedSlotKeys.map((key, index) => {
			const bucket = (grouped.get(key) ?? []).map((e) => Boolean(e.readings[metric.key]));
			const meta = slotLookup.get(key);
			const slotPct = Math.round((bucket.filter(Boolean).length / bucket.length) * 100);
			return {
				slotId: key,
				label: meta?.label ?? (grouped.get(key)?.[0]?.slot_label || 'Other'),
				color: meta?.color ?? slotColorAt(index),
				count: bucket.length,
				meanText: `${slotPct}%`,
				rangeText: `${bucket.filter(Boolean).length}/${bucket.length}`,
				meanNum: slotPct,
				minNum: 0,
				maxNum: 100
			};
		});
		return {
			count: values.length,
			latestText,
			meanText: `${pct}% ${metric.yesLabel ?? 'Done'}`,
			rangeText: `${yesCount} of ${values.length}`,
			inTargetPct: pct,
			slotStats
		};
	}

	const values = matching
		.map((entry) => entry.readings[metric.key])
		.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
	const decimals = metric.step != null && metric.step < 1 ? 1 : 0;
	const fmt = (n: number) => (decimals ? n.toFixed(decimals) : String(Math.round(n)));
	const mean = values.reduce((s, v) => s + v, 0) / values.length;
	const min = Math.min(...values);
	const max = Math.max(...values);
	const suffix = metric.kind === 'scale' ? `/${metric.max ?? 10}` : metric.unit ? ` ${metric.unit}` : '';

	const slotStats: SlotMetricStat[] = orderedSlotKeys.map((key, index) => {
		const bucket = (grouped.get(key) ?? [])
			.map((e) => e.readings[metric.key])
			.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
		const meta = slotLookup.get(key);
		const sMean = bucket.reduce((s, v) => s + v, 0) / bucket.length;
		const sMin = Math.min(...bucket);
		const sMax = Math.max(...bucket);
		return {
			slotId: key,
			label: meta?.label ?? (grouped.get(key)?.[0]?.slot_label || 'Other'),
			color: meta?.color ?? slotColorAt(index),
			count: bucket.length,
			meanText: `${fmt(sMean)}${suffix}`,
			rangeText: `${fmt(sMin)}–${fmt(sMax)}`,
			meanNum: sMean,
			minNum: sMin,
			maxNum: sMax
		};
	});

	return {
		count: values.length,
		latestText,
		meanText: `${fmt(mean)}${suffix}`,
		rangeText: `${fmt(min)}–${fmt(max)}${suffix}`,
		inTargetPct,
		slotStats
	};
}

export type CheckInStatus = 'taken' | 'skipped';

export function entryCompletionStatus(
	formula: MonitoringFormula,
	entry: Pick<MonitoringEntryRecord, 'readings'>
): CheckInStatus {
	const boolMetrics = formula.metrics.filter((m) => m.kind === 'boolean');
	if (!boolMetrics.length) return 'taken';
	const completionMetrics = boolMetrics.filter(
		(m) =>
			m.key === 'taken' ||
			m.key === 'done' ||
			/skip/i.test(m.noLabel ?? '') ||
			formula.metrics.length === boolMetrics.length
	);
	for (const metric of completionMetrics) {
		if (entry.readings[metric.key] === false) return 'skipped';
	}
	return 'taken';
}

export function computeAdherence(
	plan: Pick<MonitoringPlanRecord, 'formula' | 'starts_on' | 'ends_on'>,
	entries: MonitoringEntryRecord[],
	days: string[],
	today: string,
	options?: { includeToday?: boolean; slotKeys?: string[] }
) {
	const startIso = isoDate(plan.starts_on);
	const endIso = isoDate(plan.ends_on);
	const includeToday = options?.includeToday ?? true;
	const filterKeys = options?.slotKeys?.length ? new Set(options.slotKeys) : null;
	const activeSlots = filterKeys
		? plan.formula.slots.filter((slot) => filterKeys.has(slot.label.toLowerCase()))
		: plan.formula.slots;

	const byDay = new Map<string, Set<string>>();
	const statusByDay = new Map<string, Map<string, CheckInStatus>>();
	for (const entry of entries) {
		const day = entryIsoDate(entry);
		if (!day) continue;
		const slotKey = entry.slot_id || '_any';
		const set = byDay.get(day) ?? new Set<string>();
		set.add(slotKey);
		byDay.set(day, set);

		const status = entryCompletionStatus(plan.formula, entry);
		const dayMap = statusByDay.get(day) ?? new Map<string, CheckInStatus>();
		if (dayMap.get(slotKey) !== 'taken') {
			dayMap.set(slotKey, status);
		}
		statusByDay.set(day, dayMap);
	}

	let expected = 0;
	let completed = 0;
	let skipped = 0;
	let missed = 0;
	if (plan.formula.cadence === 'daily') {
		const slotIds = activeSlots.map((slot) => slot.id);
		const perDay = Math.max(1, slotIds.length);
		for (const day of days) {
			if (startIso && day < startIso) continue;
			if (day > today) continue;
			if (endIso && day > endIso) continue;
			if (day === today && !includeToday) continue;
			expected += perDay;
			const dayStatuses = statusByDay.get(day);
			if (slotIds.length) {
				for (const id of slotIds) {
					const st = dayStatuses?.get(id);
					if (st === 'taken') completed += 1;
					else if (st === 'skipped') skipped += 1;
					else missed += 1;
				}
			} else if (dayStatuses?.size) {
				const vals = [...dayStatuses.values()];
				if (vals.includes('taken')) completed += 1;
				else skipped += 1;
			} else {
				missed += 1;
			}
		}
	} else if (plan.formula.cadence === 'weekly') {
		const activeDays = days.filter(
			(day) => (!startIso || day >= startIso) && day <= today && (!endIso || day <= endIso)
		);
		const weeks = Math.max(1, Math.ceil(activeDays.length / 7));
		expected = weeks * (plan.formula.targetPerWeek ?? 3);
		for (const entry of entries) {
			const day = entryIsoDate(entry);
			if (!activeDays.includes(day)) continue;
			if (entryCompletionStatus(plan.formula, entry) === 'skipped') skipped += 1;
			else completed += 1;
		}
		missed = Math.max(0, expected - completed - skipped);
	} else {
		for (const entry of entries) {
			if (!days.includes(entryIsoDate(entry))) continue;
			if (entryCompletionStatus(plan.formula, entry) === 'skipped') skipped += 1;
			else completed += 1;
		}
		expected = 0;
		missed = 0;
	}

	const rate = expected > 0 ? Math.min(100, Math.round((completed / expected) * 100)) : null;
	return { completed, skipped, missed, expected, rate, byDay, statusByDay };
}

export type MissingDayDetail = {
	day: string;
	missingSlots: MonitoringSlot[];
};

export function findMissingSessions(
	plan: Pick<MonitoringPlanRecord, 'formula' | 'starts_on' | 'ends_on' | 'status'>,
	entries: MonitoringEntryRecord[],
	days: string[],
	today: string,
	options?: { includeToday?: boolean; slotKeys?: string[] }
): MissingDayDetail[] {
	if (plan.formula.cadence !== 'daily' || !plan.formula.slots.length) return [];
	const startIso = isoDate(plan.starts_on);
	const endIso = isoDate(plan.ends_on);
	const includeToday = options?.includeToday ?? false;
	const filterKeys = options?.slotKeys?.length ? new Set(options.slotKeys) : null;
	const slotsToCheck = filterKeys
		? plan.formula.slots.filter((slot) => filterKeys.has(slot.label.toLowerCase()))
		: plan.formula.slots;
	if (!slotsToCheck.length) return [];

	const byDay = new Map<string, Set<string>>();
	for (const entry of entries) {
		const day = entryIsoDate(entry);
		if (!day) continue;
		const set = byDay.get(day) ?? new Set<string>();
		if (entry.slot_id) set.add(entry.slot_id);
		byDay.set(day, set);
	}

	const missing: MissingDayDetail[] = [];
	for (const day of days) {
		if (startIso && day < startIso) continue;
		if (endIso && day > endIso) continue;
		if (day > today) continue;
		if (day === today && !includeToday) continue;
		const logged = byDay.get(day);
		const unlogged = slotsToCheck.filter((slot) => !logged?.has(slot.id));
		if (unlogged.length) {
			missing.push({ day, missingSlots: unlogged });
		}
	}
	return missing;
}

export function extractBpHrFromEntry(formula: MonitoringFormula, readings: MonitoringReadings) {
	const bpMetric = formula.metrics.find((metric) => metric.kind === 'bp');
	if (!bpMetric) return null;
	const bpValue = readings[bpMetric.key];
	if (!isBpReading(bpValue)) return null;
	const hrMetric = formula.metrics.find(
		(metric) =>
			metric.kind === 'number' &&
			(/heart|pulse|^hr$/i.test(metric.key) || /heart|pulse/i.test(metric.label) || /^bpm$/i.test(metric.unit ?? ''))
	);
	const hrRaw = hrMetric ? readings[hrMetric.key] : undefined;
	const heartRate = typeof hrRaw === 'number' && Number.isFinite(hrRaw) ? Math.round(hrRaw) : null;
	return { systolic: bpValue.sys, diastolic: bpValue.dia, heartRate };
}
