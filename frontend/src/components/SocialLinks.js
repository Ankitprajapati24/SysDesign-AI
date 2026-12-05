import { DEVELOPER } from '../data/developer';

// Brand icons (simple single-path SVGs) for the developer's social links.
export const SOCIALS = [
  ['linkedin', 'LinkedIn', <path key="l" d="M4 9h4v11H4zM6 3a2 2 0 110 4 2 2 0 010-4zM10 9h4v1.6c.6-1 1.9-1.9 3.6-1.9 3.4 0 4.4 2 4.4 5.5V20h-4v-5c0-1.4-.3-2.6-1.8-2.6-1.6 0-2.2 1.2-2.2 2.7V20h-4z" />],
  ['github', 'GitHub', <path key="g" d="M12 2a10 10 0 00-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9.4 9.4 0 015 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7.7.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0012 2z" />],
  ['portfolio', 'Portfolio', <path key="p" d="M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-3a15.6 15.6 0 00-1.4-3.9A8 8 0 0118.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 010-4h3.4a16.5 16.5 0 000 4zm.8 2h3a15.6 15.6 0 001.4 3.9A8 8 0 015.1 16zm3-8h-3a8 8 0 014.3-3.9C8.9 5.3 8.4 6.6 8.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.6 14.6 0 010-4h4.6a14.6 14.6 0 010 4zm.3 5.9c.6-1.2 1.1-2.5 1.4-3.9h3a8 8 0 01-4.4 3.9zm1.7-5.9a16.5 16.5 0 000-4h3.4a8 8 0 010 4z" />],
  ['x', 'X', <path key="x" d="M17.8 3h3.3l-7.2 8.2L22.4 21h-6.6l-5.2-6.8L4.6 21H1.3l7.7-8.8L.9 3h6.8l4.7 6.2zm-1.2 16h1.8L6.6 4.9H4.7z" />],
  ['instagram', 'Instagram', <path key="i" d="M12 7a5 5 0 100 10 5 5 0 000-10zm0 8.2a3.2 3.2 0 110-6.4 3.2 3.2 0 010 6.4zM17.3 5.5a1.2 1.2 0 100 2.4 1.2 1.2 0 000-2.4zM12 2.2c-2.7 0-3 0-4 .1-3.6.2-5.5 2-5.7 5.7-.1 1-.1 1.4-.1 4s0 3 .1 4c.2 3.6 2 5.5 5.7 5.7 1 .1 1.4.1 4 .1s3 0 4-.1c3.6-.2 5.5-2 5.7-5.7.1-1 .1-1.4.1-4s0-3-.1-4c-.2-3.6-2-5.5-5.7-5.7-1-.1-1.3-.1-4-.1z" />],
  ['youtube', 'YouTube', <path key="y" d="M23 7.2a3 3 0 00-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 001 7.2 31 31 0 00.5 12a31 31 0 00.5 4.8 3 3 0 002.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 002.1-2.1 31 31 0 00.5-4.8 31 31 0 00-.5-4.8zM9.7 15V9l5.8 3z" />],
];


// The developer's links that are filled in (src/data/developer.js); empty ones are skipped.
export default function SocialLinks({ className = 'social-links', showEmail = true }) {
  const d = DEVELOPER;
  const items = SOCIALS.filter(([k]) => d.links[k]);
  if (!items.length && !(showEmail && d.email)) return null;
  return (
    <div className={className}>
      {showEmail && d.email && (
        <a href={`mailto:${d.email}`} aria-label={`Email ${d.name}`} title={d.email}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20v14H2zm2 2v.5l8 5 8-5V7zm16 2.8-8 5-8-5V17h16z" /></svg>
        </a>
      )}
      {items.map(([k, label, path]) => (
        <a key={k} href={d.links[k]} target="_blank" rel="noopener noreferrer me" aria-label={`${d.name} on ${label}`} title={label}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{path}</svg>
        </a>
      ))}
    </div>
  );
}
