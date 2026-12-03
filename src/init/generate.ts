import * as path from "path";
import type { ProjectFacts, ProjectFileInfo } from "./scan";

/**
 * 规范文档生成 —— 只把**扫描到的事实**写进去。
 *
 * 固定设计（`/init` 的产出结构）：
 * 1. `docs/` 是**项目目录树的镜像摘要**：每个文件一页 `docs/<原路径>.md`，
 *    每个目录一份 `docs/<目录>/INDEX.md`，树结构与项目保持一致；
 * 2. `AGENTS.md` 只放**重要提示 + 整体架构 + 「细节在哪」**，不展开文件级说明；
 * 3. 内容全部由扫描事实生成，不调用模型、不编造职责；取不到就写「待补充」。
 *
 * 例外：`docs/`（生成物本体）与根 `AGENTS.md`（入口骨架）不镜像 —— 否则会自己说明自己。
 */

export const AGENTS_FILE = "AGENTS.md";
export const DOCS_DIR = "docs";
export const DOCS_INDEX_FILE = `${DOCS_DIR}/INDEX.md`;

/**
 * AGENTS.md 必须以这三行开头（逐字）。
 *
 * 前两行是长期约定；第三行是「骨架同步」硬规则 —— 读 AGENTS 的 Agent 先被明确告知：
 * 改了项目文件，就必须回来更新 `docs/<原路径>.md` 与所在目录的 `INDEX.md`，
 * 否则镜像文档会静默过期，比没有文档更有害。
 */
export const AGENTS_MANDATORY_HEADER = [
  "（必须执行）本文档只设计与记录重要说明、详细设计文档位置的映射、总体框架等",
  "（必须执行）改动代码时同步更新此设计文档与文档中对应的docs下的明细设计文档；",
  "（必须执行）修改 / 新增 / 删除 / 重命名项目文件时，必须同步更新 `docs/` 下与它一一对应的骨架页" +
    "（`docs/<原路径>.md`）以及该文件所在目录的 `INDEX.md`，不允许让镜像文档静默过期；",
].join("\n");

/** 镜像页的路径：`src/init/index.ts` → `docs/src/init/index.ts.md` */
export function fileDocPath(rel: string): string {
  return `${DOCS_DIR}/${rel}.md`;
}

/** 目录索引的路径：`src/init` → `docs/src/init/INDEX.md`；根目录 → `docs/INDEX.md` */
export function dirIndexPath(dir: string): string {
  return dir ? `${DOCS_DIR}/${dir}/INDEX.md` : DOCS_INDEX_FILE;
}

const GENERATED_MARK = (version: string, date: string): string =>
  `> 本文件由 \`xzh init\` 扫描生成（xzh v${version}，${date}）。` +
  "再次执行 `/init` 会按项目当前内容**整体重建** `docs/`（旧目录先备份为 `docs.bak-<时间戳>`）；" +
  "手写说明请直接写进对应页面。";

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function code(text: string): string {
  return `\`${text}\``;
}

/** 从 `fromDoc` 指向 `toPath` 的相对链接（保证可被 docs.test 校验解析） */
function relLink(fromDoc: string, toPath: string): string {
  const rel = path.posix.relative(path.posix.dirname(fromDoc), toPath);
  return rel.startsWith(".") ? rel : `./${rel}`;
}

function parentDir(dir: string): string {
  const index = dir.lastIndexOf("/");
  return index < 0 ? "" : dir.slice(0, index);
}

function directChildDirs(facts: ProjectFacts, dir: string): string[] {
  return facts.dirs.filter((item) => parentDir(item) === dir);
}

function directChildFiles(facts: ProjectFacts, dir: string): ProjectFileInfo[] {
  return facts.files.filter((file) => file.dir === dir);
}

/** 项目规模一句话（出现在 AGENTS / docs 索引里） */
function scaleLine(facts: ProjectFacts): string {
  const dirCount = facts.dirs.length + 1;
  const truncated = facts.filesTruncated
    ? `，**超过镜像上限只收录了前 ${facts.files.length} 个文件**`
    : "";
  return `${facts.files.length} 个文件、${dirCount} 个目录${truncated}`;
}

