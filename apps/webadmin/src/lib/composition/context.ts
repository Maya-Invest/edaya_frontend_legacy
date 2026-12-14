import type { createAdministration } from './administration';
import { createContext } from 'svelte';

export type Administration = ReturnType<typeof createAdministration>;

export const [administration, provideAdministration] = createContext<Administration>();
