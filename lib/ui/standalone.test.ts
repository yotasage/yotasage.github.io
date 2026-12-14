import assert from 'node:assert/strict';
import test from 'node:test';

import type * as Standalone from './standalone';

const FLAG = 'NEXT_PUBLIC_PYTHON_STANDALONE';

/** Loads lib/ui/standalone afresh with the build switch set or not (the module reads it once, as Next inlines it). */
function load(on: boolean): typeof Standalone {
  const before = process.env[FLAG];
  if (on) process.env[FLAG] = '1';
  else delete process.env[FLAG];
  try {
    const id = require.resolve('./standalone');
    delete require.cache[id];
    return require('./standalone') as typeof Standalone;
  } finally {
    if (before === undefined) delete process.env[FLAG];
    else process.env[FLAG] = before;
  }
}

const HREFS = ['/', '/references', '/pdf/main', '/qrcode/main?url=https%3A%2F%2Fx', '/licenses', '/python/main',
  '/python/main?net=pypi#x', 'https://github.com/yotasage/yotasage.github.io', '#main-content', '//cdn.example'];

test('without the switch every href and origin is the site’s own', () => {
  const s = load(false);
  assert.equal(s.PYTHON_STANDALONE, false);
  assert.equal(s.SITE_ORIGIN, 'https://yotasage.github.io');
  for (const href of HREFS) assert.equal(s.mainSiteHref(href), href);
});

test('with the switch, pages the playground does not serve go to the main site', () => {
  const s = load(true);
  assert.equal(s.PYTHON_STANDALONE, true);
  assert.equal(s.SITE_ORIGIN, 'https://python.yotasage.com');
  assert.equal(s.mainSiteHref('/'), 'https://yotasage.github.io/');
  assert.equal(s.mainSiteHref('/references'), 'https://yotasage.github.io/references');
  assert.equal(s.mainSiteHref('/pdf/main'), 'https://yotasage.github.io/pdf/main');
  assert.equal(s.mainSiteHref('/qrcode/main?url=https%3A%2F%2Fx'), 'https://yotasage.github.io/qrcode/main?url=https%3A%2F%2Fx');
  assert.equal(s.mainSiteHref('/pythonic'), 'https://yotasage.github.io/pythonic');
  for (const href of ['/licenses', '/licenses?x=1', '/python', '/python/main', '/python/main?net=pypi#x']) {
    assert.equal(s.mainSiteHref(href), href, href);
  }
  for (const href of ['https://github.com/yotasage/yotasage.github.io', '#main-content', '//cdn.example', 'pdf/main']) {
    assert.equal(s.mainSiteHref(href), href, href);
  }
});

test('citations and share links name the origin the build is published at', () => {
  const urls = (on: boolean) => {
    const before = process.env[FLAG];
    if (on) process.env[FLAG] = '1';
    else delete process.env[FLAG];
    try {
      for (const m of ['./standalone', '../citation']) delete require.cache[require.resolve(m)];
      const c = require('../citation') as typeof import('../citation');
      return { project: c.getProjectMeta().origin, page: c.getPageMeta('/python/main').url, other: c.getPageMeta('/nowhere').url };
    } finally {
      if (before === undefined) delete process.env[FLAG];
      else process.env[FLAG] = before;
    }
  };
  assert.deepEqual(urls(false), {
    project: 'https://yotasage.github.io',
    page: 'https://yotasage.github.io/python/main',
    other: 'https://yotasage.github.io/nowhere',
  });
  assert.deepEqual(urls(true), {
    project: 'https://python.yotasage.com',
    page: 'https://python.yotasage.com/python/main',
    other: 'https://python.yotasage.com/nowhere',
  });
});
