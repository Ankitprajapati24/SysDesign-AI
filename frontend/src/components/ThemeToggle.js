import React, { useId } from 'react';

// One theme button for the whole app, the same as on the landing page:
// a badge icon showing a sun in dark mode and a moon in light mode.
export default function ThemeToggle({ colorMode, onToggle, className = '' }) {
  const light = colorMode === 'light';
  const id = useId().replace(/[^a-zA-Z0-9]/g, ''); // unique mask id, so two buttons on one page never clash
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`}
      onClick={onToggle}
      aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}
      title={light ? 'Dark mode' : 'Light mode'}
    >
      {light ? (
        <svg viewBox="0 0 32 32" aria-hidden="true"><defs><mask id={`m${id}`}><rect width="32" height="32" fill="#fff" /><circle cx="15" cy="16" r="6.4" fill="#000" /><circle cx="18" cy="14" r="5.6" fill="#fff" /></mask></defs><g mask={`url(#m${id})`} fill="#15171b"><rect x="6" y="6" width="20" height="20" rx="2" /><rect x="6" y="6" width="20" height="20" rx="2" transform="rotate(45 16 16)" /></g></svg>
      ) : (
        <svg viewBox="0 0 32 32" aria-hidden="true"><defs><mask id={`m${id}`}><rect width="32" height="32" fill="#fff" /><circle cx="16" cy="16" r="6.2" fill="#000" /><circle cx="16" cy="16" r="3.6" fill="#fff" /></mask></defs><g mask={`url(#m${id})`} fill="#f4efe6"><rect x="6" y="6" width="20" height="20" rx="2" /><rect x="6" y="6" width="20" height="20" rx="2" transform="rotate(45 16 16)" /></g></svg>
      )}
    </button>
  );
}
