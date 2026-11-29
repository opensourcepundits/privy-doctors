import { MAIL_FROM, RESEND_API_KEY } from '$app/env/private';

function configured(name: string, fallback: string | undefined) {
	const value = process.env[name]?.trim() || fallback?.trim();
	return value || '';
}

export function mailConfigured() {
	return Boolean(configured('RESEND_API_KEY', RESEND_API_KEY) && configured('MAIL_FROM', MAIL_FROM));
}

export async function sendMail(to: string, subject: string, text: string) {
	const key = configured('RESEND_API_KEY', RESEND_API_KEY);
	const from = configured('MAIL_FROM', MAIL_FROM);
	if (!key || !from) throw new Error('Password reset email is not configured.');
	const response = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${key}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({ from, to, subject, text })
	});
	if (!response.ok) throw new Error('Password reset email could not be sent.');
}
