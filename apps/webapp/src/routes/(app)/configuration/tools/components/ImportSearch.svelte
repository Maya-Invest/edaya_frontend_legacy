<script lang="ts">
	import { Search } from '$lib/icons';

	let { value = $bindable(''), label, oninput }: { value: string; label: string; oninput?: () => void } = $props();
</script>

<label class="search">
	<Search size={16} aria-hidden="true" />
	<input type="search" aria-label={label} placeholder={label} autocomplete="off" bind:value {oninput} />
</label>
