import type { ImportTypeDefinition, ImportTypeKey } from './types';
import { BookOpen, Users, User, GraduationCap, HeartHandshake, Layers, Receipt, Wallet, ClipboardCheck, FileText } from '$lib/icons';

import { IMPORT_TYPE_DEFINITIONS as metadata } from './metadata';

const icons = { BookOpen, ClipboardCheck, FileText, GraduationCap, HeartHandshake, Layers, Receipt, User, Users, Wallet };
export const IMPORT_TYPE_DEFINITIONS: readonly ImportTypeDefinition[] = metadata.map(({ iconName, ...item }) => ({ ...item, icon: icons[iconName] }));
export const IMPORT_TYPE_BY_KEY = Object.fromEntries(IMPORT_TYPE_DEFINITIONS.map(item => [item.key, item])) as Record<ImportTypeKey, ImportTypeDefinition>;
export function getImportTypeDefinition(key: ImportTypeKey) {
	return IMPORT_TYPE_BY_KEY[key];
}
