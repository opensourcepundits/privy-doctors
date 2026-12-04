import {
	actingPatient,
	encountersFor,
	imagingFor,
	labsFor,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	prescriptionsFor,
	selfReportsFor,
	tasksForPatient,
	vaccinationsForPatient,
	vitalsFor
} from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	return { record: historyFor(locals) };
}

async function historyFor(locals: App.Locals) {
	if (!locals.user) return null;
	const patient = await actingPatient(locals.user);
	if (!patient) return null;
	const [encounters, imaging, labs, reports, vaccinations, tasks, monitoringPlans, monitoringEntries, vitals, prescriptions] =
		await Promise.all([
			encountersFor(patient.id),
			imagingFor(patient.id),
			labsFor(patient.id),
			selfReportsFor(patient.id),
			vaccinationsForPatient(patient.id),
			tasksForPatient(patient.id),
			monitoringPlansForPatient(patient.id),
			monitoringEntriesForPatient(patient.id),
			vitalsFor(patient.id),
			prescriptionsFor(patient.id)
		]);
	return { encounters, imaging, labs, reports, vaccinations, tasks, monitoringPlans, monitoringEntries, vitals, prescriptions };
}
