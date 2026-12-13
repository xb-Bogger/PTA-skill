#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return false;
  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
  return true;
}

// 按优先级加载凭证：环境变量 > CWD/.env > ~/.pta-creator.env
const envCandidates = [
  path.join(process.cwd(), ".env"),
  path.join(os.homedir(), ".pta-creator.env"),
];
const loadedEnvFiles = envCandidates.filter((p) => loadEnvFile(p));

function printHelp() {
  console.log(`PTA 编程题自动化上传工具 (pta-problem-creator)

用法:
  node upload.mjs <problem.json>                    创建题目、上传测试点并等待 PTA 自测
  node upload.mjs <problem.json> --dry-run          仅本地校验题目 JSON 结构，不发起请求
  node upload.mjs <problem.json> --emit-console [out.js]
                                                    生成浏览器 F12 Console 一键执行脚本
  node upload.mjs --check-auth                      检查当前登录态 Cookie 是否有效
  node upload.mjs --list-kp [parentId]              查询指定知识点下的子节点 (如 63=C程序设计)
`);
}

function getAuth() {
  return {
    cookie: process.env.PTA_COOKIE || "",
    lollipop: process.env.PTA_LOLLIPOP || "",
    marshmallow: process.env.PTA_MARSHMALLOW || "",
    defaultAuthor: process.env.PTA_AUTHOR || "",
    defaultOrgId: process.env.PTA_ORG_ID || "1",
  };
}

function requireAuth() {
  const auth = getAuth();
  if (!auth.cookie || !auth.lollipop) {
    console.error(
      "错误: 缺少 PTA_COOKIE 或 PTA_LOLLIPOP。\n" +
        `请在 ${path.join(os.homedir(), ".pta-creator.env")} 或当前目录 .env 中配置（参考 .env.example）。`
    );
    process.exit(1);
  }
  return auth;
}

function makeHeaders(auth, referer) {
  return {
    accept: "application/json;charset=UTF-8",
    "accept-language": "zh-CN",
    "content-type": "application/json;charset=UTF-8",
    origin: "https://pintia.cn",
    referer,
    cookie: auth.cookie,
    "x-lollipop": auth.lollipop,
    "x-marshmallow": auth.marshmallow,
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  };
}

function validateSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== "object") errors.push("JSON 根节点必须是对象");
  if (!spec.title || typeof spec.title !== "string") errors.push("缺少必填字符串字段: title");
  if (!spec.description || typeof spec.description !== "string") {
    errors.push("缺少必填字符串字段: description");
  }
  if (!spec.answer || typeof spec.answer !== "string") errors.push("缺少必填字符串字段: answer（标程代码）");
  if (!Array.isArray(spec.testCases) || spec.testCases.length === 0) {
    errors.push("testCases 必须是非空数组");
  } else {
    spec.testCases.forEach((tc, i) => {
      if (tc.input === undefined || tc.output === undefined) {
        errors.push(`testCases[${i}] 缺少 input 或 output`);
      }
    });
  }
  if (errors.length > 0) {
    console.error("题目 JSON 校验失败:\n - " + errors.join("\n - "));
    process.exit(1);
  }
}

function buildCreatePayload(spec, auth) {
  const now = new Date().toISOString();
  return {
    problem: {
      id: "0",
      title: spec.title,
      content: spec.description,
      raw: spec.description,
      description: spec.description,
      author: spec.author ?? auth.defaultAuthor,
      difficulty: spec.difficulty ?? 3,
      score: 1,
      knowledgePointPaths: spec.knowledgePointPaths || [],
      status: "NO_PROBLEM_STATUS",
      rejectReason: "",
      compiler: "NO_COMPILER",
      updateAt: now,
      createAt: now,
      manageable: true,
      selfCheckStatus: "NONE_SELF_CHECK",
      problemTags: spec.problemTags || [],
      solution: spec.solution || "",
      selfCheckSubmissionId: "0",
      reviewerUserId: "0",
      authorOrganizationId: String(spec.authorOrganizationId ?? auth.defaultOrgId),
      ownerId: "0",
      type: "PROGRAMMING",
      problemConfig: {
        solutionVisible: false,
        answerVisible: false,
        programmingProblemConfig: {
          cases: {},
          codeSizeLimit: spec.codeSizeLimit ?? 16,
          customizeLimits: [],
          exampleTestDatas: spec.exampleTestDatas || [],
          memoryLimit: spec.memoryLimit ?? 65536,
          stackSizeLimit: spec.stackSizeLimit ?? 8192,
          testdataDescriptionCode: "",
          timeLimit: spec.timeLimit ?? 400,
          tools: [],
          ignorePresentationError: Boolean(spec.ignorePresentationError),
          pathAsStdin: "",
          pathAsStdout: "",
        },
      },
      judgeConfig: {
        programmingJudgeConfig: {
          testDataId: "",
          answer: spec.answer,
          answerCompiler: spec.answerCompiler || "GCC",
          useSpecialJudge: false,
          checkerCompiler: "GCC",
          checkerProgram: "",
          scoringRule: spec.scoringRule || "NORMAL",
          useInteractor: false,
          interactorProgram: "",
          interactorCompiler: "GCC",
          testDataVersion: 0,
          multipass: false,
          maxMultipassIteration: 0,
        },
      },
    },
  };
}

