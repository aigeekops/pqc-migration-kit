import test from 'node:test';
import { localCheck, migrationText } from '../web/migration.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { rootCertificates } from 'node:tls';
import { describeSiteIdentity, describeTls, inspectStorage, normalizeDomain } from '../web/evidence.mjs';
import { describeAddress, describeTransaction, parseBitcoinTarget } from '../web/bitcoin.mjs';
import { inspectPublicKey } from '../web/public-key.mjs';

const id = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';
const target = parseBitcoinTarget(id);
const address = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const change = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
const hello = { helloRetryRequest: false, keyExchangeGroupSource: 'server-hello', keyExchangeGroup: 'X25519MLKEM768', tlsVersion: 'TLSv1.3', minTlsVersion: 'TLSv1.2' };
const leaf = { role: 'leaf', crypto: { publicKeyLabel: 'RSA-2048', signatureAlgorithm: 'SHA-256 with RSA' } };
const block170 = { txid: id, status: { confirmed: true, block_height: 170 }, vin: [{}],
  vout: [{ scriptpubkey_type: 'p2pk', value: 1000000000 }, { scriptpubkey_type: 'p2pk', value: 4000000000 }] };
const spent = height => ({ spent: true, status: { confirmed: true, block_height: height } });
const stats = { address, chain_stats: { funded_txo_count: 5, spent_txo_count: 2, tx_count: 7 }, mempool_stats: { tx_count: 1 } };
function field(report, name) { return report.rows.find(([key]) => key === name)?.[1]; }

