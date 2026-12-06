# 采用标准与规则维护指南

本指南用于复核官方来源、更新采用标准或修订检查规则。进入仓库根目录后按顺序执行。使用 Python 3 和 Node.js 24。

## 1. 确定依据和适用范围

先写下**受影响的功能、官方条款、标准状态、生效时间、能取得的证据**。再按下表判断要改哪一层。

| 需要判断什么 | 采用依据 | 判断条件 |
| --- | --- | --- |
| 算法怎样工作 | NIST 已发布的 FIPS 正文和官方勘误 | 核对算法、参数集及标准版本。算法获标准化后，仍需协议和运行时支持才能在网站上使用。 |
| TLS 协议、密钥组和证书标识 | IETF 已发布的适用 RFC 或 BCP，结合 IANA 登记 | 查 RFC 状态、替代关系、适用条款和组号或 OID。解析器应能从观测字段区分选择、重试、完整握手和握手签名。 |
| 公共网站证书要求 | CA/Browser Forum 正式基线及具体客户端的政策 | 记录适用的签发方、证书类型、客户端和生效日。公钥、签发签名和握手签名分别核对。 |
| AWS、CDN 或链上索引支持什么 | 厂商 API 文档、官方 SDK 模型及对应版本的实际响应 | 区分产品、套餐、版本和作用范围。配置或接口字段只证明对应对象或入口的能力。 |
| 比特币输出怎样花费 | BIP 正文、主网部署与激活证据，以及链上输出 | 核对生效高度或部署事实。草案和待激活提案放在「跟踪中的提案」。 |

目前采用的来源、适用功能和规则集版本以 [采用标准清单](../web/standards.json) 为准。草案、新登记项、厂商公告和监控中的正文指纹变化都先形成复核线索。改变判定需要找到对应条款的生效依据，并用工具实际可取得的字段验证。

## 2. 先看监控结果

GitHub Actions 每天计划在 **03:17 UTC（北京时间 11:17）**运行 `Compare official cryptography standards`。也可以在 GitHub Actions 打开这个工作流，选择 **Run workflow**，分支选 `main`。展开 `verify` 中的 **Compare official standards for the published status page**，或查看运行摘要里的 **Official source comparison**。

