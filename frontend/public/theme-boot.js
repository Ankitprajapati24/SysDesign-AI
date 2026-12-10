// Runs before the app loads: applies the saved light/dark choice to the
// loading screen, so dark-mode users don't see a white flash.
try {
  if (localStorage.getItem('color-mode') === 'dark') document.documentElement.classList.add('boot-dark');
} catch (e) { /* storage blocked: stay light */ }
