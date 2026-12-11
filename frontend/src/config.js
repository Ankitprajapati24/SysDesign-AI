// API Base URL Configuration
// - Development: auto-detects localhost:8000
// - Production: set REACT_APP_API_BASE_URL in Vercel environment variables
export const API_BASE = 
  process.env.REACT_APP_API_BASE_URL ||
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:8000'
    : window.location.origin);

// Google sign-in Client ID. It is public by design (it is sent to every browser), so it
// is set here and the "Continue with Google" button can show at once, without waiting
// for the server (which can take a while to wake up on Render's free plan).
// Override with REACT_APP_GOOGLE_CLIENT_ID; set it to "off" to hide Google sign-in.
export const GOOGLE_CLIENT_ID =
  process.env.REACT_APP_GOOGLE_CLIENT_ID || '880017773051-rpmk04h9d3nt4ef41ggp8g96kj8p3tus.apps.googleusercontent.com';
