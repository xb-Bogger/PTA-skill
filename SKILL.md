---
name: pta-problem-creator
description: >-
  Automate creating programming problems, generating and cross-checking test cases,
  uploading to PTA (pintia.cn), and verifying self-check judge results. Use when
  the user wants to create, migrate, batch-generate, or upload coding problems
  and test data on PTA / 拼题A (pintia.cn).
---

# PTA 编程题自动化创建 Skill

用于把“出题 → 写标程 → 生成并校验测试点 → 上传至 PTA（pintia.cn）→ 自动验证真机自测 AC”全流程标准化，兼容任意支持 Agent Skills 的 AI 工具（Antigravity、Claude Code、Codex、Cursor 等）。

## 前置条件

- 本地需安装 **Node.js 18+**（脚本零第三方依赖，直接使用原生 `fetch`）。
- 凭证默认从以下位置按优先级读取（**切勿把真实 Cookie 写入 Skill 目录或 Git 仓库**）：
  1. 环境变量：`PTA_COOKIE`、`PTA_LOLLIPOP`（可选 `PTA_AUTHOR`、`PTA_ORG_ID`、`PTA_MARSHMALLOW`）
  2. 当前工作目录的 `.env`
  3. 用户主目录的 `~/.pta-creator.env`（推荐，跨项目、跨 AI 工具通用）

凭证获取与 API 细节见 [references/api-spec.md](./references/api-spec.md)。

---

## 标准执行流程（严格按步骤执行）

### 第 1 步：检查登录凭证状态

执行上传前，先检测凭证是否可用（若需要联网权限，向用户说明后执行）：

```bash
node <skill-dir>/scripts/upload.mjs --check-auth
```

- 如果提示缺少凭证或返回 `401`/`403`：
  - 引导用户更新 `~/.pta-creator.env` 中的 `PTA_COOKIE`（和 `PTA_LOLLIPOP`），参考 [.env.example](./.env.example)；
  - 或在无法直接联网时，改用第 5 步的 `--emit-console` 兜底方案。

### 第 2 步：设计题面、标程与知识点

根据用户提供的题目大意、知识点或原始文本，整理以下要素：

1. **规范 Markdown 题面（`description`）**
   - 明确数据范围（例如 $1 \le n \le 100$、$-10^9 \le a_i \le 10^9$），保证标程数据类型不会溢出。
   - 包含标准小节：题目描述、`### 输入格式:`、`### 输出格式:`、`### 输入样例:`（用 ```` ```in ```` 代码块）、`### 输出样例:`（用 ```` ```out ```` 代码块）。
2. **标准正解代码（`answer`）与编译器（`answerCompiler`）**
   - 常用编译器枚举：`GCC`（C）、`GXX`（C++）、`PYTHON3`（Python 3）、`JAVA`（Java）。
   - 注意行末不要输出多余空格（PTA 默认严格检查格式）。
3. **匹配知识点路径（`knowledgePointPaths`）**
   - 先查阅 [references/knowledge-points.json](./references/knowledge-points.json) 中的常用 C 程序设计知识点；
   - 如需其他分支，调用在线查询命令获取精确 ID：
     ```bash
     node <skill-dir>/scripts/upload.mjs --list-kp 63
     ```

### 第 3 步：生成并校验测试点（严禁 AI 口算 `.out`）

> **核心原则**：不要凭空手写复杂测试点的标准输出！必须通过运行标程代码（并尽可能用独立暴力解对拍）生成 `.out`。

1. **设计梯度测试点**（默认 5 组，每组 5 分，除非用户另有指定）：
   - 测试点 1：题目样例（确保与题面 `exampleTestDatas` 一致）
   - 测试点 2~3：最小边界 / 特殊结构（如单元素、单行、全相等、含负数与零）
   - 测试点 4~5：中等规模常规数据 + 极限边界数据（最大尺寸、极值 `±10^9` 等）
   - 每个测试点附带简洁提示 `hint`（建议 ≤ 10 字）。
2. **本地程序生成与校验输出**：
   - 优先编译运行 `answer`（或运行等价脚本）计算所有测试点的 `output`；
   - 对算法稍复杂的题目，务必额外写一个独立暴力解，在小规模随机数据上做**对拍验证**；
   - 确认测试点 1 的程序输出与题面样例输出逐字符一致。

### 第 4 步：组装题目 JSON 并做 Dry-Run 校验

参照 [examples/sample-problem.json](./examples/sample-problem.json) 的格式，将题目写入临时或项目内的 JSON 文件（例如 `problem.json`），然后先执行干跑检查结构：

```bash
node <skill-dir>/scripts/upload.mjs ./problem.json --dry-run
```

### 第 5 步：上传到 PTA 并验证真机自测结果

确认校验无误后执行上传：

```bash
node <skill-dir>/scripts/upload.mjs ./problem.json
```

脚本会自动完成以下闭环：
1. 调用 `POST /api/problems` 创建题目（含题面、限制、样例、标程），拿到 `problemId`；
2. 循环调用 `POST /api/problems/{problemId}/test-cases` 逐条写入测试点与分值；
3. 轮询 `GET /api/problems/{problemId}` 与 `GET /api/preview-submissions/{selfCheckSubmissionId}`，等待 PTA 真机编译运行标程并输出每个测试点的评测结果。

#### 验收标准
- 最终输出必须满足 `selfCheckStatus === "SUCCESSFUL_SELF_CHECK"` 且每个测试点及 `self_check_example_0` 均为 `ACCEPTED`。
- 向用户返回新题目链接：`https://pintia.cn/problems/{problemId}` 与逐点自测结果。
- 若某个测试点非 `ACCEPTED`（如 `WRONG_ANSWER`、`PRESENTATION_ERROR` 或 `TIME_LIMIT_EXCEEDED`），立即分析输出差异并告知用户，不要声称成功。

#### 兜底方案（无网络或无本地 Cookie 时）
可生成一段可在 PTA 页面 `F12 -> Console` 直接粘贴执行的浏览器脚本（自动复用浏览器登录态）：

```bash
node <skill-dir>/scripts/upload.mjs ./problem.json --emit-console ./console_upload.js
```