test('ordinary URLs submit only the public hostname', () => {
  assert.equal(normalizeDomain('https://EXAMPLE.com/pay?order=123#detail'), 'example.com');
  assert.equal(parseBitcoinTarget('https://shop.example.com/tx/' + id), null);
  for (const value of ['localhost', '127.0.0.1', 'https://user:pw@host.com', 'https://host.com:9443', 'ftp://host.com']) {
    assert.throws(() => normalizeDomain(value));
  }
});
test('a HelloRetryRequest requests a group even when the group is hybrid', () => {
  const report = describeTls({ raw: { ...hello, helloRetryRequest: true } });
  assert.equal(report.state[0], '要求重试');
  assert.equal(field(report, '观察到的消息'), 'HelloRetryRequest');
  assert.doesNotMatch(report.title, /已协商|服务器选中/);
});
test('ServerHello selects a group without proving Finished', () => {
  const report = describeTls({ raw: hello });
  assert.equal(report.title, '服务器选中 X25519MLKEM768');
  assert.equal(field(report, '观察到的消息'), 'ServerHello');
  assert.match(field(report, '完整握手'), /Hello/);
  assert.doesNotMatch(report.title, /完成|已协商/);
});
test('legacy version baseline and group choice are independent', () => {
  const old = describeTls({ raw: { ...hello, minTlsVersion: 'TLSv1.0' } });
  assert.deepEqual(old.state, describeTls({ raw: hello }).state);
  assert.match(old.detail, /TLSv1.0/);
  assert.match(describeTls({ raw: { ...hello, keyExchangeGroup: 'X25519' } }).state[0], /传统/);
});
test('an unreported message type or missing group does not establish selection', () => {
  for (const raw of [{}, { ...hello, helloRetryRequest: undefined }, { ...hello, keyExchangeGroup: '' }]) {
    assert.equal(describeTls({ raw }).state[0], '证据不足');
  }
});
test('leaf public key, issuer signature, trust and TLS signing are distinct', () => {
  const report = describeSiteIdentity({ raw: { authorized: true }, chain: [leaf] });
  assert.equal(field(report, '叶证书公钥'), 'RSA-2048');
  assert.equal(field(report, '叶证书的签发签名'), 'SHA-256 with RSA');
  assert.match(field(report, '本次握手签名算法'), /未提供/);
  assert.equal(field(report, '域名与信任链校验'), '通过');
});
test('missing certificate or trust stays unverified', () => {
  assert.equal(describeSiteIdentity({ raw: { authorized: false, certificatesAvailable: false }, chain: [leaf] }).state[0], '证据不足');
  assert.equal(describeSiteIdentity({ raw: {}, chain: [{ ...leaf, role: 'root' }] }).state[0], '证据不足');
  assert.equal(field(describeSiteIdentity({ raw: {}, chain: [leaf] }), '域名与信任链校验'), '未测定');
  assert.equal(field(describeSiteIdentity({ raw: { authorized: false, authorizationError: 'EXPIRED' }, chain: [leaf] }), '信任校验错误'), 'EXPIRED');
});
test('S3 bucket default does not make a claim about existing objects', () => {
  const report = inspectStorage(JSON.stringify({ ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] } }));
  assert.equal(report.state[0], '桶默认配置');
  assert.equal(report.title, '新对象默认使用 SSE-S3');
  assert.match(report.detail, /HeadObject/);
  const checklist = migrationText(report, report.taskScope, localCheck(report), 'en');
  assert.match(checklist, /1\. Select a representative existing object/);
  assert.match(checklist, /aws s3api head-object/);
  assert.match(checklist, /Acceptance/);
});
test('HeadObject describes the exact object and version', () => {
  const report = inspectStorage(JSON.stringify({ ServerSideEncryption: 'aws:kms', VersionId: 'v7', SSEKMSKeyId: 'alias/local' }));
  assert.match(report.title, /SSE-KMS/);
  assert.equal(field(report, '对象版本'), 'v7');
  assert.match(report.detail, /对称/);
  assert.match(inspectStorage('{"SSECustomerAlgorithm":"AES256"}').title, /SSE-C/);
  const incomplete = inspectStorage('{"ContentLength":17}');
  assert.match(incomplete.state[0], /待核对/);
  assert.equal(incomplete.guide, 'objectMissing');
});
test('DescribeKey describes capability and preserves the KMS use', () => {
  const key = spec => JSON.stringify({ KeyMetadata: spec });
  const rsa = inspectStorage(key({ KeySpec: 'RSA_3072', KeyUsage: 'ENCRYPT_DECRYPT' }));
  assert.equal(rsa.state[0], '密钥能力');
  assert.match(rsa.title, /可用于加解密/);
  assert.match(rsa.detail, /使用记录/);
  assert.match(inspectStorage(key({ KeySpec: 'ML_KEM_768', KeyUsage: 'ENCAPSULATE_DECAPSULATE' })).detail, /支持 ML-KEM/);
  const disabled = inspectStorage(key({ KeySpec: 'RSA_3072', KeyUsage: 'ENCRYPT_DECRYPT', KeyState: 'Disabled' }));
  assert.match(disabled.title, /已禁用/);
  assert.equal(disabled.guide, 'keyUnavailable');
});
test('different storage evidence types cannot be silently joined', () => {
  assert.throws(() => inspectStorage('{"ServerSideEncryption":"aws:kms","KeyMetadata":{"KeySpec":"RSA_3072","KeyUsage":"ENCRYPT_DECRYPT"}}'), /混合/);
  for (const value of ['[]', '{}', 'malformed', '{"Rules":[]}']) assert.throws(() => inspectStorage(value));
});
test('PEM certificates, SPKI public keys and OpenSSH are usable locally', () => {
  assert.match(inspectPublicKey(rootCertificates[0]).title, /证书/);
  const bundle = inspectPublicKey(rootCertificates.slice(0, 2).join('\n'));
  assert.match(bundle.title, /首张证书公钥/);
  assert.equal(bundle.guide, 'certMaterial');
  const key = generateKeyPairSync('ed25519');
  assert.equal(field(inspectPublicKey(key.publicKey.export({ format: 'pem', type: 'spki' })), '公钥算法'), 'Ed25519');
  assert.equal(field(inspectPublicKey('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINdamAGCsQq31Uv+08lkBzoO4XLz2qYjJa8CGmj3B1Ea'), '公钥算法'), 'Ed25519');
  assert.throws(() => inspectPublicKey(key.privateKey.export({ format: 'pem', type: 'pkcs8' })), /私钥/);
});
test('public-key headlines distinguish signing from key agreement', () => {
  for (const [type, role] of [['ed25519', '传统签名公钥'], ['x25519', '传统密钥协商公钥']]) {
    const { publicKey } = generateKeyPairSync(type);
    const report = inspectPublicKey(publicKey.export({ format: 'pem', type: 'spki' }));
    assert.equal(report.title, report.facts.key + ' · ' + role);
    assert.equal(report.facts.leaf, false);
  }
});
test('raw IDs, outpoints, localized explorer URLs and address URLs resolve precisely', () => {
  assert.deepEqual(parseBitcoinTarget(id + ':1'), { ...target, output: 1 });
  assert.deepEqual(parseBitcoinTarget('https://mempool.space/zh/tx/' + id + '#vout=1'), { ...target, output: 1 });
  assert.deepEqual(parseBitcoinTarget('https://blockstream.info/api/tx/' + id), target);
  assert.deepEqual(parseBitcoinTarget('https://mempool.space/tx/' + id + '?vout=1'), { ...target, output: 1 });
  assert.throws(() => parseBitcoinTarget('https://mempool.space/tx/' + id + '?vout=0#vout=1'));
  assert.throws(() => parseBitcoinTarget('https://mempool.space/zh/testnet/tx/' + id), /主网/);
  assert.deepEqual(parseBitcoinTarget('bitcoin:' + address + '?amount=1'), { kind: 'address', address });
  assert.deepEqual(parseBitcoinTarget('https://mempool.space/address/' + address), { kind: 'address', address });
  assert.throws(() => parseBitcoinTarget('https://mempool.space/testnet/tx/' + id), /主网/);
  assert.throws(() => parseBitcoinTarget('https://mempool.space/tx/' + id + '#vin=0'));
  assert.throws(() => parseBitcoinTarget(id + ':-1'));
});
test('block 170 historical P2PK outputs are spent, with no current exposure percentage', () => {
  const report = describeTransaction(target, block170, [spent(92240), spent(181)]);
  assert.match(report.title, /2 个输出直接公开公钥/);
  assert.match(report.detail('zh'), /当前无未花费输出/);
  assert.match(report.groups[0].records[0][2], /92,240/);
  assert.doesNotMatch(JSON.stringify(report), /%|得分/);
});
test('partial and pending spend records remain distinct from unspent', () => {
  const unavailable = describeTransaction(target, block170, null);
  assert.match(unavailable.detail('zh'), /状态未知 2/);
  assert.doesNotMatch(unavailable.detail('zh'), /未花费/);
  const pending = describeTransaction(target, block170, [{ spent: true, status: { confirmed: false } }, { spent: false }]);
  assert.match(pending.detail('zh'), /待确认 1/);
  assert.match(pending.detail('zh'), /未花费 1/);
  assert.match(pending.detail('en'), /Unspent in the index: 1 · Pending spends: 1/);
  assert.match(describeTransaction(target, block170, [{ spent: false }]).detail('zh'), /状态未知 2/);
});
test('payment address and vout select exact outputs without merchant attribution', () => {
  const tx = { ...block170, vout: [
    { scriptpubkey_type: 'p2pkh', scriptpubkey_address: address }, { scriptpubkey_type: 'v1_p2tr', scriptpubkey_address: change },
    { scriptpubkey_type: 'op_return' }, { scriptpubkey_type: 'p2sh', scriptpubkey_address: address }
  ] };
  const outspends = [{ spent: false }, spent(300), { spent: false }, spent(400)];
  const selected = describeTransaction(target, tx, outspends, address);
  assert.deepEqual(selected.groups[0].records.map(row => row[0]), ['输出 #0 · P2PKH', '输出 #3 · P2SH']);
  assert.doesNotMatch(selected.title, /直接公开/);
  assert.match(describeTransaction({ ...target, output: 1 }, tx, outspends).title, /1 个输出直接公开/);
  assert.match(describeTransaction({ ...target, output: 2 }, tx, outspends).detail('zh'), /不可花费/);
  assert.throws(() => describeTransaction({ ...target, output: 1 }, tx, outspends, address), /没有输出/);
  assert.throws(() => describeTransaction({ ...target, output: 8 }, tx, outspends), /没有编号/);
  assert.throws(() => describeTransaction(target, { ...tx, txid: 'deadbeef' }, outspends), /不符/);
});
test('address history checks the selected previous output and an actual public key', () => {
  const recipient = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
  const record = { ...stats, address: recipient };
  const key = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
  const transaction = (recipient, witness) => ({ status: { confirmed: true }, vin: [
    { prevout: { scriptpubkey_address: recipient, scriptpubkey_type: 'v0_p2wpkh' }, witness }] });
  const none = describeAddress(recipient, record, [transaction(change, ['sig', key]), transaction(recipient, ['sig', 'not-a-key'])]);
  assert.match(none.title, /尚未取得/);
  assert.equal(field(none, '已确认链上的未花费输出'), '3 个');
  assert.match(none.detail('en'), /Unspent outputs on the confirmed chain: 3\. This address encodes a public key hash\./);
  assert.match(describeAddress(recipient, record, [transaction(recipient, ['sig', key])]).title, /已确认花费中读到/);
  assert.throws(() => describeAddress(change, stats, []), /不符/);
});
test('address history is scoped to one page and unavailable history stays unknown', () => {
  const history = Array.from({ length: 30 }, () => ({ status: { confirmed: true }, vin: [] }));
  assert.match(field(describeAddress(address, stats, history), '已检查的已确认交易'), /^25/);
  assert.match(field(describeAddress(address, stats, null), '已检查的已确认交易'), /暂不可用/);
});

