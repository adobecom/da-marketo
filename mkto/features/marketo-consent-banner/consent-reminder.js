export const REMINDER_KEY = 'milo:marketo-consent-reminder';
export const REMINDER_VERSION = 1;
export const REMINDER_MAX_AGE = 10 * 60 * 1000;

const COUNTRY_FIELD = 'Country';
const GERMANY = 'DE';
const CONSENT_FIELD = 'mktoKoreaPrivacyThirdParty';
const CONSENT_YES = 'yes';
const BLOCK_BASE = new URL('../../', import.meta.url).href.replace(/\/$/, '');
const pageUrl = () => `${window.location.origin}${window.location.pathname}`;

const warn = (message) => window.lana?.log(message, { tags: 'marketo', severity: 'w' });

export const clearConsentReminder = () => {
  try {
    sessionStorage.removeItem(REMINDER_KEY);
  } catch {
    warn('Could not clear Marketo consent reminder');
  }
};

export const isGermanyConsent = (values) => values?.[COUNTRY_FIELD] === GERMANY
  && values?.[CONSENT_FIELD] === CONSENT_YES;

/*
 * Stores a minimal, destination-bound record after a genuine form success.
 * No form values are stored. Unsupported journeys leave the destination page unchanged.
 */
export const saveConsentReminder = (values, destination) => {
  clearConsentReminder();
  if (!isGermanyConsent(values)) return false;

  if (!destination) {
    warn('Marketo consent reminder is not supported for this success journey');
    return false;
  }

  try {
    const url = new URL(destination);
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) {
      warn('Marketo consent reminder requires a separate same-origin thank-you page');
      return false;
    }
    sessionStorage.setItem(REMINDER_KEY, JSON.stringify({
      version: REMINDER_VERSION,
      destination: `${url.origin}${url.pathname}`,
      createdAt: Date.now(),
      base: BLOCK_BASE,
    }));
    return true;
  } catch {
    warn('Could not save Marketo consent reminder');
    return false;
  }
};

export const readConsentReminder = () => {
  try {
    const raw = sessionStorage.getItem(REMINDER_KEY);
    if (!raw) return null;
    const reminder = JSON.parse(raw);
    const age = Date.now() - Number(reminder?.createdAt);
    if (reminder?.version === REMINDER_VERSION && age >= 0 && age <= REMINDER_MAX_AGE
      && typeof reminder.destination === 'string') return reminder;
  } catch {
    // Falls through to discard the unreadable record.
  }
  clearConsentReminder();
  warn('Discarding invalid or expired Marketo consent reminder');
  return null;
};

/* Returns true once, only on the destination page and within the expiry window. */
export const consumeConsentReminder = () => {
  const reminder = readConsentReminder();
  if (!reminder || reminder.destination !== pageUrl()) return false;
  clearConsentReminder();
  return true;
};
