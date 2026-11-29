import { createHash, randomBytes } from 'node:crypto';
import { forgetSessions, loginSucceeded } from './auth';
import { client } from './db';
import { mailConfigured, sendMail } from './mail';
import { hashPassword } from './password';

let table: Promise<void> | null = null;

function ensurePasswordResets() {
	table ??= client`
		CREATE TABLE IF NOT EXISTS password_resets (
			token_hash text PRIMARY KEY,
			user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			expires_at timestamp NOT NULL,
			created_at timestamp NOT NULL
		)
	`
		.then(() => client`CREATE INDEX IF NOT EXISTS password_resets_user_id_idx ON password_resets (user_id)`)
		.then(() => undefined)
		.catch((error) => {
			table = null;
			throw error;
		});
	return table;
}

function tokenHash(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

export function resetToken(token: string) {
	return /^[a-f0-9]{64}$/.test(token) ? token : '';
}

export async function requestPasswordReset(email: string, role: 'doctor' | 'patient', origin: string) {
	if (process.env.NODE_ENV === 'production' && !mailConfigured()) {
		return { error: 'Password reset email is not available right now.' as const };
	}
	await ensurePasswordResets();
	const [user] = await client<{ id: number; email: string; role: 'doctor' | 'patient' }[]>`
		SELECT id, email, role FROM users WHERE lower(email) = ${email}
	`;
	if (!user || user.role !== role) return { sent: true as const };
	const [recent] = await client<{ user_id: number }[]>`
		SELECT user_id FROM password_resets
		WHERE user_id = ${user.id} AND created_at > now() - interval '1 minute'
	`;
	if (recent) return { sent: true as const };
	const token = randomBytes(32).toString('hex');
	const hash = tokenHash(token);
	await client.begin(async (sql) => {
		await sql`DELETE FROM password_resets WHERE user_id = ${user.id} OR expires_at <= now()`;
		await sql`
			INSERT INTO password_resets (token_hash, user_id, expires_at, created_at)
			VALUES (${hash}, ${user.id}, now() + interval '10 minutes', now())
		`;
	});
	const link = `${origin}/reset/${token}`;
	if (!mailConfigured()) return { sent: true as const, devLink: link };
	try {
		await sendMail(
			user.email,
			'Reset your careOS password',
			`Hi there,\n\nWe received a request to reset the password for your careOS account. To keep your account secure and get you back in quickly, just click the link below within the next 10 minutes to create a new password:\n\n${link}\n\nIf you didn't request this change, no need to worry—you can safely ignore this email and your current password will stay the same.\n\nThe careOS team`
		);
	} catch (error) {
		await client`DELETE FROM password_resets WHERE token_hash = ${hash}`;
		console.error(error instanceof Error ? error.message : 'Password reset email could not be sent.');
		return { error: 'The reset email could not be sent. Try again.' as const };
	}
	return { sent: true as const };
}

export async function passwordResetRole(token: string) {
	const raw = resetToken(token);
	if (!raw) return null;
	await ensurePasswordResets();
	const [row] = await client<{ role: 'doctor' | 'patient' }[]>`
		SELECT u.role
		FROM password_resets r
		JOIN users u ON u.id = r.user_id
		WHERE r.token_hash = ${tokenHash(raw)} AND r.expires_at > now()
	`;
	return row?.role ?? null;
}

export async function completePasswordReset(token: string, password: string) {
	const raw = resetToken(token);
	if (!raw) return { error: 'This reset link is invalid or has expired.' as const };
	if (password.length < 8) return { error: 'Use a password of at least 8 characters.' as const };
	await ensurePasswordResets();
	const passwordHash = hashPassword(password);
	const saved = await client.begin(async (sql) => {
		const [row] = await sql<{ user_id: number; role: 'doctor' | 'patient'; email: string }[]>`
			DELETE FROM password_resets AS r
			USING users AS u
			WHERE r.token_hash = ${tokenHash(raw)}
				AND r.expires_at > now()
				AND u.id = r.user_id
			RETURNING r.user_id, u.role, u.email
		`;
		if (!row) return null;
		await sql`UPDATE users SET password_hash = ${passwordHash} WHERE id = ${row.user_id}`;
		const sessions = await sql<{ id: string }[]>`DELETE FROM sessions WHERE user_id = ${row.user_id} RETURNING id`;
		return { role: row.role, email: row.email, sessionIds: sessions.map((session) => session.id) };
	});
	if (!saved) return { error: 'This reset link is invalid or has expired.' as const };
	forgetSessions(saved.sessionIds);
	loginSucceeded(saved.email);
	return { role: saved.role };
}
