import * as fs from "fs";
import * as path from "path";

/**
 * 项目扫描 —— `xzh init` 的**确定性**输入。
 *
 * 所有事实都来自文件系统：package.json 的 scripts、锁文件、构建/测试配置文件、
 * 顶层目录与**逐文件摘要**（文件头注释 / 导出符号 / 同名测试）。这里**不调用模型**、
 * 不做推测 —— 生成规范时「说明写错」比「没有说明」更糟，因为它会被当成权威约定注入后续对话。
 */

export interface ProjectCommand {
  /** 用途（安装依赖 / 开发 / 构建 / 测试 / 类型检查 / lint / 格式化） */
  name: string;
  /** 可直接执行的命令 */
  command: string;
  /** 来源（package.json scripts / Makefile / go.mod …），便于人工核对 */
  source: string;
}

export interface ProjectDirectory {
  /** 相对项目根的目录名（顶层） */
  name: string;
  /** 该目录下（递归）文件数 */
  files: number;
  /** 该目录下（递归）子目录数 */
  dirs: number;
}

/**
 * 单个文件的事实摘要 —— `docs/<原路径>.md` 唯一的数据来源。
 *
 * 只写**能从文件本身确定的东西**：文件头注释的首行、导出 / 定义符号、同名的测试文件。
 * 取不到就明确写「待补充」，绝不按目录名推测职责（错误的说明比没有说明更糟）。
 */
export interface ProjectFileInfo {
  /** 相对项目根的路径（`src/init/index.ts`） */
  rel: string;
  /** 所在目录（相对项目根；仓库根为空串） */
  dir: string;
  /** 文件名 */
  name: string;
  /** 一行说明 */
  summary: string;
  /** 提取到的导出 / 定义符号（最多 12 个） */
  symbols: string[];
  /** 直接对应的测试文件（相对路径，最多 3 个） */
  tests: string[];
}

export interface ProjectFacts {
  root: string;
  name: string;
  version?: string;
  description?: string;
  /** 探测到的语言 / 技术栈（如 TypeScript、Python、Go） */
  languages: string[];
  packageManager?: string;
  testFramework?: string;
  commands: ProjectCommand[];
  /** 顶层目录（已排除 node_modules / .git 等） */
  directories: ProjectDirectory[];
  /** 需要镜像到 `docs/` 的全部文件（已排除 `docs/`、`AGENTS.md`、依赖与构建产物） */
  files: ProjectFileInfo[];
  /** 项目内全部目录（相对路径；含空目录），供目录索引生成 */
  dirs: string[];
  /** 命中文件上限时只镜像了前 N 个 */
  filesTruncated?: boolean;
  /** 探测到的配置文件（相对路径） */
  configs: string[];
  /** 项目根下是否已有 AGENTS.md（大小写不敏感） */
  hasAgents: boolean;
  /** 是否存在 docs 目录 */
  hasDocsDir: boolean;
  /** 忽略目录之外的文件总数 */
  fileCount: number;
  /** package.json 的原始 scripts（写入 `docs/package.json.md` 之外的命令表） */
  rawScripts?: Record<string, string>;
}

/** 扫描时跳过的目录：依赖、构建产物、缓存与工具数据 */
export const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".turbo",
  ".cache",
  "venv",
  ".venv",
  "env",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  "target",
  "vendor",
  ".idea",
  ".vscode",
  ".xuanzhu",
  ".codebuddy",
  ".claude",
  "tmp",
  "temp",
]);

/** 探测技术栈用的标记文件 */
const LANGUAGE_MARKERS: Array<{ file: string; label: string }> = [
  { file: "tsconfig.json", label: "TypeScript" },
  { file: "package.json", label: "Node.js" },
  { file: "pyproject.toml", label: "Python" },
  { file: "requirements.txt", label: "Python" },
  { file: "setup.py", label: "Python" },
  { file: "manage.py", label: "Python" },
  { file: "go.mod", label: "Go" },
  { file: "Cargo.toml", label: "Rust" },
  { file: "pom.xml", label: "Java (Maven)" },
  { file: "build.gradle", label: "Java (Gradle)" },
  { file: "build.gradle.kts", label: "Kotlin (Gradle)" },
  { file: "composer.json", label: "PHP" },
  { file: "Gemfile", label: "Ruby" },
  { file: "CMakeLists.txt", label: "C/C++ (CMake)" },
];

