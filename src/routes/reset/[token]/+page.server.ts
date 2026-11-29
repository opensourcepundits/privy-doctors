import { fail, redirect } from '@sveltejs/kit';
import { completePasswordReset, passwordResetRole, resetToken } from '#lib/server/password-reset';

export async function load({ params }) {
	const token = resetToken(params.token);
	const role = token ? await passwordResetRole(token) : null;
	return { valid: Boolean(role), role: role ?? 'patient' };
}

export const actions = {
	default: async ({ request, params }) => {
		const data = await request.formData();
		const password = String(data.get('password') ?? '');
		const confirm = String(data.get('confirm') ?? '');
		if (password.length < 8) return fail(400, { message: 'Use a password of at least 8 characters.' });
		if (password !== confirm) return fail(400, { message: 'Those passwords do not match.' });
		const result = await completePasswordReset(params.token, password);
		if ('error' in result) return fail(400, { message: result.error });
		const login = result.role === 'doctor' ? '/doctors/login' : '/login';
		redirect(303, `${login}?reset=1`);
	}
};
