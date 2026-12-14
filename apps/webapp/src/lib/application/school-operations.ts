import type { components } from '$lib/api/schema';
import type { createSchoolClient } from '@maya-invest/edaya-api-client';

// Only the selected operation signature crosses the boundary. The transport,
// client lifetime and choice of a membership remain in the adapter.
type School = ReturnType<typeof createSchoolClient<components['schemas']>>;
export type SchoolCommand<K extends keyof School['commands']> = School['commands'][K];
export type SchoolQuery<K extends keyof School['queries']> = School['queries'][K];
export type SchoolAuthorization<K extends keyof School['authorization']> = School['authorization'][K];
export type SchoolEntity<K extends keyof School['entities'], M extends keyof School['entities'][K]> = School['entities'][K][M];
export type BoundOperation<F> = F extends (client: infer _Client, ...args: infer A) => infer R ? (...args: A) => R : never;