/** 逐个文件生成镜像页 */
function buildFileDoc(
  file: ProjectFileInfo,
  options: { version: string; date: string },
): string {
  const docPath = fileDocPath(file.rel);
  const indexLink = relLink(docPath, dirIndexPath(file.dir));
  const dirLabel = file.dir ? `${file.dir}/` : "项目根";

  const lines: string[] = [
    `# ${code(file.rel)}`,
    "",
    GENERATED_MARK(options.version, options.date),
    "",
    `> 所属目录：[${code(dirLabel)}](${indexLink})`,
    "> 这是骨架页：改动这个文件时，请同步更新下面的「职责 / 关键符号 / 注意事项」，不要让说明停留在旧版本。",
    "",
    "## 职责",
    "",
    `- ${file.summary}`,
    "",
  ];

  if (file.symbols.length > 0) {
    lines.push("## 关键符号", "", ...file.symbols.map((name) => `- ${code(name)}`), "");
  } else {
    lines.push("## 关键符号", "", "- （未提取到导出 / 定义符号）", "");
  }

  if (file.tests.length > 0) {
    lines.push(
      "## 相关测试",
      "",
      ...file.tests.map(
        (test) => `- [${code(test)}](${relLink(docPath, test)})`,
      ),
      "",
    );
  } else {
    lines.push("## 相关测试", "", "- （未找到直接对应的测试文件）", "");
  }

  lines.push(
    "## 修改时注意",
    "",
    "- （待补充：不变量、边界条件、容易踩的坑）",
    "",
  );
  return lines.join("\n");
}

/** 目录索引页：子目录 + 本目录文件（每行一条说明） */
function buildDirIndexDoc(
  facts: ProjectFacts,
  dir: string,
  options: { version: string; date: string },
): string {
  const docPath = dirIndexPath(dir);
  const subdirs = directChildDirs(facts, dir);
  const files = directChildFiles(facts, dir);
  const title = dir ? `${code(`${dir}/`)} 目录说明` : `${facts.name} 文档索引（目录摘要）`;

  const lines: string[] = [
    `# ${title}`,
    "",
    GENERATED_MARK(options.version, options.date),
    "",
    "> 这份目录是**项目目录树的镜像摘要**：每个文件一页 `docs/<原路径>.md`，" +
      "每个目录一份 `docs/<目录>/INDEX.md`，树结构与项目一致。",
    "> 例外：`docs/` 自身（生成物）与根 `AGENTS.md`（入口骨架）不镜像。",
    "> 项目里增删改文件后，请同步增删改这里的条目与对应页面。",
    "",
  ];

  if (!dir) {
    const overview: string[] = [
      `- 项目：${code(facts.name)}${facts.version ? `（v${facts.version}）` : ""}`,
    ];
    if (facts.description) overview.push(`- 简介：${facts.description}`);
    if (facts.languages.length > 0) overview.push(`- 技术栈：${facts.languages.join("、")}`);
    if (facts.packageManager) overview.push(`- 包管理器：${facts.packageManager}`);
    if (facts.testFramework) overview.push(`- 测试：${facts.testFramework}`);
    overview.push(`- 规模：${scaleLine(facts)}`);
    lines.push("## 项目概览", "", ...overview, "");

    const commands = facts.commands
      .map((command) => `- ${command.name}：${code(command.command)}`)
      .join("\n");
    lines.push("## 常用命令", "", commands || "- （未检测到构建 / 测试命令）", "");
  }

  lines.push("## 子目录", "");
  if (subdirs.length === 0) {
    lines.push("- （无子目录）");
  } else {
    lines.push("| 子目录 | 文件数（含子目录） | 明细 |", "| --- | --- | --- |");
    for (const subdir of subdirs) {
      const count = facts.files.filter(
        (file) => file.dir === subdir || file.dir.startsWith(`${subdir}/`),
      ).length;
      const subIndex = dirIndexPath(subdir);
      lines.push(
        `| ${code(`${path.posix.basename(subdir)}/`)} | ${count} | [\`INDEX.md\`](${relLink(docPath, subIndex)}) |`,
      );
    }
  }
  lines.push("");

  lines.push("## 文件", "");
  if (files.length === 0) {
    lines.push("- （本目录下没有文件）");
  } else {
    lines.push("| 文件 | 说明 |", "| --- | --- |");
    for (const file of files) {
      lines.push(
        `| [${code(file.name)}](${relLink(docPath, fileDocPath(file.rel))}) | ${escapeCell(file.summary)} |`,
      );
    }
  }
  lines.push("");

  if (!dir) {
    lines.push(
      "## 说明",
      "",
      "- 隐藏目录（`.git`、`.officecli` 等）与依赖 / 构建产物（`node_modules`、`dist` 等）不镜像；",
      "- `docs/` 是生成物本体，`AGENTS.md` 是入口骨架，二者也不镜像；",
      "- 找不到某类内容时，从上面的顶层目录进入对应的 `INDEX.md`。",
      "",
    );
  }

  return lines.join("\n");
}

