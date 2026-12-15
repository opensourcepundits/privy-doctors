import { randomBytes } from 'node:crypto';
import { liveDay } from '#lib/format';
import type { MonitoringEntryRecord, MonitoringPlanRecord } from '#lib/monitoring';
import type { SessionUser } from './auth';
import { presentChart } from './chart-crypto';
import {
	accessStatus,
	canViewerSeeDoctorRecord,
	doctorForUser,
	monitoringEntriesForPatient,
	monitoringPlanById,
	patientForUser,
	reportAlerted,
	selfReportById,
	visitByConsult,
	visitByEncounter,
	type VisitRecord
} from './clinic';
import { clockNow } from './clock';
import { client } from './db';
import { runWithChartViewer } from './viewer-context';

export type ShareEventKind = 'encounter' | 'consultation' | 'report' | 'monitoring';

const SHARE_TTL_DAYS = 30;
const WALL_STAMP = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/;

export function isShareEventKind(value: unknown): value is ShareEventKind {
	return (
		value === 'encounter' ||
		value === 'consultation' ||
		value === 'report' ||
		value === 'monitoring'
	);
}

function parseWallStamp(raw: string | null | undefined) {
	const text = (raw ?? '').trim();
	const match = WALL_STAMP.exec(text);
	if (!match) return null;
	const [, y, m, d, hh, mm, ss] = match;
	const year = Number(y);
	const month = Number(m);
	const day = Number(d);
	const hour = Number(hh);
	const minute = Number(mm);
	const second = Number(ss);
	if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
	if (hour > 23 || minute > 59 || second > 59) return null;
	const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
	if (
		check.getUTCFullYear() !== year ||
		check.getUTCMonth() + 1 !== month ||
		check.getUTCDate() !== day
	) {
		return null;
	}
	return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

function addDaysWallStamp(stamp: string, days: number) {
	const match = WALL_STAMP.exec(stamp)!;
	const date = new Date(
		Date.UTC(
			Number(match[1]),
			Number(match[2]) - 1,
			Number(match[3]) + days,
			Number(match[4]),
			Number(match[5]),
			Number(match[6])
		)
	);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function resolveNowStamp(deviceNow?: string | null) {
	return parseWallStamp(deviceNow) ?? clockNow().stamp;
}

function normalizeToken(raw: string | null | undefined) {
	const value = (raw ?? '').trim().toLowerCase();
	return /^[0-9a-f]{48}$/.test(value) ? value : '';
}

function isMissingTable(error: unknown) {
	return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === '42P01');
}

function isCheckViolation(error: unknown) {
	return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === '23514');
}

type EventTarget = {
	patientId: number;
	pid: string;
	eventTitle: string;
	consultDoctorId?: number;
	doctorName?: string;
	eyesOnly?: boolean;
};

async function findEventTarget(kind: ShareEventKind, eventId: number): Promise<EventTarget | null> {
	if (!Number.isInteger(eventId) || eventId <= 0) return null;
	if (kind === 'encounter') {
		const [row] = await client<
			{ patient_id: number; pid: string; focus: string | null; doctor_name: string; consult_doctor_id: number | null }[]
		>`
			SELECT e.patient_id, p.pid, e.focus, e.doctor_name, c.doctor_id AS consult_doctor_id
			FROM encounters e
			JOIN patients p ON p.id = e.patient_id
			LEFT JOIN consultations c ON c.id = e.consultation_id
			WHERE e.id = ${eventId}
			LIMIT 1
		`;
		if (!row) return null;
		const opened = await presentChart(row.patient_id, row);
		if ((opened as { shredded?: boolean }).shredded) return null;
		return {
			patientId: row.patient_id,
			pid: row.pid,
			eventTitle: opened.focus?.trim() || 'Consultation',
			consultDoctorId: row.consult_doctor_id ?? undefined,
			doctorName: row.doctor_name
		};
	}
	if (kind === 'consultation') {
		const [row] = await client<
			{ patient_id: number; pid: string; doctor_id: number; narrative: string | null }[]
		>`
			SELECT c.patient_id, p.pid, c.doctor_id, c.narrative
			FROM consultations c
			JOIN patients p ON p.id = c.patient_id
			WHERE c.id = ${eventId}
			LIMIT 1
		`;
		if (!row) return null;
		const opened = await presentChart(row.patient_id, row);
		if ((opened as { shredded?: boolean }).shredded) return null;
		const firstLine = opened.narrative?.trim().split('\n')[0]?.slice(0, 80);
		return {
			patientId: row.patient_id,
			pid: row.pid,
			eventTitle: firstLine || 'Consultation',
			consultDoctorId: row.doctor_id
		};
	}
	if (kind === 'monitoring') {
		const [row] = await client<
			{
				patient_id: number;
				pid: string;
				title: string | null;
				doctor_id: number | null;
				eyes_only: boolean | null;
			}[]
		>`
			SELECT mp.patient_id, p.pid, mp.title, mp.doctor_id, mp.eyes_only
			FROM monitoring_plans mp
			JOIN patients p ON p.id = mp.patient_id
			WHERE mp.id = ${eventId}
			LIMIT 1
		`;
		if (!row) return null;
		const opened = await presentChart(row.patient_id, row);
		if ((opened as { shredded?: boolean }).shredded) return null;
		return {
			patientId: row.patient_id,
			pid: row.pid,
			eventTitle: opened.title?.trim() || 'Tracking task',
			consultDoctorId: row.doctor_id ?? undefined,
			eyesOnly: Boolean(row.eyes_only)
		};
	}
	const [row] = await client<{ patient_id: number; pid: string; title: string }[]>`
		SELECT r.patient_id, p.pid, r.title
		FROM self_reports r
		JOIN patients p ON p.id = r.patient_id
		WHERE r.id = ${eventId}
		LIMIT 1
	`;
	if (!row) return null;
	const opened = await presentChart(row.patient_id, row);
	if ((opened as { shredded?: boolean }).shredded) return null;
	return {
		patientId: row.patient_id,
		pid: row.pid,
		eventTitle: opened.title?.trim() || 'Self report'
	};
}

