# PTA (pintia.cn) 编程题自动化接口规范

## 1. 认证方式与凭证获取

PTA 网页端接口依赖两项会话凭证（放在 `~/.pta-creator.env` 中）：

| 变量名 | 说明 | 获取方法 |
| :--- | :--- | :--- |
| `PTA_COOKIE` | 登录态 Cookie（核心为 `PTASession=...; JSESSIONID=...`） | 浏览器登录 `pintia.cn` → `F12` → `Network` → 点任意 `pintia.cn/api/` 请求 → `Request Headers` → 复制 `cookie` 整行值 |
| `PTA_LOLLIPOP` | 32 位十六进制自定义会话头 `x-lollipop` | 同上请求 → `Request Headers` → 复制 `x-lollipop` 值 |
| `PTA_MARSHMALLOW` | 可选自定义头 `x-marshmallow`（通常为空字符串） | 同上请求 |
| `PTA_AUTHOR` | 可选默认作者名（未在题目 JSON 中指定时使用） | 自定义字符串 |
| `PTA_ORG_ID` | 可选默认单位 ID（默认为 `"1"`） | 可从抓包 `authorOrganizationId` 获取 |

> 注意：Chrome/Edge 默认的 `Copy as fetch`（浏览器模式）和默认脱敏 HAR 导出会自动剥离 `Cookie`，必须从 `Request Headers` 直接复制或使用 `Copy as cURL (bash)` 提取。

---

## 2. 核心接口清单

所有接口均需携带请求头：
- `accept: application/json;charset=UTF-8`
- `content-type: application/json;charset=UTF-8`
- `origin: https://pintia.cn`
- `referer: https://pintia.cn/...`
- `cookie: <PTA_COOKIE>`
- `x-lollipop: <PTA_LOLLIPOP>`
- `x-marshmallow: <PTA_MARSHMALLOW>`

### 2.1 检查登录态
- `GET https://pintia.cn/api/user-storage/names/lastAuthor,lastAuthorOrganizationId`
- `200 OK` 表示 Cookie 有效，且返回上次使用的作者与单位 ID；`401` 表示登录态过期。

### 2.2 查询知识点子节点
- `GET https://pintia.cn/api/knowledge-points?parent_id={parentId}&page=0&limit=50`
- 返回 `knowledgePointPaths` 列表，可直接填入建题请求的 `problem.knowledgePointPaths`。

### 2.3 创建编程题
- `POST https://pintia.cn/api/problems`
- 请求体：`{"problem": { ... }}`（详见 `scripts/upload.mjs`）
- 关键字段：
  - `type`: `"PROGRAMMING"`
  - `description`: 实际展示的 Markdown 题面（建议同时填入 `content` 和 `raw`）
  - `problemConfig.programmingProblemConfig`: `timeLimit` (ms)、`memoryLimit` (KB)、`codeSizeLimit` (KB)、`stackSizeLimit` (KB)、`exampleTestDatas`
  - `judgeConfig.programmingJudgeConfig`: `answer`（标程代码）、`answerCompiler`（`GCC` / `GXX` / `PYTHON3` / `JAVA` 等）、`scoringRule: "NORMAL"`
- 成功响应：`{"problemId": "2131997003115008000"}`

### 2.4 添加单个测试点（纯 JSON）
- `POST https://pintia.cn/api/problems/{problemId}/test-cases`
- 请求体：
  ```json
  {
    "testCaseData": {
      "name": "1",
      "input": { "text": "1 2 3\n", "truncated": false, "fileName": "" },
      "output": { "text": "2 3 1", "truncated": false, "fileName": "" }
    },
    "testCaseConfig": {
      "score": 5,
      "hint": "题目样例",
      "isPublic": true,
      "showHint": false,
      "updateAt": "2026-12-13T06:00:00.000Z"
    }
  }
  ```
- 成功响应：`{}`（HTTP 200），PTA 会自动将所有测试点分值累加到题目总分 `score`。

### 2.5 查询题目详情与标程自测结果
- 题目详情：`GET https://pintia.cn/api/problems/{problemId}`
  - 关注 `problem.selfCheckStatus`（通过为 `SUCCESSFUL_SELF_CHECK`）与 `problem.selfCheckSubmissionId`
- 自测详情：`GET https://pintia.cn/api/preview-submissions/{selfCheckSubmissionId}`
  - 关注 `submission.judgeResponseContents[0].programmingJudgeResponseContent.testcaseJudgeResults` 中各测试点的 `result`、`testcaseScore`、`time`。

---

## 3. 常见错误排查

| 状态码 / 现象 | 原因 | 解决办法 |
| :--- | :--- | :--- |
| `401 Unauthorized` | `PTA_COOKIE` 过期或未登录 | 重新从浏览器复制 `cookie` 更新 `~/.pta-creator.env` |
| `403 Forbidden` | `x-lollipop` 失效、或缺少 `origin`/`referer` | 同步更新 `PTA_LOLLIPOP` |
| `PRESENTATION_ERROR` | 标程或测试点输出行末多余空格/空行 | 检查标程打印格式，确保元素间单空格、行末无多余空格 |
| `ENOTFOUND pintia.cn` | 当前命令在无网络沙盒中运行 | 在允许外网访问的环境中执行上传脚本，或改用 `--emit-console` 在浏览器控制台执行 |
