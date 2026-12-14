import type { SchoolSession } from '$lib/adapters/school-transport';
import { createSchoolTransport } from '$lib/adapters/school-transport';
import { DirectoryCache } from '$lib/api/directory-cache';
import { deferred } from '@edaya/web-testing';
import { expect, it } from 'bun:test';

const origin = 'https://school.example.test';
function setup(...responses: Array<Response | Promise<Response>>) {
	const calls: Request[] = [];
	const session: SchoolSession = { sessionKind: 'staff', userId: 'st-a', schoolId: 'school-a', authUserId: 'account', subjectId: 'subject', grants: [] };
	const transport = createSchoolTransport({
		origin,
		session,
		language: () => 'en',
		directoryCache: new DirectoryCache(),
		send: async (url, init) => {
			calls.push(new Request(url, init));
			const next = responses.shift();
			if (!next)
				throw new Error('Unexpected request');
			return next;
		},
	}, () => 'year');
	return { calls, session, transport };
}

it('sends X-Actor-Kind, X-Actor-Id and X-School-Id after a school switch', async () => {
	const { session, calls, transport } = setup(Response.json({}));
	session.userId = 'st-b';
	session.schoolId = 'school-b';
	await transport.request('GET', '/core/authorization/effective-grants');
	expect(calls).toHaveLength(1);
	const headers = calls[0]!.headers;
	expect(headers.get('X-Actor-Kind')).toBe('staff');
	expect(headers.get('X-Actor-Id')).toBe('st-b');
	expect(headers.get('X-School-Id')).toBe('school-b');
	expect(headers.get('X-Academic-Year-Id')).toBe('year');
	expect(headers.get('Accept-Language')).toBe('en-US');
});

it('serializes a scoped mutation once and handles 204 without parsing JSON', async () => {
	const { calls, transport } = setup(new Response(null, { status: 204 }));
	const body = { requestId: 'once', revision: 4 };
	const controller = new AbortController();
	const path = '/core/school-administration/preferences/update';
	expect(await transport.request('POST', path, { body, signal: controller.signal })).toBeUndefined();
	expect(calls).toHaveLength(1);
	const request = calls[0]!;
	expect(request.url).toBe(origin + path);
	expect(request.method).toBe('POST');
	expect(request.headers.get('content-type')).toBe('application/json');
	expect(await request.text()).toBe(JSON.stringify(body));
	controller.abort();
	expect(request.signal.aborted).toBe(true);
});

it('unwraps generated entity lists including nested references and authoritative envelope fields', async () => {
	const { transport } = setup(Response.json([{ id: 'student', data: { id: 'old', guardian: { data: { id: 'guardian' } } } }]));
	expect(await transport.request<{ id: string; guardian: { id: string } }[]>('POST', '/core/entities/students/list', { body: {} })).toEqual([{ id: 'student', guardian: { id: 'guardian' } }]);
});

const directory = '/core/directory/students?limit=25&offset=0';
const read = () => Response.json({ items: ['staff-only'] }, { headers: { ETag: '"a"' } });
const unchanged = () => new Response(null, { status: 304 });

it.each([401, 403])('revalidates cached pages, then clears them after %i', async (status) => {
	const { transport, calls } = setup(read(), unchanged(), Response.json({ code: 'denied' }, { status }), unchanged(), read());
	await transport.request('GET', directory);
	expect(await transport.request<{ items: string[] }>('GET', directory)).toEqual({ items: ['staff-only'] });
	await expect(transport.request('GET', directory)).rejects.toMatchObject({ status, body: { code: 'denied' } });
	await transport.request('GET', directory);
	expect(calls.map(call => call.headers.get('if-none-match'))).toEqual([null, '"a"', '"a"', null, null]);
	expect(calls.every(call => call.url === origin + directory)).toBe(true);
});

it('rejects late directory data when the active actor changes', async () => {
	const previous = deferred<Response>();
	const { transport, session } = setup(previous.promise, read());
	const request = transport.request('GET', directory);
	session.userId = 'different';
	await transport.request('GET', directory);
	previous.resolve(read());
	await expect(request).rejects.toMatchObject({ name: 'AbortError' });
});

it.each([409, 500])('preserves error status %i and raw gateway body without replaying the write', async (status) => {
	const { transport, calls } = setup(new Response('request rejected', { status }));
	await expect(transport.request('POST', '/core/school-administration/preferences/update', { body: {} })).rejects.toMatchObject({ status, body: 'request rejected' });
	expect(calls).toHaveLength(1);
});