async function authorizeEventShare(
	user: SessionUser,
	kind: ShareEventKind,
	eventId: number,
	pid?: string
): Promise<{ ok: true; target: EventTarget } | { ok: false; status: number; error: string }> {
	const target = await findEventTarget(kind, eventId);
	if (!target) return { ok: false, status: 404, error: 'That event could not be found.' };
	if (pid && pid.trim() && pid.trim() !== target.pid) {
		return { ok: false, status: 403, error: 'You cannot share that event.' };
	}

	const visibilityModule = kind === 'monitoring' ? 'treatments' : 'consultNotes';

	if (user.role === 'patient') {
		const patient = await patientForUser(user.id);
		if (!patient || patient.shredded || patient.id !== target.patientId) {
			return { ok: false, status: 403, error: 'You can only share events from your own chart.' };
		}
		if (kind !== 'report' && (target.consultDoctorId != null || target.doctorName)) {
			const visible = await canViewerSeeDoctorRecord(
				{ doctorId: target.consultDoctorId ?? null, doctorName: target.doctorName ?? null },
				visibilityModule,
				{ role: 'patient' }
			);
			if (!visible) {
				return { ok: false, status: 403, error: 'That record is not shared by the clinician.' };
			}
		}
		return { ok: true, target };
	}

	const doctor = await doctorForUser(user.id);
	if (!doctor) return { ok: false, status: 403, error: 'Your account is not on the clinic roster.' };
	if (kind === 'monitoring' && target.eyesOnly) {
		return { ok: false, status: 403, error: 'This tracking task is private to the patient.' };
	}
	const doctorId = Number(doctor.id);
	const granted = (await accessStatus(target.patientId, doctorId)) === 'granted';
	const allowed =
		granted ||
		(kind === 'report' && (await reportAlerted(eventId, doctorId))) ||
		((kind === 'consultation' || kind === 'monitoring') && target.consultDoctorId === doctorId);
	if (!allowed) {
		return { ok: false, status: 403, error: 'You do not have access to share this chart event.' };
	}
	if (kind !== 'report' && (target.consultDoctorId != null || target.doctorName)) {
		const visible = await canViewerSeeDoctorRecord(
			{ doctorId: target.consultDoctorId ?? null, doctorName: target.doctorName ?? null },
			visibilityModule,
			{ role: 'doctor', doctorId }
		);
		if (!visible) {
			return { ok: false, status: 403, error: 'That record is private to its authoring clinician.' };
		}
	}
	return { ok: true, target };
}

