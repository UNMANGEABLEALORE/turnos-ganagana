/**
 * Genera docs/Documentacion_Turnero_GanaGana.docx a partir del README.md (portada, índice y números de página).
 * No necesita Microsoft Word: usa la librería "docx".
 *
 * Uso (desde la carpeta del proyecto):
 *   npm install --prefix docs/generador      (solo la primera vez)
 *   npm run generar --prefix docs/generador
 */
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, ExternalHyperlink, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, BorderStyle, ShadingType, ImageRun, TableOfContents, Footer, PageNumber, LevelFormat, PageBreak
} = require('docx');

const RAIZ   = path.resolve(__dirname, '..', '..');
const README = path.join(RAIZ, 'README.md');
const LOGO   = path.join(RAIZ, 'client', 'public', 'logo-ganagana.png');
const SALIDA = path.join(RAIZ, 'docs', 'Documentacion_Turnero_GanaGana.docx');

const VERDE = '0B6B3A', VERDE2 = '00843F', GRIS = '2A5747', AMARILLO = 'F8E704';

let md = fs.readFileSync(README, 'utf8').replace(/\r\n/g, '\n');
const version = (/Versión actual \| \*\*([\d.]+)\*\*/.exec(md) || [, '—'])[1];
md = md.replace(/^# .*\n/, '');                                    // el título va en la portada
md = md.replace(/## Contenido\n[\s\S]*?\n---\n/, '');               // el índice lo genera Word

// ── Texto con formato: **negrita**, *cursiva*, `código`, [enlaces](url) ──────────
function runs(texto, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|(?<![*\w])\*[^*\s][^*]*\*|https?:\/\/[^\s)|]+)/g;
  let i = 0, m;
  texto = texto.replace(/^\[ \] /, '☐ ').replace(/^\[x\] /i, '☑ ');
  while ((m = re.exec(texto))) {
    if (m.index > i) out.push(new TextRun({ text: texto.slice(i, m.index), ...base }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else if (t.startsWith('`')) out.push(new TextRun({ text: t.slice(1, -1), font: 'Consolas', size: 19, color: '0B3B28', shading: { type: ShadingType.CLEAR, fill: 'EEF5F0' }, ...base }));
    else if (t.startsWith('[')) {
      const [, txt, url] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t);
      if (url.startsWith('#')) out.push(new TextRun({ text: txt, bold: true, ...base }));
      else out.push(new ExternalHyperlink({ link: url, children: [new TextRun({ text: txt, style: 'Hyperlink', ...base })] }));
    } else if (t.startsWith('http')) out.push(new ExternalHyperlink({ link: t, children: [new TextRun({ text: t, style: 'Hyperlink', ...base })] }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, ...base }));
    i = m.index + t.length;
  }
  if (i < texto.length) out.push(new TextRun({ text: texto.slice(i), ...base }));
  return out;
}

const borde = { style: BorderStyle.SINGLE, size: 4, color: 'C9DDCF' };
function tabla(filas) {
  const celdas = f => f.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const cab = celdas(filas[0]), cuerpo = filas.slice(2).map(celdas);
  const fila = (cols, esCab, par) => new TableRow({
    tableHeader: esCab,
    children: cols.map(c => new TableCell({
      shading: esCab ? { type: ShadingType.CLEAR, fill: VERDE } : par ? { type: ShadingType.CLEAR, fill: 'F3FAF5' } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ children: runs(c, esCab ? { bold: true, color: 'FFFFFF', size: 19 } : { size: 19 }) })]
    }))
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: borde, bottom: borde, left: borde, right: borde, insideHorizontal: borde, insideVertical: borde },
    rows: [fila(cab, true), ...cuerpo.map((r, k) => fila(r, false, k % 2 === 1))]
  });
}

