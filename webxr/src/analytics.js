/**
 * Lightweight GA4 telemetry wrapper for Roaring Forty — SURF VR.
 * Set VITE_GA_MEASUREMENT_ID in GitHub Actions / .env to activate tracking.
 */
const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || '';

let initialized = false;

export function initAnalytics() {
  if (initialized || !GA_ID || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, {
    page_title: 'Roaring Forty — SURF VR',
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(script);
}

export function trackEvent(name, params = {}) {
  if (!GA_ID || typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  window.gtag('event', name, {
    site_name: 'roaring-forty-surf-vr',
    ...params,
  });
}