test('genesis coinbase displays its historical public key and its unspendability', () => {
  const genesisId = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
  const tx = { txid: genesisId, status: { confirmed: true, block_height: 0 }, vin: [{ is_coinbase: true }],
    vout: [{ scriptpubkey_type: 'p2pk' }] };
  const report = describeTransaction(parseBitcoinTarget(genesisId), tx, [{ spent: false }]);
  assert.match(report.title, /公开公钥/);
  assert.match(report.detail('zh'), /均不可花费/);
  assert.match(report.groups[0].records[0][2], /未进入 UTXO/);
});

test('migration work follows the exact handshake observation', () => {
  const describe = raw => describeTls({ raw: { ...hello, ...raw } });
  assert.equal(describe({}).guide, 'tlsSelected');
  assert.equal(describe({ helloRetryRequest: true }).guide, 'tlsRetry');
  assert.equal(describe({ keyExchangeGroup: 'X25519' }).guide, 'tlsClassical');
  assert.equal(describe({ keyExchangeGroup: 'X25519', probeMethod: 'classical-fallback' }).guide, 'tlsEvidence');
  assert.equal(describe({ helloRetryRequest: undefined }).guide, 'tlsEvidence');
  const ticket = migrationText(describe({ helloRetryRequest: true }), 'test.example.com · TCP 443');
  assert.match(ticket, /test\.example\.com/);
  assert.match(ticket, /重试后的 ServerHello/);
  assert.match(ticket, /验收/);
});

