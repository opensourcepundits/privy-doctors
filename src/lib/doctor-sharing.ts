export type DoctorSharingModule =
	| 'consultNotes'
	| 'prescriptions'
	| 'treatments'
	| 'diagnostics'
	| 'vaccinations'
	| 'certificates';

export type DoctorSharingSettings = {
	shareWithPatients: boolean;
	consultNotes: boolean;
	prescriptions: boolean;
	treatments: boolean;
	diagnostics: boolean;
	vaccinations: boolean;
	certificates: boolean;
};

export const DEFAULT_DOCTOR_SHARING: DoctorSharingSettings = {
	shareWithPatients: false,
	consultNotes: false,
	prescriptions: false,
	treatments: false,
	diagnostics: false,
	vaccinations: false,
	certificates: false
};

export const DOCTOR_SHARING_MODULES: readonly {
	key: DoctorSharingModule;
	field: string;
	label: string;
	description: string;
	icon: string;
}[] = [
	{
		key: 'consultNotes',
		field: 'consult_notes',
		label: 'Consult notes & findings',
		description: 'Visit summaries, clinical narrative, symptoms, vitals, and diagnoses.',
		icon: 'stethoscope'
	},
	{
		key: 'prescriptions',
		field: 'prescriptions',
		label: 'Prescriptions',
		description: 'Medication orders, dosages, instructions, and written prescription photos.',
		icon: 'medication'
	},
	{
		key: 'treatments',
		field: 'treatments',
		label: 'Treatments & plans',
		description: 'Care plans, follow-up orders, patient tasks, and ordered tracking plans.',
		icon: 'medical_services'
	},
	{
		key: 'diagnostics',
		field: 'diagnostics',
		label: 'Labs & imaging',
		description: 'Laboratory panels, diagnostic test orders, results, and imaging studies.',
		icon: 'biotech'
	},
	{
		key: 'vaccinations',
		field: 'vaccinations',
		label: 'Vaccinations',
		description: 'Vaccines administered or ordered by you.',
		icon: 'vaccines'
	},
	{
		key: 'certificates',
		field: 'certificates',
		label: 'Medical certificates',
		description: 'Issued medical leave and fitness certificates.',
		icon: 'verified'
	}
] as const;

export function parseDoctorSharing(raw: unknown): DoctorSharingSettings {
	let source = raw;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			return { ...DEFAULT_DOCTOR_SHARING };
		}
	}
	if (!source || typeof source !== 'object' || Array.isArray(source)) {
		return { ...DEFAULT_DOCTOR_SHARING };
	}
	const rec = source as Record<string, unknown>;
	return {
		shareWithPatients: rec.shareWithPatients === true,
		consultNotes: rec.consultNotes === true,
		prescriptions: rec.prescriptions === true,
		treatments: rec.treatments === true,
		diagnostics: rec.diagnostics === true,
		vaccinations: rec.vaccinations === true,
		certificates: rec.certificates === true
	};
}

export function enabledColleagueModuleCount(settings: DoctorSharingSettings): number {
	return DOCTOR_SHARING_MODULES.filter((item) => settings[item.key]).length;
}

export function isBareEhrMode(settings: DoctorSharingSettings): boolean {
	return !settings.shareWithPatients && enabledColleagueModuleCount(settings) === 0;
}

export function sharingModuleForOrderKind(kind: string | null | undefined): DoctorSharingModule {
	const normalized = (kind ?? '').trim().toLowerCase();
	if (normalized === 'vaccine' || normalized === 'vaccination') return 'vaccinations';
	if (
		normalized === 'lab' ||
		normalized === 'imaging' ||
		normalized === 'diagnostic' ||
		normalized === 'scan' ||
		normalized === 'test'
	) {
		return 'diagnostics';
	}
	if (normalized === 'prescription' || normalized === 'rx' || normalized === 'medication') {
		return 'prescriptions';
	}
	return 'treatments';
}
