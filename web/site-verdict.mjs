import { message, verbatim } from './i18n.mjs';
import { matchesSiteObservation } from './materials.mjs';
import { element as el } from './result-view.mjs';
import { defaultRequestVerified, forcedHandshakeVerified, isHybridGroup, staticRsaCipher } from './tls-observations.mjs';
import { liveReasons } from './live-https.mjs';

const states = {
  risk: ['需处理', '本次检查发现安全风险', '!'],
  failed: ['未通过', '客户端业务复测未通过', '!'],
  pending: ['待验证', '还缺少判断风险所需的证据', '○'],
  plan: ['待迁移', '后量子迁移仍有待办', '→'],
  unavailable: ['缺少观测', '可用记录不足以判断风险', '—'],
  ok: ['已核对', '已核对的项目未见风险', '✓']
};
const priority = Object.keys(states);
const item = (area, state, finding, next) => ({ area, state, finding, next });

function certificateChecks(identity) {
  const f = identity.facts;
  if (f.trusted === false) {
    return [item('identity', 'risk', '探针的域名或证书链校验失败', '核对证书域名、有效期和中间证书，再用启用证书校验的客户端复测。')];
  }
  const checks = [];
  if (f.trusted === true && f.leaf) checks.push(item('identity', 'ok', '域名和证书链校验通过'));
  if (!f.leaf || f.trusted !== true || !f.key || !f.signature) {
    checks.push(item('identity', 'pending', '证书身份记录待补全', '取得该域名的叶证书、签发算法和信任链校验结果。'));
  } else if (identity.guide === 'certTraditional') {
    checks.push(item('identity', 'plan', message('网站证书使用传统公钥 {0}', verbatim(f.key)), '与证书签发方确认后量子证书及客户端支持，安排迁移。'));
  } else if (identity.state[0] !== '后量子证书公钥') {
    checks.push(item('identity', 'pending', message('证书公钥算法 {0} 的迁移要求待核对', verbatim(f.key)), '向签发方核对该公钥算法的迁移要求。'));
  }
  return checks;
}

function legacyChecks(f, owner) {
  const old = [['TLS 1.0', f.tls10], ['TLS 1.1', f.tls11]];
  const accepted = old.filter(([, result]) => result === 'accepted').map(([name]) => name);
  const unknown = old.filter(([, result]) => result !== 'protocol_version' && result !== 'accepted').map(([name]) => name);
  let protocols;
  if (accepted.length) {
    const names = accepted.join(' / ');
    protocols = item('compatibility', 'risk', message('入口仍接受 {0}', names), message('请 {0} 停用 {1}，在同一入口复测并确认服务端明确拒绝这些版本。', owner, names));
  } else if (!unknown.length) protocols = item('compatibility', 'ok', 'TLS 1.0 和 TLS 1.1 均被明确拒绝');

  const directRsa = f.stage === 'ServerHello' && /^TLSv1(?:\.[012])?$/.test(f.protocol) && staticRsaCipher(f.cipher);
  let rsa;
  if (f.rsaStatus === 'accepted' || directRsa) {
    const cipher = f.rsaStatus === 'accepted' ? f.rsaCipher : f.cipher;
    rsa = item('compatibility', 'risk', message('入口接受静态 RSA 套件 {0}', verbatim(cipher)),
      message('联系 {0}，请其停用静态 RSA 套件，并复测确认入口已拒绝。使用这类套件的历史流量，在服务器私钥泄露后可能被解密。', owner));
  } else if (['no_shared_cipher', 'protocol_version'].includes(f.rsaStatus)) {
    rsa = item('compatibility', 'ok', 'TLS 1.2 静态 RSA 请求被明确拒绝');
  } else {
    rsa = item('compatibility', 'pending', 'TLS 1.2 静态 RSA 的拒绝情况待核对', '复测静态 RSA 套件，保留协商到的套件或服务端明确拒绝的记录。');
  }
  return [protocols, rsa].filter(Boolean);
}

