import { test, expect } from '@playwright/test';
import { accounts, hold, note, openPage, publish, shot, signInDoctor, signInPatient } from './lib/studio';

const reason = 'Demo booking for a blood pressure check. Fictional.';

test('book, reschedule, and decline an appointment', async ({ browser }) => {
	const patient = await openPage(browser, 'Patient');
	const doctor = await openPage(browser, 'Doctor');

	await signInDoctor(doctor, accounts.gp);
	await doctor.goto('/doctor');

	await signInPatient(patient);
	await patient.goto('/patient/book');
	await expect(patient.getByRole('heading', { name: 'Book an appointment' })).toBeVisible();
	await patient.getByPlaceholder('Search by doctor name').fill('Irfan');
	const card = patient.locator('div').filter({ has: patient.getByRole('link', { name: 'Dr. Irfan Ameerudden' }) }).last();
	await card.locator('p').last().click();
	await expect(patient.getByRole('heading', { name: 'Dr. Irfan Ameerudden' })).toBeVisible();
	await patient.locator('form button[aria-label]:not([disabled])').first().click();
	await patient
		.locator('form button')
		.filter({ hasText: /^\d{1,2}:\d{2}\s*[AP]M$/ })
		.first()
		.click();
	await patient.locator('textarea[name="reason"]').fill(reason);
	await shot(patient, '08-booking-slot.png');
	await patient.getByRole('button', { name: 'Book this time' }).click();
	await patient.waitForURL(/\/patient\?/);
	await expect(patient.getByText('Appointment booked')).toBeVisible();
	await hold(800);

	const upcoming = doctor.locator('section').filter({ has: doctor.locator('#upcoming-heading') });
	await doctor.reload();
	const visit = upcoming.locator('li').filter({ hasText: 'Noor Yadallee' }).last();
	await visit.getByText('Details').click();
	await expect(visit.getByText(reason)).toBeVisible();
	await shot(doctor, '08-doctor-request.png');
	await visit.getByRole('button', { name: 'Approve' }).click();
	await doctor.waitForURL(/notice=/);
	await expect(doctor.getByText('Appointment approved')).toBeVisible();
	await hold(700);

	await patient.goto('/patient/tasks');
	const booked = patient.locator('article').filter({ hasText: reason });
	await booked.getByRole('button', { name: 'Reschedule' }).click();
	const day = booked.locator('select[name="day"]');
	if ((await day.locator('option').count()) > 1) await day.selectOption({ index: 1 });
	const time = booked.locator('select[name="starts_at"]');
	await expect(time.locator('option').first()).toBeAttached();
	if ((await time.locator('option').count()) > 1) await time.selectOption({ index: 1 });
	await shot(patient, '08-reschedule.png');
	await booked.getByRole('button', { name: 'Move visit' }).click();
	await patient.waitForURL(/notice=/);
	await expect(patient.getByText('Appointment rescheduled')).toBeVisible();
	await hold(700);

	await doctor.goto('/doctor');
	const moved = doctor.locator('section').filter({ has: doctor.locator('#upcoming-heading') }).locator('li').filter({ hasText: 'Noor Yadallee' }).last();
	await moved.getByText('Details').click();
	await moved.getByRole('button', { name: 'Decline' }).click();
	await moved.locator('textarea[name="note"]').fill('Demo cancellation. This fictional visit will not go ahead.');
	await shot(doctor, '08-decline.png');
	await moved.getByRole('button', { name: 'Decline visit' }).click();
	await doctor.waitForURL(/notice=/);
	await expect(doctor.getByText('Appointment declined')).toBeVisible();
	note('08 The app has no Cancel control. The doctor declines the visit, which closes it. A patient cannot cancel from the portal.');

	await patient.goto('/patient');
	await patient.getByRole('button', { name: /Notifications/ }).click();
	await expect(patient.getByText('Appointment declined')).toBeVisible();
	await shot(patient, '08-patient-declined.png');
	await hold(1400);

	await publish('08-appointments', [
		{ page: doctor, label: 'Doctor' },
		{ page: patient, label: 'Patient' }
	]);
});
