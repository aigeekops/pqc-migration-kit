import { translate } from './i18n.mjs';

const txPattern = /^[0-9a-f]{64}$/i;
const scriptNames = new Map([
  ['p2pk', ['P2PK', '输出脚本直接写入公钥', 'key']],
  ['v1_p2tr', ['P2TR', '输出脚本直接写入 Taproot 输出公钥', 'key']],
  ['multisig', ['裸多签', '输出脚本直接写入签名公钥', 'key']],
  ['p2pkh', ['P2PKH', '输出写入公钥哈希，花费时可披露公钥', 'hash']],
  ['v0_p2wpkh', ['P2WPKH', '输出写入公钥哈希，花费时可披露公钥', 'hash']],
  ['p2sh', ['P2SH', '输出写入脚本哈希，需另看赎回脚本', 'script']],
  ['v0_p2wsh', ['P2WSH', '输出写入脚本哈希，需另看见证脚本', 'script']],
  ['op_return', ['OP_RETURN', '数据输出，无法花费', 'data']],
  ['provably_unspendable', ['不可花费脚本', '无法花费', 'data']]
]);
const explorers = new Set(['mempool.space', 'blockstream.info']);
const pubkey = /^(?:(?:02|03)[\da-f]{64}|04[\da-f]{128})$/i;

export function normalizeAddress(value) {
  const address = value.trim();
  if (/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(address)) return address;
  const lower = address.toLowerCase();
  if ((address === lower || address === address.toUpperCase()) &&
      /^bc1[ac-hj-np-z02-9]{8,87}$/.test(lower)) return lower;
  throw new Error('请使用比特币主网地址。支持 1、3、bc1 开头的地址。');
}

function txTarget(id, output) {
  if (!txPattern.test(id)) throw new Error('交易 ID 应为 64 位十六进制字符。');
  if (output !== undefined && (!/^\d{1,10}$/.test(output) || Number(output) > 0xffffffff)) {
    throw new Error('输出编号应为从 0 开始的整数。');
  }
  return { kind: 'tx', id: id.toLowerCase(), output: output === undefined ? null : Number(output) };
}

export function parseBitcoinTarget(input) {
  const value = input.trim();
  if (!value || value.length > 2048) return null;
  const rawTx = /^([0-9a-f]{64})(?::(.*))?$/i.exec(value);
  if (rawTx) return txTarget(rawTx[1], rawTx[2]);
  if (/^bitcoin:/i.test(value)) return { kind: 'address', address: normalizeAddress(value.slice(8).split('?')[0]) };
  if (/\s/.test(value)) return null;
  if ((/^(?:bc1|tb1|bcrt1)/i.test(value) && !/[./:]/.test(value)) ||
      /^[123mn][a-zA-Z0-9]{24,50}$/.test(value)) {
    return { kind: 'address', address: normalizeAddress(value) };
  }
  let url;
  try { url = new URL(value.includes('://') ? value : 'https://' + value); }
  catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!explorers.has(host)) return null;
  const path = url.pathname.replace(/^\/(?:api|[a-z]{2}(?:-[a-z]{2})?)(?=\/(?:tx|address|testnet\d*|signet|liquid|regtest)\/)/i, '').replace(/\/$/, '');
  if (!path) return null;
  if (/^\/(?:testnet\d*|signet|liquid|regtest)\b/.test(path)) throw new Error('请选择比特币主网交易或地址链接。');
  if (!/^\/(?:tx|address)(?:\/|$)/.test(path)) return null;
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) {
    throw new Error('请使用标准区块浏览器链接。');
  }
  const parts = path.split('/');
  if (parts.length !== 3 || !parts[2]) throw new Error('请粘贴具体交易或收款地址的链接。');
  if (parts[1] === 'address') return { kind: 'address', address: normalizeAddress(parts[2]) };
  const [id, suffix, extra] = parts[2].split(':');
  const hash = /^#vout=(\d+)$/i.exec(url.hash);
  const selectors = [suffix, hash?.[1], ...url.searchParams.getAll('vout'), ...url.searchParams.getAll('output')].filter(v => v !== undefined);
  if (extra !== undefined || (url.hash && !hash) || url.searchParams.has('vin') || new Set(selectors.map(Number)).size > 1) {
    throw new Error('请选择一个明确的交易输出，格式为 TXID:输出编号。');
  }
  return txTarget(id, selectors[0]);
}

function requireData(condition) {
  if (!condition) throw new Error('区块索引返回的记录不完整或与输入不符，请稍后重试。');
}

