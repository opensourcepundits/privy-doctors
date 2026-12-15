import { test, expect } from '@playwright/test';
import { accounts, hold, note, openPage, publish, shot, signInDoctor, signInPatient } from './lib/studio';

test('instant access by scanning a record QR or typing an access code', async ({ browser }) => {
	const patient = await openPage(browser, 'Patient');
	const doctor = await openPage(browser, 'Doctor');

	await signInPatient(patient);
	await patient.goto('/patient/profile');
	await expect(patient.getByRole('img', { name: /QR code/ })).toBeVisible();
	await patient.getByRole('button', { name: /Generate/ }).click();
	await patient.waitForURL(/notice=/);
	const code = (await patient.locator('p.font-mono').innerText()).trim();
	expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
	await shot(patient, '01-patient-qr-and-code.png');
	await hold(1200);

	await signInDoctor(doctor, accounts.remote);
	await doctor.goto('/doctor/scan');
	await expect(doctor.getByRole('heading', { name: 'Scan a patient code' })).toBeVisible();
	await doctor.getByRole('button', { name: 'Start scanning' }).click();
	const opened = await doctor
		.waitForURL(/\/doctor\/patients\/PID-4089/, { timeout: 12_000 })
		.then(() => true)
		.catch(() => false);

	if (!opened) {
		const cameraError = await doctor.locator('section p').allInnerTexts();
		note(`01 QR scan did not open the chart. On-screen text: ${cameraError.join(' | ')}`);
		await doctor.locator('#access-code').fill(code);
		await shot(doctor, '01-doctor-typing-code.png');
		await doctor.getByRole('button', { name: 'Open the record' }).click();
		await doctor.waitForURL(/\/doctor\/patients\/PID-4089/);
		note('01 Access was granted by typing the one-time code after the camera did not read the QR.');
	} else {
		note('01 The doctor camera read the patient record QR and opened the chart.');
	}

	await expect(doctor.getByText('Record access granted')).toBeVisible();
	await expect(doctor.getByRole('heading', { name: /Noor Yadallee/ })).toBeVisible();
	await expect(doctor.getByText(/Critical allergies/)).toBeVisible();
	await shot(doctor, '01-doctor-chart-opened.png');
	await hold(1400);

	await patient.goto('/patient');
	await patient.getByRole('button', { name: /Notifications/ }).click();
	await expect(patient.getByText('Record access granted')).toBeVisible();
	await shot(patient, '01-patient-notified.png');
	await hold(1400);

	await publish('01-qr-instant-access', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
