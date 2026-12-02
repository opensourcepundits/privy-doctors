import { test, expect } from '@playwright/test';
import { accounts, hold, note, openPage, publish, shot, signInDoctor } from './lib/studio';

const nic = 'X849100217';

test('a walk-in consult links to a new account through the NIC', async ({ browser }) => {
	const doctor = await openPage(browser, 'Doctor');
	const patient = await openPage(browser, 'Patient');
	await patient.goto('/login');

	await signInDoctor(doctor, accounts.gp);
	await doctor.goto('/doctor/search?intent=consult');
	await doctor.getByRole('button', { name: 'New patient without an account' }).click();
	await doctor.locator('#first-name').fill('Amina');
	await doctor.locator('#last-name').fill('Laurent');
	await doctor.locator('#dob').fill('1992-04-18');
	await doctor.locator('#sex').selectOption('Female');
	await doctor.locator('#nic').fill(nic);
	await doctor.locator('#phone').fill('5550142290');
	await shot(doctor, '03-walk-in-form.png');
	await doctor.getByRole('button', { name: 'Register and start consultation' }).click();
	await doctor.waitForURL(/\/consult/);
	await expect(doctor.getByText('Amina Laurent')).toBeVisible();
	await expect(doctor.getByText(`NIC ${nic}`)).toBeVisible();
	await expect(doctor.getByText('No platform account')).toBeVisible();

	await doctor.locator('select[name="kind"]').selectOption('Symptom');
	await doctor.locator('input[name="label"]').fill('Sore throat for two days');
	await doctor.locator('input[name="detail"]').fill('No fever. Demo walk-in, fictional patient.');
	await doctor.getByRole('button', { name: 'Add to log' }).click();
	await expect(doctor.getByText('Sore throat for two days')).toBeVisible();
	await doctor.locator('#narrative').fill('Walk-in exam. Throat mildly red. No account on file yet. Fictional demo.');
	await doctor.getByRole('button', { name: 'Proceed to orders and disposition' }).click();
	await doctor.waitForURL(/\/consult\/orders/);
	await doctor.locator('#bill-total').fill('35');
	await doctor.locator('#consult-title').fill('Walk-in sore throat');
	await doctor.getByRole('button', { name: 'Authorize orders and finalize consultation' }).click();
	await doctor.waitForURL(/tab=consults/);
	await expect(doctor.getByText('Signup link')).toBeVisible();
	const link = await doctor.getByLabel('Signup link').inputValue();
	expect(link).toContain('/join/');
	note(`03 Signup link used for the fictional walk-in: ${link}`);
	await shot(doctor, '03-signup-link.png');
	await hold(1000);

	await patient.goto(link);
	await expect(patient.getByRole('heading', { name: 'Finish your account' })).toBeVisible();
	await expect(patient.getByText(/will be on your timeline/)).toBeVisible();
	await expect(patient.locator('#nic')).toHaveValue(nic);
	await shot(patient, '03-signup-preview.png');
	await patient.locator('#email').fill('amina.laurent.demo@clinica.privata');
	await patient.locator('#password').fill('clinic-demo');
	await patient.getByRole('button', { name: 'Create account' }).click();
	await patient.waitForURL(/\/patient\/history/);
	await expect(patient.getByText('Your clinic consultations are on this timeline.')).toBeVisible();
	await patient.getByRole('link', { name: 'Consultations' }).click();
	await expect(patient.getByText('Walk-in sore throat').first()).toBeVisible();
	await expect(patient.getByText('Amina Laurent').first()).toBeVisible();
	await shot(patient, '03-consult-on-timeline.png');
	await hold(1600);

	await publish('03-consult-without-account', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