/** AGENTS.md：重要提示 + 整体架构 + 「细节在哪」 */
export function buildAgentsDoc(
  facts: ProjectFacts,
  options: { version: string; date: string },
): string {
  const overview: string[] = [
    `- 项目：${code(facts.name)}${facts.version ? `（v${facts.version}）` : ""}`,
  ];
  if (facts.description) overview.push(`- 简介：${facts.description}`);
  if (facts.languages.length > 0) overview.push(`- 技术栈：${facts.languages.join("、")}`);
  if (facts.packageManager) overview.push(`- 包管理器：${facts.packageManager}`);
  if (facts.testFramework) overview.push(`- 测试：${facts.testFramework}`);
  overview.push(`- 规模：${scaleLine(facts)}`);

  const keyCommands = ["安装依赖", "开发", "构建", "测试", "类型检查", "lint", "格式化"];
  const commandLines = keyCommands
    .map((name) => facts.commands.find((command) => command.name === name))
    .filter((command): command is NonNullable<typeof command> => Boolean(command))
    .map((command) => `- ${command.name}：${code(command.command)}`);
  if (commandLines.length === 0) {
    commandLines.push("- （未检测到构建 / 测试命令，请补充到本文件与 `docs/INDEX.md`）");
  }

  // 只列**被镜像的顶层目录**（隐藏目录与 docs/ 不在其中），保证表里的链接必然存在
  const topDirs = facts.dirs.filter((dir) => !dir.includes("/"));
  const architecture =
    topDirs.length === 0
      ? "（未检测到顶层目录）"
      : [
          "| 目录 | 文件数 | 明细 |",
          "| --- | --- | --- |",
          ...topDirs.map((dir) => {
            const count = facts.files.filter(
              (file) => file.dir === dir || file.dir.startsWith(`${dir}/`),
            ).length;
            return `| ${code(`${dir}/`)} | ${count} | [\`docs/${dir}/INDEX.md\`](${relLink(
              AGENTS_FILE,
              dirIndexPath(dir),
            )}) |`;
          }),
        ].join("\n");

  return `${AGENTS_MANDATORY_HEADER}

# ${facts.name} 开发规范

${GENERATED_MARK(options.version, options.date)}

> **本文件只放重要提示、整体架构与「细节在哪」**：完整说明在 \`docs/\`，
> 目录树与项目一一对应（每个文件一页、每个目录一份索引），不要把文件级细节堆回这里。

## 项目概览

${overview.join("\n")}

## 常用命令

${commandLines.join("\n")}

## 整体架构

${architecture}

- 修改某个目录前，先打开上表对应的 \`INDEX.md\`，再打开具体文件的镜像页；
- 目录之间的依赖方向、模块边界以各目录页面里的事实为准，本文件不做推测。

## 文档地图

- 总索引：${code(DOCS_INDEX_FILE)}（项目概览 + 顶层目录 + 根目录文件）；
- 每个文件一页：${code("docs/<原路径>.md")}（如 ${code("docs/src/init/scan.ts.md")}）；
- 每个目录一份：${code("docs/<目录>/INDEX.md")}（如 ${code("docs/src/INDEX.md")}）；
- 不镜像：${code("docs/")} 自身（生成物本体）与 ${code(AGENTS_FILE)}（本文件）；
- 隐藏目录（\`.git\`、\`.officecli\` 等）与依赖 / 构建产物（\`node_modules\`、\`dist\` 等）不镜像。

## 开发约定

- 先读本文件与相关 \`docs/\` 页面，再开始修改；找不到入口就从 ${code(DOCS_INDEX_FILE)} 顺着目录往下走。
- 修改后运行上面的测试 / 构建命令；无法验证时说明原因与风险。
- ${code("docs/")} 下的说明按「事实」维护：写文件路径、符号名、命令、数据文件，不写「大概 / 应该」。

## 文档同步

- **改代码必须同步改文档**：修改某个文件后，更新它对应的 \`docs/<原路径>.md\`；
  新增 / 删除 / 重命名文件后，同时增删对应页面与该目录 \`INDEX.md\` 里的条目。
- 页面缺失、条目对不上或说明已过期时，重新执行 \`xzh init\` / \`/init\` 按当前内容整体重建（会先备份旧 \`docs/\`）。
- 文档改动涉及设计 / 目录 / 命令 / 约定的变化时，**必须在最终回复里额外告知用户**，不要只提交文件改动。
`;
}

export interface GeneratedDoc {
  relPath: string;
  content: string;
}

/**
 * 生成全部规范文件（均为文本，不写盘）。
 *
 * 顺序不影响写入；`AGENTS.md` 放最后只是为了报告里显眼。
 */
export function generateProjectDocs(
  facts: ProjectFacts,
  options: { version: string; date: string },
): GeneratedDoc[] {
  const docs: GeneratedDoc[] = [];

  for (const file of facts.files) {
    docs.push({ relPath: fileDocPath(file.rel), content: buildFileDoc(file, options) });
  }

  // 目录索引：根 + 每个实际存在的目录（深度优先，路径排序保证输出稳定）
  const dirs = ["", ...facts.dirs.slice().sort((a, b) => a.localeCompare(b))];
  for (const dir of dirs) {
    docs.push({
      relPath: dirIndexPath(dir),
      content: buildDirIndexDoc(facts, dir, options),
    });
  }

  docs.push({ relPath: AGENTS_FILE, content: buildAgentsDoc(facts, options) });
  return docs;
}
