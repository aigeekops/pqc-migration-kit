export const websiteEntrances = [
  ['other', '其他入口或尚未确认'],
  ['nginx', '自管 NGINX'],
  ['cloudflare', 'Cloudflare 托管入口']
];

const routes = {
  other: {
    prepare: '在 DNS 或部署控制台找到实际终止 HTTPS 的服务。备份它的当前配置，用自有测试域名操作。',
    minimum: '在 HTTPS 设置中，将最低 TLS 版本设为 1.2 或更高。',
    rsa: '在 TLS 1.2 套件中停用静态 RSA 密钥交换，保留与证书匹配的 ECDHE 套件。',
    hybrid: '在 HTTPS 入口启用 TLS 1.3 和混合组 X25519MLKEM768。',
    hybridPrep: '核对入口是否支持 TLS 1.3 和目标组。保留仍需支持的客户端配置。',
    apply: '保存测试配置。在报告上方输入测试域名，重新检查该入口。'
  },
  cloudflare: {
    prepare: '在 Cloudflare 选择测试域名所属的站点，打开 SSL/TLS → Edge Certificates。站点级设置影响同一站点的代理域名，先核对范围并记录旧值。',
    minimum: '在 Edge Certificates → Minimum TLS Version 选择 TLS 1.2。',
    rsa: '在 Cipher suites → Custom 移除 TLS_RSA_WITH_*，保留与证书匹配的 ECDHE。',
    hybrid: '在 Edge Certificates 打开 TLS 1.3，支持混合组的客户端可自动协商。',
    hybridRetest: '从支持混合组的默认浏览器访问测试域名。在 Analytics → HTTP Traffic 的 TLS Key Exchange 中核对 X25519MLKEM768。',
    apply: '在报告上方输入测试域名重新检查。访客到 Cloudflare 与 Cloudflare 回源分别验收。',
    scope: '站点级设置影响该站点的所有代理域名。',
    retest: '在 Analytics → HTTP Traffic 查看访客连接记录的 TLS Key Exchange。'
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
  const { prepare, apply, scope, versionCheck, syntaxCheck } = routes[entrance] || routes.other;
  return { prepare, apply, scope, versionCheck, syntaxCheck };
}

const remediation = {
  minimum: { title: '关闭 TLS 1.0 和 1.1', requirement: '整改目标为 TLS 1.2 或更新版本。' },
  rsa: { title: '停用 TLS 1.2 静态 RSA', requirement: '适用于 TLS 1.2 的加密套件。' },
  hybrid: { title: '启用混合密钥组', requirement: '入口与测试客户端需支持 TLS 1.3 和 X25519MLKEM768。' },
  certTraditional: { requirement: '先确认签发方支持目标证书，再用项目实际支持的客户端版本验收。' }
};

const platformSteps = {
  nginx: {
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
  },
  cloudflare: {
    minimum: { location: 'SSL/TLS → Edge Certificates → Minimum TLS Version' },
    rsa: {
      location: 'SSL/TLS → Edge Certificates → Cipher suites',
      requirement: '自定义 TLS 1.2 套件需 Advanced Certificate Manager。'
    },
    hybrid: { location: 'SSL/TLS → Edge Certificates → TLS 1.3' }
  }
};

export function upgradeStep(step, entrance, domain) {
  const kind = step.legacyProtocol ? 'minimum' : step.legacyRsa ? 'rsa' : step.guide === 'tlsClassical' ? 'hybrid' : step.guide;
  const platform = platformSteps[entrance]?.[kind];
  if (entrance === 'cloudflare' && domain.endsWith('.pages.dev') && ['minimum', 'rsa'].includes(kind)) {
    return {
      ...remediation[kind],
      title: '核对 Pages 的托管限制',
      location: 'Cloudflare Pages 的 pages.dev 域名',
      actions: ['pages.dev 域名的最低 TLS 和套件由平台管理。需要自定义时，用可配置的自有域名验收。']
    };
  }
  return {
    title: step.title,
    location: step.owner,
    ...remediation[kind],
    ...platform,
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
        route.retest,
        '用项目默认配置的浏览器或 SDK 访问同一测试域名，完成一次真实业务请求。',
        '记录同一次请求的密钥组、证书校验和业务响应，再点「导入复测记录」。'
      ].filter(Boolean);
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

const docs = {
  cloudflare: {
    minimum: ['Cloudflare 最低 TLS 版本', 'https://developers.cloudflare.com/ssl/edge-certificates/additional-options/minimum-tls/'],
    rsa: ['Cloudflare 套件设置', 'https://developers.cloudflare.com/ssl/edge-certificates/additional-options/cipher-suites/customize-cipher-suites/dashboard/'],
    hybrid: ['Cloudflare 公网入口换组', 'https://developers.cloudflare.com/use-cases/solutions/protect-traffic-post-quantum-encryption/#check-visitor-traffic']
  },
  nginx: {
    minimum: ['NGINX 协议设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_protocols'],
    rsa: ['NGINX 套件设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ciphers'],
    hybrid: ['NGINX 密钥组设置', 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ecdh_curve']
  }
};

export function upgradeSources(step, entrance) {
  const source = docs[entrance];
  if (!source) return [];
  if (step.guide === 'tlsClassical' || step.guide === 'tlsSelected') return [source.hybrid];
  if (step.guide === 'tlsLegacy')
    return [step.legacyProtocol && source.minimum, step.legacyRsa && source.rsa].filter(Boolean);
  return [];
}
