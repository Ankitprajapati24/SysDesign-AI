import { useId } from 'react';
import './Logo.css';

// The ArchFlow logo: an "A" drawn with two curved strokes (Bézier curves, as
// in a design tool), with a drop on top that also reads as a pencil tip.
//
// variant  "mark" (default): light/red legs on a white (or dark) tile; follows the theme.
//          "tile": the same shape on the red brand tile; looks the same in light and dark
//          (favicons, app icons, splash).
// animate  false (default) | "intro": drawn once when it appears (pencil draws the legs,
//          then the tip lands) | "loop": keeps redrawing, for loading states.
// Motion is turned off for people who ask for reduced motion (prefers-reduced-motion).
export default function Logo({ size = 40, variant = 'mark', animate = false, showBackground = true, className = '', title }) {
  const id = useId();
  const anim = animate === 'loop' ? 'af-logo--loop' : animate ? 'af-logo--intro' : '';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`af-logo af-logo--${variant} ${showBackground ? '' : 'af-logo--bare'} ${anim} ${className}`}
      role={title ? 'img' : undefined}
      aria-labelledby={title ? `${id}-t` : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title id={`${id}-t`}>{title}</title>}
      <rect className="af-logo-bg" width="200" height="200" rx="48" />
      <g className="af-logo-arch">
        <path className="af-logo-leg af-logo-leg-l" d="M52 168 Q62 96 100 78" pathLength="1" />
        <path className="af-logo-leg af-logo-leg-r" d="M100 78 Q138 96 148 168" pathLength="1" />
      </g>
      <path
        className="af-logo-tip"
        d="M100 14 C100 14 81 40 81 54 C81 65 89 73 100 73 C111 73 119 65 119 54 C119 40 100 14 100 14 Z"
      />
    </svg>
  );
}
