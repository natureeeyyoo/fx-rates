// 칸별 서식을 지정하는 시트 한 장짜리 xlsx를 만든다(압축 없는 ZIP).
const enc = new TextEncoder();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const col = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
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

/**
 * sheet = { name, tab, zoom, freeze: [열, 행], widths: [..], heights: {행: pt}, merges: ['A1:B2'], rows: [[{v, st}|null]] }
 * st = { sz, b, u, color, fill, nf, h, wrap, shrink, bd: { left|right|top|bottom: [모양, 색] } }
 */
export function makeXlsx(sheet) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const pool = seed => { const list = [...seed]; return { list, id: x => { let i = list.indexOf(x); if (i < 0) i = list.push(x) - 1; return i; } }; };
  const font = (o = {}) => `<font>${o.b ? '<b/>' : ''}${o.u ? '<u/>' : ''}<sz val="${o.sz ?? 11}"/><color rgb="FF${o.color ?? '000000'}"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
  const fonts = pool([font()]), fills = pool(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']);
  const side = (k, v) => v ? `<${k} style="${v[0]}"><color rgb="FF${v[1]}"/></${k}>` : `<${k}/>`;
  const border = (o = {}) => `<border>${['left', 'right', 'top', 'bottom'].map(k => side(k, o[k])).join('')}<diagonal/></border>`;
  const borders = pool([border()]), nfs = pool([]), xfs = pool(['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']);
  const style = st => {
    if (!st) return 0;
    const nf = st.nf ? 164 + nfs.id(st.nf) : 0, fill = st.fill ? fills.id(`<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    return xfs.id(`<xf numFmtId="${nf}" fontId="${fonts.id(font(st))}" fillId="${fill}" borderId="${borders.id(border(st.bd))}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${st.h ? ` horizontal="${st.h}"` : ''} vertical="center"${st.wrap ? ' wrapText="1"' : ''}${st.shrink ? ' shrinkToFit="1"' : ''}/></xf>`);
  };
  const body = sheet.rows.map((r, i) => `<row r="${i + 1}"${sheet.heights[i + 1] ? ` ht="${sheet.heights[i + 1]}" customHeight="1"` : ''}>${r.map((c, j) => {
    if (!c) return '';
    const at = `r="${col(j)}${i + 1}" s="${style(c.st)}"`;
    return c.v == null || c.v === '' ? `<c ${at}/>` : typeof c.v === 'number' ? `<c ${at}><v>${c.v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const all = (tag, p) => `<${tag} count="${p.list.length}">${p.list.join('')}</${tag}>`;
  const styles = `${X}<styleSheet xmlns="${M}">${nfs.list.length ? `<numFmts count="${nfs.list.length}">${nfs.list.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}${all('fonts', fonts)}${all('fills', fills)}${all('borders', borders)}<cellStyleXfs count="1"><xf/></cellStyleXfs>${all('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const [fx, fy] = sheet.freeze, corner = `${col(fx)}${fy + 1}`;
  const ws = `${X}<worksheet xmlns="${M}"><sheetPr><tabColor rgb="FF${sheet.tab}"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView zoomScale="${sheet.zoom}" zoomScaleNormal="${sheet.zoom}" workbookViewId="0"><pane xSplit="${fx}" ySplit="${fy}" topLeftCell="${corner}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${corner}" sqref="${corner}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${sheet.merges.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/></worksheet>`;
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${O}"><sheets><sheet name="${esc(sheet.name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', ws], ['xl/styles.xml', styles],
  ]);
}