export async function issueEventShare(params: {
	user: SessionUser;
	kind: ShareEventKind;
	eventId: number;
	pid?: string;
	rotate?: boolean;
	deviceNow?: string | null;
}) {
	const auth = await authorizeEventShare(params.user, params.kind, params.eventId, params.pid);
	if (!auth.ok) return auth;

	const nowStamp = resolveNowStamp(params.deviceNow);
	const expiresStamp = addDaysWallStamp(nowStamp, SHARE_TTL_DAYS);

	try {
		if (!params.rotate) {
			const [existing] = await client<{ token: string; expires_at: string | null }[]>`
				SELECT token, to_char(expires_at, 'YYYY-MM-DD HH24:MI:SS') AS expires_at
				FROM event_shares
				WHERE patient_id = ${auth.target.patientId}
				  AND created_by_user_id = ${params.user.id}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
				  AND created_at <= ${nowStamp}
				  AND expires_at > ${nowStamp}
				  AND expires_at <= ${expiresStamp}
				ORDER BY created_at DESC
				LIMIT 1
			`;
			if (existing) {
				return {
					ok: true as const,
					token: existing.token,
					expiresAt: existing.expires_at,
					eventTitle: auth.target.eventTitle
				};
			}
		} else {
			await client`
				UPDATE event_shares
				SET revoked_at = ${nowStamp}
				WHERE patient_id = ${auth.target.patientId}
				  AND created_by_user_id = ${params.user.id}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
			`;
		}

		const token = randomBytes(24).toString('hex');
		const [inserted] = await client<{ token: string; expires_at: string | null }[]>`
			INSERT INTO event_shares (token, patient_id, created_by_user_id, event_kind, event_id, created_at, expires_at)
			VALUES (
				${token},
				${auth.target.patientId},
				${params.user.id},
				${params.kind},
				${params.eventId},
				${nowStamp},
				${expiresStamp}
			)
			RETURNING token, to_char(expires_at, 'YYYY-MM-DD HH24:MI:SS') AS expires_at
		`;
		return {
			ok: true as const,
			token: inserted.token,
			expiresAt: inserted.expires_at,
			eventTitle: auth.target.eventTitle
		};
	} catch (error) {
		if (isMissingTable(error)) {
			return {
				ok: false as const,
				status: 503,
				error: 'Event share links are not enabled yet. Run the SQL migration for event_shares.'
			};
		}
		if (isCheckViolation(error)) {
			return {
				ok: false as const,
				status: 503,
				error: 'Tracking task share links require updating the event_shares constraint. Run the SQL migration for event_shares.'
			};
		}
		throw error;
	}
}

export async function revokeEventShare(params: {
	user: SessionUser;
	kind: ShareEventKind;
	eventId: number;
	pid?: string;
	deviceNow?: string | null;
}) {
	const auth = await authorizeEventShare(params.user, params.kind, params.eventId, params.pid);
	if (!auth.ok) return auth;

	const nowStamp = resolveNowStamp(params.deviceNow);

	try {
		if (params.user.role === 'patient') {
			await client`
				UPDATE event_shares
				SET revoked_at = ${nowStamp}
				WHERE patient_id = ${auth.target.patientId}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
			`;
		} else {
			await client`
				UPDATE event_shares
				SET revoked_at = ${nowStamp}
				WHERE patient_id = ${auth.target.patientId}
				  AND created_by_user_id = ${params.user.id}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
			`;
		}
		return { ok: true as const };
	} catch (error) {
		if (isMissingTable(error)) {
			return {
				ok: false as const,
				status: 503,
				error: 'Event share links are not enabled yet. Run the SQL migration for event_shares.'
			};
		}
		if (isCheckViolation(error)) {
			return {
				ok: false as const,
				status: 503,
				error: 'Tracking task share links require updating the event_shares constraint. Run the SQL migration for event_shares.'
			};
		}
		throw error;
	}
}

export type LoadedSharedEvent =
	| { status: 'invalid' }
	| { status: 'deleted' }
	| {
			status: 'ok';
			share: {
				token: string;
				kind: ShareEventKind;
				eventId: number;
				createdAt: string;
				expiresAt: string | null;
				sharedByRole: 'doctor' | 'patient';
			};
			patient: {
				id: number;
				pid: string;
				firstName: string;
				lastName: string;
			};
			record?: VisitRecord;
			report?: NonNullable<Awaited<ReturnType<typeof selfReportById>>>;
			monitoring?: {
				plan: MonitoringPlanRecord;
				entries: MonitoringEntryRecord[];
				today: string;
			};
	  };

