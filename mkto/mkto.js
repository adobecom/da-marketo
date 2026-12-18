/* global marketoFormSetup */
import { LIBS } from './constants.js';

const base = new URL('.', import.meta.url).href;
const { loadScript, loadLink } = await import(`${LIBS}/utils/utils.js`);

// Prod form 2277 scripts
const SCRIPTS = [
  'scripts/80_translations/state_translate-en.js',
  'scripts/00_config/marketo_form_setup_rules.js',
  'scripts/20_template_manager/template_rules.js',
  'scripts/90_build/marketo_form_setup_process.js',
  'scripts/30_privacy/privacy_validation_rules.js',
  'scripts/30_privacy/privacy_validation_process.js',
  'scripts/40_field_management/field_preferences.js',
  'scripts/50_analytics/adobe_analytics.js',
  'scripts/60_enrichment/demandbase_config.js',
  'scripts/60_enrichment/demandbase_mapping.js',
  'scripts/60_enrichment/demandbase_processing.js',
  'scripts/40_field_management/form_dynamics.js',
  'scripts/20_template_manager/template_manager.js',
  'scripts/40_field_management/category_filters.js',
  'scripts/90_build/cleaning_validation.js',
  'scripts/80_translations/general_translations.js',
  'scripts/90_build/global.js',
  'scripts/98_progressive/progressive_controller.js',
  'scripts/90_build/rendering_review.js',
];

const ROW_FIELDS = {
  name: 2,
  phone: 1,
  company: 1,
  company_size: 1,
  website: 1,
  postcode: 1,
  comments: 1,
  demo: 1,
  date_of_incorporation: 1,
  total_funding_raised: 1,
};
const FULL_WIDTH = ['comments', 'demo'];
const VISIBLE = ['visible', 'show', 'all', 'required'];

const countRows = (items, columns) => {
  let rows = 0;
  let pending = 0;
  const flush = () => {
    rows += Math.ceil(pending / columns);
    pending = 0;
  };
  items.forEach((item) => {
    if (Array.isArray(item)) {
      flush();
      rows += countRows(item, columns);
    } else if (item.fullWidth) {
      flush();
      rows += 1;
    } else {
      pending += 1;
    }
  });
  flush();
  return rows;
};

const configuredFields = (dl = {}) => {
  const visibility = { ...dl.field_visibility, ...dl.form?.field_visibility };
  const group = (name) => {
    const fallback = name === 'name' ? 'visible' : 'hidden';
    const setting = String(visibility[name] ?? fallback).toLowerCase();
    if (!VISIBLE.includes(setting)) return [];
    const fullWidth = FULL_WIDTH.includes(name);
    const fields = Array.from({ length: ROW_FIELDS[name] }, () => ({ fullWidth }));
    return name === 'name' ? [fields] : fields;
  };
  const filter = (name) => {
    const value = dl.field_filters?.[name] ?? dl.form?.field_filters?.[name];
    return value && String(value).toLowerCase() !== 'hidden' ? [{}] : [];
  };
  return [
    ...group('name'), {}, ...group('phone'),
    ...filter('job_role'), ...filter('industry'), ...filter('functional_area'),
    ...group('company'), ...group('company_size'), ...group('website'),
    {}, ...group('postcode'), ...filter('products'),
    ...group('comments'), ...group('demo'),
    ...group('date_of_incorporation'), ...group('total_funding_raised'),
  ];
};

const setRowCounts = (formID) => {
  const el = document.getElementById(`mktoForm_${formID}`);
  if (!el) return;
  const items = configuredFields(window.mcz_marketoForm_pref);
  [1, 2].forEach((columns) => {
    el.style.setProperty(`--mkto-rows-${columns}col`, String(countRows(items, columns)));
  });
};

// Legacy scripts overwrite or remove the form's style attribute; restore the row counts
// (in a microtask, before layout) until the form settles.
const keepRowCounts = (formID) => {
  const el = document.getElementById(`mktoForm_${formID}`);
  if (!el) return () => {};
  const observer = new MutationObserver(() => {
    if (!el.style.getPropertyValue('--mkto-rows-1col')) setRowCounts(formID);
  });
  observer.observe(el, { attributes: true, attributeFilter: ['style'] });
  return () => observer.disconnect();
};

const setState = (formID, state) => {
  const el = document.getElementById(`mktoForm_${formID}`);
  if (el) el.dataset.mktoState = state;
};

const isThankYou = (el) => !!el.previousElementSibling?.matches('.mktoForm-wrap')
  && !!el.previousElementSibling.querySelector('.ty-message');

const whenSettled = (el) => new Promise((resolve) => {
  const listeners = new AbortController();
  let prefsSeen = false;
  let prefsApplied = false;
  let observer;
  const check = () => {
    let state = null;
    if (isThankYou(el)) state = 'success';
    else if (prefsApplied && el.classList.contains('mktoVisible')) state = 'ready';
    if (!state) return;
    observer.disconnect();
    listeners.abort();
    resolve(state);
  };
  el.addEventListener('change', (e) => {
    if (e.target?.name !== '__mktoFieldPreferences' || prefsSeen) return;
    prefsSeen = true;
    setTimeout(() => {
      prefsApplied = true;
      check();
    });
  }, { signal: listeners.signal });
  observer = new MutationObserver(check);
  observer.observe(el, { attributes: true, attributeFilter: ['class'] });
  if (el.parentNode) observer.observe(el.parentNode, { childList: true });
  check();
});

const loadScripts = () => SCRIPTS.reduce(
  (chain, src) => chain.then(() => loadScript(`${base}${src}`)),
  Promise.resolve(),
);

export default async function loadMkto(marketoHost, munchkinID, formID) {
  setRowCounts(formID);
  const releaseRows = keepRowCounts(formID);
  const finish = (state) => {
    releaseRows();
    setState(formID, state);
  };
  setState(formID, 'loading');
  SCRIPTS.forEach((src) => loadLink(`${base}${src}`, { rel: 'preload', as: 'script' }));

  try {
    await loadScript(new URL('./deps/forms2.min.js', import.meta.url).href);
  } catch (error) {
    finish('error');
    throw error;
  }
  const { MktoForms2 } = window;
  if (!MktoForms2) {
    finish('error');
    throw new Error('Marketo forms not loaded');
  }

  MktoForms2.loadForm(`https://${marketoHost}`, munchkinID, formID, (form) => {
    setState(formID, 'loaded');
    const settled = whenSettled(form.getFormElem()[0]);
    loadScripts()
      .then(() => {
        marketoFormSetup('stage1');
        setRowCounts(formID);
        return settled;
      })
      .then(finish)
      .catch(() => finish('error'));
  });
}
