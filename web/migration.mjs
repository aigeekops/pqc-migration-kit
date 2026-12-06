import { translate } from './i18n.mjs';
import catalog from './standards.mjs';
import { normalizeDomain } from './evidence.mjs';

export const migrationTasks = {
  tlsClassical: {
    title: '在测试入口启用混合密钥组', owner: '终止 HTTPS 的 CDN、负载均衡器或反向代理',
    goal: '支持混合组的客户端以默认设置协商到目标组。受支持的客户端通过证书校验并完成业务请求。',
    first: '确认哪一层终止 TLS，再核对该层的软件版本或托管设置。在测试域名启用它支持的 TLS 1.3 标准混合组，例如 X25519MLKEM768。',
    verify: '用正式支持的客户端完成请求，记录选中的组、证书校验和响应。新旧客户端都通过后，再灰度到生产入口。'
  },
  tlsSelected: {
    title: '用浏览器或 SDK 复测连接', owner: '公网 TLS 入口与客户端集成测试',
    goal: '默认连接选中目标组，证书校验通过，订单请求成功。',
    first: '用项目实际支持的浏览器或 SDK 发起一次完整 HTTPS 请求，记录密钥组和连接结果。CDN 回源链路单独验证。',
    verify: '保留每个受测入口的组名、客户端版本、测试时间和成功响应。公网探针的 Hello 记录可作为对照。'
  },
  tlsRetry: {
    title: '完成重试后的握手', owner: 'TLS 入口与对应客户端',
    goal: '记录最终选组，并取得通过证书校验的 HTTPS 响应。',
    first: '用支持服务器所请求密钥组的客户端连接同一入口，记录重试后的 ServerHello 和后续握手结果。',
    verify: '客户端完成证书校验和 HTTPS 请求，且有最终选中组的记录。单独一次重试请求只够记录待核对项。'
  },
  tlsEvidence: {
    title: '采集客户端的握手记录', owner: '公网入口的 TLS 终止层',
    goal: '记录同一入口的最终密钥组和客户端版本。',
    first: '核对域名、SNI 和目标入口，用项目客户端在测试环境记录协议版本、实际选中组和握手结果。',
    verify: '同一入口有可复查的组标识、时间与客户端版本，再决定是否变更。'
  },
  certMissing: {
    title: '从目标域名取回证书链', owner: '网站入口的证书配置',
    goal: '能识别网站公钥和签发方，并核对客户端信任结果。',
    first: '从项目客户端导出该域名出示的公开证书链，或在「本地证书与公钥」粘贴证书读取字段。',
    verify: '能对应到具体域名、叶证书公钥及签发者，再用受支持的客户端检查信任链。'
  },
  certTrust: {
    title: '先修复证书信任错误', owner: '入口证书和中间证书链',
    goal: '客户端和探针均通过域名与证书链校验。',
    first: '按探针返回的错误核查域名、有效期与中间证书链，先在测试入口修复并重连。',
    verify: '目标客户端在正常证书校验开启时可以建立连接，探针的新报告也通过域名与链校验。'
  },
  certTraditional: {
    title: '向签发机构确认证书迁移方案', owner: '证书签发、续期服务与客户端信任库',
    goal: '用目标客户端验证测试域名的新证书链。',
    first: '记录当前叶证书算法、签发 CA 和续期负责人，向签发方核对可用的迁移路径，并在测试域名验证代表性客户端。',
    verify: '保留目标证书链、域名与信任校验结果。需要核验握手签名时，另外记录 CertificateVerify。'
  },
  certCheck: {
    title: '用目标客户端验证签名', owner: '证书签发与客户端验证',
    goal: '验证域名和证书链，另行记录握手签名。',
    first: '用项目支持的客户端访问测试域名，核对叶证书、链上签发算法和实际握手签名。',
    verify: '各目标客户端均通过域名和信任链检查，测试记录能区分公钥类型、签发算法与握手签名。'
  },
  bucket: {
    title: '抽查一个已有对象', owner: 'S3 对象与版本',
    goal: '从 HeadObject 读到该版本的加密方式。',
    first: '从目标桶选一个有代表性的已有对象，读取 HeadObject。已开启版本控制时指定需要核对的版本。',
    verify: '把对象版本和返回的服务端加密字段记入清单，并与新写入对象的默认配置分别留档。'
  },
  objectKms: {
    title: '核对对象引用的 KMS 密钥', owner: '对象元数据与 KMS 密钥',
    goal: '对象的密钥 ID 与 DescribeKey 记录一致。',
    first: '从 HeadObject 取 SSEKMSKeyId，用该标识查 DescribeKey，对照账户、区域和密钥类型。',
    verify: '同一对象版本的加密模式、密钥标识和对应密钥元数据能够相互核对。'
  },
  objectOther: {
    title: '核对上传时的加密方式', owner: '对象存储与应用上传代码',
    goal: '能区分对象存储加密和应用上传前的加密。',
    first: '按对象版本留存服务端加密字段，核对应用是否在上传前另做密钥包装或客户端加密。',
    verify: '能分别指出存储服务和上传应用各用了哪一层加密，未知字段保留待核对。'
  },
  rsaWrap: {
    title: '找出调用 RSA 密钥的应用', owner: '应用的数据密钥包装代码',
    goal: '调用记录能说明该应用是否用 RSA 包装数据密钥。',
    first: '按密钥标识核对应用配置和使用记录，确认是否有应用使用它包装数据密钥，再设计测试环境迁移。',
    verify: '能定位调用组件和用途。若改动包装机制，验证旧数据仍可读、新数据按目标机制写入。'
  },
  keyUse: {
    title: '核对密钥的实际调用', owner: 'KMS 调用方与对应数据或签名流程',
    goal: '调用记录能对应到这把密钥和具体操作。',
    first: '用密钥标识核对应用配置和使用记录，把具体调用映射到对应的对象、签名或封装流程。',
    verify: '留下一份可追溯的调用记录，明确允许的用途和实际执行的操作。'
  },
  bitcoinHistory: {
    title: '用已花费输出复测对账', owner: '支付集成与订单对账',
    goal: '订单准确匹配已花费的收款输出。',
    first: '将真实订单的收款地址或 TXID 和输出编号对应起来。已确认花费的历史输出可用来测试对账逻辑。',
    verify: '订单能准确匹配自己的输出，历史公钥信息和当前花费状态在记录中分别呈现。'
  },
  bitcoinCheck: {
    title: '用订单定位收款输出', owner: '支付集成、钱包或托管服务',
    goal: '交易 ID、输出编号和花费状态都与订单对应。',
    first: '用订单记录核对收款地址和输出编号，补齐花费状态。需要升级签名时，再核对钱包或托管方支持的协议。',
    verify: '订单、具体输出和确认状态能够对应。钱包升级涉及收付逻辑时，先在测试网络验证。'
  },
  localKey: {
    title: '在部署配置中匹配这把公钥', owner: '实际使用该公钥或证书的服务',
    goal: '实际服务使用的公钥与这份材料一致。',
    first: '从部署配置确认绑定的域名、服务或签名流程，并记录维护和轮换负责人。',
    verify: '能用部署记录或实际连接证明该组件确实使用了这份公开材料。'
  }
};