function emitConsoleScript(spec, auth, outPath) {
  const createBody = buildCreatePayload(spec, auth);
  const script = `(async () => {
  const LOLLIPOP = ${JSON.stringify(auth.lollipop || "请替换为你的x-lollipop")};
  const CREATE_BODY = ${JSON.stringify(createBody, null, 2)};
  const TEST_CASES = ${JSON.stringify(spec.testCases, null, 2)};
  const headers = {
    "accept": "application/json;charset=UTF-8",
    "accept-language": "zh-CN",
    "content-type": "application/json;charset=UTF-8",
    "x-lollipop": LOLLIPOP,
    "x-marshmallow": ${JSON.stringify(auth.marshmallow || "")}
  };
  console.log("[1/3] 正在创建题目:", CREATE_BODY.problem.title);
  const cRes = await fetch("https://pintia.cn/api/problems", {
    method: "POST", headers, credentials: "include", body: JSON.stringify(CREATE_BODY)
  });
  if (!cRes.ok) throw new Error("创建失败: " + cRes.status + " " + await cRes.text());
  const { problemId } = await cRes.json();
  console.log("题目创建成功! problemId =", problemId);

  for (let i = 0; i < TEST_CASES.length; i++) {
    const tc = TEST_CASES[i];
    const name = String(tc.name ?? i + 1);
    console.log("[2/3] 正在上传测试点 " + name + "...");
    const tRes = await fetch("https://pintia.cn/api/problems/" + problemId + "/test-cases", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        testCaseData: {
          name,
          input: { text: tc.input, truncated: false, fileName: "" },
          output: { text: tc.output, truncated: false, fileName: "" }
        },
        testCaseConfig: {
          score: tc.score ?? 5,
          hint: tc.hint ?? "",
          isPublic: tc.isPublic ?? true,
          showHint: tc.showHint ?? false,
          updateAt: new Date().toISOString()
        }
      })
    });
    if (!tRes.ok) throw new Error("测试点 " + name + " 上传失败: " + tRes.status + " " + await tRes.text());
  }

  console.log("[3/3] 正在等待 PTA 标程自测...");
  let detail = null;
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const dRes = await fetch("https://pintia.cn/api/problems/" + problemId, { headers, credentials: "include" });
    detail = (await dRes.json()).problem;
    if (detail?.selfCheckStatus && detail.selfCheckStatus !== "NONE_SELF_CHECK" && detail.selfCheckStatus !== "PENDING_SELF_CHECK") break;
  }
  console.log("完成! 自测状态:", detail?.selfCheckStatus, "| 总分:", detail?.score);
  console.log("题目链接: https://pintia.cn/problems/" + problemId);
})();
`;
  if (outPath) {
    fs.writeFileSync(path.resolve(outPath), script, "utf-8");
    console.log(`已生成浏览器 Console 脚本: ${path.resolve(outPath)}`);
  } else {
    console.log(script);
  }
}

