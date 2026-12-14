declare module 'svelte/internal/client' {
	export function effect_root(start: () => void): () => void;
	export function push(props: object, runes: boolean): void;
	export function pop(): void;
}
