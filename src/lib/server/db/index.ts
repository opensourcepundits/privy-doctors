import { neon, types as neonTypes } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { DATABASE_URL, DATABASE_URL_UNPOOLED, POSTGRES_URL } from '$app/env/private';
import { createQueryCache } from './cache';
import * as schema from './schema';

// Keep Postgres DATE (1082) and TIMESTAMP WITHOUT TIME ZONE (1114) as literal wall-clock strings
// so user-reported times are never reinterpreted in the server's UTC timezone.
// TIMESTAMPTZ (1184) continues to parse as a true UTC Date instant.
neonTypes.setTypeParser(neonTypes.builtins.TIMESTAMP, (value: string) => value);
neonTypes.setTypeParser(neonTypes.builtins.DATE, (value: string) => value);

export interface ClinicSql {
	<T = Record<string, unknown>[]>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T>;
	begin<T>(fn: (sql: ClinicSql) => Promise<T>): Promise<T>;
	unsafe<T = Record<string, unknown>[]>(query: string, args?: unknown[]): Promise<T>;
}

export function databaseUrl() {
	const url = DATABASE_URL || POSTGRES_URL || DATABASE_URL_UNPOOLED;
	if (!url) {
		throw new Error('Set DATABASE_URL. The Vercel Neon integration provides the pooled connection string.');
	}
	return url;
}

function localDatabase(url: string) {
	return /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);
}

function postgresOptions(url: string): postgres.Options<Record<string, postgres.PostgresType>> {
	const local = localDatabase(url);
	return {
		prepare: false,
		max: local ? 10 : 1,
		idle_timeout: local ? 20 : 10,
		connect_timeout: 10,
		...(local ? { ssl: false } : { ssl: 'require' }),
		types: {
			date: {
				to: 1184,
				from: [1184],
				serialize: (value: Date | string) => (value instanceof Date ? value : new Date(value)).toISOString(),
				parse: (value: string) => new Date(value)
			},
			wallClock: {
				to: 25,
				from: [1082, 1114],
				serialize: (value: unknown) => String(value),
				parse: (value: string) => value
			}
		}
	};
}

function tcpUrl(url: string) {
	if (localDatabase(url)) return url;
	const parsed = new URL(url);
	parsed.searchParams.delete('channel_binding');
	return parsed.toString();
}

// Vercel freezes the function between clicks, which drops a TCP connection to Neon.
// The next page then waits while that connection is opened again. HTTPS queries do not keep a socket.
function neonDatabase(url: string) {
	const http = neon(url, { fetchOptions: { cache: 'no-store' } });
	// Repeated reads stay in this process for 20 seconds. Any write drops them.
	const cache = createQueryCache((strings, ...values) => http(strings, ...values));
	let writer: postgres.Sql | undefined;
	const query = (<T>(strings: TemplateStringsArray, ...values: unknown[]) => cache.query<T>(strings, ...values)) as ClinicSql;
	query.begin = (async (fn) => {
		try {
			writer ??= postgres(tcpUrl(url), postgresOptions(url));
			return await writer.begin(fn as never);
		} finally {
			cache.clear();
		}
	}) as ClinicSql['begin'];
	query.unsafe = (async (text, args = []) => {
		cache.clear();
		writer ??= postgres(tcpUrl(url), postgresOptions(url));
		return writer.unsafe(text, args as never[]);
	}) as ClinicSql['unsafe'];
	return { query, http };
}

export function connectSql(connectionString: string): ClinicSql {
	return postgres(tcpUrl(connectionString), postgresOptions(connectionString)) as unknown as ClinicSql;
}

const url = databaseUrl();
const local = localDatabase(url) ? postgres(url, postgresOptions(url)) : null;
const remote = local ? null : neonDatabase(url);

export const client: ClinicSql = local ? (local as unknown as ClinicSql) : remote!.query;

export const db = local ? drizzlePostgres(local, { schema }) : drizzleNeon(remote!.http, { schema });