function spendState(record) {
  if (record?.spent === false) return ['open', '索引中尚未花费'];
  if (record?.spent === true && record.status?.confirmed === true) {
    const height = record.status.block_height;
    return ['spent', Number.isSafeInteger(height) ? '已在区块 ' + height.toLocaleString('zh-CN') + ' 花费' : '花费已确认'];
  }
  if (record?.spent === true && record.status?.confirmed === false) return ['pending', '花费交易待确认'];
  return ['unknown', '花费状态未知'];
}

function scriptInfo(output) {
  return scriptNames.get(output.scriptpubkey_type) ?? [output.scriptpubkey_type || '未知脚本', '公钥披露情况待核对', 'unknown'];
}

function txLocation(status) {
  if (status?.confirmed === false) return '交易待确认';
  if (status?.confirmed !== true) return '确认状态未知';
  return Number.isSafeInteger(status.block_height) ? '区块 ' + status.block_height.toLocaleString('zh-CN') : '交易已确认';
}

function spendSummary(counts, allConfirmed) {
  const parts = [];
  if (counts.open) parts.push('索引中未花费 ' + counts.open + ' 笔');
  if (counts.spent) parts.push('已确认花费 ' + counts.spent + ' 笔');
  if (counts.pending) parts.push('花费待确认 ' + counts.pending + ' 笔');
  if (counts.unknown) parts.push('花费状态未知 ' + counts.unknown + ' 笔');
  if (allConfirmed && counts.spent && !counts.open && !counts.pending && !counts.unknown) parts.push('当前无未花费输出');
  if (!parts.length) parts.push('所查输出均不可花费');
  return locale => parts.map(part => translate(part, locale)).join(locale === 'en' ? ' · ' : '，');
}

export function bitcoinMigrationGuide(facts) {
  if (facts.kind !== 'transaction') return 'bitcoinCheck';
  const counts = [facts.open, facts.spent, facts.unknown, facts.pending];
  if (!facts.confirmed || !counts.every(Number.isSafeInteger) || facts.unknown || facts.pending) return 'bitcoinSpend';
  if (facts.spent > 0 && facts.open === 0) return 'bitcoinHistory';
  if (facts.selected && facts.open === 1 && facts.keys > 0) return 'bitcoinExposed';
  return 'bitcoinCheck';
}

export function describeTransaction(target, tx, outspends, paymentAddress = '') {
  requireData(tx?.txid === target.id && Array.isArray(tx.vout) && tx.vout.length > 0 && tx.vout.every(v => v && typeof v === 'object'));
  const filter = paymentAddress ? normalizeAddress(paymentAddress) : '';
  if (target.output !== null && !tx.vout[target.output]) throw new Error('该交易没有编号为 ' + target.output + ' 的输出。');
  const rows = [];
  const counts = { open: 0, spent: 0, pending: 0, unknown: 0 };
  const scope = target.output !== null ? '指定输出 #' + target.output : filter ? '匹配收款地址的输出' : '这笔交易的全部输出';
  const records = [];
  const spendData = Array.isArray(outspends) && outspends.length === tx.vout.length ? outspends : [];
  const genesis = tx.status?.confirmed === true && tx.status.block_height === 0 && tx.vin?.[0]?.is_coinbase === true;
  let keys = 0;
  let unknownScripts = 0;
  for (const [index, output] of tx.vout.entries()) {
    if ((target.output !== null && index !== target.output) || (filter && output.scriptpubkey_address !== filter)) continue;
    const [name, meaning, type] = scriptInfo(output);
    const [status, label] = spendState(spendData[index]);
    if (type === 'key') keys++;
    if (type === 'unknown') unknownScripts++;
    if (type !== 'data' && !genesis) counts[status]++;
    const spendLabel = genesis ? '创世区块奖励未进入 UTXO 集，无法花费' : type === 'data' ? '不可花费' : label;
    records.push(['输出 #' + index + ' · ' + name, meaning, spendLabel]);
  }
  if (!records.length) throw new Error('指定范围内没有输出与这个收款地址匹配。请核对地址或输出编号。');
  const confirmed = tx.status?.confirmed === true;
  const keyText = keys ? keys + ' 个输出直接公开公钥' : unknownScripts ? '有 ' + unknownScripts + ' 个输出的脚本待核对' : '所查输出均未直接写入公钥';
  rows.push(['交易 ID', tx.txid], ['交易位置', txLocation(tx.status)], ['所查范围', scope + ' · ' + records.length + ' 个']);
  if (filter) rows.push(['限定收款地址', filter]);
  if (Array.isArray(tx.vin)) rows.push(['交易输入', tx.vin.length + ' 个，引用此前的输出，单独于本次收款输出']);
  if (unknownScripts && keys) rows.push(['未识别脚本', unknownScripts + ' 个']);
  const facts = { kind: 'transaction', selected: target.output !== null, confirmed, keys, unknownScripts, ...counts };
  const guide = bitcoinMigrationGuide(facts);
  const summary = spendSummary(counts, confirmed);
  return {
    facts, guide, includesIdentifier: true,
    taskScope: tx.txid + (target.output === null ? ' · ' + scope : ':' + target.output) + (filter ? ' · ' + filter : ''),
    state: [txLocation(tx.status), guide === 'bitcoinExposed' ? 'warn' : confirmed ? 'blue' : 'neutral'],
    title: keyText, summary,
    detail: locale => summary(locale) + (locale === 'en' ? '. ' : '。') + translate('收款归属需与商家订单核对。', locale),
    rows,
    groups: [{ title: '逐笔查看输出脚本与花费状态', records }],
    note: '同一交易可包含找零和多笔付款。输出编号与收款地址用来限定观察范围，归属须由收款方另行确认。',
    link: ['在区块浏览器核对交易', 'https://mempool.space/tx/' + tx.txid + (target.output === null ? '' : '#vout=' + target.output)]
  };
}

