import { eyesOn } from '#lib/eyes';
import { formatDate, formatTime, isoDate } from '#lib/format';
import {
	entryIsoDate,
	entryTimeMs,
	formatEntrySummary,
	formatMedicineSchedule,
	isMedicinePlan,
	type MonitoringEntryRecord,
	type MonitoringPlanRecord
} from '#lib/monitoring';
import { doctorsLabel, parseMeds } from '#lib/report-form';

export type MedSourceKind = 'prescribed' | 'tracked' | 'self_reported';

export type MedPointKind = 'taken' | 'skipped' | 'started' | 'completed' | 'reported';

export type MedSeries = {
	id: string;
	name: string;
	dose: string;
	color: string;
	sourceKind: MedSourceKind;
	sourceLabel: string;
	fromDate: string;
	toDate: string | null;
	ongoing: boolean;
	fromWhenLabel: string;
	where: string;
	status: string;
	schedule: string;
	pointsCount: number;
	reportId?: number;
};

export type MedPoint = {
	id: string;
	seriesId: string;
	medicineName: string;
	dose: string;
	color: string;
	atMs: number;
	dateIso: string;
	timeLabel: string;
	slotLabel: string;
	kind: MedPointKind;
	kindLabel: string;
	fromWhen: string;
	where: string;
	detail: string;
	sourceLabel: string;
	reportId?: number;
};

export type MedGraphInput = {
	prescriptions: Array<{
		id: number;
		code?: string | null;
		prescriber?: string | null;
		specialty?: string | null;
		status?: string | null;
		ordered_at?: Date | string | null;
		completes_on?: Date | string | null;
		course_label?: string | null;
		items?: Array<{
			id: number;
			name: string;
			strength?: string | null;
			form?: string | null;
			frequency?: string | null;
			sig?: string | null;
			schedule_detail?: string | null;
			completes_on?: Date | string | null;
		}>;
	}>;
	doseLogs: Array<{
		id: number;
		item_name: string;
		slot: string;
		label: string;
		status: string;
		log_date: Date | string;
	}>;
	monitoringPlans: MonitoringPlanRecord[];
	monitoringEntries: MonitoringEntryRecord[];
	selfReports: Array<{
		id: number;
		kind?: string | null;
		title: string;
		occurred_on: Date | string;
		ended_on?: Date | string | null;
		ongoing?: unknown;
		location?: string | null;
		doctors_seen?: string | null;
		meds_taken?: string | null;
		detail?: string | null;
		added_by?: string | null;
	}>;
	today: string;
};

const PALETTE = [
	'#26487a',
	'#17605a',
	'#7c3aed',
	'#b45309',
	'#be123c',
	'#0369a1',
	'#047857',
	'#9333ea',
	'#0f766e',
	'#c2410c'
];

function colorAt(index: number) {
	return PALETTE[index % PALETTE.length];
}

function formatFromWhen(fromDate: string, toDate: string | null, ongoing: boolean) {
	if (!fromDate) return toDate ? `Until ${formatDate(toDate)}` : 'Date not recorded';
	if (toDate) {
		if (toDate === fromDate) return formatDate(fromDate);
		return `${formatDate(fromDate)} – ${formatDate(toDate)}`;
	}
	return ongoing ? `From ${formatDate(fromDate)} · Ongoing` : `From ${formatDate(fromDate)}`;
}

function dayMs(iso: string, hour = 12) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return Date.now();
	return Date.parse(`${iso}T${String(hour).padStart(2, '0')}:00:00`);
}

function slotHour(slot: string) {
	const s = slot.toLowerCase();
	if (s.includes('morn') || s.includes('break') || s.includes('am')) return 8;
	if (s.includes('noon') || s.includes('lunch') || s.includes('mid')) return 13;
	if (s.includes('even') || s.includes('din') || s.includes('pm')) return 19;
	if (s.includes('bed') || s.includes('night')) return 22;
	return 12;
}

