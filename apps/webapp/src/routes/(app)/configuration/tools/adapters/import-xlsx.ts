import type { SaxesTagNS } from 'saxes';
import JSZip from 'jszip';
import { SaxesParser } from 'saxes';
import { check } from '../application/import-corrections';

const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';

// ExcelJS matches literal element names. Some editors use x:sheet instead of
// sheet. Remove only the prefixes on those elements in the reader's copy.
// Leave cell text, comments, attribute names (especially r:id) and other
// namespaces alone. The parser reports positions just past the closing >.
function readerXml(xml: string) {
	const parser = new SaxesParser({ xmlns: true });
	const parts: string[] = [];
	let cursor = 0;
	function strip(tag: SaxesTagNS, closing: boolean) {
		if (!tag.prefix || (tag.uri !== spreadsheet && tag.uri !== relationships))
			return;
		const start = xml.lastIndexOf('<', parser.position - 1) + (closing ? 2 : 1);
		check(xml.startsWith(tag.name, start));
		parts.push(xml.slice(cursor, start));
		cursor = start + tag.prefix.length + 1;
	}
	parser.on('opentag', tag => strip(tag, false));
	parser.on('closetag', (tag) => {
		if (!tag.isSelfClosing)
			strip(tag, true);
	});
	parser.write(xml).close();
	return cursor ? parts.join('') + xml.slice(cursor) : xml;
}

export async function excelReaderInput(buffer: ArrayBuffer) {
	const archive = await JSZip.loadAsync(buffer);
	let changed = false;
	const entries = archive.file(/^(?:xl\/(?:workbook|styles|sharedStrings|worksheets\/sheet\d+)\.xml|(?:xl\/)?_rels\/(?:workbook\.xml)?\.rels)$/);
	for (const entry of entries) {
		const xml = await entry.async('string');
		if (!xml.includes('xmlns:'))
			continue;
		const normalized = readerXml(xml);
		if (normalized !== xml) {
			archive.file(entry.name, normalized);
			changed = true;
		}
	}
	return changed ? archive.generateAsync({ type: 'arraybuffer' }) : buffer;
}