function publicGroupCheck(tls) {
  const f = tls.facts;
  if (f.stage === 'HelloRetryRequest') return item('connection', 'pending', '服务器要求重试，最终密钥组待确认', '保留同一次主握手重试后的最终 ServerHello 及其密钥组。');
  if (/fallback/.test(f.method || '')) return item('connection', 'pending', '仅取得回退探测结果', '核对同一连接的 ServerHello 及其密钥组。');
  if (f.stage === 'ServerHello' && f.group) {
    const finding = message('公网握手选中 {0}', verbatim(f.group));
    if (tls.guide === 'tlsSelected') return item('connection', 'ok', finding);
    if (tls.guide === 'tlsClassical') return item('connection', 'plan', finding, '在测试入口启用标准混合密钥组，用受支持的客户端验证。');
    return item('connection', 'pending', finding, '核对该组的登记信息和项目采用的标准。');
  }
  return item('connection', 'pending', f.reportedGroup ? message('接口报告 {0}，主握手选组待核对', verbatim(f.reportedGroup)) : '主握手最终选组待核对', '核对同一连接的 ServerHello 及其密钥组。');
}

function clientCheck(method, record) {
  const f = record?.facts;
  const forced = method === 'forced';
  if (f?.trusted === false) return item(method, 'risk', forced ? '限定组客户端的证书校验失败' : '默认客户端的证书校验失败', '核对该客户端的域名、信任库和证书链，然后复测。');
  if (forced && f && forcedHandshakeVerified(f)) return item(method, 'ok', message('限定组握手已完成，选中 {0}', verbatim(f.group)));
  if (!forced && f) {
    if (record.collector) {
      if (f.success === false || f.httpStatus >= 400) return item(method, 'failed', message('探针的 HTTPS 请求返回 {0}', verbatim('HTTP ' + f.httpStatus)),
        '核对测试路径及其预期 HTTP 状态，再用业务客户端验证。');
      if (defaultRequestVerified(f)) {
        const finding = message('默认 HTTPS 请求使用 {0}，返回 {1}', verbatim(f.group), verbatim('HTTP ' + f.httpStatus));
        return isHybridGroup(f.group) ? item(method, 'ok', finding) : item(method, 'plan', finding, '在测试入口启用标准混合密钥组，用受支持的客户端验证。');
      }
    }
    if (f.success === false || f.httpStatus >= 400) return item(method, 'failed', '默认客户端业务请求未通过', '核对该请求的 HTTP 状态和预期响应，用同一客户端重试。');
    if (defaultRequestVerified(f)) {
      const finding = message('默认客户端以 {0} 完成业务请求', verbatim(f.group));
      return isHybridGroup(f.group) ? item(method, 'ok', finding) : item(method, 'plan', finding, '核对入口和默认客户端的混合组支持，复测实际业务请求。');
    }
  }
  if (record?.collector) return item(method, 'pending', forced ? '限定组握手已尝试，未取得完成证据' : '默认 HTTPS 请求已尝试，未取得完整证据',
    '查看该次请求的握手结果和采集时间，再从同一节点复测。');
  return forced
    ? item(method, 'pending', '限定混合组的完整握手待验证', '运行本页的限定组复测命令，导入同一域名和节点的握手与证书校验记录。')
    : item(method, 'pending', '默认客户端的实际请求待验证', '用默认配置的浏览器或 SDK 完成一次正常业务请求，导入所选密钥组、HTTP 状态和预期响应结果。');
}

function observedProtocol({ protocol, method, stage }) {
  const match = typeof protocol === 'string' && /^TLSv1(?:\.([0-3]))?$/.exec(protocol);
  if (!match) return '本次探测未取得协议版本';
  const version = 'TLS 1.' + (match[1] ?? '0');
  if (/fallback/.test(method || '')) return message('回退探测观察到 {0}', version);
  if (stage === 'HelloRetryRequest') return message('重试消息报告 {0}', version);
  return message('本次探测观察到 {0}', version);
}

