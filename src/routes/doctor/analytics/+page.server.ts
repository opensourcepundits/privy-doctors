import { practiceActivity } from '#lib/server/clinic';

export function load({ parent }) {
	return { activity: parent().then(({ doctor }) => practiceActivity(doctor.id)) };
}