export function buildMedGraphData(input: MedGraphInput): {
	series: MedSeries[];
	points: MedPoint[];
} {
	const series: MedSeries[] = [];
	const points: MedPoint[] = [];
	const rxLookupByName = new Map<string, MedSeries>();

	// 1. Prescribed medicines (and self-reported OTC supplements in prescriptions)
	for (const order of input.prescriptions) {
		const isSelfOtc = order.code === 'OTC-SELF' || order.prescriber === 'Self-reported';
		const sourceKind: MedSourceKind = isSelfOtc ? 'self_reported' : 'prescribed';
		const sourceLabel = isSelfOtc ? 'Self-reported · OTC' : 'Prescribed';
		const orderedIso = isoDate(order.ordered_at) || input.today;
		const orderEndIso = isoDate(order.completes_on) || null;
		const where = isSelfOtc
			? 'Self-reported · Over-the-counter'
			: [order.prescriber, order.specialty, order.code ? `Order ${order.code}` : '']
					.filter(Boolean)
					.join(' · ') || 'Clinic prescription';
		const status = String(order.status || 'active');

		for (const item of order.items ?? []) {
			const seriesId = `rx-${order.id}-${item.id}`;
			const color = colorAt(series.length);
			const endIso = isoDate(item.completes_on) || orderEndIso;
			const ongoing = status === 'active' && (!endIso || endIso >= input.today);
			const fromWhenLabel = formatFromWhen(orderedIso, endIso, ongoing);
			const dose = [item.strength, item.form].filter(Boolean).join(' ').trim();
			const schedule = item.schedule_detail || item.sig || item.frequency || '';

			const entry: MedSeries = {
				id: seriesId,
				name: item.name,
				dose,
				color,
				sourceKind,
				sourceLabel,
				fromDate: orderedIso,
				toDate: endIso,
				ongoing,
				fromWhenLabel,
				where,
				status,
				schedule,
				pointsCount: 0
			};
			series.push(entry);

			const key = item.name.trim().toLowerCase();
			if (!rxLookupByName.has(key)) rxLookupByName.set(key, entry);

			points.push({
				id: `${seriesId}-start`,
				seriesId,
				medicineName: item.name,
				dose,
				color,
				atMs: dayMs(orderedIso, 9),
				dateIso: orderedIso,
				timeLabel: '',
				slotLabel: '',
				kind: isSelfOtc ? 'reported' : 'started',
				kindLabel: isSelfOtc ? 'Self-reported' : 'Prescribed',
				fromWhen: fromWhenLabel,
				where,
				detail: schedule || order.course_label || 'Started medication course',
				sourceLabel
			});
			entry.pointsCount += 1;

			if (endIso && endIso !== orderedIso && (status === 'completed' || status === 'ceased' || endIso <= input.today)) {
				points.push({
					id: `${seriesId}-end`,
					seriesId,
					medicineName: item.name,
					dose,
					color,
					atMs: dayMs(endIso, 18),
					dateIso: endIso,
					timeLabel: '',
					slotLabel: '',
					kind: 'completed',
					kindLabel: status === 'ceased' ? 'Ceased' : 'Course ended',
					fromWhen: fromWhenLabel,
					where,
					detail: schedule || `Course ${status}`,
					sourceLabel
				});
				entry.pointsCount += 1;
			}
		}
	}

	// Attach prescription dose_logs to their matching prescribed medicine series
	for (const log of input.doseLogs) {
		const dateIso = isoDate(log.log_date);
		if (!dateIso) continue;
		const key = log.item_name.trim().toLowerCase();
		let owner = rxLookupByName.get(key);
		if (!owner) {
			const seriesId = `dose-${key.replace(/[^a-z0-9]+/g, '-')}`;
			owner = series.find((s) => s.id === seriesId);
			if (!owner) {
				const color = colorAt(series.length);
				owner = {
					id: seriesId,
					name: log.item_name,
					dose: '',
					color,
					sourceKind: 'prescribed',
					sourceLabel: 'Dose log',
					fromDate: dateIso,
					toDate: null,
					ongoing: true,
					fromWhenLabel: formatFromWhen(dateIso, null, true),
					where: 'Medication schedule',
					status: 'active',
					schedule: log.label || '',
					pointsCount: 0
				};
				series.push(owner);
			}
		}
		const taken = log.status === 'taken';
		if (dateIso < owner.fromDate) {
			owner.fromDate = dateIso;
			owner.fromWhenLabel = formatFromWhen(owner.fromDate, owner.toDate, owner.ongoing);
		}
		points.push({
			id: `doselog-${log.id}`,
			seriesId: owner.id,
			medicineName: owner.name,
			dose: owner.dose,
			color: owner.color,
			atMs: dayMs(dateIso, slotHour(log.slot)),
			dateIso,
			timeLabel: '',
			slotLabel: log.slot || '',
			kind: taken ? 'taken' : 'skipped',
			kindLabel: taken ? 'Dose taken' : `Dose ${log.status}`,
			fromWhen: owner.fromWhenLabel,
			where: owner.where,
			detail: log.label || owner.schedule || '',
			sourceLabel: owner.sourceLabel
		});
		owner.pointsCount += 1;
	}

	// 2. Tracked medicine plans & their logged entries
	for (const plan of input.monitoringPlans) {
		if (!isMedicinePlan(plan.formula)) continue;
		const seriesId = `plan-${plan.id}`;
		const color = colorAt(series.length);
		const planEntries = input.monitoringEntries
			.filter((entry) => entry.plan_id === plan.id)
			.sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
		const fromDate = isoDate(plan.starts_on) || isoDate(plan.created_at) || input.today;
		const toDate = isoDate(plan.ends_on) || null;
		const ongoing = plan.status === 'active' && (!toDate || toDate >= input.today);
		const fromWhenLabel = formatFromWhen(fromDate, toDate, ongoing);
		const dose = plan.formula.medicine?.dose?.trim() || '';
		const schedule = formatMedicineSchedule(plan.formula.medicine) || plan.instructions || '';
		const where = plan.doctor_name
			? `${plan.doctor_name} · Tracked plan`
			: 'Self-tracked medicine';
		const sourceLabel = plan.source === 'ordered' ? 'Ordered tracking' : 'Self-tracked';

		const item: MedSeries = {
			id: seriesId,
			name: plan.title,
			dose,
			color,
			sourceKind: 'tracked',
			sourceLabel,
			fromDate,
			toDate,
			ongoing,
			fromWhenLabel,
			where,
			status: plan.status,
			schedule,
			pointsCount: 0
		};
		series.push(item);

		if (planEntries.length) {
			for (const entry of planEntries) {
				const dateIso = entryIsoDate(entry) || fromDate;
				const matchedSlot = plan.formula.slots.find((slot) => slot.id === entry.slot_id);
				const slotLabel = matchedSlot?.label ?? entry.slot_label ?? '';
				const taken = entry.readings?.taken !== false;
				const summaryText = formatEntrySummary(plan.formula, entry.readings);
				points.push({
					id: `entry-${entry.id}`,
					seriesId,
					medicineName: plan.title,
					dose,
					color,
					atMs: entryTimeMs(entry) || dayMs(dateIso),
					dateIso,
					timeLabel: formatTime(entry.recorded_at),
					slotLabel,
					kind: taken ? 'taken' : 'skipped',
					kindLabel: taken ? 'Dose taken' : 'Dose skipped',
					fromWhen: fromWhenLabel,
					where,
					detail: [summaryText, entry.note?.trim()].filter(Boolean).join(' · '),
					sourceLabel
				});
				item.pointsCount += 1;
			}
		} else {
			points.push({
				id: `${seriesId}-start`,
				seriesId,
				medicineName: plan.title,
				dose,
				color,
				atMs: dayMs(fromDate, 9),
				dateIso: fromDate,
				timeLabel: '',
				slotLabel: '',
				kind: 'started',
				kindLabel: 'Tracking started',
				fromWhen: fromWhenLabel,
				where,
				detail: schedule || 'No doses logged yet',
				sourceLabel
			});
			item.pointsCount += 1;
		}
	}

	// 3. Self-reported medicines & treatments
	for (const report of input.selfReports) {
		const parsedMeds = parseMeds(report.meds_taken);
		const isMedReport =
			report.kind === 'medicine' ||
			report.kind === 'treatment' ||
			parsedMeds.length > 0;
		if (!isMedReport) continue;

		const fromDate = isoDate(report.occurred_on) || input.today;
		const toDate = isoDate(report.ended_on) || null;
		const ongoing = eyesOn(report.ongoing) && !toDate;
		const fromWhenLabel = formatFromWhen(fromDate, toDate, ongoing);
		const doctors = doctorsLabel(report.doctors_seen);
		const where =
			[
				report.location?.trim(),
				doctors,
				report.added_by ? `Added by ${report.added_by}` : ''
			]
				.filter(Boolean)
				.join(' · ') || 'Self-reported';

		const rows = parsedMeds.length
			? parsedMeds
			: [{ name: report.title, dose: '', instruction: '' }];

		for (const [idx, med] of rows.entries()) {
			const seriesId = `self-${report.id}-${idx}`;
			const color = colorAt(series.length);
			const dose = med.dose?.trim() || '';
			const schedule = med.instruction?.trim() || '';
			const status = ongoing ? 'ongoing' : toDate && toDate < input.today ? 'completed' : 'recorded';

			const item: MedSeries = {
				id: seriesId,
				name: med.name || report.title,
				dose,
				color,
				sourceKind: 'self_reported',
				sourceLabel: 'Self-reported',
				fromDate,
				toDate,
				ongoing,
				fromWhenLabel,
				where,
				status,
				schedule,
				pointsCount: 0,
				reportId: report.id
			};
			series.push(item);

			points.push({
				id: `${seriesId}-start`,
				seriesId,
				medicineName: item.name,
				dose,
				color,
				atMs: dayMs(fromDate, 10),
				dateIso: fromDate,
				timeLabel: '',
				slotLabel: '',
				kind: 'reported',
				kindLabel: 'Self-reported',
				fromWhen: fromWhenLabel,
				where,
				detail: schedule,
				sourceLabel: 'Self-reported',
				reportId: report.id
			});
			item.pointsCount += 1;

			if (toDate && toDate !== fromDate) {
				points.push({
					id: `${seriesId}-end`,
					seriesId,
					medicineName: item.name,
					dose,
					color,
					atMs: dayMs(toDate, 18),
					dateIso: toDate,
					timeLabel: '',
					slotLabel: '',
					kind: 'completed',
					kindLabel: 'Ended',
					fromWhen: fromWhenLabel,
					where,
					detail: schedule,
					sourceLabel: 'Self-reported',
					reportId: report.id
				});
				item.pointsCount += 1;
			}
		}
	}

	points.sort((a, b) => a.atMs - b.atMs);
	series.sort((a, b) => {
		if (a.ongoing !== b.ongoing) return a.ongoing ? -1 : 1;
		return b.fromDate.localeCompare(a.fromDate);
	});

	return { series, points };
}
