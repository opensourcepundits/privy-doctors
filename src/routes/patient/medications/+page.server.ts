import { error, fail, redirect } from '@sveltejs/kit';
import { calendarEventsFromMedGraph } from '#lib/care-calendar';
import { liveDay } from '#lib/format';
import { buildMedGraphData } from '#lib/med-graphs';
import {
	actingPatient,
	addOtc,
	addPrescriptionItemNote,
	allDoseLogsFor,
	deleteSelfPrescriptionItem,
	doseLogsFor,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	prescriptionsFor,
	removePrescriptionItemNote,
	selfReportsFor,
	takeDose
} from '#lib/server/clinic';

export async function load({ locals }) {
	const today = liveDay();
	if (!locals.user) redirect(303, '/login');
	const patient = await actingPatient(locals.user);
	if (!patient) redirect(303, '/login');
	const [prescriptions, doses, allDoseLogs, monitoringPlans, monitoringEntries, selfReports] = await Promise.all([
		prescriptionsFor(patient.id),
		doseLogsFor(patient.id),
		allDoseLogsFor(patient.id),
		monitoringPlansForPatient(patient.id),
		monitoringEntriesForPatient(patient.id),
		selfReportsFor(patient.id)
	]);
	const medData = buildMedGraphData({
		prescriptions,
		doseLogs: allDoseLogs,
		monitoringPlans,
		monitoringEntries,
		selfReports,
		today
	});
	return {
		today,
		prescriptions,
		doses,
		calendarEvents: calendarEventsFromMedGraph(medData.series, medData.points, today)
	};
}

export const actions = {
	take: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Sign in required');
		const patient = await actingPatient(locals.user);
		if (!patient) error(404, 'Patient not found');
		const data = await request.formData();
		await takeDose(Number(data.get('id')), patient.id);
		redirect(303, '/patient/medications?notice=Dose marked as taken');
	},
	otc: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Sign in required');
		const patient = await actingPatient(locals.user);
		if (!patient) error(404, 'Patient not found');
		const data = await request.formData();
		const name = String(data.get('name') ?? '').trim();
		const detail = String(data.get('detail') ?? '').trim();
		if (!name) return { message: 'Name the supplement.' };
		await addOtc(patient.id, name, detail);
		redirect(303, '/patient/medications?notice=Supplement saved to your record');
	},
	removeOtc: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in as the patient to remove a supplement.' });
		const patient = await actingPatient(locals.user);
		if (!patient) return fail(404, { message: 'Patient not found.' });
		const data = await request.formData();
		const removed = await deleteSelfPrescriptionItem(patient.id, Number(data.get('id')));
		if (!removed) return fail(400, { message: 'Only self-reported supplements can be removed from your chart.' });
		redirect(303, '/patient/medications?notice=Removed%20from%20chart');
	},
	note: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Sign in required');
		const patient = await actingPatient(locals.user);
		if (!patient) error(404, 'Patient not found');
		const data = await request.formData();
		const item = Number(data.get('item'));
		const result = await addPrescriptionItemNote(patient.id, item, String(data.get('body') ?? ''));
		if ('error' in result) return fail(400, { noteMessage: result.error, noteItem: item });
		return { noted: true };
	},
	removeNote: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Sign in required');
		const patient = await actingPatient(locals.user);
		if (!patient) error(404, 'Patient not found');
		const data = await request.formData();
		const result = await removePrescriptionItemNote(patient.id, Number(data.get('id')));
		if ('error' in result) return fail(400, { noteMessage: result.error });
		return { removed: true };
	}
};