function liveCheck(live) {
  if (live.error === 'certificate') return item('live', 'risk', '默认客户端的证书校验失败', liveReasons.certificate);
  if (live.error) return item('live', 'unavailable', '未取得本次默认 HTTPS 请求', liveReasons[live.error]);
  if (live.httpReason) return item('live', 'unavailable', '握手已完成，未取得首页 HTTP 状态', liveReasons[live.httpReason]);
  if (!live.group) return item('live', 'unavailable', message('首页返回 {0}，协商密钥组不可用', verbatim('HTTP ' + live.httpStatus)),
    liveReasons[live.tlsReason || 'no_group']);
  const finding = message('默认 HTTPS 请求使用 {0}，返回 {1}', verbatim(live.group), verbatim('HTTP ' + live.httpStatus));
  if (/^(X25519|X448|(?:P-|CurveP)(256|384|521)|secp\d+r1)$/i.test(live.group))
    return item('live', 'plan', finding, '在测试入口启用标准混合密钥组，用受支持的客户端验证。');
  if (live.protocol === 'TLS 1.3' && isHybridGroup(live.group)) return item('live', 'ok', finding);
  return item('live', 'pending', finding, '核对该组的登记信息和项目采用的标准。');
}

export function siteVerdict(model, records = new Map()) {
  const f = model.tls.facts;
  const owner = model.domain?.toLowerCase().endsWith('.github.io') ? 'GitHub Pages 支持团队' :
    model.cdnProvider && !model.edgeHint ? message('{0} 入口维护方', verbatim(model.cdnProvider)) : '公网入口维护方';
  const clients = ['forced', 'default'].flatMap(method => {
    const record = records.get(method);
    const matches = record?.facts.method === method && matchesSiteObservation(model, record);
    if (model.live && (!matches || (method === 'default' && record.collector))) return [];
    return [clientCheck(method, matches ? record : null)];
  });
  const supplement = model.supplementError ? [] : [...certificateChecks(model.identity), ...legacyChecks(f, owner)];
  const checks = [...supplement, ...clients, model.live ? liveCheck(model.live) : publicGroupCheck(model.tls)];
  checks.sort((a, b) => priority.indexOf(a.state) - priority.indexOf(b.state));
  const protocol = model.live ? (model.live.protocol ? message('本次 HTTPS 请求使用 {0}', verbatim(model.live.protocol)) :
    f.protocol ? message('补充探针记录 {0}', verbatim(f.protocol)) : '本次探测未取得协议版本') : observedProtocol(f);
  return { checks, state: checks[0].state, protocol };
}

export function renderSiteVerdict(host, model, records, follow) {
  const { checks, state, protocol } = siteVerdict(model, records);
  const first = checks[0];
  host.dataset.state = state;
  const lead = el('div', null, 'verdict-lead');
  lead.append(el('p', protocol, 'verdict-protocol'), el('h2', states[state][1]), el('h3', '下一步'),
    el('p', first.next || '保存本次报告，入口策略或客户端变更后复测。'));
  const control = follow[first.area];
  if (control && state !== 'ok') {
    const button = el('button', control[0], 'quiet-action');
    button.type = 'button';
    button.onclick = control[1];
    lead.append(button);
  }
  const list = el('ul', null, 'verdict-list');
  for (const check of checks) {
    const [label, , symbol] = states[check.state];
    const li = el('li');
    const badge = el('span', null, 'verdict-status');
    badge.dataset.state = check.state;
    const mark = el('span', symbol);
    mark.setAttribute('aria-hidden', 'true');
    badge.append(mark, el('span', label));
    if (check !== first && check.next) {
      const detail = el('details');
      detail.append(el('summary', check.finding), el('p', check.next));
      li.append(badge, detail);
    } else li.append(badge, el('span', check.finding));
    list.append(li);
  }
  const checklist = el('div', null, 'verdict-checks');
  checklist.append(el('h3', '检查清单'), list);
  host.replaceChildren(lead, checklist);
}
