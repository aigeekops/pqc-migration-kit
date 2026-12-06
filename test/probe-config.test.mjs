import test from 'node:test';
import assert from 'node:assert/strict';
import { publicProbeUrl, websiteProbeRequest } from '../web/probe-config.mjs';

test('deployment settings accept an HTTPS endpoint without credentials or query parameters', () => {
  assert.equal(publicProbeUrl(null), null);
  assert.equal(publicProbeUrl(''), null);
  assert.equal(publicProbeUrl('https://probe.example/inspect').pathname, '/inspect');
  for (const value of [42, '/inspect', 'http://probe.example', 'https://user:password@probe.example', 'https://probe.example/?token=x', 'https://probe.example/#section']) {
    assert.throws(() => publicProbeUrl(value), /HTTPS/);
  }
});

test('a public request reads site-local settings and sends only the specified domain', async (t) => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, new URL('../web/probe-config.json', import.meta.url).href);
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, 'omit');
    return Response.json({ tlsProbeUrl: 'https://probe.example/api/check' });
  });
  const url = await websiteProbeRequest('shop.example', signal);
  assert.equal(url.href, 'https://probe.example/api/check?domain=shop.example');
});

test('an unconfigured or malformed deployment gives an actionable message', async (t) => {
  const replies = [
    new Response('', { status: 404 }),
    Response.json({ tlsProbeUrl: null }),
    new Response('<html>'),
    new Response('', { status: 503 })
  ];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  for (const message of [/尚未配置/, /尚未配置/, /格式有误/, /无法读取/]) {
    await assert.rejects(websiteProbeRequest('shop.example'), message);
  }
});
