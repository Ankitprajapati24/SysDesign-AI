// "Download" for the whole design: Word (.docx), PDF (print dialog) or HTML.
// All three are built from the same outline (utils/docOutline.js).
import { buildOutline, fileBase } from './docOutline';
import { buildDocx } from './docxExport';
import { renderDiagramSvg, svgToPng } from './diagramImage';
import { escapeHtml as esc, openPrintWindow } from './pdfExport';
import { LOGO_SVG } from './brandLogo';

export const FORMATS = [
  { id: 'docx', label: 'Word (.docx)', hint: 'Recommended: edit it in Word or Google Docs' },
  { id: 'pdf', label: 'PDF', hint: 'Ready to print or submit' },
  { id: 'html', label: 'HTML', hint: 'Web page: open in any browser' },
];

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function renderDiagrams(outline) {
  const svgs = new Map();
  for (const section of outline.sections) {
    for (const b of section.blocks) {
      if (b.type === 'diagram' && !svgs.has(b.code)) {
        // One at a time: Mermaid's renderer is not safe to run in parallel.
        svgs.set(b.code, await renderDiagramSvg(b.code)); // eslint-disable-line no-await-in-loop
      }
    }
  }
  return svgs;
}

function blockHtml(b, svgs) {
  if (b.type === 'p') return `<p>${b.label ? `<strong>${esc(b.label)}:</strong> ` : ''}${esc(b.text)}</p>`;
  if (b.type === 'list') return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  if (b.type === 'table') {
    const cell = (t) => esc(t).replace(/\n/g, '<br>');
    return `<table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>`
      + `${b.rows.map((r) => `<tr class="no-break">${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  if (b.type === 'code') return `<pre class="code-block">${esc(b.text)}</pre>`;
  if (b.type === 'diagram') {
    const svg = svgs.get(b.code);
    return `<div class="diagram-section no-break"><div class="diagram-card">${svg
      || `<p><em>This diagram could not be drawn. Mermaid source:</em></p><pre class="code-block">${esc(b.code)}</pre>`}</div></div>`;
  }
  return '';
}

function bodyHtml(outline, svgs) {
  let html = `<div class="pdf-cover">
    <div class="pdf-brand">${LOGO_SVG(22)}<span>ArcFlow — Generated Design Document</span></div>
    <div class="pdf-title">${esc(outline.title)}</div>
    <div class="pdf-meta">${esc(outline.subtitle)}${outline.standard ? ` &nbsp;•&nbsp; ${esc(outline.standard)}` : ''} &nbsp;•&nbsp; ${esc(outline.date)}</div>
  </div><div class="pdf-body">`;
  let first = true;
  outline.sections.forEach((s) => {
    const tag = `h${s.level + 1}`; // h2..h4
    const brk = s.level === 1 && !first ? ' class="page-break"' : '';
    if (s.level === 1) first = false;
    html += `<${tag}${brk}>${esc(s.heading)}</${tag}>`;
    s.blocks.forEach((b) => { html += blockHtml(b, svgs); });
  });
  return `${html}</div>`;
}

const HTML_CSS = `
  *{box-sizing:border-box} body{margin:0;background:#f6f6f3;color:#1f2328;font:15px/1.6 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}
  .doc{max-width:900px;margin:24px auto;background:#fff;border:1px solid #e5e5e0;border-radius:10px;padding:0 0 32px}
  .pdf-cover{padding:40px 48px 24px;border-bottom:3px solid #cc2900;margin-bottom:24px}
  .pdf-brand{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6e7781}
  .pdf-title{font-size:30px;font-weight:800;margin:6px 0}
  .pdf-meta{color:#57606a;font-size:13px}
  .pdf-body{padding:0 48px} h2{font-size:22px;margin:32px 0 10px;padding-bottom:6px;border-bottom:1px solid #e5e5e0}
  h3{font-size:17px;margin:22px 0 8px} h4{font-size:15px;margin:18px 0 6px;color:#404040}
  table{width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:13.5px} th,td{border:1px solid #d0d7de;padding:6px 10px;text-align:left;vertical-align:top} th{background:#f6f8fa}
  .code-block{background:#f6f8fa;border:1px solid #d0d7de;border-radius:6px;padding:12px;overflow:auto;font:12.5px/1.5 Consolas,Menlo,monospace;white-space:pre-wrap}
  .diagram-card{border:1px solid #e5e5e0;border-radius:8px;padding:12px;overflow:auto;text-align:center} .diagram-card svg{max-width:100%;height:auto}
  @media (max-width:700px){.pdf-cover,.pdf-body{padding-left:16px;padding-right:16px}}
  @media print{body{background:#fff}.doc{border:0;margin:0;max-width:none}.page-break{break-before:page}.no-break{break-inside:avoid}}`;

/**
 * @param {object} artifacts
 * @param {string} projectTitle
 * @param {'docx'|'pdf'|'html'} format
 * @param {'all'|'srs'} scope
 */
export async function exportDocument(artifacts, projectTitle, format, scope = 'all') {
  // PDF: open the window now, during the click, so it isn't blocked as a pop-up.
  const win = format === 'pdf' ? window.open('', '_blank') : null;
  if (format === 'pdf' && win) {
    win.document.write('<p style="font:16px sans-serif;padding:40px">Preparing your document…</p>');
  }
  try {
    const outline = buildOutline(artifacts, projectTitle, scope);
    const svgs = await renderDiagrams(outline);
    const name = `${fileBase(outline.title)}${scope === 'srs' ? '_SRS' : '_Design'}`;

    if (format === 'docx') {
      const images = new Map();
      for (const [code, svg] of svgs) {
        if (svg) {
          try {
            images.set(code, await svgToPng(svg)); // eslint-disable-line no-await-in-loop
          } catch (e) {
            console.warn('Diagram image failed, the Mermaid source is included instead:', e);
          }
        }
      }
      download(buildDocx(outline, images), `${name}.docx`);
    } else if (format === 'html') {
      const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(outline.title)}</title>
<style>${HTML_CSS}</style></head><body><div class="doc">${bodyHtml(outline, svgs)}</div></body></html>`;
      download(new Blob([page], { type: 'text/html;charset=utf-8' }), `${name}.html`);
    } else {
      if (!win) throw new Error('Pop-up blocked: please allow pop-ups for this site and try again.');
      openPrintWindow(bodyHtml(outline, svgs), `${outline.subtitle} – ${outline.title}`, win);
    }
  } catch (e) {
    if (win) win.close();
    throw e;
  }
}