function sawKeyInSpend(input, address) {
  if (input?.prevout?.scriptpubkey_address !== address) return false;
  if (input.prevout.scriptpubkey_type === 'v0_p2wpkh') {
    return Array.isArray(input.witness) && input.witness.length === 2 && pubkey.test(input.witness[1]);
  }
  if (input.prevout.scriptpubkey_type === 'p2pkh') {
    return pubkey.test((input.scriptsig_asm || '').split(' ').at(-1));
  }
  return false;
}

export function describeAddress(address, data, history) {
  requireData(data?.address === address);
  const stats = data.chain_stats;
  requireData(stats && [stats.funded_txo_count, stats.spent_txo_count, stats.tx_count].every(v => Number.isSafeInteger(v) && v >= 0) &&
    stats.funded_txo_count >= stats.spent_txo_count);
  const count = stats.funded_txo_count - stats.spent_txo_count;
  const summary = '已确认链上的未花费输出 ' + count + ' 个';
  const sample = Array.isArray(history) ? history.slice(0, 25).filter(tx => tx?.status?.confirmed === true) : null;
  const disclosed = sample?.some(tx => Array.isArray(tx.vin) && tx.vin.some(input => sawKeyInSpend(input, address)));
  const taproot = /^bc1p.{58}$/.test(address);
  let title = '尚未取得公钥披露的直接证据';
  let detail = '脚本哈希、地址复用和其他地址的活动各需各自的证据。';
  if (taproot) {
    title = '地址编码中可见 Taproot 输出公钥';
    detail = '该主网 v1 地址的 32 字节见证程序就是输出公钥。';
  } else if (disclosed) {
    title = '在该地址的已确认花费中读到公钥';
    detail = '样本中有输入引用这个地址的旧输出，并在解锁数据中给出公钥。';
  } else if (address.startsWith('1') || /^bc1q.{38}$/.test(address)) {
    detail = '地址编码的是公钥哈希。公钥是否曾在其他交易中出现，取决于实际花费记录。';
  }
  const rows = [['主网地址', address], ['已确认交易数', String(stats.tx_count)],
    ['已确认链上的未花费输出', count + ' 个'], ['已检查的已确认交易', sample === null ? '历史记录暂不可用' : sample.length + ' 笔（最近一页，最多 25 笔）']];
  if (Number.isSafeInteger(data.mempool_stats?.tx_count)) rows.push(['另有待确认交易', data.mempool_stats.tx_count + ' 笔']);
  return {
    facts: { kind: 'address', open: count, visible: Boolean(taproot || disclosed), sampleSize: sample?.length },
    guide: 'bitcoinCheck', includesIdentifier: true, taskScope: 'Bitcoin 主网 · ' + address,
    state: ['单一地址', 'blue'], title, summary,
    detail: locale => translate(summary, locale) + (locale === 'en' ? '. ' : '。') + translate(detail, locale),
    rows,
    note: '确认链统计与待确认交易分别列出。一次只核对此地址，索引有更新延迟。',
    link: ['在区块浏览器核对地址', 'https://mempool.space/address/' + address]
  };
}