- 工作流比对 RFC Editor 索引及相关 RFC 标题、状态和替代关系，IANA TLS 组、NIST 发布与勘误、BIP 正文和提案状态，以及 AWS、CA/Browser Forum、Esplora、Cloudflare 的指定字段或文档指纹。
- 网站「采用标准」显示最近核对时间和差异状态。出现 `report-standards-change` 红色作业时，先读 `verify` 的摘要。这个作业提示变化或抓取失败，网站发布结果看 `deploy` 作业。
- 两天以上没有新核对时间时，先看定时工作流最近一次运行和发布状态。手动运行一次并确认网站时间刷新。 [工作流](../.github/workflows/standards.yml) · [运行历史](https://github.com/aigeekops/pqc-migration-kit/actions/workflows/standards.yml)

## 3. 在本地取得可复核的差异

整段运行以下命令。输出留在临时目录，适合进一步用小模型读日志和候选数据。

```sh
pqc_review_dir=$(mktemp -d)
pqc_watch_exit=0
python3 -B scripts/check_standards.py \
  --status-file "$pqc_review_dir/status.json" \
  --candidate-file "$pqc_review_dir/candidate.json" \
  >"$pqc_review_dir/comparison.txt" 2>&1 || pqc_watch_exit=$?
cat "$pqc_review_dir/comparison.txt"
printf 'Exit code %s\nReview files %s\n' "$pqc_watch_exit" "$pqc_review_dir"
```

| 退出码 | 结果 | 下一步 |
| --- | --- | --- |
| `0` | 与已审快照一致 | 记录核对时间，结束本次检查。 |
| `1` | 至少一项官方来源数据有变化 | 对照 `comparison.txt`、`status.json` 的 `changes` 和 `candidate.json`，按第 4 步逐项复核。 |
| `2` | 本次未能完整核实来源 | 从日志取得来源和错误，重新运行一次。仍失败则记录链接、时间和错误。若来源可访问但解析失败，给 `scripts/check_standards.py` 和 `test/test_standards.py` 提交解析修复。 |

下载、限流或来源格式错误时，保留现有采用版本及已审快照。每次复核使用当次命令输出的目录。 [比对脚本](../scripts/check_standards.py)

## 4. 把变化归到要改的文件

打开变更来源的官方原文。记录版本或编号、具体条款、发布时间与生效日、对哪类入口或材料有效、对应的观测字段。逐项填写下面的复核记录。

```text
来源 URL / 规范编号 / 条款
旧状态 → 新状态 / 生效时间与范围
影响功能与观测字段
处理决定（仅跟踪 / 更新依据或说明 / 修订判定）
涉及文件、能判定的样例、易误判或缺证据的样例
旧报告能否重评或需要重采什么
```

| 处理决定 | 操作 |
| --- | --- |
| 仅跟踪 | 记录草案或新发现条目。若确认差异仅为标题、日期、勘误索引或暂未生效的提案，可归档观测变化；评估条件沿用当前规则。 |
| 更新依据或说明 | 改 `web/standards.json` 的来源、核对日期或适用区；迁移步骤要同步改 `web/migration.mjs` 或 `web/website-upgrade.mjs`。只有角色、适用条件或规则解释变动时，才改相应的产品文案与双语说明。 |
| 修订判定 | 先改对应解析器 `web/evidence.mjs`、`web/public-key.mjs` 或 `web/bitcoin.mjs`。需要带新证据时检查 `web/materials.mjs` 的对象与采集条件。在 `web/reports.mjs` 为受影响规则增加修订和发布记录，保留旧修订的判定口径。同步升级任务、英文文案和样例。 |

改变采用标准清单时，更新 `web/standards.json` 的规则集 `version` 和 `reviewedOn`。改变评估行为时，把受影响的 `revision` 加一，稳定的规则 ID 延续使用。用 `evaluate(record, revision)` 保留已有修订的判定分支，给每个受影响的历史修订留一个复评断言。页面发布版本和规则集版本各自记录。把未取得的字段继续作为缺证据处理，旧材料中缺少的新证据由下一次采集补齐。

**快照提交条件**是候选文件中的每项差异都已复核。如果改过来源清单，回到第 3 步重采并复核新差异。确认候选文件后执行：

```sh
cp "$pqc_review_dir/candidate.json" standards/reviewed.json
git diff -- standards/reviewed.json web/standards.json
```

这个操作使用刚审阅的那份数据。脚本的 `--accept` 会重新取数并写入仓库里的快照，例行复核使用单独的候选文件。

## 5. 验证、提交和上线

1. 对有行为变化的规则增加能成立、易误判和缺证据的样例。TLS 要覆盖重试与最终选组，证书要覆盖独立的信任校验，存储要覆盖不同对象版本，链上要以输出编号和花费状态为范围。同一份旧报告用保存时的修订和当前修订分别重评。
2. 运行下方全部检查。按对应功能页用中英文回放样例。从「项目报告 → 试用历史报告」导出 JSON 后，用复评命令核对 `atSave` 和 `current`。
3. 查看 `git diff` 并提交包含原文链接、范围、三类样例和旧报告影响的 PR。合入 `main` 后，检查 Actions 的 `verify` 与 `deploy`。打开线上「采用标准」核对版本、日期和比对状态，再在「更新记录」核对规则修订。

```sh
node --test test/*.test.mjs
python3 -B -m unittest discover -s test -p 'test_*.py'
git diff --check

# Replace this path with the exported synthetic report.
node scripts/replay-report.mjs /path/to/project.json --lang zh
```

发布后的可见性检查从 [采用标准](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/standards)、[更新记录](https://aigeekops.github.io/pqc-migration-kit/?lang=zh#/updates) 和 [Pages 工作流](https://github.com/aigeekops/pqc-migration-kit/actions/workflows/pages.yml) 开始。发现规则回归时，通过新的回退提交恢复上一版评估条件和对应快照，再核对两种语言与旧报告。

## 交给后续维护者的指令

> 在仓库根目录按本指南第 2–5 步检查采用标准。先保存退出码、状态文件及差异。退出码 1 时逐项打开官方原文，填复核记录并按处理决定改对应文件。实验或证据不足的项继续跟踪。涉及判定变化时更新规则修订并跑三类样例。汇报来源、处理决定、测试、旧报告影响和发布状态。
