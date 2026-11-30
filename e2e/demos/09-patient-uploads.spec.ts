import path from 'node:path';
import { test, expect } from '@playwright/test';
import { accounts, hold, openPage, outputDir, publish, shot, signInDoctor, signInPatient } from './lib/studio';

test('a patient uploads a lab file and an image, and the doctor opens them', async ({ browser }) => {
	const patient = await openPage(browser, 'Patient');
	const doctor = await openPage(browser, 'Doctor');
	const title = 'Demo lipid panel and chest image';

	await signInDoctor(doctor, accounts.gp);
	await doctor.goto('/doctor/patients/PID-4089');

	await signInPatient(patient);
	await patient.goto('/patient/report');
	await patient.locator('#kind').selectOption('laboratory');
	await patient.locator('#title').fill(title);
	await patient.locator('#location').fill('Riverside Demo Lab');
	await patient.locator('#detail').fill('Fictional upload for a remote review. Not a real laboratory result.');
	await patient.locator('#files').setInputFiles([
		path.join(outputDir, 'demo-lab.pdf'),
		path.join(outputDir, 'demo-chest.png')
	]);
	await patient.getByRole('button', { name: 'Tell a physician' }).click();
	await patient.getByRole('checkbox', { name: /Dr\. Irfan Ameerudden/ }).check();
	await shot(patient, '09-upload-form.png');
	await patient.getByRole('button', { name: 'Add to my history' }).click();
	await patient.waitForURL(/\/patient\/history/);
	await expect(patient.getByText(/Self report filed/)).toBeVisible();
	await expect(patient.getByText(title).first()).toBeVisible();
	await hold(800);

	await doctor.goto('/doctor/patients/PID-4089?tab=timeline');
	const row = doctor.locator('li').filter({ hasText: title }).first();
	await expect(row).toBeVisible();
	await expect(row.getByRole('img', { name: /demo-chest/ })).toBeVisible();
	await expect(row.getByRole('link', { name: 'demo-lab.pdf' })).toBeVisible();
	await shot(doctor, '09-chart-files.png');
	await hold(900);
	await row.locator('a[href*="/files/reports/"]:not([href$="download"])').click();
	await doctor.waitForURL(/\/files\/reports\/\d+$/);
	await shot(doctor, '09-image-opened.png');
	await hold(900);
	await doctor.goBack();
	const reportHref = await row.locator('a[aria-label="Open report"]').getAttribute('href');
	if (!reportHref) throw new Error('The chart row has no report link.');
	await doctor.goto(reportHref);
	await doctor.waitForURL(/\/patients\/PID-4089\/reports\//);
	await expect(doctor.getByRole('heading', { name: title })).toBeVisible();
	await expect(doctor.getByRole('img', { name: /demo-chest/ })).toBeVisible();
	await expect(doctor.getByRole('link', { name: /demo-lab\.pdf/ })).toBeVisible();
	await shot(doctor, '09-doctor-views-files.png');
	await hold(1600);

	await publish('09-patient-uploads', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