export function localCheck(report, domain) {
  const guide = report.guide;
  if (guide === 'bucket' || guide === 'objectOther') return {
    label: '读取对象元数据', command: "aws s3api head-object --bucket 'YOUR_BUCKET' --key 'OBJECT_KEY'",
    note: '替换为自己项目的桶和对象。检查特定版本时再传入 --version-id。', url: 'https://docs.aws.amazon.com/cli/latest/reference/s3api/head-object.html'
  };
  if (guide === 'objectKms') return {
    label: '读取对应密钥', command: "aws kms describe-key --key-id 'KEY_ID_FROM_HEAD_OBJECT'",
    note: '将占位符替换为对象返回的 SSEKMSKeyId，在相同区域执行。', url: 'https://docs.aws.amazon.com/cli/latest/reference/kms/describe-key.html'
  };
  if (!domain || (!guide.startsWith('tls') && !guide.startsWith('cert'))) return null;
  try { if (normalizeDomain(domain) !== domain) return null; } catch { return null; }
  const group = guide === 'tlsClassical' ? 'X25519MLKEM768' :
    Object.keys(catalog.hybridGroups).find(key => key.toLowerCase() === report.checkGroup?.toLowerCase());
  const flags = guide.startsWith('cert') ? '-showcerts' : (group ? '-tls1_3 -groups ' + group + ' ' : '') + '-brief';
  const command = String.raw`(
  for pqc_openssl in openssl /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl; do
    if "$pqc_openssl" version 2>/dev/null | awk -F '[ .]+' '
      $1 == "OpenSSL" && ($2 > 3 || ($2 == 3 && $3 >= 5)) { supported = 1 }
      END { exit !supported }
    '; then
      exec "$pqc_openssl" s_client \
        -connect ${domain}:443 -servername ${domain} \
        -verify_hostname ${domain} -verify_return_error \
        ${flags} </dev/null
    fi
  done
  printf '%s\n' 'OpenSSL 3.5 or newer is required. Install it or put its bin directory on PATH.' >&2
  exit 1
)`;
  return { label: group ? '用目标混合组验证完整握手' : '从本机验证握手和证书',
    command, note: '将整段命令粘贴到 macOS 或 Linux 的终端，使用已安装的 OpenSSL 3.5+ 和可信 CA。业务响应另用真实客户端验证。',
    url: 'https://docs.openssl.org/3.5/man1/openssl-s_client/' };
}

export function migrationText(report, scope, check = null, locale = 'zh') {
  const t = value => translate(value,locale);
  const task = migrationTasks[report.guide];
  return [t(task.title), t('范围') + '  ' + t(scope), t('观察') + '  ' + t(report.title) + (locale === 'en' ? '. ' : '。') + t(report.detail),
    t('修改位置') + '  ' + t(task.owner), t('第一步') + '  ' + t(task.first), t('验收') + '  ' + t(task.verify),
    check ? check.command : '', check ? t(check.note) : '', t('规则') + '  v' + catalog.version + ' · ' + catalog.reviewedOn,
    report.link ? t('依据') + '  ' + report.link[1] : ''].filter(Boolean).join('\n');
}
