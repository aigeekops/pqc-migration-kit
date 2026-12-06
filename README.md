# 密码学升级工具箱

简体中文 · [English](README.en.md) · [打开在线工具](https://aigeekops.github.io/pqc-migration-kit/?lang=zh)

给正在升级自己项目的开发和运维团队。用一笔开发板网店订单串起四个功能，逐页看风险、升级办法和验收条件。每次检查可以保存在本机项目中，交接时导出 JSON 或 Markdown。网站、离线命令和 CI 复用同一份评估器。

## 本地运行

```sh
python3 -B scripts/preview.py --port 8000
```

打开 [本地网站](http://127.0.0.1:8000/)。网站使用静态 HTML、CSS 和原生 JavaScript 模块，支持当前主流浏览器。生成报告时无需安装依赖或配置 API 密钥。

| 输入 | 可以核对什么 | 从哪里着手 |
| --- | --- | --- |
| 项目域名或 HTTPS URL | 服务端 Hello 消息的密钥组或重试请求，另一次连接的证书与信任状态 | CDN、负载均衡器或反向代理，证书签发与续期 |
| AWS CLI JSON | 桶默认配置、某个版本的对象元数据或 KMS 密钥能力 | 具体对象和调用密钥的应用代码 |
| 比特币主网交易链接、TXID:vout 或地址 | 指定输出的脚本和花费状态，或一个地址的统计及近期样本 | 支付集成的订单与收款输出映射 |
| PEM 证书、公钥或 OpenSSH 公钥 | 材料中的算法标识，证书另显示签发算法与有效期 | 把材料对应到实际部署的服务 |

### 中英文界面与报告

右上角可切换简体中文和英文。首次打开时使用浏览器支持的首选语言，以后使用保存的选择。分享链接中的 `?lang=zh` 或 `?lang=en` 优先。切换时保留当前页、表单和检测结果。四个工具、订单演示、证据解读、升级任务和更新记录都支持双语。Markdown 与打印报告使用当前界面语言，交接用的 JSON 在两种语言中通用。 [英文示例报告](https://aigeekops.github.io/pqc-migration-kit/board-shop.example?lang=en)

### 连接公网 TLS 探针

网站检查在输入框下显示连接和证书结果，可以直接换域名。分享地址由站点网址加域名组成，打开时会填好域名。真实域名查询最新可用结果，页面显示采集时间，打印或保存 PDF 可保留当次观测。 [固定示例报告](https://aigeekops.github.io/pqc-migration-kit/board-shop.example?lang=zh)

公网域名检查需要一个提供 JSON 报告的 HTTPS 接口。它接受 GET 查询参数 `domain`，跨域部署时允许站点来源的 CORS 请求。返回字段由 [证据解析器](web/evidence.mjs) 读取，可用 [握手和证书样例](test/evidence.test.mjs) 核对格式。公开接口地址会随静态站点提供给浏览器，请使用不含凭据的 URL。

在本机将接口地址设为环境变量 `TLS_PROBE_URL`，运行 `node scripts/configure-probe.mjs` 生成本机的 `web/probe-config.json`。网站样例、本地材料检查、链上索引和报告复评可以独立运行。

## 怎样完成一次升级验收

1. 四个功能页顶部用三步演示讲清楚这笔订单的风险和升级办法，可直接跳到输入框。每个工具都有可运行的样例。网站检查另附托管 CDN 与自管 NGINX 的实施路径。
2. 在自己的输入上运行工具，可填写组件和维护人。归属可在结果的「填写归属」中补充。网站报告并排展示公网入口的握手和证书证据，一次保存两项记录。本机客户端可导入同一请求的 JSON，格式见网页演示。将真实日志对应到主机、节点、客户端版本、用例、测量模式、最终组、域名与证书链校验结果、HTTP 状态和预期业务响应。示例的 example 为 true。
3. 选择「保存到项目报告」。再次采集同一对象后，报告优先对比同条件下的较早观测。重复保存同一次采集不会触发复测提示。规则修订影响原判断或下一步时，卡片列出变化并链接到对应修订。
4. 从「项目报告」导出 JSON 可跨浏览器继续工作。重复导入会按记录编号合并。Markdown 提供组件、维护者、修改位置、观察、下一步和验收方法。「试用历史报告」打开独立的示例项目，演示旧资料重评和新的实测差异。

## 证据与数据去向

每条检查记录和本机项目都可以从「项目报告」删除。整项删除前会显示项目标识和记录数。需要保留副本时，可先导出 JSON。

域名检测仅将规范化域名发送到站点配置的公网 TLS 探针。界面显示节点与上游采集时间。比特币查询将指定主网地址或交易 ID 发给 Blockstream，记录不全时再试 mempool.space。订单由商家用自己的订单号和输出编号在本地关联。项目也可以声明当前不采用链上收款。

AWS JSON 与公开材料在浏览器内解析。S3 默认值、某个对象版本和 DescribeKey 各自成项。对象的 SSEKMSKeyId 与密钥标识完全匹配时才建立关联。跨区域的多区域密钥需提供 ARN。对象没有返回 VersionId 时，只有维护人明确确认了无独立版本号，工具才将这种情况作为已知测量条件。

项目保存于本机 IndexedDB。报告保留经过筛选的算法、状态、时间、来源和自填组件、维护人。域名、节点、客户端标识、订单号、对象名和密钥标识按项目以 SHA-256 派生编号；同一项目的报告可以相互关联。公开的或容易猜测的标识仍可能通过尝试输入识别，分享前请审阅导出的文件。JSON 记录没有签名，本机客户端材料由提供者自报。

## 规则、更新和 CI

[采用标准](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/standards) 列出本次判定使用的正式规范、已部署协议、登记表及接口文档，显示最近比对时间、来源变化或核对失败。[更新记录](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/updates) 按版本记录产品与规则的变化。

v0.2.0 提供四条带版本的规则及 12 份可回放样例。r1 用于回顾原有的观测口径，r2 加入对象绑定与项目验收。v0.1.0 只提供现场结果，历史报告演示采用合成记录。更新记录支持全站、按功能筛选，以及报告内直接打开。 [规则与记录](web/reports.mjs) · [回归样例](web/cases.mjs)

标准检查工作流计划于每天 03:17 UTC 比对 NIST、IETF、IANA、Bitcoin BIPs、AWS KMS 接口、CA/Browser Forum 公共 TLS 基线及 Cloudflare 回源文档。变化进入维护者审阅，规则修改要带上一手依据、回归样例和给旧报告的补测说明。 [已审快照](standards/reviewed.json) · [贡献流程](CONTRIBUTING.md)

使用 Node.js 24 对导出报告进行离线重评。

~~~sh
node scripts/replay-report.mjs project.json
node scripts/replay-report.mjs project.json --fail-on-regression
node scripts/replay-report.mjs project.json --lang en
~~~

输出为机器可读 JSON。开启回退检查后，只有最新两次同条件、非演示、已定时的测量从已验收变成需要处理时，退出状态为 1。坏文件和不支持的格式返回 2。项目也提供可复用的 [GitHub Action](action.yml)。在调用方工作流中用本仓库的固定提交 SHA 引用此 Action，先 checkout 报告所在仓库，再传入 report 文件路径和可选的 fail-on-regression、language（zh 或 en）。它重评已采集的报告。

本项目采用 [Apache License 2.0](LICENSE)。
