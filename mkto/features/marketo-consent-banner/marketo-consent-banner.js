import { consumeConsentReminder } from './consent-reminder.js';

const COPY_KEY = 'marketo-germany-consent-reminder';
const CLOSE_KEY = 'marketo-germany-consent-reminder-close';
const DEFAULT_CLOSE_LABEL = 'Schlie\u00dfen';
const CLOSE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
  <path d="M10 0.5C15.2467 0.5 19.5 4.75329 19.5 10C19.5 15.2467 15.2467 19.5 10 19.5C4.75329 19.5 0.5 15.2467 0.5 10C0.5 4.75329 4.75329 0.5 10 0.5Z" stroke="white"/>
  <path d="M6 14.0002L14 6.00024" stroke="white" stroke-width="2"/>
  <path d="M14 14.0002L6 6.00024" stroke="white" stroke-width="2"/>
</svg>`;

const warn = (message) => window.lana?.log(message, { tags: 'marketo', severity: 'w' });

// Approved copy, used when the German placeholder sheet is unavailable or lacks the key.
const FALLBACK_COPY = 'Bitte prüfen Sie Ihr E-Mail-Postfach und bestätigen Sie Ihre Anmeldung über den Link in unserer E-Mail.';

// German copy is authored in the German placeholder sheet so it also works on non-German pages.
const getGermanCopy = async ({ getConfig, fetchPlaceholders }) => {
  let placeholders = {};
  try {
    const config = getConfig();
    if (config.locales?.de) {
      const placeholderPath = `${window.location.origin}/de${config.contentRoot ?? ''}/placeholders.json`;
      placeholders = await fetchPlaceholders({ config, placeholderPath }) || {};
    }
  } catch {
    placeholders = {};
  }
  const text = placeholders[COPY_KEY];
  const closeLabel = placeholders[CLOSE_KEY];
  const hasText = typeof text === 'string' && text.trim();
  if (!hasText) warn(`Marketo consent reminder copy unavailable, using fallback: ${COPY_KEY}`);
  return {
    text: hasText ? text.trim() : FALLBACK_COPY,
    closeLabel: typeof closeLabel === 'string' && closeLabel.trim() ? closeLabel.trim() : DEFAULT_CLOSE_LABEL,
  };
};

const buildBanner = (text, closeLabel, createTag) => {
  const banner = createTag('div', {
    class: 'marketo-consent-banner',
    role: 'status',
    lang: 'de',
    'daa-lh': 'marketo-consent-banner',
  });
  const content = createTag('div', { class: 'marketo-consent-banner-content' });
  const message = createTag('span', { class: 'marketo-consent-banner-text' });
  message.textContent = text;
  content.append(message);
  const close = createTag('button', { class: 'marketo-consent-banner-close', type: 'button', 'aria-label': closeLabel }, CLOSE_ICON);
  close.addEventListener('click', () => banner.remove());
  banner.append(content, close);
  return banner;
};

/*
 * Shows the Germany marketing-consent reminder when a valid reminder exists for this page.
 * Milo helpers are injected by the caller so the same Milo instance is used.
 * No locale routing, cookies, or analytics side effects.
 */
export default async function init({ createTag, loadStyle, getConfig, fetchPlaceholders }) {
  if (document.querySelector('.marketo-consent-banner') || !consumeConsentReminder()) return;

  const { text, closeLabel } = await getGermanCopy({ getConfig, fetchPlaceholders });
  const banner = buildBanner(text, closeLabel, createTag);
  const languageBanner = document.body.querySelector('.language-banner');
  if (languageBanner) languageBanner.after(banner);
  else document.body.prepend(banner);

  loadStyle(new URL('./marketo-consent-banner.css', import.meta.url).href, (status) => {
    if (status !== 'error') return;
    banner.remove();
    warn('Could not load Marketo consent banner styles');
  });
  window.addEventListener('pagehide', () => banner.remove(), { once: true });
}
