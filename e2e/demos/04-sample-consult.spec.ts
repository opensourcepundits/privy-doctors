import { test, expect } from '@playwright/test';
import { accounts, hold, openPage, publish, shot, signInDoctor, startConsult } from './lib/studio';

test('record observations, symptoms and notes, then order and give tests and vaccines', async ({ browser }) => {
	const doctor = await openPage(browser, 'Doctor', true);
	await signInDoctor(doctor, accounts.gp);
	await startConsult(doctor, 'Noor Yadallee');

	await doctor.locator('select[name="kind"]').selectOption('Vital Sign');
	await doctor.locator('input[name="label"]').fill('Blood pressure 128/78');
	await doctor.locator('input[name="detail"]').fill('Sitting, left arm');
	await doctor.getByRole('button', { name: 'Add to log' }).click();
	await expect(doctor.getByText('Blood pressure 128/78')).toBeVisible();

	await doctor.locator('select[name="kind"]').selectOption('Symptom');
	await doctor.locator('input[name="label"]').fill('Mild chest tightness');
	await doctor.locator('input[name="detail"]').fill('After one flight of stairs');
	await doctor.getByRole('button', { name: 'Add to log' }).click();
	await expect(doctor.getByText('Mild chest tightness')).toBeVisible();

	await doctor.locator('select[name="kind"]').selectOption('Observation');
	await doctor.locator('input[name="label"]').fill('Lungs clear');
	await doctor.locator('input[name="detail"]').fill('No added sounds');
	await doctor.getByRole('button', { name: 'Add to log' }).click();
	await expect(doctor.getByText('Lungs clear')).toBeVisible();

	await doctor.locator('#narrative').fill(
		'Fictional demo consult. Mild exertional tightness. Exam unremarkable. ECG and influenza vaccine addressed this visit.'
	);
	await shot(doctor, '04-intake-notes.png');
	await doctor.getByRole('button', { name: 'Proceed to orders and disposition' }).click();
	await doctor.waitForURL(/\/consult\/orders/);

	await doctor.getByRole('button', { name: 'Order diagnostic' }).click();
	await doctor.getByPlaceholder('Test').fill('12-lead ECG');
	await doctor.getByRole('button', { name: 'Save diagnostic' }).click();
	await expect(doctor.getByText('12-lead ECG')).toBeVisible();
	await expect(doctor.getByText('On the patient checklist')).toBeVisible();

	await doctor.getByRole('button', { name: 'Record a dose given now' }).click();
	await doctor.locator('form[action="?/give"] input[name="name"]').fill('Influenza vaccine');
	await doctor.locator('#vax-given').evaluate((input) => {
		if (input instanceof HTMLInputElement && !input.value) input.value = new Date().toISOString().slice(0, 10);
	});
	await doctor.locator('form[action="?/give"] input[name="site"]').fill('Left deltoid');
	await doctor.locator('form[action="?/give"] input[name="lot"]').fill('DEMO-LOT-19');
	await doctor.getByRole('button', { name: 'Save dose on the vaccination card' }).click();
	await expect(doctor.getByText('Dose given in this visit')).toBeVisible();

	await doctor.getByRole('button', { name: 'Order a dose for later' }).click();
	await doctor.locator('form[action="?/orderVaccine"] input[name="name"]').fill('Tdap booster');
	await doctor.locator('form[action="?/orderVaccine"] input[name="note"]').fill('Book this when convenient. Fictional order.');
	await doctor.getByRole('button', { name: 'Put on the patient to-do list' }).click();
	await expect(doctor.getByText('Ordered for later')).toBeVisible();
	await shot(doctor, '04-orders-tests-vaccines.png');

	await doctor.locator('#bill-total').fill('45');
	await doctor.locator('#consult-title').fill('Exertional tightness review');
	await doctor.locator('#bill-total').scrollIntoViewIfNeeded();
	await doctor.getByRole('button', { name: 'Authorize orders and finalize consultation' }).click();
	await doctor.waitForURL(/tab=consults/);
	await expect(doctor.getByText(/saved to this patient record/)).toBeVisible();
	await hold(1400);
	await shot(doctor, '04-consult-saved.png');

	await publish('04-sample-consult', [{ page: doctor, label: 'Doctor' }]);
});
