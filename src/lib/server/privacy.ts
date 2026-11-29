import { client } from './db';

export async function setEyesOnly(patientId: number, kind: 'encounter' | 'prescription' | 'report', id: number, on: boolean) {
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
	if (kind === 'prescription') {
		const [row] = await client<{ id: number }[]>`
			UPDATE prescriptions
			SET eyes_only = ${on}
			WHERE id = ${id} AND patient_id = ${patientId}
			RETURNING id
		`;
		return Boolean(row);
	}
	const [row] = await client<{ id: number }[]>`
		UPDATE self_reports
		SET eyes_only = ${on}
		WHERE id = ${id} AND patient_id = ${patientId} AND kind = 'treatment'
		RETURNING id
	`;
	return Boolean(row);
}
