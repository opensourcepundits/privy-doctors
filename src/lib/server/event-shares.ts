import { randomBytes } from 'node:crypto';
import type { SessionUser } from './auth';
import { presentChart } from './chart-crypto';
import {
	accessStatus,
	doctorForUser,
	patientForUser,
	reportAlerted,
	selfReportById,
	visitByConsult,
	visitByEncounter,
	type VisitRecord
} from './clinic';
import { client } from './db';

export type ShareEventKind = 'encounter' | 'consultation' | 'report';

export function isShareEventKind(value: unknown): value is ShareEventKind {
	return value === 'encounter' || value === 'consultation' || value === 'report';
}

function normalizeToken(raw: string | null | undefined) {
	const value = (raw ?? '').trim().toLowerCase();
	return /^[0-9a-f]{48}$/.test(value) ? value : '';
}

function isMissingTable(error: unknown) {
	return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === '42P01');
}

type EventTarget = {
	patientId: number;
	pid: string;
	eventTitle: string;
	consultDoctorId?: number;
};

async function findEventTarget(kind: ShareEventKind, eventId: number): Promise<EventTarget | null> {
	if (!Number.isInteger(eventId) || eventId <= 0) return null;
	if (kind === 'encounter') {
		const [row] = await client<{ patient_id: number; pid: string; focus: string | null }[]>`
			SELECT e.patient_id, p.pid, e.focus
			FROM encounters e
			JOIN patients p ON p.id = e.patient_id
			WHERE e.id = ${eventId}
			LIMIT 1
		`;
		if (!row) return null;
		const opened = await presentChart(row.patient_id, row);
		if ((opened as { shredded?: boolean }).shredded) return null;
		return {
			patientId: row.patient_id,
			pid: row.pid,
			eventTitle: opened.focus?.trim() || 'Consultation'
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

	if (user.role === 'patient') {
		const patient = await patientForUser(user.id);
		if (!patient || patient.shredded || patient.id !== target.patientId) {
			return { ok: false, status: 403, error: 'You can only share events from your own chart.' };
		}
		return { ok: true, target };
	}

	const doctor = await doctorForUser(user.id);
	if (!doctor) return { ok: false, status: 403, error: 'Your account is not on the clinic roster.' };
	const doctorId = Number(doctor.id);
	const granted = (await accessStatus(target.patientId, doctorId)) === 'granted';
	const allowed =
		granted ||
		(kind === 'report' && (await reportAlerted(eventId, doctorId))) ||
		(kind === 'consultation' && target.consultDoctorId === doctorId);
	if (!allowed) {
		return { ok: false, status: 403, error: 'You do not have access to share this chart event.' };
	}
	return { ok: true, target };
}

export async function issueEventShare(params: {
	user: SessionUser;
	kind: ShareEventKind;
	eventId: number;
	pid?: string;
	rotate?: boolean;
}) {
	const auth = await authorizeEventShare(params.user, params.kind, params.eventId, params.pid);
	if (!auth.ok) return auth;

	try {
		if (!params.rotate) {
			const [existing] = await client<{ token: string; expires_at: Date | string | null }[]>`
				SELECT token, expires_at
				FROM event_shares
				WHERE patient_id = ${auth.target.patientId}
				  AND created_by_user_id = ${params.user.id}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
				  AND (expires_at IS NULL OR expires_at > now())
				ORDER BY created_at DESC
				LIMIT 1
			`;
			if (existing) {
				return {
					ok: true as const,
					token: existing.token,
					expiresAt: existing.expires_at ? new Date(existing.expires_at).toISOString() : null,
					eventTitle: auth.target.eventTitle
				};
			}
		} else {
			await client`
				UPDATE event_shares
				SET revoked_at = now()
				WHERE patient_id = ${auth.target.patientId}
				  AND created_by_user_id = ${params.user.id}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
			`;
		}

		const token = randomBytes(24).toString('hex');
		const [inserted] = await client<{ token: string; expires_at: Date | string | null }[]>`
			INSERT INTO event_shares (token, patient_id, created_by_user_id, event_kind, event_id, expires_at)
			VALUES (
				${token},
				${auth.target.patientId},
				${params.user.id},
				${params.kind},
				${params.eventId},
				now() + interval '30 days'
			)
			RETURNING token, expires_at
		`;
		return {
			ok: true as const,
			token: inserted.token,
			expiresAt: inserted.expires_at ? new Date(inserted.expires_at).toISOString() : null,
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
		throw error;
	}
}

export async function revokeEventShare(params: {
	user: SessionUser;
	kind: ShareEventKind;
	eventId: number;
	pid?: string;
}) {
	const auth = await authorizeEventShare(params.user, params.kind, params.eventId, params.pid);
	if (!auth.ok) return auth;

	try {
		if (params.user.role === 'patient') {
			await client`
				UPDATE event_shares
				SET revoked_at = now()
				WHERE patient_id = ${auth.target.patientId}
				  AND event_kind = ${params.kind}
				  AND event_id = ${params.eventId}
				  AND revoked_at IS NULL
			`;
		} else {
			await client`
				UPDATE event_shares
				SET revoked_at = now()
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
	  };

export async function loadSharedEvent(rawToken: string): Promise<LoadedSharedEvent> {
	const token = normalizeToken(rawToken);
	if (!token) return { status: 'invalid' };

	let row:
		| {
				token: string;
				patient_id: number;
				event_kind: ShareEventKind;
				event_id: number;
				created_at: Date | string;
				expires_at: Date | string | null;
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
				created_at: Date | string;
				expires_at: Date | string | null;
				creator_role: 'doctor' | 'patient';
			}[]
		>`
			SELECT s.token, s.patient_id, s.event_kind, s.event_id, s.created_at, s.expires_at, u.role AS creator_role
			FROM event_shares s
			JOIN users u ON u.id = s.created_by_user_id
			WHERE s.token = ${token}
			  AND s.revoked_at IS NULL
			  AND (s.expires_at IS NULL OR s.expires_at > now())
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
			createdAt: new Date(row.created_at).toISOString(),
			expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
			sharedByRole: row.creator_role
		},
		patient: {
			id: openedPatient.id,
			pid: openedPatient.pid,
			firstName: openedPatient.first_name,
			lastName: openedPatient.last_name
		}
	};

	if (row.event_kind === 'encounter') {
		const record = await visitByEncounter(openedPatient.id, row.event_id, 0, openedPatient.pid);
		if (!record) return { status: 'invalid' };
		return { ...base, record };
	}
	if (row.event_kind === 'consultation') {
		const record = await visitByConsult(openedPatient.id, row.event_id, 0, openedPatient.pid);
		if (!record) return { status: 'invalid' };
		return { ...base, record };
	}
	const report = await selfReportById(openedPatient.id, row.event_id);
	if (!report) return { status: 'invalid' };
	return { ...base, report };
}

export async function shareAllowsReportFile(rawToken: string | null, reportId: number) {
	const token = normalizeToken(rawToken);
	if (!token || !Number.isInteger(reportId) || reportId <= 0) return false;
	try {
		const [hit] = await client<{ ok: number }[]>`
			SELECT 1 AS ok
			FROM event_shares
			WHERE token = ${token}
			  AND event_kind = 'report'
			  AND event_id = ${reportId}
			  AND revoked_at IS NULL
			  AND (expires_at IS NULL OR expires_at > now())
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
	try {
		const [hit] = await client<{ ok: number }[]>`
			SELECT 1 AS ok
			FROM event_shares s
			LEFT JOIN encounters e ON s.event_kind = 'encounter' AND e.id = s.event_id
			WHERE s.token = ${token}
			  AND s.revoked_at IS NULL
			  AND (s.expires_at IS NULL OR s.expires_at > now())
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