const CONFIG_CANDIDATES = [
  ".editorconfig",
  ".gitignore",
  ".eslintrc",
  ".eslintrc.js",
  ".eslintrc.cjs",
  ".eslintrc.json",
  "eslint.config.js",
  "eslint.config.mjs",
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.js",
  "prettier.config.js",
  "tsconfig.json",
  "pyproject.toml",
  "requirements.txt",
  "go.mod",
  "Cargo.toml",
  "Makefile",
  "Dockerfile",
  "docker-compose.yml",
  ".github/workflows",
];

function exists(root: string, rel: string): boolean {
  try {
    return fs.existsSync(path.join(root, rel));
  } catch {
    return false;
  }
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function readUtf8(file: string, limit = 4000): string | null {
  try {
    return fs.readFileSync(file, "utf8").slice(0, limit);
  } catch {
    return null;
  }
}

/** 读 package.json 的 description；没有则取 README 第一段正文 */
function detectDescription(root: string, pkg: Record<string, unknown> | null): string | undefined {
  const pkgDesc = typeof pkg?.description === "string" ? pkg.description.trim() : "";
  if (pkgDesc) return pkgDesc;

  for (const name of ["README.md", "readme.md", "Readme.md"]) {
    const text = readUtf8(path.join(root, name), 4000);
    if (!text) continue;
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("!") || trimmed.startsWith("<")) {
        continue;
      }
      return trimmed.replace(/[*_`]/g, "").slice(0, 200);
    }
  }
  return undefined;
}

function detectPackageManager(root: string): string | undefined {
  if (exists(root, "pnpm-lock.yaml")) return "pnpm";
  if (exists(root, "yarn.lock")) return "yarn";
  if (exists(root, "bun.lockb") || exists(root, "bun.lock")) return "bun";
  if (exists(root, "package-lock.json") || exists(root, "package.json")) return "npm";
  return undefined;
}

const SCRIPT_PRIORITY: Array<{ keys: string[]; name: string }> = [
  { keys: ["dev", "develop", "serve"], name: "开发" },
  { keys: ["build", "compile"], name: "构建" },
  { keys: ["test", "tests"], name: "测试" },
  { keys: ["typecheck", "check-types", "tsc"], name: "类型检查" },
  { keys: ["lint"], name: "lint" },
  { keys: ["format", "fmt"], name: "格式化" },
  { keys: ["check"], name: "检查" },
];

function commandsFromPackage(
  root: string,
  pkg: Record<string, unknown> | null,
  packageManager: string | undefined,
): ProjectCommand[] {
  // 没有 package.json 就不是 Node 项目：不能凭空生成 `npm install`
  if (!pkg) return [];
  const scripts = (pkg.scripts ?? {}) as Record<string, unknown>;
  const commands: ProjectCommand[] = [];
  const pm = packageManager ?? "npm";

  if (pm !== "bun") {
    commands.push({
      name: "安装依赖",
      command: pm === "yarn" ? "yarn install" : `${pm} install`,
      source: pm,
    });
  } else {
    commands.push({ name: "安装依赖", command: "bun install", source: "bun" });
  }

  for (const { keys, name } of SCRIPT_PRIORITY) {
    const key = keys.find((candidate) => typeof scripts[candidate] === "string");
    if (!key) continue;
    commands.push({
      name,
      command: `${pm} run ${key}`,
      source: `package.json scripts.${key}`,
    });
  }
  return commands;
}

function commandsFromMakefile(root: string): ProjectCommand[] {
  const text = readUtf8(path.join(root, "Makefile"), 20_000) ?? readUtf8(path.join(root, "makefile"), 20_000);
  if (!text) return [];

  const targets = new Set<string>();
  for (const line of text.split("\n")) {
    const match = /^([A-Za-z0-9_.-]+)\s*:(?!=)/.exec(line);
    if (match) targets.add(match[1]);
  }

  const wanted: Array<{ names: string[]; label: string }> = [
    { names: ["install", "deps"], label: "安装依赖" },
    { names: ["build", "all"], label: "构建" },
    { names: ["test", "check"], label: "测试" },
    { names: ["lint"], label: "lint" },
    { names: ["dev", "run"], label: "开发" },
  ];
  const commands: ProjectCommand[] = [];
  for (const item of wanted) {
    const target = item.names.find((name) => targets.has(name));
    if (!target) continue;
    if (commands.some((command) => command.name === item.label)) continue;
    commands.push({ name: item.label, command: `make ${target}`, source: `Makefile:${target}` });
  }
  return commands;
}

function commandsFromOtherEcosystems(root: string): ProjectCommand[] {
  const commands: ProjectCommand[] = [];

  if (exists(root, "go.mod")) {
    commands.push({ name: "构建", command: "go build ./...", source: "go.mod" });
    commands.push({ name: "测试", command: "go test ./...", source: "go.mod" });
  }

  if (exists(root, "Cargo.toml")) {
    commands.push({ name: "构建", command: "cargo build", source: "Cargo.toml" });
    commands.push({ name: "测试", command: "cargo test", source: "Cargo.toml" });
  }

  if (exists(root, "pyproject.toml") || exists(root, "requirements.txt") || exists(root, "setup.py")) {
    if (exists(root, "requirements.txt")) {
      commands.push({
        name: "安装依赖",
        command: "pip install -r requirements.txt",
        source: "requirements.txt",
      });
    } else if (exists(root, "pyproject.toml")) {
      const pyproject = readUtf8(path.join(root, "pyproject.toml"), 20_000) ?? "";
      if (/\[tool\.poetry\]/.test(pyproject)) {
        commands.push({ name: "安装依赖", command: "poetry install", source: "pyproject.toml" });
      } else {
        commands.push({ name: "安装依赖", command: "pip install -e .", source: "pyproject.toml" });
      }
      if (exists(root, "poetry.lock")) {
        commands[commands.length - 1] = {
          name: "安装依赖",
          command: "poetry install",
          source: "poetry.lock",
        };
      }
    }
    if (
      exists(root, "pytest.ini") ||
      exists(root, "tox.ini") ||
      exists(root, "tests") ||
      exists(root, "test") ||
      /pytest/.test(readUtf8(path.join(root, "pyproject.toml"), 20_000) ?? "")
    ) {
      commands.push({ name: "测试", command: "pytest", source: "pytest 配置 / tests 目录" });
    }
  }

  if (exists(root, "pom.xml")) {
    commands.push({ name: "测试", command: "mvn test", source: "pom.xml" });
  }
  if (exists(root, "build.gradle") || exists(root, "build.gradle.kts")) {
    commands.push({ name: "测试", command: "./gradlew test", source: "Gradle" });
  }

  return commands;
}

/** 合并命令：同名只保留第一条，安装依赖永远排最前 */
function mergeCommands(...groups: ProjectCommand[][]): ProjectCommand[] {
  const seen = new Set<string>();
  const result: ProjectCommand[] = [];
  for (const group of groups) {
    for (const command of group) {
      if (seen.has(command.name)) continue;
      seen.add(command.name);
      result.push(command);
    }
  }
  const order = ["安装依赖", "开发", "构建", "测试", "类型检查", "lint", "格式化", "检查"];
  return result.sort((a, b) => {
    const ai = order.indexOf(a.name);
    const bi = order.indexOf(b.name);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

function detectTestFramework(root: string, pkg: Record<string, unknown> | null): string | undefined {
  const deps = {
    ...((pkg?.dependencies ?? {}) as Record<string, unknown>),
    ...((pkg?.devDependencies ?? {}) as Record<string, unknown>),
  };
  for (const name of ["vitest", "jest", "mocha", "ava", "node:test"]) {
    if (name in deps) return name;
  }
  if (exists(root, "pytest.ini") || exists(root, "tests") || exists(root, "test")) {
    if (exists(root, "pyproject.toml") || exists(root, "requirements.txt")) return "pytest";
  }
  if (exists(root, "go.mod")) return "go test";
  if (exists(root, "Cargo.toml")) return "cargo test";
  return undefined;
}

/** 统计一个目录下（递归、跳过忽略目录）的文件与子目录数 */
function countTree(dir: string, depth = 0): { files: number; dirs: number } {
  let files = 0;
  let dirs = 0;
  if (depth > 8) return { files, dirs };
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { files, dirs };
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    if (entry.isDirectory()) {
      if (isIgnoredDir(entry.name)) continue;
      dirs += 1;
      const child = countTree(path.join(dir, entry.name), depth + 1);
      files += child.files;
      dirs += child.dirs;
    } else if (entry.isFile()) {
      files += 1;
    }
  }
  return { files, dirs };
}

function scanDirectories(root: string): ProjectDirectory[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .filter((entry) => !isIgnoredDir(entry.name))
    // 隐藏目录（`.officecli` / `.workbuddy` 等）不镜像，也不该出现在「整体架构」表里
    .filter((entry) => !isHiddenDir(entry.name))
    .map((entry) => {
      const abs = path.join(root, entry.name);
      const counts = countTree(abs);
      return {
        name: entry.name,
        files: counts.files,
        dirs: counts.dirs,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 20);
}

/* ------------------------------------------------------------------ */
/* 目录镜像：每个文件一条事实，供 docs/<原路径>.md 使用                    */
/* ------------------------------------------------------------------ */

/** 单次镜像的文件上限：超大仓库只覆盖前 N 个，其余在索引里标注 */
const MAX_MIRROR_FILES = 3000;
/** 每个文件最多读多少字节来提取摘要（足够覆盖文件头注释） */
const MAX_FILE_HEAD_BYTES = 16_384;

/**
 * 不进入镜像的目录：
 * - `IGNORED_DIRS`（依赖 / 构建产物 / 工具缓存）；
 * - `docs/` —— 镜像的**输出**，不能自己镜像自己；
 * - `docs.bak-*` —— `/init` 覆盖前留下的备份，不该再被扫描进来。
 */
function isIgnoredDir(name: string): boolean {
  return IGNORED_DIRS.has(name) || name === "docs" || name.startsWith("docs.bak-");
}

/** 目录遍历时的忽略判断：隐藏目录一律跳过（`.github` 除外） */
function isHiddenDir(name: string): boolean {
  return name.startsWith(".") && name !== ".github";
}

/** 不镜像的根文件：AGENTS.md 是骨架入口本身，不是被说明的对象 */
function isMirrorExcludedFile(rel: string): boolean {
  if (rel.toLowerCase() === "agents.md") return true;
  // 历史备份（AGENTS.md.bak-xxx / 旧版 --force 产物）不参与镜像
  if (/\.bak-[^/]+$/.test(rel)) return true;
  return false;
}

interface FileHead {
  text: string;
  binary: boolean;
}

/** 只读文件头；二进制（含 NUL 字节）不解析内容 */
function readHead(abs: string): FileHead | null {
  try {
    const fd = fs.openSync(abs, "r");
    try {
      const buffer = new Uint8Array(MAX_FILE_HEAD_BYTES);
      const read = fs.readSync(fd, buffer, 0, MAX_FILE_HEAD_BYTES, 0);
      const chunk = buffer.subarray(0, read);
      if (chunk.indexOf(0) >= 0) return { text: "", binary: true };
      return { text: new TextDecoder().decode(chunk), binary: false };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

/** 注释行 → 纯文本（去掉 `//`、`/*`、`*`、`#` 前缀与行尾的注释闭合符） */
function cleanCommentLine(line: string): string {
  return line
    .replace(/^\s*(?:\/\/+|\/\*+|\*+|#+)\s?/, "")
    .replace(/\*\/\s*$/, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s:：-]+/, "")
    .trim();
}

/** 取注释正文中的第一行有效文字（跳过空行与 `@param` 之类的标签） */
function summaryFromBlock(body: string): string | undefined {
  for (const raw of body.split(/\r?\n/)) {
    const line = cleanCommentLine(raw);
    if (!line || line.startsWith("@")) continue;
    return line.slice(0, 160);
  }
  return undefined;
}

/**
 * 注释块之前只有 shebang / 注释 / import / require 时，视为「文件头注释」。
 *
 * 允许 import 是因为本项目的文件普遍写成「先 import，再写文件头说明」；
 * 但类成员、函数内部的注释不会通过 —— 它们前面有类 / 函数声明，不是文件级说明。
 */
function isHeaderPosition(prefix: string): boolean {
  const cleaned = prefix
    .replace(/^#![^\n]*\n/, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^\s*#.*$/gm, "")
    .replace(/^\s*import\s+[\s\S]*?from\s*["'][^"']+["'];?/gm, "")
    .replace(/^\s*import\s*["'][^"']+["'];?/gm, "")
    .replace(/^\s*export\s+\*\s+from\s*["'][^"']+["'];?/gm, "")
    .replace(/^\s*(?:const|let|var)\s+.+?=\s*require\([^)]*\);?/gm, "")
    .replace(/^\s*use\s+[^;]+;/gm, "")
    .trim();
  return cleaned.length === 0;
}

/**
 * 文档注释摘要（`/** … *\/`）—— **只认文件头**。
 *
 * 不能取「第一个文档注释」：那经常是某个字段 / 私有函数的说明（如「最多自动继续多少轮」），
 * 与文件职责无关，写进镜像页就是错误信息。没有文件头注释时宁可按导出符号归纳，
 * 也不猜用途。
 */
function blockCommentSummary(text: string): string | undefined {
  const match = /\/\*\*([\s\S]*?)\*\//.exec(text);
  if (!match) return undefined;
  if (!isHeaderPosition(text.slice(0, match.index ?? 0))) return undefined;

  // 文件头注释与下面的代码之间有空行；紧跟声明的注释是「那个声明的说明」，不是文件职责
  const after = text.slice((match.index ?? 0) + match[0].length).split(/\r?\n/);
  const separated = after.length > 1 && after[0].trim() === "" && after[1].trim() === "";
  if (!separated) return undefined;

  return summaryFromBlock(match[1]);
}

/** 文件顶部连续的 `//` / `#` 注释的首行（跳过 shebang） */
function lineCommentSummary(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  let index = 0;
  while (index < lines.length && (!lines[index].trim() || lines[index].startsWith("#!"))) index++;
  const first = lines[index] ?? "";
  if (!/^\s*(?:\/\/|#)/.test(first)) return undefined;
  const line = cleanCommentLine(first);
  return line ? line.slice(0, 160) : undefined;
}

/** Python 文件顶部的 docstring 首行 */
function docstringSummary(text: string): string | undefined {
  const body = text.replace(/^#![^\n]*\n/, "");
  const match = /^\s*("""|''')([\s\S]*?)\1/.exec(body);
  if (!match) return undefined;
  const line = match[2]
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  return line?.slice(0, 160);
}

/** Markdown：一级标题 + 第一段正文（跳过代码块、引用与表格） */
function markdownSummary(text: string): string | undefined {
  let heading: string | undefined;
  let paragraph: string | undefined;
  let inFence = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("```") || line.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !line) continue;
    if (!heading && /^#{1,6}\s+/.test(line)) {
      heading = line.replace(/^#{1,6}\s+/, "").trim();
      continue;
    }
    if (
      !paragraph &&
      !line.startsWith("#") &&
      !line.startsWith(">") &&
      !line.startsWith("|") &&
      !line.startsWith("![") &&
      !line.startsWith("<")
    ) {
      paragraph = line;
    }
  }
  if (heading && paragraph) return `${heading} — ${paragraph}`.slice(0, 160);
  return heading?.slice(0, 160) ?? paragraph?.slice(0, 160);
}

/** 导出 / 定义符号（只取顶层声明，不做类型推断） */
function extractSymbols(text: string, ext: string): string[] {
  const found: string[] = [];
  const push = (name?: string): void => {
    if (!name || found.includes(name) || found.length >= 12) return;
    found.push(name);
  };

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    for (const match of text.matchAll(
      /\bexport\s+(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      push(match[1]);
    }
    for (const match of text.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
      for (const part of match[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/).pop()?.trim();
        if (name && /^[A-Za-z_$][\w$]*$/.test(name)) push(name);
      }
    }
  } else if (ext === ".py") {
    for (const match of text.matchAll(/^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/gm)) {
      push(match[1]);
    }
  } else if (ext === ".go") {
    for (const match of text.matchAll(/^(?:func|type)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/gm)) {
      push(match[1]);
    }
  }
  return found;
}

/** 无法从注释得到说明时，按导出符号归纳 */
function symbolSummary(symbols: string[]): string {
  if (symbols.length === 0) return "（待补充：该文件的职责）";
  const shown = symbols.slice(0, 6).map((name) => `\`${name}\``).join("、");
  return `导出 ${shown}${symbols.length > 6 ? " 等" : ""}`;
}

/** 同名的测试文件：`test/<base>.test.ts`、`test/<目录>-<base>.test.ts`、`test/<目录>.test.ts` */
function findTests(root: string, rel: string): string[] {
  const base = path.posix.basename(rel).replace(/\.[^.]+$/, "");
  if (!base) return [];
  const segments = path.posix
    .dirname(rel)
    .split("/")
    .filter((segment) => segment && segment !== "." && segment !== "src");
  const names: string[] = [];
  for (const dir of ["test", "tests"]) {
    const candidates = [
      `${base}.test.ts`,
      `${base}.spec.ts`,
      ...segments.slice().reverse().map((segment) => `${segment}-${base}.test.ts`),
      ...segments.slice().reverse().map((segment) => `${segment}.test.ts`),
    ];
    for (const name of candidates) {
      const candidate = `${dir}/${name}`;
      if (!names.includes(candidate) && exists(root, candidate)) names.push(candidate);
    }
    if (names.length >= 3) break;
  }
  return names.slice(0, 3);
}

/** 单个文件的确定性摘要 */
function describeFile(root: string, rel: string): ProjectFileInfo {
  const name = path.posix.basename(rel);
  const dir = path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel);
  const ext = path.posix.extname(name).toLowerCase();
  const head = readHead(path.join(root, rel));
  const text = head?.text ?? "";

  let summary: string;
  if (!head || head.binary) {
    summary = "二进制文件（不解析内容）";
  } else if (ext === ".md" || ext === ".mdx") {
    summary = markdownSummary(text) ?? "（待补充：这篇文档讲什么）";
  } else if (ext === ".json") {
    const preset: Record<string, string> = {
      "package.json": "npm 包配置：脚本、依赖与包元信息",
      "package-lock.json": "npm 依赖锁定文件（自动生成，不要手改）",
      "tsconfig.json": "TypeScript 编译配置",
    };
    summary =
      preset[name] ??
      (text.trimStart().startsWith("{") ? "JSON 配置 / 数据文件" : "JSON 数据文件");
  } else {
    const symbols = extractSymbols(text, ext);
    summary =
      blockCommentSummary(text) ??
      docstringSummary(text) ??
      lineCommentSummary(text) ??
      symbolSummary(symbols);
  }

  return {
    rel,
    dir,
    name,
    summary,
    symbols: head && !head.binary ? extractSymbols(text, ext) : [],
    tests: findTests(root, rel),
  };
}

/**
 * 递归收集要镜像的文件与全部目录。
 *
 * 粒度是**每个文件**（`docs/src/init/index.ts.md`），不是每个目录；因此这里必须完整走一遍
 * 目录树。跳过规则与 `IGNORED_DIRS` 一致，额外排除 `docs/` 本身与隐藏目录。
 */
function scanMirror(root: string): {
  files: ProjectFileInfo[];
  dirs: string[];
  truncated: boolean;
} {
  const files: ProjectFileInfo[] = [];
  const dirs: string[] = [];
  let truncated = false;

  const walk = (relDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(relDir ? path.join(root, relDir) : root, {
        withFileTypes: true,
      });
    } catch {
      return;
    }

    const sorted = entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    for (const entry of sorted) {
      if (truncated) return;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (isIgnoredDir(entry.name) || isHiddenDir(entry.name)) continue;
        dirs.push(rel);
        walk(rel);
      } else if (entry.isFile()) {
        if (isMirrorExcludedFile(rel)) continue;
        if (files.length >= MAX_MIRROR_FILES) {
          truncated = true;
          return;
        }
        files.push(describeFile(root, rel));
      }
    }
  };

  walk("");
  return { files, dirs, truncated };
}

/** 扫描项目，返回生成规范所需的事实 */
export function scanProject(cwd: string): ProjectFacts {
  const root = path.resolve(cwd);
  const pkgPath = path.join(root, "package.json");
  const pkg = exists(root, "package.json") ? readJson(pkgPath) : null;

  const name =
    (typeof pkg?.name === "string" && pkg.name.trim()) || path.basename(root) || "project";
  const version = typeof pkg?.version === "string" ? pkg.version : undefined;
  const description = detectDescription(root, pkg);
  const packageManager = detectPackageManager(root);

  const languages: string[] = [];
  for (const marker of LANGUAGE_MARKERS) {
    if (!exists(root, marker.file)) continue;
    if (!languages.includes(marker.label)) languages.push(marker.label);
  }
  if (pkg) {
    const deps = {
      ...((pkg.dependencies ?? {}) as Record<string, unknown>),
      ...((pkg.devDependencies ?? {}) as Record<string, unknown>),
    };
    if ("react" in deps && !languages.includes("React")) languages.push("React");
    if ("vue" in deps && !languages.includes("Vue")) languages.push("Vue");
    if ("express" in deps && !languages.includes("Express")) languages.push("Express");
    if ("next" in deps && !languages.includes("Next.js")) languages.push("Next.js");
  }

  const commands = mergeCommands(
    commandsFromPackage(root, pkg, packageManager),
    commandsFromMakefile(root),
    commandsFromOtherEcosystems(root),
  );

  const configs = CONFIG_CANDIDATES.filter((rel) => exists(root, rel));

  let topEntryNames: string[] = [];
  try {
    topEntryNames = fs.readdirSync(root);
  } catch {
    // 读不了就当作空
  }
  const hasAgents = topEntryNames.some((name) => name.toLowerCase() === "agents.md");
  const hasDocsDir = topEntryNames.some((name) => name.toLowerCase() === "docs") &&
    exists(root, "docs");

  const counts = countTree(root);

  const rawScripts: Record<string, string> = {};
  const scripts = (pkg?.scripts ?? {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(scripts)) {
    if (typeof value === "string") rawScripts[key] = value;
  }

  const mirror = scanMirror(root);

  return {
    root,
    name,
    version,
    description,
    languages,
    packageManager,
    testFramework: detectTestFramework(root, pkg),
    commands,
    directories: scanDirectories(root),
    files: mirror.files,
    dirs: mirror.dirs,
    filesTruncated: mirror.truncated || undefined,
    configs,
    hasAgents,
    hasDocsDir,
    fileCount: counts.files,
    rawScripts: Object.keys(rawScripts).length > 0 ? rawScripts : undefined,
  };
}
