// The ArchFlow logo as a plain SVG string, for places outside React
// (exported PDF/HTML documents). Same shapes as components/Logo.js, light colours.
export const LOGO_SVG = (size = 28) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="${size}" height="${size}" style="display:inline-block;vertical-align:middle" aria-hidden="true">`
  + '<rect width="200" height="200" rx="48" fill="#ffffff" stroke="#e7e2da" stroke-width="4"/>'
  + '<path d="M52 168 Q62 96 100 78" fill="none" stroke="#f4b9a6" stroke-width="30" stroke-linecap="round"/>'
  + '<path d="M100 78 Q138 96 148 168" fill="none" stroke="#cc2900" stroke-width="30" stroke-linecap="round"/>'
  + '<path d="M100 14 C100 14 81 40 81 54 C81 65 89 73 100 73 C111 73 119 65 119 54 C119 40 100 14 100 14 Z" fill="#0c1126" stroke="#ffffff" stroke-width="7"/>'
  + '</svg>';
