export interface FinancePageFilters { dueFrom?: string; dueTo?: string; paymentId?: string; search?: string; classGroupId?: string; studentId?: string; feeId?: string; status?: string; due?: string; sort?: string; direction?: string }
export function billingFilters(url: URL): FinancePageFilters {
	const get = (key: string) => {
		const value = url.searchParams.get(key);
		return value && value !== 'all' ? value : undefined;
	};
	return { search: get('q'), classGroupId: get('class'), feeId: get('fee'), status: get('status'), due: get('due'), dueFrom: get('dueFrom'), dueTo: get('dueTo'), sort: get('sort'), direction: get('direction') };
}
