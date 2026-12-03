/**
 * Crea DOCUMENTACION.txt (texto normal, sin formato) a partir del README.md.
 * Uso, desde la carpeta del proyecto:   node docs/generar-documentacion.js
 *
 * - Los títulos quedan en MAYÚSCULAS y subrayados.
 * - Las tablas quedan separadas por TABULACIONES: en Word se pasan a tabla con
 *   Insertar → Tabla → Convertir texto en tabla (separar en: Tabulaciones).
 * - Se guarda en UTF-8 con BOM para que Bloc de notas y Word muestren bien las tildes.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
let md = fs.readFileSync(path.join(RAIZ, 'README.md'), 'utf8').replace(/\r\n/g, '\n');

const limpiar = t => t
  .replace(/\[([^\]]+)\]\(#[^)]+\)/g, '$1')            // enlaces internos → solo el texto
  .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)') // enlaces externos → texto (dirección)
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1$2')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/^\[ \] /, '[ ] ').replace(/^\[x\] /i, '[x] ');

const out = [];
const lineas = md.split('\n');
for (let i = 0; i < lineas.length;) {
  const l = lineas[i], sin = l.replace(/^\s+/, '');
  if (sin.startsWith('```')) {                                         // código → con sangría
    i++;
    while (i < lineas.length && !lineas[i].replace(/^\s+/, '').startsWith('```')) { out.push('      ' + lineas[i].trim()); i++; }
    i++; out.push(''); continue;
  }
  if (/^---\s*$/.test(l)) { i++; continue; }
  let m;
  if ((m = /^# (.*)$/.exec(l))) { const t = limpiar(m[1]).toUpperCase(); out.push(t, '='.repeat(t.length), ''); i++; continue; }
  if ((m = /^## (.*)$/.exec(l))) { const t = limpiar(m[1]).toUpperCase(); out.push('', '', t, '='.repeat(t.length), ''); i++; continue; }
  if ((m = /^### (.*)$/.exec(l))) { const t = limpiar(m[1]); out.push('', t, '-'.repeat(t.length)); i++; continue; }
  if ((m = /^#### (.*)$/.exec(l))) { out.push('', limpiar(m[1]) + ':'); i++; continue; }
  if (/^\|/.test(l)) {                                                  // tabla → columnas con tabulación
    const filas = [];
    while (i < lineas.length && /^\|/.test(lineas[i])) { filas.push(lineas[i]); i++; }
    filas.filter((_, k) => k !== 1).forEach(f => out.push(f.replace(/^\||\|$/g, '').split('|').map(c => limpiar(c.trim())).join('\t')));
    out.push(''); continue;
  }
  if (/^> /.test(l)) {
    const q = [];
    while (i < lineas.length && /^> ?/.test(lineas[i])) { q.push(lineas[i].replace(/^> ?/, '')); i++; }
    out.push('NOTA: ' + limpiar(q.join(' ')), ''); continue;
  }
  if ((m = /^(\s*)- (.*)$/.exec(l))) { out.push((m[1].length >= 2 ? '      - ' : '   • ') + limpiar(m[2])); i++; continue; }
  if ((m = /^(\s*)(\d+)\. (.*)$/.exec(l))) { out.push((m[1].length >= 2 ? '      ' : '   ') + m[2] + '. ' + limpiar(m[3])); i++; continue; }
  if (/^\s{2,}\S/.test(l)) { out[out.length - 1] += ' ' + limpiar(l.trim()); i++; continue; }   // continuación de una lista: misma línea
  if (!l.trim()) { if (out[out.length - 1] !== '') out.push(''); i++; continue; }
  // Párrafo: sus líneas se unen en una sola (así no se corta al pegarlo en Word)
  const p = [limpiar(l.trim())]; i++;
  while (i < lineas.length && lineas[i].trim() && !/^(#|\||> |```|---|\s*(-|\d+\.) )/.test(lineas[i].trim()) && !/^\s{2,}/.test(lineas[i])) { p.push(limpiar(lineas[i].trim())); i++; }
  out.push(p.join(' '), '');
}

const texto = out.join('\r\n').replace(/(\r\n){4,}/g, '\r\n\r\n\r\n').trim() + '\r\n';
fs.writeFileSync(path.join(RAIZ, 'DOCUMENTACION.txt'), '\uFEFF' + texto, 'utf8');
console.log(`Listo: DOCUMENTACION.txt (${out.length} líneas)`);
