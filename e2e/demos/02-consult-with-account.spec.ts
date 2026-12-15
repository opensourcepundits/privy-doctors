import { test, expect } from '@playwright/test';
import { accounts, hold, openPage, publish, shot, signInDoctor, signInPatient, startConsult } from './lib/studio';

test('start a consultation with a patient who already has an account', async ({ browser }) => {
	const doctor = await openPage(browser, 'Doctor');
	const patient = await openPage(browser, 'Patient');

	await signInPatient(patient);
	await expect(patient.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(patient.getByText('Noor Yadallee').first()).toBeVisible();
	await shot(patient, '02-patient-account-home.png');

	await signInDoctor(doctor, accounts.gp);
	await startConsult(doctor, 'Noor Yadallee');
	await expect(doctor.getByRole('heading', { name: 'Clinical intake and notes' })).toBeVisible();
	await expect(doctor.getByRole('heading', { name: 'Noor Yadallee' })).toBeVisible();
	await expect(doctor.getByText('PID-4089').first()).toBeVisible();
	await expect(doctor.getByText(/NIC /).first()).toBeVisible();
	await shot(doctor, '02-consult-started.png');
	await hold(1600);

	await publish('02-consult-with-account', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
