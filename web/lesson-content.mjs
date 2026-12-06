export const secondsPerStep = 5;
export const lessons = [
  {
    name: 'HTTPS 握手', slate: 'TLS 1.3', options: ['选中密钥组', '要求重试'],
    links: [['TLS 握手消息', 'https://www.rfc-editor.org/rfc/rfc9846.html#section-4.1'], ['TLS 密钥组', 'https://www.rfc-editor.org/rfc/rfc10024.html']],
    steps: [
      ['探针发送可用的密钥组', '探针向网站的公网 443 端口发送 ClientHello，列出自己能用的密钥组。'],
      ['网站选中一个密钥组', '示例中，网站在 ServerHello 里选中了 X25519MLKEM768。探针可以直接读到这个组名。'],
      ['把结论停在观察到的消息', '这次密钥组探测到 Hello 阶段为止。记录组名、时间和 IP 后，可以比较同一入口后续的变化。']
    ]
  },
  {
    name: '网站证书', slate: 'X.509', options: [],
    links: [['TLS 证书与握手签名', 'https://datatracker.ietf.org/doc/html/rfc9846#section-4.4.3']],
    steps: [
      ['向同一入口再取一次证书', '探针连接同一公网 IP，另建一条证书连接，取得网站出示的证书链。'],
      ['一张证书，读两个字段', '叶证书公钥说明网站持有什么类型的公钥。签发算法说明上级机构怎样签署这张证书。'],
      ['用探针的信任库核验身份', '探针检查域名与证书链。实际握手使用的签名算法还需查看 CertificateVerify，当前接口未提供该字段。']
    ]
  },
  {
    name: '存储加密', slate: 'AWS S3 / KMS', options: [],
    links: [['桶默认加密', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-bucket-encryption.html'], ['对象元数据', 'https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html'], ['密钥元数据', 'https://docs.aws.amazon.com/kms/latest/APIReference/API_DescribeKey.html']],
    steps: [
      ['先看新对象的默认规则', 'GetBucketEncryption 记录桶对新写入对象采用的默认加密设置。'],
      ['已有文件要查到具体对象', 'HeadObject 返回这个对象的服务端加密元数据。对象带版本号时，结论也限定在该版本。'],
      ['密钥能力还需对应使用记录', 'DescribeKey 说明一把密钥支持什么用途。要确认哪份数据实际用了它，还需要对象元数据或应用的使用记录。']
    ]
  },
  {
    name: '比特币', slate: 'BITCOIN / BLOCK 170', options: ['两个输出', '只看 #0', '只看 #1'],
    links: [['区块 170 的交易', 'https://blockstream.info/tx/f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16'], ['输出花费记录', 'https://blockstream.info/api/tx/f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16/outspends']],
    steps: [
      ['一笔交易可以有多个输出', '区块 170 这笔转账包含 10 BTC 和 40 BTC 两个输出。收款范围要用地址或输出编号限定。'],
      ['读输出脚本里的公钥证据', '这两个历史输出都采用 P2PK，脚本直接写入公钥。公钥在这里可见，花费状态需要单独查询。'],
      ['再查这两笔输出是否已花费', '10 BTC 的输出在区块 92,240 花费，40 BTC 的输出在区块 181 花费。这笔交易当前有 0 个未花费输出。']
    ]
  }
];

export function captionFor(chapter, step, selection) {
  if (chapter === 0 && selection === 1 && step === 1) {
    return ['网站要求补交密钥材料', 'HelloRetryRequest 指定了希望使用的密钥组，要求客户端重新发送所需材料。'];
  }
  if (chapter === 0 && selection === 1 && step === 2) {
    return ['记录“要求重试”', '探针只收到了重试请求。后续是否选中这个组、是否完成握手，都还缺少证据。'];
  }
  if (chapter === 3 && selection > 0 && step === 2) {
    return selection === 1 ? ['只核对输出 #0', '这个输出有 10 BTC，已在区块 92,240 花费。输出编号把这次判断限定在这一笔。'] :
      ['只核对输出 #1', '这个输出有 40 BTC，已在区块 181 花费。输出编号把这次判断限定在这一笔。'];
  }
  return lessons[chapter].steps[step];
}
