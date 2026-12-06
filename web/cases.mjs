export const examples = {
  https: [
    [
      '默认客户端完成结账',
      'verified',
      {
        kind: 'client',
        protocol: 'TLSv1.3',
        group: 'X25519MLKEM768',
        method: 'default',
        stage: 'Finished',
        trusted: true,
        httpStatus: 200,
        success: true
      }
    ],
    [
      '只收到重试请求',
      'missing',
      { kind: 'endpoint', protocol: 'TLSv1.3', group: 'X25519MLKEM768', groupSource: 'hello-retry-request', stage: 'HelloRetryRequest' }
    ],
    ['缺少最终组名', 'missing', { kind: 'endpoint', protocol: 'TLSv1.3', stage: 'ServerHello', reportedGroup: 'X25519', groupSource: 'unattributed' }],
    ['旧协议复测仍被接受', 'action', { kind: 'endpoint', protocol: 'TLSv1.3', stage: 'ServerHello', tls10: 'accepted', tls11: 'reset', rsaStatus: 'accepted', rsaCipher: 'TLS_RSA_WITH_AES_256_GCM_SHA384' }]
  ],
  identity: [
    [
      '入口证书与信任链',
      'observed',
      { kind: 'endpoint', key: 'RSA-2048', signature: 'RSA/SHA256', leaf: true, trusted: true }
    ],
    [
      '只有公开的 PEM',
      'missing',
      { kind: 'material', key: 'RSA-2048', signature: 'RSA/SHA256', leaf: true }
    ],
    [
      '信任结果缺失',
      'missing',
      { kind: 'endpoint', key: 'RSA-2048', signature: 'RSA/SHA256', leaf: true }
    ]
  ],
  storage: [
    ['对象与加密模式', 'observed', { kind: 'object', mode: 'AES256' }],
    ['只查了桶默认值', 'missing', { kind: 'bucket', mode: 'aws:kms' }],
    ['密钥缺少标识', 'missing', { kind: 'kms', spec: 'ML_KEM_768', usage: 'ENCAPSULATE_DECAPSULATE' }]
  ],
  bitcoin: [
    [
      '指定的未花费输出',
      'observed',
      {
        kind: 'transaction',
        selected: true,
        confirmed: true,
        keys: 0,
        open: 1,
        spent: 0,
        unknown: 0,
        pending: 0
      }
    ],
    [
      '历史公钥已见，款已花费',
      'observed',
      {
        kind: 'transaction',
        selected: true,
        confirmed: true,
        keys: 1,
        open: 0,
        spent: 1,
        unknown: 0,
        pending: 0
      }
    ],
    [
      '缺少花费记录',
      'missing',
      {
        kind: 'transaction',
        selected: true,
        confirmed: true,
        keys: 1,
        open: 0,
        spent: 0,
        unknown: 1,
        pending: 0
      }
    ]
  ]
};

export function exampleOptions(area, index) {
  return {
    objectParts: area === 'storage' && index === 2 ? [] : ['board-shop/' + area],
    conditions: ['sample-view'],
    source: 'fixture',
    sample: true,
    observedAt: '2026-12-06T04:00:00Z',
    component: '开发板网店演示'
  };
}