test('trust errors precede certificate migration and cloud materials retain scope', () => {
  assert.equal(describeSiteIdentity({ raw: { authorized: false }, chain: [leaf] }).guide, 'certTrust');
  assert.equal(describeSiteIdentity({ raw: { authorized: true }, chain: [leaf] }).guide, 'certTraditional');
  assert.equal(inspectStorage('{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}').guide, 'bucket');
  const object = inspectStorage('{"ServerSideEncryption":"aws:kms","VersionId":"r7"}');
  assert.equal(object.guide, 'objectKms');
  assert.match(migrationText(object, object.taskScope), /r7/);
  assert.equal(inspectStorage('{"KeySpec":"RSA_3072","KeyUsage":"ENCRYPT_DECRYPT"}').guide, 'rsaWrap');
});

test('wallet tasks distinguish spent history from incomplete spend records', () => {
  const historical = describeTransaction({ ...target, output: 1 }, block170, [spent(92240), spent(181)]);
  assert.equal(historical.guide, 'bitcoinHistory');
  assert.equal(historical.taskScope, id + ':1');
  const incomplete = describeTransaction(target, block170, null);
  assert.equal(incomplete.guide, 'bitcoinSpend');
  assert.match(incomplete.summary('zh'), /花费状态未知/);
  const open = describeTransaction({ ...target, output: 0 }, block170, [{ spent: false }, spent(181)]);
  assert.equal(open.guide, 'bitcoinExposed');
  assert.match(open.summary('zh'), /索引中未花费 1/);
});