async function checkAuthCmd() {
  const auth = requireAuth();
  console.log("已加载凭证文件:", loadedEnvFiles.length ? loadedEnvFiles.join(", ") : "(仅环境变量)");
  const res = await fetch(
    "https://pintia.cn/api/user-storage/names/lastAuthor,lastAuthorOrganizationId",
    { headers: makeHeaders(auth, "https://pintia.cn/problems/type/7/new") }
  );
  if (!res.ok) {
    console.error(`鉴权失败: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const data = await res.json();
  console.log("登录态有效! 账户默认信息:", JSON.stringify(data));
}

async function listKpCmd(parentId) {
  const auth = requireAuth();
  const url = `https://pintia.cn/api/knowledge-points?parent_id=${encodeURIComponent(parentId)}&page=0&limit=50`;
  const res = await fetch(url, {
    headers: makeHeaders(auth, "https://pintia.cn/problems/type/7/new"),
  });
  if (!res.ok) {
    console.error(`查询知识点失败: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const data = await res.json();
  const paths = data.knowledgePointPaths || [];
  console.log(`parent_id=${parentId} 下共找到 ${paths.length} 项:`);
  for (const p of paths) {
    const chain = (p.knowledgePoints || [])
      .map((k) => `${k.id}:${k.name}${k.isLeaf ? "(leaf)" : ""}`)
      .join(" -> ");
    console.log("  " + chain);
  }
}

async function uploadProblem(specPath, dryRun) {
  const spec = JSON.parse(fs.readFileSync(path.resolve(specPath), "utf-8"));
  validateSpec(spec);
  const auth = dryRun ? getAuth() : requireAuth();
  const createBody = buildCreatePayload(spec, auth);

  if (dryRun) {
    const totalScore = spec.testCases.reduce((s, t) => s + (t.score ?? 5), 0);
    console.log(
      `[DRY RUN OK] 标题:「${spec.title}」| 编译器: ${spec.answerCompiler || "GCC"} | ` +
        `测试点: ${spec.testCases.length} 组 (预计总分 ${totalScore}) | Payload: ${JSON.stringify(createBody).length} bytes`
    );
    return;
  }

  // 1. 创建题目
  console.log(`[1/3] 正在创建题目「${spec.title}」...`);
  const createRes = await fetch("https://pintia.cn/api/problems", {
    method: "POST",
    headers: makeHeaders(auth, "https://pintia.cn/problems/type/7/new"),
    body: JSON.stringify(createBody),
  });
  if (!createRes.ok) {
    console.error("创建题目失败:", createRes.status, await createRes.text());
    process.exit(1);
  }
  const { problemId } = await createRes.json();
  console.log(`题目创建成功! problemId = ${problemId}`);

  // 2. 逐条添加测试点
  for (let i = 0; i < spec.testCases.length; i++) {
    const tc = spec.testCases[i];
    const name = String(tc.name ?? i + 1);
    console.log(`[2/3] 正在上传测试点 ${name} (${tc.hint || ""})...`);
    const tcBody = {
      testCaseData: {
        name,
        input: { text: tc.input, truncated: false, fileName: "" },
        output: { text: tc.output, truncated: false, fileName: "" },
      },
      testCaseConfig: {
        score: tc.score ?? 5,
        hint: tc.hint ?? "",
        isPublic: tc.isPublic ?? true,
        showHint: tc.showHint ?? false,
        updateAt: new Date().toISOString(),
      },
    };
    const tcRes = await fetch(`https://pintia.cn/api/problems/${problemId}/test-cases`, {
      method: "POST",
      headers: makeHeaders(auth, `https://pintia.cn/problems/${problemId}/TEST_DATA`),
      body: JSON.stringify(tcBody),
    });
    if (!tcRes.ok) {
      console.error(`测试点 ${name} 上传失败:`, tcRes.status, await tcRes.text());
      process.exit(1);
    }
  }
  console.log(`全部 ${spec.testCases.length} 个测试点上传完成!`);

  // 3. 轮询标程自测状态
  console.log("[3/3] 正在等待 PTA 标程自测...");
  let detail = null;
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const dRes = await fetch(`https://pintia.cn/api/problems/${problemId}`, {
      headers: makeHeaders(auth, `https://pintia.cn/problems/${problemId}`),
    });
    if (!dRes.ok) continue;
    detail = (await dRes.json()).problem;
    if (
      detail?.selfCheckStatus &&
      detail.selfCheckStatus !== "NONE_SELF_CHECK" &&
      detail.selfCheckStatus !== "PENDING_SELF_CHECK"
    ) {
      break;
    }
  }

  console.log(`自测状态: ${detail?.selfCheckStatus} | 总分: ${detail?.score}`);
  let allAccepted = detail?.selfCheckStatus === "SUCCESSFUL_SELF_CHECK";
  if (detail?.selfCheckSubmissionId && detail.selfCheckSubmissionId !== "0") {
    const sRes = await fetch(
      `https://pintia.cn/api/preview-submissions/${detail.selfCheckSubmissionId}`,
      { headers: makeHeaders(auth, `https://pintia.cn/problems/${problemId}`) }
    );
    if (sRes.ok) {
      const sub = await sRes.json();
      const results =
        sub.submission?.judgeResponseContents?.[0]?.programmingJudgeResponseContent
          ?.testcaseJudgeResults || {};
      for (const [k, v] of Object.entries(results)) {
        console.log(`  - 测试点 ${k}: ${v.result} (${v.testcaseScore}分, ${v.time}s)`);
        if (v.result !== "ACCEPTED") allAccepted = false;
      }
    }
  }
  console.log(`新题目链接: https://pintia.cn/problems/${problemId}`);
  if (!allAccepted) {
    console.error("警告: 标程自测未全部通过，请检查题目链接中的评测详情。");
    process.exit(2);
  }
}

// CLI 入口
const args = process.argv.slice(2);
if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
  printHelp();
  process.exit(0);
}

if (args.includes("--check-auth")) {
  await checkAuthCmd();
} else if (args.includes("--list-kp")) {
  const idx = args.indexOf("--list-kp");
  const parentId = args[idx + 1] || "63";
  await listKpCmd(parentId);
} else if (args.includes("--emit-console")) {
  const idx = args.indexOf("--emit-console");
  const outPath = args[idx + 1] && !args[idx + 1].startsWith("--") ? args[idx + 1] : null;
  const jsonArg = args.find((a, i) => !a.startsWith("--") && i !== idx + 1);
  if (!jsonArg) {
    console.error("请指定题目 JSON 文件路径");
    process.exit(1);
  }
  const spec = JSON.parse(fs.readFileSync(path.resolve(jsonArg), "utf-8"));
  validateSpec(spec);
  emitConsoleScript(spec, getAuth(), outPath);
} else {
  const dryRun = args.includes("--dry-run");
  const jsonArg = args.find((a) => !a.startsWith("--"));
  if (!jsonArg) {
    printHelp();
    process.exit(1);
  }
  await uploadProblem(jsonArg, dryRun);
}
