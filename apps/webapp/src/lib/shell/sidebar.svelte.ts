export class ShellContext {
	sidebarOpen = $state(true);

	constructor(private readonly preference: { read: () => string | null; write: (value: string) => void }) {
		this.restore();
	}

	restore() {
		const stored = this.preference.read();
		this.sidebarOpen = stored === null || stored === 'true';
	}

	toggleSidebar() {
		this.sidebarOpen = !this.sidebarOpen;
		this.preference.write(String(this.sidebarOpen));
	}
}
