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

公网报告显示域名、受测 IP、TCP 443 和采集时间。组名有同一握手的来源时才计入服务端选组。接口提供的未归属组名单独保留。受测节点如果返回 TencentEdgeOne 标头，页面和项目记录会标出疑似边缘服务。确认自管入口后可查看 NGINX 配置。

在「混合密钥组验证」可导入本机记录。限定组测试使用 `method: "forced"` 和只含一个目标组的 `offeredGroups`，记录最终组和证书校验。默认客户端测试使用 `method: "default"`，另记 HTTP 状态和预期业务结果。同域名、同节点且采集时间不早于该报告的记录可直接对照，每项保留自己的时间。内网服务也可以独立导入。自建探针的字段约定见[网站测量接口](ARCHITECTURE.md#website-probe-evidence)。

## 项目报告与 CI

- **留存与交接。** 本机项目支持保存和删除记录、比较前后变化，以及导出 JSON 或 Markdown。域名链接打开最近可用的报告，打印或保存 PDF 可以留存一次观测。
- **离线复评。** 使用 Node.js 24 对已采集的 JSON 重新判定。最新两份同条件真实记录从「已验收」转为「需要处理」，或已明确拒绝的旧协议、静态 RSA 再次被接受时，可使 CI 失败。超时、断连和上游缺少拒绝原因时保留未测定状态。 [GitHub Action](action.yml)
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

Pages 发布时会对本仓库的站点采集八项证据。采集器固定一个公网 IP，分别测试四个 TLS 版本、TLS 1.2 静态 RSA、限定混合组、默认 HTTPS 请求及证书链。报告附原始 JSON 和采集时间。部署和每日刷新都会更新记录。其他域名沿用配置的公网接口。

自管域名可在 `/.well-known/pqc-migration-kit.json` 发布 `{"repository":"OWNER/REPO"}`，再将仓库变量 `PQC_SITE` 设为该域名。也可用 Python 3 和 OpenSSL 3.5+ 在本机采集，随后在网站的“导入本机复测记录”中选择输出文件。采集器默认检查仓库对应的 Pages 域名。

```sh
GITHUB_REPOSITORY=OWNER/REPO python3 scripts/collect_site.py --site www.example.org --output site.json
```

[Apache License 2.0](LICENSE)
