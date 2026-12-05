// Renders Mermaid diagrams for downloads: SVG (HTML/PDF) and PNG (Word).
import mermaid from 'mermaid';
import { sanitizeMermaid } from '../components/DiagramView';

// Plain SVG text labels instead of HTML labels (<foreignObject>): Word and
// image conversion can't handle HTML inside SVG.
const EXPORT_INIT = '%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false}}}%%\n';
let counter = 0;

function size(svg) {
  const vb = svg.match(/viewBox="[\d.\-e]+ [\d.\-e]+ ([\d.e]+) ([\d.e]+)"/);
  if (vb) return { width: parseFloat(vb[1]), height: parseFloat(vb[2]) };
  return { width: 800, height: 600 };
}

/** SVG markup with explicit width/height, or null if the diagram can't be drawn. */
export async function renderDiagramSvg(code) {
  if (!code || !code.trim()) return null;
  // Same clean-up as the on-screen viewer (fixes common AI syntax slips).
  const clean = sanitizeMermaid(code);
  const source = clean.trimStart().startsWith('%%{') ? clean : EXPORT_INIT + clean;
  try {
    counter += 1;
    const { svg } = await mermaid.render(`export-diagram-${counter}`, source);
    const { width, height } = size(svg);
    // Fixed size (CSS max-width/percent sizes don't survive outside the app).
    return svg.replace(/<svg([^>]*)>/i, (m, attrs) => {
      const clean = attrs.replace(/\s(width|height|style)="[^"]*"/gi, '');
      return `<svg${clean} width="${Math.round(width)}" height="${Math.round(height)}">`;
    });
  } catch (err) {
    console.warn('Diagram could not be rendered for export:', err);
    return null;
  }
}

/** PNG bytes of an SVG, at most maxWidth pixels wide (2x for sharpness). */
export function svgToPng(svg, maxWidth = 1600) {
  const { width, height } = size(svg);
  const scale = Math.min(2, maxWidth / width);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(async (blob) => {
          URL.revokeObjectURL(url);
          if (!blob) { reject(new Error('PNG conversion failed')); return; }
          resolve({ bytes: new Uint8Array(await blob.arrayBuffer()), width: w, height: h });
        }, 'image/png');
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('SVG could not be loaded')); };
    img.src = url;
  });
}
