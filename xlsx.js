// 값과 서식만 있는 시트 한 장짜리 xlsx를 만든다(압축 없는 ZIP).
const enc = new TextEncoder();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
export const crc32 = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };

function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    const crc = crc32(d), common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, n.length, true); };
    h.setUint32(0, 0x04034b50, true); common(h, 4);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, at, true);
    parts.push(h.buffer, n, d); dir.push(c.buffer, n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** rows: [[{v, s}|null]], s: text|title|head|group|num|avg|pct|part */
export function makeXlsx(rows, { decimals, freezeRow, sheet }) {
  const S = { text: 0, title: 1, head: 2, group: 3, num: 4, avg: 5, pct: 6, part: 7 };
  const num = '#,##0' + (decimals ? '.' + '0'.repeat(decimals) : '');
  const font = (b, sz = 10) => `<font>${b ? '<b/>' : ''}<sz val="${sz}"/><name val="맑은 고딕"/></font>`;
  const xf = (fmt, f, fill, al) => `<xf numFmtId="${fmt}" fontId="${f}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${al ? ` applyAlignment="1"><alignment horizontal="${al}"/></xf>` : '/>'}`;
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/></patternFill></fill>`;
  const styles = `${X}<styleSheet xmlns="${M}"><numFmts count="3"><numFmt numFmtId="166" formatCode="${num}&quot;*&quot;"/><numFmt numFmtId="164" formatCode="${num}"/><numFmt numFmtId="165" formatCode="[Color5]+0.0%;[Color3]-0.0%;0.0%"/></numFmts><fonts count="3">${font(0)}${font(1, 14)}${font(1)}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('F4F7F8')}${fill('EEF3F5')}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8">${xf(0, 0, 0)}${xf(0, 1, 0)}${xf(0, 2, 2, 'center')}${xf(0, 2, 0)}${xf(164, 0, 0, 'right')}${xf(164, 2, 3, 'right')}${xf(165, 0, 0, 'right')}${xf(166, 2, 3, 'right')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const body = rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => !c ? '' : typeof c.v === 'number' ? `<c r="${col(j)}${i + 1}" s="${S[c.s]}"><v>${c.v}</v></c>` : `<c r="${col(j)}${i + 1}" s="${S[c.s]}" t="inlineStr"><is><t>${esc(c.v)}</t></is></c>`).join('')}</row>`).join('');
  const ws = `${X}<worksheet xmlns="${M}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="1" ySplit="${freezeRow}" topLeftCell="B${freezeRow + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="400" width="11" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${O}"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', ws], ['xl/styles.xml', styles],
  ]);
}
