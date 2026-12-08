// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface CircleSession {
			actorId: number;
			actorName: string;
			ownerId: number;
			pid: string;
			name: string;
			view_chart: boolean;
			accept_access: boolean;
			add_records: boolean;
		}

		interface Locals {
			user: {
				id: number;
				email: string;
				role: 'doctor' | 'patient';
				name: string;
			} | null;
			circle: CircleSession | null;
		}
	}
}

export {};
