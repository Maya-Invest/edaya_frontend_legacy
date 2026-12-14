export function errorMessage(error: unknown): string {
	if (typeof error === 'object' && error !== null && 'body' in error) {
		const body = error.body;
		if (
			typeof body === 'object'
			&& body !== null
			&& 'code' in body
			&& typeof body.code === 'string'
		) {
			return body.code;
		}
	}
	return 'Request failed / Échec de la demande';
}
