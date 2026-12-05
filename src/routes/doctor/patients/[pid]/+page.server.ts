import { redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import {
	allDoseLogsFor,
	certificatesForPatient,
	consultationsFor,
	encountersFor,
	imagingFor,
	labsFor,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	orderLab,
	patientAppointments,
	prescriptionsFor,
	selfReportsFor,
	tasksForPatient,
	vaccinationsForPatient,
	vitalsFor
} from '#lib/server/clinic';
import { requireChart } from '#lib/server/guard';

export async function load({ parent }: { parent: () => Promise<{ patient: { id: number } }> }) {
	const { patient } = await parent();
	const [
		encounters,
		prescriptions,
		imaging,
		labs,
		tasks,
		reports,
		consultations,
		vaccinations,
		monitoringPlans,
		monitoringEntries,
		vitals,
		doseLogs,
		certificates,
		appointments
	] = await Promise.all([
		encountersFor(patient.id),
		prescriptionsFor(patient.id),
		imagingFor(patient.id),
		labsFor(patient.id),
		tasksForPatient(patient.id, { forDoctor: true }),
		selfReportsFor(patient.id),
		consultationsFor(patient.id),
		vaccinationsForPatient(patient.id),
		monitoringPlansForPatient(patient.id, { forDoctor: true }),
		monitoringEntriesForPatient(patient.id),
		vitalsFor(patient.id),
		allDoseLogsFor(patient.id),
		certificatesForPatient(patient.id),
		patientAppointments(patient.id)
	]);
	const visiblePlanIds = new Set(monitoringPlans.map((plan) => plan.id));
	const visibleEntries = monitoringEntries.filter((entry) => visiblePlanIds.has(entry.plan_id));
	return {
		today: liveDay(),
		chart: {
			encounters,
			prescriptions,
			imaging,
			labs,
			tasks,
			reports,
			consultations,
			vaccinations,
			monitoringPlans,
			monitoringEntries: visibleEntries,
			vitals,
			doseLogs,
			certificates,
			appointments: [...appointments.today, ...appointments.upcoming]
		}
	};
}

export const actions = {
	orderLab: async ({ request, params, locals }) => {
		const { doctor, patient } = await requireChart(locals, params.pid);
		const data = await request.formData();
		const name = String(data.get('name') ?? '').trim();
		const facility = String(data.get('facility') ?? '').trim();
		if (!name) return { message: 'Name the laboratory panel.' };
		const orderedBy = `${doctor.name}, ${doctor.credentials}`;
		await orderLab(patient.id, doctor.id, name, facility || 'Quest Diagnostics', orderedBy);
		redirect(303, `/doctor/patients/${params.pid}?tab=labs&notice=${encodeURIComponent('Laboratory order saved')}`);
	}
};
