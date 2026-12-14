import type { ImportTypeDefinition, ImportTypeKey } from './types';

type IconName = 'BookOpen' | 'ClipboardCheck' | 'FileText' | 'GraduationCap' | 'HeartHandshake' | 'Layers' | 'Receipt' | 'User' | 'Users' | 'Wallet';

/** Presentation metadata only. Templates and import rules come from the generated backend API. */
export const IMPORT_TYPE_DEFINITIONS: readonly (Omit<ImportTypeDefinition, 'icon'> & { iconName: IconName })[] = [
	{ key: 'students', iconName: 'Users', permission: 'STUDENT_CREATE' },
	{ key: 'guardians', iconName: 'HeartHandshake', permission: 'PARENT_MANAGE' },
	{ key: 'teachers', iconName: 'GraduationCap', permission: 'ACCESS_CONTROL_MANAGE' },
	{ key: 'staff', iconName: 'User', permission: 'STAFF_MANAGE' },
	{ key: 'classes', iconName: 'Layers', permission: 'SCHOOL_CONFIGURE' },
	{ key: 'subjects', iconName: 'BookOpen', permission: 'ACADEMIC_PROGRAM_MANAGE' },
	{ key: 'teacher_assignments', iconName: 'ClipboardCheck', permission: 'ACCESS_CONTROL_MANAGE' },
	{ key: 'chapters', iconName: 'FileText', permission: 'ACADEMIC_PROGRAM_MANAGE' },
	{ key: 'billing', iconName: 'Receipt', permission: 'PAYMENT_RECORD' },
	{ key: 'payments', iconName: 'Wallet', permission: 'PAYMENT_RECORD' },
	{ key: 'academic_disciplines', iconName: 'BookOpen', permission: 'ACADEMIC_CATALOG_MANAGE' },
	{ key: 'placement_statuses', iconName: 'Layers', permission: 'ACADEMIC_CATALOG_MANAGE' },
	{ key: 'guardian_relationships', iconName: 'Users', permission: 'PARENT_MANAGE' },
	{ key: 'class_offerings', iconName: 'BookOpen', permission: 'ACADEMIC_PROGRAM_MANAGE' },
].map(item => ({ ...item, iconName: item.iconName as IconName, key: item.key as ImportTypeKey, permission: item.permission as ImportTypeDefinition['permission'], labelKey: ['academic_disciplines', 'placement_statuses', 'guardian_relationships', 'class_offerings'].includes(item.key) ? `durableImport.types.${item.key}` : `import.types.${item.key === 'teacher_assignments' ? 'teacherAssignments' : item.key}.label`, descriptionKey: 'durableImport.description', hintKey: 'durableImport.description', status: 'active', csvFilename: `${item.key}-v2.csv`, xlsxFilename: `${item.key}-v2.xlsx`, xlsxSheetName: item.key, columns: [], exampleRow: {} }));
