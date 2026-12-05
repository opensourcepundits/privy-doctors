import { consultHistory } from '#lib/server/clinic';

export function load({ parent }) {
	return { history: parent().then(({ doctor }) => consultHistory(doctor.id)) };
}
