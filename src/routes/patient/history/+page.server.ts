import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { removeAddedScan } from '#lib/server/circle';
import {
	actingPatient,
	allDoseLogsFor,
	certificatesForPatient,
	deleteSelfMonitoringPlan,
	deleteSelfPrescriptionItem,
	deleteSelfReport,
	deleteSelfVaccination,
	deleteSelfVital,
	encountersFor,
	imagingFor,
	labsFor,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientAppointments,
	patientForUser,
	prescriptionsFor,
	selfReportsFor,
	tasksForPatient,
	vaccinationsForPatient,
	vitalsFor
} from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	return { today: liveDay(), record: historyFor(locals) };
}

async function historyFor(locals: App.Locals) {
	if (!locals.user) return null;
	const patient = await actingPatient(locals.user);
	if (!patient) return null;
	const [
		encounters,
		imaging,
		labs,
		reports,
		vaccinations,
		tasks,
		monitoringPlans,
		monitoringEntries,
		vitals,
		prescriptions,
		appointments,
		certificates,
		doseLogs
	] = await Promise.all([
		encountersFor(patient.id),
		imagingFor(patient.id),
		labsFor(patient.id),
		selfReportsFor(patient.id),
		vaccinationsForPatient(patient.id),
		tasksForPatient(patient.id),
		monitoringPlansForPatient(patient.id),
		monitoringEntriesForPatient(patient.id),
		vitalsFor(patient.id),
		prescriptionsFor(patient.id),
		patientAppointments(patient.id),
		certificatesForPatient(patient.id),
		allDoseLogsFor(patient.id)
	]);
	return {
		encounters,
		imaging,
		labs,
		reports,
		vaccinations,
		tasks,
		monitoringPlans,
		monitoringEntries,
		vitals,
		prescriptions,
		appointments: [...appointments.today, ...appointments.upcoming],
		certificates,
		doseLogs
	};
}

export const actions = {
	remove: async ({ request, locals, url }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const kind = String(data.get('kind') ?? '');
		const id = Number(data.get('id'));
		if (!Number.isInteger(id) || id <= 0) return fail(400, { message: 'Record not found.' });
		let removed = false;
		if (kind === 'report') removed = await deleteSelfReport(patient.id, id);
		else if (kind === 'vaccination') removed = await deleteSelfVaccination(patient.id, id);
		else if (kind === 'monitoring') removed = await deleteSelfMonitoringPlan(patient.id, id);
		else if (kind === 'otc_item') removed = await deleteSelfPrescriptionItem(patient.id, id);
		else if (kind === 'vital') removed = await deleteSelfVital(patient.id, id);
		else if (kind === 'scan') removed = await removeAddedScan(patient.id, id);
		if (!removed) return fail(400, { message: 'Only self-reported items can be removed from your chart.' });
		const view = url.searchParams.get('view');
		redirect(303, `/patient/history?${view ? `view=${encodeURIComponent(view)}&` : ''}notice=Removed%20from%20chart`);
	}
};
