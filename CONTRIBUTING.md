# 维护和贡献

简体中文 · [English](CONTRIBUTING.en.md)

欢迎补充可复查的测量样例、迁移步骤和规范变更。请使用公开材料、合成样例或已脱敏的记录。

## 更新一条规则

1. 在 [规则清单](web/standards.json) 记录一手来源、适用对象和核对日期。IETF 的已发布 RFC、IANA 注册项、NIST 算法标准和云厂商字段说明各有不同的作用。新增草案时，保留其草案身份。
2. 在对应解析器补齐判定条件。在 [迁移任务](web/migration.mjs) 说明修改位置、第一步和验收证据。有变化的规则同时提升清单版本。
3. 至少给出一个能判定的样例和一个证据不足或不应命中的样例。公共证书材料只识别标识，完整签名验证需要相应部署和验证环境。
4. 运行以下两组测试并在 PR 中写明原始来源、影响范围和复测结果。

```sh
node --test test/*.test.mjs
python3 -B -m unittest discover -s test -p 'test_*.py'
```

## 审查上游变化

每天 03:17 UTC，GitHub Actions 读取 RFC Editor 发布索引、IANA TLS 组登记表、NIST PQC 项目与 FIPS 发布记录，以及列入清单的 Bitcoin BIP 正文。工作流对比近期出现的相关 RFC 标题、已有 RFC 的更新或替代关系、IANA 条目、NIST 文档历史和勘误文件摘要。工作流摘要保留差异，公开标准页显示本次比对状态。比特币提案目录、Esplora 接口和 AWS S3 加密枚举也纳入比对。

```sh
python3 scripts/check_standards.py --status-file web/standards-status.json
```

退出码 0 表示与已审快照相同，1 表示上游有变化，2 表示来源无法完整核对。人工阅读原文后，运行 `python3 scripts/check_standards.py --accept` 准备候选快照，检查 [差异](standards/reviewed.json) 并连同测试提交 PR。上游的新名称或注册项只提供审查线索。检查程序保持线上判定规则只读。

## 本地演示和发布

本机静态预览命令见 [README](README.md)。四个功能页的交互动画来自 `web/stories.mjs` 和 `web/story.mjs`。首版归档短片的叙事与绘图来自 `web/lesson-content.mjs` 和 `web/lesson-drawing.mjs`。如需重导出 MP4，在项目目录准备 ffmpeg、中文字体和可选渲染依赖。

```sh
npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100
node scripts/render-lesson.mjs
```

找不到中文字体时，用 `PQC_CJK_FONT` 指向本机字体文件。导出路径为 `web/media/four-crypto-checks.mp4`。

在 Settings → Pages → Build and deployment 选择 GitHub Actions。公网域名检查使用 README 所述的仓库变量 `TLS_PROBE_URL`。PR 运行测试，推送 `main` 通过测试后自动部署整个 `web/`。维护者提交身份为 `jadepam`，社区贡献者应保留自己的 Git 署名。


## 新增和修订一条项目规则

1. 在 web/materials.mjs 绑定对象和采集条件。只保留判断所需字段。界面里能看到的原始材料与交接报告分开处理。
2. 在 web/reports.mjs 的发布记录中增加带日期、版本和依据的规则修订。保留旧修订的条件，给出同一份材料在保存时和当前的结论。覆盖探针重试、缺少证据和测试客户端强制选组等边界情况。
3. 在 web/cases.mjs 和 test/reports.test.mjs 补一个能成立的样例、一个易误判样例、一个缺材料样例。执行 JavaScript 和 Python 测试。离线复评使用相同的规则入口。
4. 对照报告导出中实际包含的字段，核对正文、更新记录和旧报告影响。在旧采集时间上再次打开文件，只代表重新解释旧材料。

生态监测还比对 AWS SDK KMS 的 KeySpec/KeyUsageType 枚举，以及 CA/Browser Forum 公共 TLS 基线和 Cloudflare 回源说明的正文指纹。文档变动是审阅线索，维护者需要在变更说明中指出具体条款或能力及其适用范围。 [CA/B Forum](https://github.com/cabforum/servercert/blob/main/docs/BR.md) · [Cloudflare](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-to-origin/) · [AWS SDK](https://github.com/boto/botocore/blob/develop/botocore/data/kms/2014-11-01/service-2.json)


## 维护双语界面

修改界面、规则说明或验收任务时，请同步补充 [英文文案](web/locales/en.json)。人能读到的结论、下一步和状态消息需要覆盖两种语言，机器判定使用稳定的代码。证书主体、资源标识和维护人等自填字段按原样显示。改动后可在 `?lang=zh` 和 `?lang=en` 之间切换同一个报告，检查键盘焦点、手机换行和导出结果。
