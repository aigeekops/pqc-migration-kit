import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import catalog from '../web/standards.mjs';
import { describeTls, inspectStorage } from '../web/evidence.mjs';
import { algorithmFromOid } from '../web/public-key.mjs';
import { localCheck, migrationText } from '../web/migration.mjs';

const baseline = JSON.parse(readFileSync(new URL('../standards/reviewed.json', import.meta.url), 'utf8'));
const server = name => describeTls({raw:{tlsVersion:'TLSv1.3', helloRetryRequest:false, keyExchangeGroupSource:'server-hello', keyExchangeGroup:name}});

test('every promoted hybrid TLS group matches its reviewed IANA identifier and RFC', () => {
  for (const [name, id] of Object.entries(catalog.hybridGroups)) {
    assert.equal(baseline.iana_groups[id].Description, name);
    assert.match(baseline.iana_groups[id].Reference, /RFC 10024/);
    assert.equal(server(name).state[0], '选中标准混合组');
  }
  assert.notEqual(server('MLKEM512X25519').state[0], '选中标准混合组');
});

test('composite signatures use exact published X.509 object identifiers', () => {
  assert.equal(Object.keys(catalog.compositeSignatures).length, 18);
  assert.match(algorithmFromOid('1.3.6.1.5.5.7.6.39').name, /MLDSA44-Ed25519/);
  assert.equal(algorithmFromOid('1.3.6.1.5.5.7.6.54').pq, true);
  assert.equal(algorithmFromOid('1.3.6.1.5.5.7.6.39.1').pq, false);
  assert.equal(algorithmFromOid('2.16.840.1.101.3.4.3.17.1').pq, false);
});

test('task commands retain the verified host or explicit placeholders and a dated ruleset', () => {
  const observation = server('SecP384r1MLKEM1024');
  const check = localCheck(observation, 'payments.example.com');
  assert.match(check.command, /-groups SecP384r1MLKEM1024/);
  assert.match(check.command, /-verify_hostname payments\.example\.com -verify_return_error/);
  assert.match(check.command, /\/opt\/homebrew\/opt\/openssl@3\/bin\/openssl/);
  assert.match(check.command, /OpenSSL 3\.5 or newer is required/);
  const certificate = localCheck({ guide: 'certTrust' }, 'payments.example.com');
  assert.match(certificate.command, /-verify_hostname payments\.example\.com -verify_return_error/);
  assert.match(certificate.command, /-showcerts/);
  assert.equal(localCheck(observation, 'payments.example.com;echo bad'), null);
  const object = inspectStorage('{"ServerSideEncryption":"aws:kms","VersionId":"v1"}');
  assert.match(localCheck(object).command, /KEY_ID_FROM_HEAD_OBJECT/);
  assert.ok(migrationText(observation, 'payments.example.com', check).includes('规则  v' + catalog.version));
});

test('all referenced rule sources are present and every tracked RFC is in the snapshot', () => {
  for (const ids of Object.values(catalog.areas)) {
    for (const id of ids) {
      const source = catalog.sources[id];
      assert.ok(source?.url.startsWith('https://'), id);
      if (source.kind === 'rfc') assert.ok(baseline.ietf.tracked[id]?.status, id);
    }
  }
});
