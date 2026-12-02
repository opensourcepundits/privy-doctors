import { presentChart, sealText } from './chart-crypto';
import { client } from './db';

type Kind = 'encounter' | 'prescription' | 'report' | 'lab' | 'imaging' | 'vaccination' | 'procedure' | 'monitoring';

export async function setEyesOnly(patientId: number, kind: Kind, id: number, on: boolean, procedure?: { year: string; name: string }) {
	if (kind === 'procedure') return setProcedureEyes(patientId, procedure?.year ?? '', procedure?.name ?? '', on);
	if (kind === 'encounter') {
		const [row] = await client<{ id: number; consultation_id: number | null }[]>`
			UPDATE encounters
			SET eyes_only = ${on}
			WHERE id = ${id} AND patient_id = ${patientId}
			RETURNING id, consultation_id
		`;
		if (!row) return false;
		if (row.consultation_id) {
			await client`
				UPDATE consultations
				SET eyes_only = ${on}
				WHERE id = ${row.consultation_id} AND patient_id = ${patientId}
			`;
		}
		return true;
	}
	const [row] =
		kind === 'prescription'
			? await client<{ id: number }[]>`UPDATE prescriptions SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`
			: kind === 'report'
				? await client<{ id: number }[]>`UPDATE self_reports SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`
				: kind === 'lab'
					? await client<{ id: number }[]>`UPDATE labs SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`
					: kind === 'imaging'
						? await client<{ id: number }[]>`UPDATE imaging_studies SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`
						: kind === 'monitoring'
							? await client<{ id: number }[]>`UPDATE monitoring_plans SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`
							: await client<{ id: number }[]>`UPDATE vaccinations SET eyes_only = ${on} WHERE id = ${id} AND patient_id = ${patientId} RETURNING id`;
	return Boolean(row);
}

async function setProcedureEyes(patientId: number, year: string, name: string, on: boolean) {
	if (!/^\d{4}$/.test(year) || !name || name.length > 80) return false;
	const [row] = await client<{ surgeries: unknown }[]>`SELECT surgeries FROM patients WHERE id = ${patientId}`;
	if (!row) return false;
	const opened = await presentChart(patientId, { surgeries: row.surgeries });
	const list = Array.isArray(opened.surgeries) ? opened.surgeries : [];
	let found = false;
	const next = list.map((item) => {
		if (!item || typeof item !== 'object') return item;
		const entry = item as { year?: string; name?: string };
		if (String(entry.year ?? '') !== year || String(entry.name ?? '').trim() !== name) return item;
		found = true;
		return { ...entry, eyes_only: on };
	});
	if (!found) return false;
	await client`
		UPDATE patients
		SET surgeries = ${JSON.stringify(await sealText(patientId, 'surgeries', JSON.stringify(next)))}::jsonb
		WHERE id = ${patientId}
	`;
	return true;
}