export async function loadSharedEvent(rawToken: string): Promise<LoadedSharedEvent> {
	const token = normalizeToken(rawToken);
	if (!token) return { status: 'invalid' };
	const nowStamp = clockNow().stamp;

	let row:
		| {
				token: string;
				patient_id: number;
				event_kind: ShareEventKind;
				event_id: number;
				created_at: string;
				expires_at: string | null;
				creator_role: 'doctor' | 'patient';
		  }
		| undefined;
	try {
		[row] = await client<
			{
				token: string;
				patient_id: number;
				event_kind: ShareEventKind;
				event_id: number;
				created_at: string;
				expires_at: string | null;
				creator_role: 'doctor' | 'patient';
			}[]
		>`
			SELECT
				s.token,
				s.patient_id,
				s.event_kind,
				s.event_id,
				to_char(s.created_at, 'YYYY-MM-DD HH24:MI:SS') AS created_at,
				to_char(s.expires_at, 'YYYY-MM-DD HH24:MI:SS') AS expires_at,
				u.role AS creator_role
			FROM event_shares s
			JOIN users u ON u.id = s.created_by_user_id
			WHERE s.token = ${token}
			  AND s.revoked_at IS NULL
			  AND (s.expires_at IS NULL OR s.expires_at > ${nowStamp})
			LIMIT 1
		`;
	} catch (error) {
		if (isMissingTable(error)) return { status: 'invalid' };
		throw error;
	}
	if (!row) return { status: 'invalid' };

	const [rawPatient] = await client<
		{ id: number; pid: string; first_name: string; last_name: string }[]
	>`
		SELECT id, pid, first_name, last_name FROM patients WHERE id = ${row.patient_id} LIMIT 1
	`;
	if (!rawPatient) return { status: 'invalid' };
	const openedPatient = await presentChart(rawPatient.id, rawPatient);
	if ((openedPatient as { shredded?: boolean }).shredded) return { status: 'deleted' };

	const base = {
		status: 'ok' as const,
		share: {
			token: row.token,
			kind: row.event_kind,
			eventId: row.event_id,
			createdAt: row.created_at,
			expiresAt: row.expires_at,
			sharedByRole: row.creator_role
		},
		patient: {
			id: openedPatient.id,
			pid: openedPatient.pid,
			firstName: openedPatient.first_name,
			lastName: openedPatient.last_name
		}
	};

	return runWithChartViewer(null, async () => {
		if (row.event_kind === 'encounter') {
			const record = await visitByEncounter(openedPatient.id, row.event_id, 0, openedPatient.pid);
			if (!record) return { status: 'invalid' as const };
			return { ...base, record };
		}
		if (row.event_kind === 'consultation') {
			const record = await visitByConsult(openedPatient.id, row.event_id, 0, openedPatient.pid);
			if (!record) return { status: 'invalid' as const };
			return { ...base, record };
		}
		if (row.event_kind === 'monitoring') {
			const plan = await monitoringPlanById(openedPatient.id, row.event_id);
			if (!plan || (row.creator_role === 'doctor' && plan.eyes_only)) return { status: 'invalid' as const };
			const entries = await monitoringEntriesForPatient(openedPatient.id, plan.id);
			return { ...base, monitoring: { plan, entries, today: liveDay() } };
		}
		const report = await selfReportById(openedPatient.id, row.event_id);
		if (!report) return { status: 'invalid' as const };
		return { ...base, report };
	});
}

export async function shareAllowsReportFile(rawToken: string | null, reportId: number) {
	const token = normalizeToken(rawToken);
	if (!token || !Number.isInteger(reportId) || reportId <= 0) return false;
	const nowStamp = clockNow().stamp;
	try {
		const [hit] = await client<{ ok: number }[]>`
			SELECT 1 AS ok
			FROM event_shares
			WHERE token = ${token}
			  AND event_kind = 'report'
			  AND event_id = ${reportId}
			  AND revoked_at IS NULL
			  AND (expires_at IS NULL OR expires_at > ${nowStamp})
			LIMIT 1
		`;
		return Boolean(hit);
	} catch (error) {
		if (isMissingTable(error)) return false;
		throw error;
	}
}

export async function shareAllowsPrescriptionPhoto(rawToken: string | null, consultationId: number) {
	const token = normalizeToken(rawToken);
	if (!token || !Number.isInteger(consultationId) || consultationId <= 0) return false;
	const nowStamp = clockNow().stamp;
	try {
		const [hit] = await client<{ ok: number }[]>`
			SELECT 1 AS ok
			FROM event_shares s
			LEFT JOIN encounters e ON s.event_kind = 'encounter' AND e.id = s.event_id
			WHERE s.token = ${token}
			  AND s.revoked_at IS NULL
			  AND (s.expires_at IS NULL OR s.expires_at > ${nowStamp})
			  AND (
				(s.event_kind = 'consultation' AND s.event_id = ${consultationId})
				OR (s.event_kind = 'encounter' AND e.consultation_id = ${consultationId})
			  )
			LIMIT 1
		`;
		return Boolean(hit);
	} catch (error) {
		if (isMissingTable(error)) return false;
		throw error;
	}
}
