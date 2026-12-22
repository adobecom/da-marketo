import sinon from 'sinon';
import { expect } from '@esm-bundle/chai';
import {
  REMINDER_KEY,
  REMINDER_MAX_AGE,
  saveConsentReminder,
  consumeConsentReminder,
} from '../../../mkto/features/marketo-consent-banner/consent-reminder.js';
import initBanner from '../../../mkto/features/marketo-consent-banner/marketo-consent-banner.js';
import { createTag, setConfig } from './mocks/utils.js';
import { formSuccess } from '../../../mkto/blocks/da-marketo/da-marketo.js';

const DE_CONSENT = { Country: 'DE', mktoKoreaPrivacyThirdParty: 'yes' };
const { origin } = window.location;
const DESTINATION = `${origin}/thank-you`;
const GERMAN_TEXT = 'Bitte pr\u00fcfen Sie Ihr E-Mail-Postfach.';

const stored = () => JSON.parse(sessionStorage.getItem(REMINDER_KEY));
const setReminder = (overrides = {}) => sessionStorage.setItem(REMINDER_KEY, JSON.stringify({ version: 1, destination: `${origin}${window.location.pathname}`, createdAt: Date.now(), ...overrides }));

describe('marketo consent reminder state', () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.lana = { log: sinon.spy() };
  });
  afterEach(() => sinon.restore());

  it('stores a minimal destination-bound record without form data', () => {
    expect(saveConsentReminder({ ...DE_CONSENT, Email: 'a@b.de' }, `${DESTINATION}?submissionid=1#x`)).to.be.true;
    const record = stored();
    expect(record.destination).to.equal(DESTINATION);
    expect(Object.keys(record).sort()).to.deep.equal(['base', 'createdAt', 'destination', 'version']);
    expect(JSON.stringify(record)).to.not.contain('a@b.de');
  });

  [
    ['non-German country', { ...DE_CONSENT, Country: 'US' }],
    ['unchecked consent', { ...DE_CONSENT, mktoKoreaPrivacyThirdParty: 'no' }],
  ].forEach(([name, values]) => {
    it(`does not store for ${name} and clears stale state`, () => {
      sessionStorage.setItem(REMINDER_KEY, '{}');
      expect(saveConsentReminder(values, DESTINATION)).to.be.false;
      expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
    });
  });

  it('rejects cross-origin, same-page, and missing destinations with a diagnostic', () => {
    ['https://example.com/thank-you', `${origin}${window.location.pathname}`, null].forEach((dest) => {
      expect(saveConsentReminder(DE_CONSENT, dest)).to.be.false;
    });
    expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
    expect(window.lana.log.callCount).to.equal(3);
  });

  it('consumes once on the matching destination', () => {
    setReminder();
    expect(consumeConsentReminder()).to.be.true;
    expect(consumeConsentReminder()).to.be.false;
  });

  it('keeps the record for a different destination', () => {
    setReminder({ destination: `${origin}/other` });
    expect(consumeConsentReminder()).to.be.false;
    expect(sessionStorage.getItem(REMINDER_KEY)).to.not.be.null;
  });

  it('discards expired and malformed records', () => {
    setReminder({ createdAt: Date.now() - REMINDER_MAX_AGE - 1 });
    expect(consumeConsentReminder()).to.be.false;
    expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
    sessionStorage.setItem(REMINDER_KEY, 'not json');
    expect(consumeConsentReminder()).to.be.false;
    expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
  });
});

describe('marketo consent banner', () => {
  let deps;
  const fetchPlaceholders = (placeholders) => sinon.stub().resolves(placeholders);

  beforeEach(() => {
    sessionStorage.clear();
    window.lana = { log: sinon.spy() };
    document.body.innerHTML = '';
    setReminder();
    deps = {
      createTag,
      loadStyle: sinon.spy(),
      getConfig: () => ({ locales: { de: {} } }),
      fetchPlaceholders: fetchPlaceholders({ 'marketo-germany-consent-reminder': GERMAN_TEXT }),
    };
  });
  afterEach(() => sinon.restore());

  it('shows German copy from the German sheet and dismisses without side effects', async () => {
    await initBanner(deps);
    const banner = document.querySelector('.marketo-consent-banner');
    expect(banner.lang).to.equal('de');
    expect(banner.textContent).to.contain(GERMAN_TEXT);
    expect(deps.fetchPlaceholders.firstCall.args[0].placeholderPath).to.equal(`${origin}/de/placeholders.json`);
    const cookies = document.cookie;
    banner.querySelector('.marketo-consent-banner-close').click();
    expect(document.querySelector('.marketo-consent-banner')).to.be.null;
    expect(document.cookie).to.equal(cookies);
  });

  it('is placed after an existing language banner', async () => {
    document.body.innerHTML = '<div class="language-banner"></div><header></header>';
    await initBanner(deps);
    expect(document.querySelector('.language-banner').nextElementSibling.className).to.equal('marketo-consent-banner');
  });

  it('falls back to the approved copy and logs when the key is missing', async () => {
    deps.fetchPlaceholders = fetchPlaceholders({});
    await initBanner(deps);
    expect(document.querySelector('.marketo-consent-banner').textContent).to.contain('Bitte pr\u00fcfen Sie Ihr E-Mail-Postfach und best');
    expect(window.lana.log.calledOnce).to.be.true;
  });

  it('falls back to the approved copy when the placeholder fetch fails', async () => {
    deps.fetchPlaceholders = sinon.stub().rejects(new Error('network'));
    await initBanner(deps);
    expect(document.querySelector('.marketo-consent-banner')).to.exist;
  });

  it('shows nothing without a valid reminder', async () => {
    sessionStorage.clear();
    await initBanner(deps);
    expect(document.querySelector('.marketo-consent-banner')).to.be.null;
  });
});

describe('da-marketo formSuccess consent reminder', () => {
  let formEl;

  beforeEach(() => {
    sessionStorage.clear();
    window.lana = { log: sinon.spy() };
    setConfig({});
    document.body.innerHTML = '<div class="marketo"><form></form></div>';
    formEl = document.querySelector('form');
    window.MktoFormsValidUrl = (url) => { try { return !!new URL(url); } catch { return false; } };
    window.mcz_marketoForm_pref = { form: { success: { type: 'redirect', content: DESTINATION } } };
  });
  afterEach(() => {
    delete window.MktoFormsValidUrl;
    delete window.mcz_marketoForm_pref;
    sinon.restore();
  });

  it('stores the reminder for a redirect journey', () => {
    formSuccess(formEl, { 'form.success.type': 'redirect' }, DE_CONSENT);
    expect(stored().destination).to.equal(DESTINATION);
  });

  it('does not store for inline success sections', () => {
    window.mcz_marketoForm_pref.form.success.type = 'section';
    formSuccess(formEl, { 'form.success.type': 'section', 'form.success.section': 'thanks' }, DE_CONSENT);
    expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
  });

  it('does not store for Adobe Connect', () => {
    window.mcz_marketoForm_pref.form.success.type = 'adobe_connect';
    formSuccess(formEl, { 'form.success.type': 'redirect' }, DE_CONSENT);
    expect(sessionStorage.getItem(REMINDER_KEY)).to.be.null;
  });
});
