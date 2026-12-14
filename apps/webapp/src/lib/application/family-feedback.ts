export interface FeedbackCommit {
	<T>(options: {
		current: () => boolean;
		request: () => Promise<T>;
		onConflict?: () => Promise<void>;
		onSuccess: (value: T) => void | Promise<void>;
		successMessage?: string;
	}): Promise<T | null>;
}

export interface FeedbackRoutePort {
	identity: () => string;
	navigate: (href: string) => void;
	denied: (error: unknown) => boolean;
	commit: FeedbackCommit;
}

export function feedbackSession(port: FeedbackRoutePort) {
	let disposed = false;
	const scope = () => disposed ? '' : port.identity();
	function current() {
		const captured = scope();
		return () => !disposed && captured === scope();
	}
	return {
		scope,
		current,
		dispose: () => { disposed = true; },
		navigate: (href: string) => port.navigate(href),
		denied: (error: unknown) => port.denied(error),
	};
}
