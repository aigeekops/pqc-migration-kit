import { resolve4, resolve6 } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { normalizeDomain } from '../web/site-domain.mjs';
import { observeHome } from './measurement.mjs';

function publicIp(value) {
  if (!ipaddr.isValid(value)) return false;
  const address = ipaddr.process(value);
  return address.range() === 'unicast' && (address.kind() === 'ipv4' || address.match(ipaddr.parse('2000::'), 3));
}

async function lookup(domain) {
  const answers = await Promise.allSettled([resolve4(domain), resolve6(domain)]);
  const addresses = answers.flatMap(answer => answer.status === 'fulfilled' ? answer.value : []);
  if (addresses.some(ip => !publicIp(ip))) return { error: 'private_address' };
  return addresses.length ? { ip: addresses[0] } : { error: 'dns' };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff' };
    if (url.pathname !== '/check') return new Response(null, { status: 404, headers });
    if (origin !== env.APP_ORIGIN) return new Response(null, { status: 403, headers });
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Expose-Headers'] = 'Date';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'X-PQC-Run', 'Access-Control-Max-Age': '600' } });
    }
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST, OPTIONS' } });
    // The operator binds exactly one site at deployment. Clients cannot supply a destination.
    const domain = env.SITE_HOST, requestId = request.headers.get('x-pqc-run');
    try {
      if (!domain || normalizeDomain(domain) !== domain || url.search ||
          !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId || '') ||
          Number(request.headers.get('content-length') || 0) !== 0) throw Error();
      if (request.body) {
        const reader = request.body.getReader();
        try {
          if (!(await reader.read()).done) { await reader.cancel(); throw Error(); }
        } finally { reader.releaseLock(); }
      }
    } catch { return new Response(null, { status: 400, headers }); }
    const observedAt = new Date().toISOString();
    const reply = (facts, status = 200) => Response.json({ schema: 1, domain, requestId, observedAt,
      client: 'Go crypto/tls', method: 'GET', path: '/', ...facts }, { status, headers });
    try {
      if (!(await env.VISITOR_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success)
        return reply({ error: 'rate_limit' }, 429);
      const address = await lookup(domain);
      return reply(address.error ? address : await observeHome(domain, address.ip));
    } catch {
      return reply({ error: 'service_error' });
    }
  }
};
