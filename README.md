# 密码学升级工具箱

简体中文 · [English](README.en.md) · [在线工具](https://aigeekops.github.io/pqc-migration-kit/?lang=zh) · [示例报告](https://aigeekops.github.io/pqc-migration-kit/board-shop.example?lang=zh)

面向维护自部署服务的开发和运维团队。检查项目实际使用的密码学配置，从报告获得整改步骤，在测试环境复测并留存验收记录。网站、离线命令和 GitHub Action 共用带版本的规则。

## 四项检查

| 功能 | 输入 | 可验证的证据 |
| --- | --- | --- |
| 网站 HTTPS | 公网域名或 HTTPS URL | 协商的 TLS 版本和密钥组、旧版协议与静态 RSA 探测结果、证书链和信任状态 |
| 本地证书与公钥 | PEM 证书、公钥或 OpenSSH 公钥 | 公钥算法、证书的签发算法和有效期。部署位置与客户端信任在实际环境中复核 |
| 存储加密 | AWS CLI 的 `GetBucketEncryption`、`HeadObject` 或 `DescribeKey` JSON | 新对象的默认加密、指定对象版本的加密元数据，以及 KMS 密钥的允许用途和状态 |
| 比特币收款 | 主网交易 ID、`TXID:vout`、收款地址或区块浏览器链接 | 收款输出的脚本、公钥可见性和花费状态。商家用订单记录确认收款归属 |

## 从发现到验收

1. **建立基线。** 保存入口、证书或对象的当前观测。每份报告显示具体发现、下一步和验收条件。
2. **在测试环境整改。** 自管 NGINX 路径列出配置位置、版本要求和应改的指令。配置片段和复测命令可直接查看或逐条复制，也可复制完整升级清单。
3. **复测同一对象。** HTTPS 可导入真实浏览器或 SDK 的握手记录，包括最终密钥组、证书校验和业务响应。项目报告优先比较同一对象在相同条件下的观测。

公网 HTTPS 检查访问所填域名的 TLS 入口。识别到 CDN 时，报告保留访客侧 TLS 和证书结果，提示复测自管源站。内网服务可导入本机客户端的复测记录，并在浏览器本地检查公开证书和公钥。

## 项目报告与 CI

- **留存与交接。** 本机项目支持保存和删除记录、比较前后变化，以及导出 JSON 或 Markdown。域名链接打开最近可用的报告，打印或保存 PDF 可以留存一次观测。
- **离线复评。** 使用 Node.js 24 对已采集的 JSON 重新判定。启用回归检查时，最新两份同条件的真实记录从「已验收」变为「需要处理」会使 CI 失败。 [GitHub Action](action.yml)
- **标准追踪。** 规则保留版本、依据和可回放样例。工作流定期比对上游来源，维护者审核后更新判定。 [采用标准](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/standards) · [更新记录](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/updates) · [规则维护指南](docs/standards-maintenance.md)

```sh
node scripts/replay-report.mjs project.json --lang zh --fail-on-regression
```

## 数据边界

证书、公钥和 AWS 配置在浏览器内解析。公网查询仅将规范化域名发给配置的探针，或将所查的交易 ID、地址发给主网索引。项目保存在本机 IndexedDB，JSON 导出保留筛选过的证据字段与按项目派生的对象标识。站点、报告和 Markdown 清单支持中英文。

## 本地预览与贡献

```sh
python3 -B scripts/preview.py --port 8000
```

打开 [本地预览](http://127.0.0.1:8000/?lang=zh)。如需在本地查询真实域名，设置 `TLS_PROBE_URL`，再运行 `node scripts/configure-probe.mjs`。探针须提供接受 `domain` 查询参数的 HTTPS JSON 接口，跨域时允许站点来源。 [接入样例](test/evidence.test.mjs) · [架构](ARCHITECTURE.md) · [贡献指南](CONTRIBUTING.md)

[Apache License 2.0](LICENSE)
