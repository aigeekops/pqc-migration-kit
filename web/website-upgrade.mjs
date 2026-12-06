export const websiteEntrances = [
  ['other', '其他入口或尚未确认'],
  ['cloudflare', 'Cloudflare 代理'],
  ['nginx', '自管 NGINX']
];

const routes = {
  other: {
    prepare: '在 DNS 或部署控制台找到实际终止 HTTPS 的服务。备份它的当前配置，用自有测试域名操作。',
    minimum: '在该服务的 HTTPS 策略中将最低 TLS 版本设为 1.2 或更高。',
    rsa: '在 TLS 1.2 套件列表中停用静态 RSA 密钥交换，保留与当前证书匹配的 ECDHE 套件。',
    hybrid: [
      '在入口的软件或托管策略中核对 TLS 1.3 和标准混合组支持。',
      '在测试入口启用 TLS 1.3 和支持的混合组，例如 X25519MLKEM768。保留项目仍需支持的客户端配置。'
    ],
    apply: '保存测试配置。在报告上方输入测试域名，重新检查该入口。'
  },
  cloudflare: {
    prepare: '在 Cloudflare 选择测试域名所属的站点，打开 SSL/TLS → Edge Certificates。站点级设置影响同一站点的代理域名，先核对范围并记录旧值。',
    minimum: '在 Minimum TLS Version 选择 TLS 1.2。若要只改一个域名，使用套餐支持的按主机名设置或独立测试站点。',
    rsa: '有 Advanced Certificate Manager 时，在 Cipher suites → Configure → Custom 移除 TLS_RSA_WITH_* 套件。保留与当前证书匹配的 ECDHE 套件，保存选择。',
    hybrid: [
      '在 Edge Certificates 中打开 TLS 1.3。Cloudflare 会与支持的访客客户端自动协商混合组。',
      '从支持混合组的默认浏览器访问测试域名。在 Analytics → HTTP Traffic 的 TLS Key Exchange 中核对 X25519MLKEM768。'
    ],
    apply: '在报告上方输入测试域名重新检查。访客到 Cloudflare 与 Cloudflare 回源分别验收。',
    retest: '在 Analytics → HTTP Traffic 查看访客连接记录的 TLS Key Exchange。'
  },
  nginx: {
    prepare: '打开实际监听 HTTPS 的测试配置，备份当前文件。若测试域名与生产共用监听地址，先确认默认 server 的配置影响范围。',
    minimum: '在测试监听使用的默认 server 或其 http 配置中设 ssl_protocols TLSv1.2 TLSv1.3;。',
    rsa: '在现有 ssl_ciphers 字符串末尾加入 :!kRSA。保留与当前证书匹配的 ECDHE 套件。',
    hybrid: [
      '在测试机运行 nginx -V，确认 NGINX 使用支持目标组的 OpenSSL 3.5+。需要更新库时，先换用维护方提供的兼容软件包或镜像。',
      '启用 TLS 1.3。如果显式配置了 ssl_ecdh_curve，把 X25519MLKEM768 加到组列表前面，并保留现有客户端和证书使用的曲线。使用 auto 时，复测 OpenSSL 的默认组选用。'
    ],
    apply: '运行 nginx -t。通过后用现有发布流程重载测试入口，再用测试域名重新检查。',
    retest: '在测试机运行 nginx -V，记录 NGINX 使用的 OpenSSL 版本。'
  }
};

export function upgradeActions(step, entrance) {
  const route = routes[entrance] || routes.other;
  switch (step.guide) {
    case 'tlsLegacy':
      return [
        route.prepare,
        '列出仍需支持的浏览器、SDK 或设备。',
        step.legacyProtocol && route.minimum,
        step.legacyRsa && route.rsa,
        route.apply
      ].filter(Boolean);
    case 'tlsClassical':
      return [route.prepare, ...route.hybrid, route.apply];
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