// ── Recorrer el README y convertir cada bloque ─────────────────────────────
const bloques = [];
let listaNumerada = 0;
const lineas = md.split('\n');
for (let i = 0; i < lineas.length;) {
  const l = lineas[i], limpia = l.replace(/^\s+/, '');
  if (limpia.startsWith('```')) {                                    // bloque de código
    const cuerpo = []; i++;
    while (i < lineas.length && !lineas[i].replace(/^\s+/, '').startsWith('```')) { cuerpo.push(lineas[i].replace(/^ {3}/, '')); i++; }
    i++;
    bloques.push(new Paragraph({
      shading: { type: ShadingType.CLEAR, fill: 'F3F7F4' }, spacing: { before: 80, after: 120 },
      border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'C9DDCF', space: 6 } },
      children: cuerpo.flatMap((c, k) => [new TextRun({ text: c || ' ', font: 'Consolas', size: 16, break: k ? 1 : 0 })])
    }));
    continue;
  }
  if (/^---\s*$/.test(l) || !l.trim()) { i++; continue; }
  const h = /^(#{2,4}) (.*)$/.exec(l);
  if (h) {
    const nivel = h[1].length;
    bloques.push(new Paragraph({
      heading: nivel === 2 ? HeadingLevel.HEADING_1 : nivel === 3 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
      pageBreakBefore: nivel === 2,
      children: runs(h[2])
    }));
    i++; continue;
  }
  if (/^\|/.test(l)) {
    const filas = [];
    while (i < lineas.length && /^\|/.test(lineas[i])) { filas.push(lineas[i]); i++; }
    bloques.push(tabla(filas), new Paragraph({ spacing: { after: 60 }, children: [] }));
    continue;
  }
  if (/^> /.test(l)) {
    const q = [];
    while (i < lineas.length && /^> ?/.test(lineas[i])) { q.push(lineas[i].replace(/^> ?/, '')); i++; }
    bloques.push(new Paragraph({
      shading: { type: ShadingType.CLEAR, fill: 'FFF9C9' }, spacing: { before: 80, after: 120 },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: 'F2C500', space: 6 } },
      children: runs(q.join(' '))
    }));
    continue;
  }
  if (/^\s*(-|\d+\.) /.test(l)) {                                    // listas (con sub-niveles)
    const ordenada = /^\s*\d+\. /.test(l);
    if (ordenada) listaNumerada++;
    while (i < lineas.length && (/^\s*(-|\d+\.) /.test(lineas[i]) || (/^\s{2,}\S/.test(lineas[i]) && !lineas[i].trim().startsWith('```')))) {
      const m = /^(\s*)(-|\d+\.) (.*)$/.exec(lineas[i]);
      if (m) {
        const nivel = m[1].length >= 2 ? 1 : 0;
        const numerado = /\d+\./.test(m[2]);
        bloques.push(new Paragraph({
          children: runs(m[3]), spacing: { after: 40 },
          ...(numerado ? { numbering: { reference: 'numerada', level: nivel, instance: listaNumerada } } : { bullet: { level: nivel } })
        }));
      } else {
        const ultimo = bloques[bloques.length - 1];
        ultimo.addChildElement(new TextRun({ text: ' ' + lineas[i].trim() }));
      }
      i++;
      if (i < lineas.length && lineas[i].replace(/^\s+/, '').startsWith('```')) break;
    }
    continue;
  }
  const p = [l.trim()]; i++;
  while (i < lineas.length && lineas[i].trim() && !/^(#|\||> |```|---|\s*(-|\d+\.) )/.test(lineas[i].trim())) { p.push(lineas[i].trim()); i++; }
  bloques.push(new Paragraph({ children: runs(p.join(' ')), spacing: { after: 120 } }));
}

// ── Portada ─────────────────────────────────────────────────────────────────
const hoy = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });
const dato = (k, v) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new TextRun({ text: `${k}: `, bold: true, size: 24 }), new TextRun({ text: v, size: 24 })] });
const portada = [
  new Paragraph({ spacing: { before: 1800 }, alignment: AlignmentType.CENTER,
    children: [new ImageRun({ type: 'png', data: fs.readFileSync(LOGO), transformation: { width: 420, height: 168 } })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 120 }, children: [new TextRun({ text: 'Turnero GanaGana', bold: true, size: 64, color: VERDE })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 }, children: [new TextRun({ text: 'Documentación completa del sistema de turnos', size: 32, color: GRIS })] }),
  dato('Versión', version),
  dato('Fecha', hoy),
  dato('Autor y responsable', 'J.D.P. — Analista y desarrollador de software (pasantía GanaGana)'),
  dato('Producción', 'https://turnos-ganagana.onrender.com'),
  dato('Repositorio', 'https://github.com/UNMANGEABLEALORE/turnos-ganagana'),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 600 }, children: [new TextRun({ text: 'Este documento se genera a partir del README.md del proyecto.', italics: true, size: 20, color: '557566' })] })
];
const indice = [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: 'Índice' })] }),
  new TableOfContents('Índice', { hyperlink: true, headingStyleRange: '1-2' }),
  new Paragraph({ children: [new TextRun({ text: 'Si el índice aparece vacío, haz clic derecho sobre él → «Actualizar campos».', italics: true, size: 18, color: '557566' })] })
];

const pie = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
  new TextRun({ text: `Turnero GanaGana · Documentación v${version} · Página `, size: 18, color: GRIS }),
  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: GRIS })
] })] });

const doc = new Document({
  creator: 'J.D.P.', title: 'Documentación Turnero GanaGana', description: `Versión ${version}`,
  features: { updateFields: true },                                // Word llena el índice al abrir
  styles: {
    default: { document: { run: { font: 'Calibri', size: 22, color: '1F2D27' }, paragraph: { spacing: { line: 276 } } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { size: 40, bold: true, color: VERDE }, paragraph: { spacing: { after: 200 } } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 36, bold: true, color: VERDE },
        paragraph: { spacing: { before: 0, after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: AMARILLO, space: 4 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true, color: VERDE2 }, paragraph: { spacing: { before: 280, after: 120 } } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 24, bold: true, color: GRIS }, paragraph: { spacing: { before: 200, after: 80 } } }
    ],
    characterStyles: [{ id: 'Hyperlink', name: 'Hyperlink', basedOn: 'DefaultParagraphFont', run: { color: VERDE2, underline: {} } }]
  },
  numbering: { config: [{ reference: 'numerada', levels: [
    { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
    { level: 1, format: LevelFormat.LOWER_LETTER, text: '%2)', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } }
  ] }] },
  sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1250, bottom: 1130, left: 1130, right: 1130 } } }, children: portada },
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1250, bottom: 1130, left: 1130, right: 1130 } } },
      footers: { default: pie }, children: [...indice, new Paragraph({ children: [new PageBreak()] }), ...bloques] }
  ]
});

Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync(SALIDA, buf);
  console.log(`Listo: ${path.relative(RAIZ, SALIDA)} (${Math.round(buf.length / 1024)} KB, versión ${version}, ${bloques.length} bloques)`);
}).catch(e => { console.error('No se pudo generar el Word:', e.message); process.exit(1); });
