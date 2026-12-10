import { test, expect } from '@playwright/test';
import { accounts, hold, note, openPage, publish, shot, signInDoctor, signInPatient, startConsult } from './lib/studio';

test('make a bill as one total and as an itemised list', async ({ browser }) => {
	const doctor = await openPage(browser, 'Doctor');
	const patient = await openPage(browser, 'Patient');
	await signInPatient(patient);
	await patient.goto('/patient/billing');
	await expect(patient.getByRole('heading', { name: 'Statements', exact: true })).toBeVisible();

	await signInDoctor(doctor, accounts.gp);
	await startConsult(doctor, 'Noor Yadallee');
	await doctor.locator('#narrative').fill('Fictional billing demo. One total for the whole visit.');
	await doctor.getByRole('button', { name: 'Proceed to orders and disposition' }).click();
	await doctor.waitForURL(/\/consult\/orders/);
	await expect(doctor.getByRole('heading', { name: 'Bill' })).toBeVisible();
	await doctor.locator('#bill-total').fill('120');
	await shot(doctor, '05-lump-sum.png');
	await doctor.locator('#consult-title').fill('Follow-up review, single total');
	await doctor.getByRole('button', { name: 'Authorize orders and finalize consultation' }).click();
	await doctor.waitForURL(/tab=consults/);
	await expect(doctor.getByText('Follow-up review, single total').first()).toBeVisible();
	await hold(800);

	await patient.goto('/patient/billing');
	await expect(patient.getByRole('heading', { name: 'Statements', exact: true })).toBeVisible();
	await expect(patient.getByText('$120.00').first()).toBeVisible();
	await expect(patient.getByText('Consultation', { exact: true }).first()).toBeVisible();
	await shot(patient, '05-patient-lump-sum.png');
	await patient.goto('/patient/history?view=consultations');
	await expect(patient.getByText('Follow-up review, single total').first()).toBeVisible();
	await hold(900);

	await startConsult(doctor, 'Noor Yadallee');
	await doctor.locator('#narrative').fill('Fictional billing demo. Charges listed separately.');
	await doctor.getByRole('button', { name: 'Proceed to orders and disposition' }).click();
	await doctor.waitForURL(/\/consult\/orders/);
	await doctor.getByRole('checkbox', { name: 'List each charge' }).check();
	await doctor.getByPlaceholder('Consultation fee').fill('Consultation fee');
	await doctor.getByPlaceholder('0.00').first().fill('80');
	await doctor.getByRole('button', { name: 'Add a charge' }).click();
	await doctor.getByPlaceholder('Consultation fee').nth(1).fill('12-lead ECG');
	await doctor.getByPlaceholder('0.00').nth(1).fill('40');
	await doctor.getByRole('button', { name: 'Add a charge' }).click();
	await doctor.getByPlaceholder('Consultation fee').nth(2).fill('Vaccine administration');
	await doctor.getByPlaceholder('0.00').nth(2).fill('15');
	await expect(doctor.getByPlaceholder('Consultation fee').nth(2)).toHaveValue('Vaccine administration');
	await expect(doctor.getByText('$135.00')).toBeVisible();
	await shot(doctor, '05-itemised.png');
	await doctor.locator('#consult-title').fill('Itemised visit charges');
	await doctor.getByRole('button', { name: 'Authorize orders and finalize consultation' }).click();
	await doctor.waitForURL(/tab=consults/);

	await expect(doctor.getByText('Itemised visit charges').first()).toBeVisible();
	await patient.goto('/patient/billing');
	await expect(patient.getByText('Consultation fee', { exact: true }).first()).toBeVisible();
	await expect(patient.getByText('12-lead ECG').first()).toBeVisible();
	await expect(patient.getByText('Vaccine administration').first()).toBeVisible();
	await expect(patient.getByText('$135.00').first()).toBeVisible();
	await shot(patient, '05-patient-itemised.png');
	await hold(1400);
	note('Statements keep the invoice title "Clinic consultation". The visit name is the consultation title on the chart. A lump sum is one line named Consultation; itemised bills list each charge.');

	await publish('05-billing', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
