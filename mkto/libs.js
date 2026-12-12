/* eslint-disable import/prefer-default-export */

const branch = new URLSearchParams(window.location.search).get('marketolibs');
const BASE = branch === 'local' ? 'http://localhost:6586/mkto' : new URL('./', import.meta.url).href.replace(/\/$/, '');
const MARKETO_BLOCKS = ['da-marketo'];

function decorateMarketo(area = document) {
  area.querySelectorAll('.marketo').forEach((el) => el.classList.replace('marketo', 'da-marketo'));
}

export function register({ getConfig }) {
  decorateMarketo(document);
  const config = getConfig();
  const previousDecorateArea = config.decorateArea;

  config.externalLibs = [
    ...(config.externalLibs ?? []),
    { base: BASE, blocks: MARKETO_BLOCKS },
  ];
  config.decorateArea = (area = document) => {
    decorateMarketo(area);
    previousDecorateArea?.(area);
  };
}
