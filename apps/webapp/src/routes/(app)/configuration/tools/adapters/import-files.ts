import type { ImportFiles } from '../application/imports';

export const browserImportFiles: Omit<ImportFiles, 'limitMessage'> = {
	encode(bytes) {
		let binary = '';
		for (let offset = 0; offset < bytes.length; offset += 8192)
			binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
		return btoa(binary);
	},
	download(result) {
		const bytes = Uint8Array.from(atob(result.base64), value => value.charCodeAt(0));
		const url = URL.createObjectURL(new Blob([bytes], { type: result.contentType }));
		const link = document.createElement('a');
		link.href = url;
		link.download = result.fileName;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	},
};
