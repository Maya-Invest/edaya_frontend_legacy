export interface CountPort {
	access: () => { staff: boolean; school: boolean; oversight: boolean; identity: string };
	unresolved: (signal?: AbortSignal) => Promise<number>;
	hidden: () => boolean;
	onVisibility: (listener: () => void) => () => void;
	schedule: (listener: () => void, delay: number) => () => void;
}

export function messageCounter(port: CountPort) {
	return {
		...port,
		scope() {
			const { staff, school, oversight, identity } = port.access();
			return staff && (school || oversight) ? JSON.stringify([identity, school, oversight]) : '';
		},
	};
}

export type MessageCounter = ReturnType<typeof messageCounter>;
