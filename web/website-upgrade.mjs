export const websiteEntrances = [
  ['nginx', '自管 NGINX'],
  ['other', '通用自部署入口']
];

const routes = {
  other: {
    prepare: '找到自己维护的 HTTPS 网关、负载均衡器或反向代理。备份配置后，在自有测试入口操作。',
    minimum: '在 HTTPS 设置中，将最低 TLS 版本设为 1.2 或更高。',
    rsa: '在 TLS 1.2 套件中停用静态 RSA 密钥交换，保留与证书匹配的 ECDHE 套件。',
    hybrid: '在 HTTPS 入口启用 TLS 1.3 和混合组 X25519MLKEM768。',
    hybridPrep: '核对入口是否支持 TLS 1.3 和目标组。保留仍需支持的客户端配置。',
    apply: '保存测试配置。在报告上方输入测试域名，重新检查该入口。'
  },
  nginx: {
    prepare: '打开实际监听 HTTPS 的测试配置，备份当前文件。若测试域名与生产共用监听地址，先确认默认 server 的配置影响范围。',
    minimum: '把测试监听默认 server 的 ssl_protocols 设为 TLSv1.2 TLSv1.3。',
    rsa: '将 :!kRSA 加到 ssl_ciphers 末尾，保留现有 ECDHE 套件。',
    hybridPrep: '入口版本低于 OpenSSL 3.5 时，先更新测试入口的 NGINX 包或镜像，再用 nginx -V 核对。',
    hybrid: '在 ssl_protocols 保留 TLSv1.3。显式配置 ssl_ecdh_curve 时，将混合组加到现有列表开头。',
    hybridRetest: '使用 auto 或默认曲线列表时，升级 TLS 库后先复测实际选组。',
    apply: '运行 nginx -t。通过后用现有发布流程重载测试入口，再用测试域名重新检查。',
    versionCheck: {
      label: '在测试服务器查看版本', command: 'nginx -V',
      note: '查看 nginx version。OpenSSL 优先看 running with，没有这一项时看 built with。'
    },
    syntaxCheck: { label: '在测试服务器校验配置', command: 'nginx -t' }
  }
};

export function upgradeSetup(entrance) {
  const { prepare, apply, versionCheck, syntaxCheck } = routes[entrance] || routes.other;
  return { prepare, apply, versionCheck, syntaxCheck };
}

const remediation = {
  minimum: { title: '关闭 TLS 1.0 和 1.1', requirement: '整改目标为 TLS 1.2 或更新版本。' },
  rsa: { title: '停用 TLS 1.2 静态 RSA', requirement: '适用于 TLS 1.2 的加密套件。' },
  hybrid: { title: '启用混合密钥组', requirement: '入口与测试客户端需支持 TLS 1.3 和 X25519MLKEM768。' },
  certTraditional: { requirement: '先确认签发方支持目标证书，再用项目实际支持的客户端版本验收。' }
};

const nginxSteps = {
  minimum: {
    location: '测试监听的默认 server',
    requirement: 'TLS 1.3 参数需 NGINX 1.13.0+ 与 OpenSSL 1.1.1+。',
    snippet: { label: '替换 ssl_protocols 指令', command: 'ssl_protocols TLSv1.2 TLSv1.3;' }
  },
  rsa: {
    location: '测试入口生效的 ssl_ciphers',
    snippet: { label: '追加到现有套件列表末尾', command: ':!kRSA' }
  },
  hybrid: {
    location: '测试入口的 ssl_protocols 和 ssl_ecdh_curve',
    requirement: '入口需 OpenSSL 3.5+，并支持 X25519MLKEM768。',
    snippet: { label: '加到显式曲线列表开头', command: 'X25519MLKEM768:' }
  }
};

export function upgradeStep(step, entrance) {
  const kind = step.legacyProtocol ? 'minimum' : step.legacyRsa ? 'rsa' : step.guide === 'tlsClassical' ? 'hybrid' : step.guide;
  return {
    title: step.title,
    location: step.owner,
    ...remediation[kind],
    ...(entrance === 'nginx' ? nginxSteps[kind] : undefined),
    actions: upgradeActions(step, entrance)
  };
}

function upgradeActions(step, entrance) {
  const route = routes[entrance] || routes.other;
  switch (step.guide) {
    case 'tlsLegacy':
      return [step.legacyProtocol ? route.minimum : route.rsa];
    case 'tlsClassical':
      return [route.hybridPrep, route.hybrid, route.hybridRetest].filter(Boolean);
    case 'tlsSelected':
      return [
        '用项目默认配置的浏览器或 SDK 访问同一测试域名，完成一次真实业务请求。',
        '记录同一次请求的密钥组、证书校验和业务响应，再点「导入复测记录」。'
      ];
    case 'certTrust':
      return [
        '按报告的校验错误检查入口证书覆盖的域名、有效期和中间证书。',
        '在测试入口部署修正后的证书链，再用证书校验命令和目标客户端复测。'
      ];
    case 'certTraditional':
      return [
        '在证书管理或续期服务里记下当前签发机构、公钥类型与负责续期的人。',
        '请签发机构确认目标证书方案及支持的客户端。双方支持后，为测试域名签发并部署新证书。',
        '从测试域名的报告复制证书校验命令，再用项目实际支持的浏览器或 SDK 连接一次。'
      ];
    default:
      return [step.first];
  }
}

const nginxDocs = {
  minimum: ['NGINX 协议设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_protocols'],
  rsa: ['NGINX 套件设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ciphers'],
  hybrid: ['NGINX 密钥组设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ecdh_curve']
};

export function upgradeSources(step, entrance) {
  if (entrance !== 'nginx') return [];
  if (step.guide === 'tlsClassical' || step.guide === 'tlsSelected') return [nginxDocs.hybrid];
  if (step.guide === 'tlsLegacy')
    return [step.legacyProtocol && nginxDocs.minimum, step.legacyRsa && nginxDocs.rsa].filter(Boolean);
  return [];
}
