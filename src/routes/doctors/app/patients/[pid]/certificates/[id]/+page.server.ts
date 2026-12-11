import { error } from '@sveltejs/kit';
import { soloCertificateById } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const certificate = await soloCertificateById(patient.id, Number(params.id), doctor.id);
	if (!certificate) error(404, 'Certificate not found');
	const backHref =
		certificate.consult_status === 'in_session'
			? `/doctors/app/patients/${patient.pid}/consult/orders`
			: certificate.encounter_id
				? `/doctors/app/patients/${patient.pid}/visits/${certificate.encounter_id}`
				: `/doctors/app/patients/${patient.pid}/consults/${certificate.consultation_id}`;
	const backLabel = certificate.consult_status === 'in_session' ? 'Orders' : 'Consultation';
	return { certificate: { ...certificate, nic: null, passport: null }, backHref, backLabel };
}
