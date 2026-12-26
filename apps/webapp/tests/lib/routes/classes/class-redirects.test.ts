import { isRedirect } from '@sveltejs/kit';
import { expect, it } from 'bun:test';
import { load as openClass } from '../../../../src/routes/(app)/classes/[classId]/+page';
import { load as openHomework } from '../../../../src/routes/(app)/classes/[classId]/homework/[[id]]/+page';

it.each([
	['/classes/a', '/classes/a/students'],
	['/classes/a/homework', '/classes/a/evaluations'],
	['/classes/a/homework/math', '/classes/a/evaluations/math'],
])('keeps the original query when normalizing %s', async (path, destination) => {
	const url = new URL(path + '?q=group%20work&tag=a&tag=b', 'https://staff.example');
	const load = path.includes('/homework') ? openHomework : openClass;
	const params = { classId: 'a', id: path.split('/')[4] };
	try {
		await load({ params, url } as Parameters<typeof load>[0]);
		throw new Error('Expected a class route redirect');
	}
	catch (error) {
		if (!isRedirect(error))
			throw error;
		expect(error.location).toBe(destination + '?q=group%20work&tag=a&tag=b');
	}
});
