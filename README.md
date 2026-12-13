# PTA Problem Creator Skill (`pta-problem-creator`)

一个符合通用 Agent Skills 规范的技能包，帮助 AI 编程助手（Antigravity、Claude Code、Codex、Cursor、OpenCode 等）自动化完成 **PTA / 拼题A（pintia.cn）** 编程题的创建全流程：

1. 规范化 Markdown + LaTeX 题面与数据范围；
2. 编写标准正解并自动匹配 PTA 知识点 ID；
3. 本地程序生成与对拍校验测试点（避免大模型口算 `.out` 出错）；
4. 调用 PTA 接口一键建题 + 批量上传测试点；
5. 自动轮询 PTA 真机标程自测结果，验收全部 `ACCEPTED` 后返回新题目链接。

---

## 目录结构

```text
pta-problem-creator/
├── SKILL.md                         # AI Agent 核心指令与工作流定义
├── scripts/
│   └── upload.mjs                   # 零依赖 Node.js 18+ 上传 / 鉴权 / 知识点查询脚本
├── references/
│   ├── api-spec.md                  # PTA 接口规范与故障排查
│   └── knowledge-points.json        # C 程序设计常见知识点速查表
├── examples/
│   └── sample-problem.json          # 标准题目 JSON 示例
└── .env.example                     # 登录凭证配置模板
```

---

## 快速安装

### 1. 安装到你的 AI 工具

- **Antigravity / Codex / OpenCode**（自动扫描 `~/.agents/skills/`）：
  ```bash
  git clone https://github.com/xb-Bogger/PTA-skill.git ~/.agents/skills/pta-problem-creator
  ```
- **Claude Code**：
  ```bash
  git clone https://github.com/xb-Bogger/PTA-skill.git ~/.claude/skills/pta-problem-creator
  ```
- **Cursor / 项目级复用**：
  ```bash
  git clone https://github.com/xb-Bogger/PTA-skill.git .cursor/skills/pta-problem-creator
  ```

### 2. 配置 PTA 登录凭证（保存在 Skill 目录之外）

复制 `.env.example` 为用户主目录下的 `~/.pta-creator.env`（不要提交到 Git）：

```env
PTA_COOKIE="PTASession=...; JSESSIONID=..."
PTA_LOLLIPOP="你的32位x-lollipop请求头"
PTA_MARSHMALLOW=""
PTA_AUTHOR="你的默认作者名"
PTA_ORG_ID="1"
```

> 获取方法：浏览器登录 [pintia.cn](https://pintia.cn) → `F12` → `Network` → 点任意 `pintia.cn/api/` 请求 → 在 `Request Headers` 中复制 `cookie` 与 `x-lollipop`。

### 3. 验证环境（需要 Node.js 18+）

```bash
node scripts/upload.mjs --check-auth
node scripts/upload.mjs examples/sample-problem.json --dry-run
```

---

## CLI 常用命令

```bash
# 创建题目、上传测试点并等待 PTA 标程自测
node scripts/upload.mjs path/to/problem.json

# 仅校验题目 JSON 格式，不发起网络请求
node scripts/upload.mjs path/to/problem.json --dry-run

# 在线查询 PTA 知识点子节点（例如 63=C程序设计，70=循环控制，78=数组）
node scripts/upload.mjs --list-kp 63

# 兜底方案：生成可粘贴到浏览器 F12 Console 直接执行的脚本（无需提取 Cookie）
node scripts/upload.mjs path/to/problem.json --emit-console console_upload.js
```
