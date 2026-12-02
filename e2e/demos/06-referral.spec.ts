import { test, expect } from '@playwright/test';
import { accounts, hold, openPage, publish, shot, signInDoctor, startConsult } from './lib/studio';

test('refer a patient to another clinician and start that visit', async ({ browser }) => {
	const referrer = await openPage(browser, 'Referring doctor');
	const specialist = await openPage(browser, 'Cardiologist');
	const noteText = 'Fictional demo referral for a remote cardiology opinion about new palpitations.';

	await signInDoctor(specialist, accounts.cardio);
	await specialist.goto('/doctor/referrals');
	await expect(specialist.getByRole('heading', { name: 'Referrals' })).toBeVisible();

	await signInDoctor(referrer, accounts.gp);
	await startConsult(referrer, 'Noor Yadallee');
	await referrer.locator('#narrative').fill('Referring for cardiology review. Fictional demo.');
	await referrer.getByRole('button', { name: 'Proceed to orders and disposition' }).click();
	await referrer.waitForURL(/\/consult\/orders/);
	await referrer.getByRole('button', { name: 'add Add', exact: true }).click();
	await referrer.locator('#specialist-search').fill('Sarah Jensen');
	await referrer.getByRole('button', { name: /Sarah Jensen/ }).first().click();
	await expect(referrer.getByText('Sarah Jensen').first()).toBeVisible();
	await referrer.locator('input[name="note"]').fill(noteText);
	await shot(referrer, '06-referral-form.png');
	await referrer.getByRole('button', { name: 'Save referral' }).click();
	await expect(referrer.getByText(noteText)).toBeVisible();
	await hold(800);

	await specialist.reload();
	const card = specialist.locator('article').filter({ hasText: noteText });
	await expect(card).toBeVisible();
	await shot(specialist, '06-incoming-referral.png');
	await card.getByRole('button', { name: 'Start consultation' }).click();
	await specialist.waitForURL(/\/consult/);
	await expect(specialist.getByText('This visit follows a referral from')).toBeVisible();
	await expect(specialist.getByText(noteText)).toBeVisible();
	await expect(specialist.getByText('Noor Yadallee')).toBeVisible();
	await shot(specialist, '06-specialist-consult.png');
	await hold(1500);

	await publish('06-referral', [
		{ page: referrer, label: 'Dr. Irfan' },
		{ page: specialist, label: 'Dr. Sarah' }
	]);
});
