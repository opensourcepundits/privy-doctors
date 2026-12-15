import { test, expect } from '@playwright/test';
import { accounts, hold, openPage, publish, shot, signInDoctor } from './lib/studio';

test('set several clinic ranges on one day and a full day on another', async ({ browser }) => {
	const doctor = await openPage(browser, 'Doctor', true);
	await signInDoctor(doctor, accounts.gp);
	await doctor.goto('/doctor/profile');
	const clinic = doctor.locator('article').filter({ hasText: 'Clinic consultation hours' });
	await expect(clinic.getByRole('button', { name: 'Save clinic hours' })).toBeVisible();

	await clinic.locator('#clinic-day').selectOption('6');
	await hold(700);
	for (let attempt = 0; attempt < 3 && !(await clinic.locator('#clinic-start-2').isVisible().catch(() => false)); attempt += 1) {
		await clinic.getByRole('button', { name: 'Add another range' }).click();
	}
	await clinic.locator('#clinic-start-0').fill('09:00');
	await clinic.locator('#clinic-end-0').fill('11:00');
	await clinic.locator('#clinic-start-1').fill('13:00');
	await clinic.locator('#clinic-end-1').fill('15:00');
	await clinic.locator('#clinic-start-2').fill('18:00');
	await clinic.locator('#clinic-end-2').fill('21:00');
	await shot(doctor, '07-saturday-ranges.png');
	await clinic.getByRole('button', { name: 'Save clinic hours' }).click();
	await doctor.waitForURL(/notice=/);
	await expect(doctor.getByText('Hours saved')).toBeVisible();

	const saved = doctor.locator('article').filter({ hasText: 'Clinic consultation hours' });
	const saturday = saved.locator('li', { hasText: 'Saturday' });
	await expect(saturday.getByText('9:00 AM to 11:00 AM')).toBeVisible();
	await expect(saturday.getByText('1:00 PM to 3:00 PM')).toBeVisible();
	await expect(saturday.getByText('6:00 PM to 9:00 PM')).toBeVisible();

	await saved.locator('#clinic-day').selectOption('0');
	await hold(700);
	await saved.locator('#clinic-start-0').fill('09:00');
	await saved.locator('#clinic-end-0').fill('17:00');
	await saved.getByRole('button', { name: 'Save clinic hours' }).click();
	await doctor.waitForURL(/notice=/);
	const listed = doctor.locator('article').filter({ hasText: 'Clinic consultation hours' });
	const sunday = listed.locator('li', { hasText: 'Sunday' });
	await expect(sunday.getByText('9:00 AM to 5:00 PM')).toBeVisible();
	await saturday.scrollIntoViewIfNeeded();
	await shot(doctor, '07-hours-saved.png');
	await hold(1400);

	await publish('07-availability', [{ page: doctor, label: 'Doctor' }]);
});
