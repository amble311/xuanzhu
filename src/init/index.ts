import * as fs from "fs";
import * as path from "path";
import { VERSION } from "../utils/version";
import { resolveAgentsFilePath } from "../workspace";
import { AGENTS_FILE, generateProjectDocs } from "./generate";
import { scanProject, type ProjectFacts } from "./scan";

/**
 * `xzh init` / `/init` —— 生成项目开发规范（AGENTS.md + docs/ 目录摘要）。
 *
 * 行为（与旧版「按小节合并」不同）：
 * - **首次初始化**（项目里既没有 `AGENTS.md` 也没有 `docs/`）：直接按扫描结果创建，不打断；
 * - **已存在**：生成完整计划，调用方取得用户同意后**整体替换** —— 旧 `docs/` 先整体挪到
 *   `docs.bak-<时间戳>/`，旧 `AGENTS.md` 先复制成 `AGENTS.md.bak-<时间戳>`，再写新内容；
 * - **幂等**：内容逐字节相同且没有多余旧文件时不写盘、不产生备份。
 *
 * 为什么允许整体替换：`docs/` 是「项目目录树的镜像」，树变了旧页面就该消失；
 * 增量合并会让镜像慢慢偏离真实结构，反而误导后来的人。用户内容通过备份保留。
 */

export type InitAction = "create" | "replace" | "skip";

export interface InitFilePlan {
  /** 相对项目根的路径（如 AGENTS.md、docs/src/init/index.ts.md） */
  relPath: string;
  absPath: string;
  action: InitAction;
  /** 最终要写入的内容（skip 时为生成内容） */
  content: string;
  /** 原文件字节数（不存在为 0） */
  existingBytes: number;
}

export interface InitPlan {
  cwd: string;
  facts: ProjectFacts;
  /** fresh：AGENTS.md 与 docs/ 都不存在（自动创建）；replace：至少一个已存在（确认后整体重建） */
  mode: "fresh" | "replace";
  files: InitFilePlan[];
  /** replace 模式下不会被保留的旧 docs 文件（相对路径） */
  stale: string[];
  /** 已有 AGENTS.md 的路径（大小写兼容） */
  agentsPath: string;
}

export interface InitApplyResult {
  written: Array<{ relPath: string; action: InitAction }>;
  /** 备份位置（`docs.bak-*` 目录或 `AGENTS.md.bak-*` 文件） */
  backups: string[];
  /** replace 时被移除的旧 docs 文件数 */
  removed: number;
}

function localDate(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 递归列出 docs/ 下的全部文件（相对项目根，`/` 分隔） */
function listDocsFiles(root: string): string[] {
  const result: string[] = [];
  const walk = (relDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, relDir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.isFile()) result.push(rel);
    }
  };
  walk("docs");
  return result.sort();
}

function readExisting(absPath: string): { text: string; bytes: number } {
  try {
    const buffer = fs.readFileSync(absPath);
    return { text: buffer.toString("utf8"), bytes: buffer.length };
  } catch {
    return { text: "", bytes: 0 };
  }
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

/** 扫描 + 生成，产出「每个文件要做什么」，不写盘 */
export function planInit(cwd: string): InitPlan {
  const root = path.resolve(cwd);
  const facts = scanProject(root);
  const generated = generateProjectDocs(facts, {
    version: VERSION,
    date: localDate(),
  });

  const agentsPath = resolveAgentsFilePath(root);
  const hasAgents = fs.existsSync(agentsPath);
  const hasDocsDir = isDirectory(path.join(root, "docs"));

  const files: InitFilePlan[] = generated.map((doc) => {
    const absPath = path.join(root, doc.relPath);
    const existing = readExisting(absPath);
    const action: InitAction = !existing.text
      ? "create"
      : existing.text.replace(/\r\n/g, "\n") === doc.content
        ? "skip"
        : "replace";
    return {
      relPath: doc.relPath,
      absPath,
      action,
      content: doc.content,
      existingBytes: existing.bytes,
    };
  });

  // 旧 docs/ 里不在本次计划内的文件：整体重建时会被移除（先随目录一起备份）
  const planned = new Set(files.map((file) => file.relPath));
  const stale = hasDocsDir
    ? listDocsFiles(root).filter((rel) => !planned.has(rel))
    : [];

  return {
    cwd: root,
    facts,
    mode: hasAgents || hasDocsDir ? "replace" : "fresh",
    files,
    stale,
    agentsPath,
  };
}

/** 计划里是否真的有写入 / 删除动作 */
export function planHasChanges(plan: InitPlan): boolean {
  return plan.files.some((file) => file.action !== "skip") || plan.stale.length > 0;
}

function backupName(absPath: string, stamp: string): string {
  let candidate = `${absPath}.bak-${stamp}`;
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = `${absPath}.bak-${stamp}-${index}`;
    index += 1;
  }
  return candidate;
}

/**
 * 写入计划中的变更。
 *
 * 覆盖前先备份：`docs/` **整体移走**（不是逐文件复制 —— 树变了，旧目录结构也要能找回），
 * `AGENTS.md` 复制一份。备份失败就中止，绝不无备份地覆盖用户文档。
 */
export function applyInit(plan: InitPlan): InitApplyResult {
  if (!planHasChanges(plan)) {
    return { written: [], backups: [], removed: 0 };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace(/Z$/, "");
  const backups: string[] = [];
  const docsDir = path.join(plan.cwd, "docs");

  if (isDirectory(docsDir)) {
    const backupDir = backupName(docsDir, stamp);
    try {
      fs.renameSync(docsDir, backupDir);
      backups.push(backupDir);
    } catch {
      throw new Error("备份 docs/ 失败，已取消整体替换。");
    }
  }

  if (fs.existsSync(plan.agentsPath)) {
    const backupFile = backupName(plan.agentsPath, stamp);
    try {
      fs.copyFileSync(plan.agentsPath, backupFile);
      backups.push(backupFile);
    } catch {
      throw new Error(`备份 ${AGENTS_FILE} 失败，已取消整体替换。`);
    }
  }

  const written: InitApplyResult["written"] = [];
  for (const file of plan.files) {
    fs.mkdirSync(path.dirname(file.absPath), { recursive: true });
    fs.writeFileSync(file.absPath, file.content, "utf8");
    written.push({ relPath: file.relPath, action: file.action });
  }

  return { written, backups, removed: plan.stale.length };
}

/** 计划的可读摘要（纯文本，调用方自行加颜色） */
export function summarizePlan(plan: InitPlan, listLimit = 12): string[] {
  const counts = { create: 0, replace: 0, skip: 0 };
  for (const file of plan.files) counts[file.action] += 1;

  const lines: string[] = [];
  lines.push(
    `项目：${plan.facts.name}${plan.facts.version ? `（v${plan.facts.version}）` : ""}` +
      ` · 扫描到 ${plan.facts.files.length} 个文件、${plan.facts.dirs.length + 1} 个目录`,
  );
  lines.push(
    plan.mode === "fresh"
      ? "模式：首次初始化 —— 未发现 AGENTS.md / docs/，直接创建"
      : "模式：整体替换 —— 确认后重建 AGENTS.md 与 docs/（旧内容先备份）",
  );

  const hasChanges = counts.create + counts.replace + plan.stale.length > 0;
  const parts: string[] = [];
  if (counts.create > 0) parts.push(`新建 ${counts.create}`);
  if (counts.replace > 0) parts.push(`替换 ${counts.replace}`);
  if (plan.stale.length > 0) parts.push(`删除 ${plan.stale.length}`);
  lines.push(
    hasChanges
      ? `变更：${parts.join(" · ")}${counts.skip > 0 ? ` · 无变化 ${counts.skip}` : ""}`
      : `变更：无（${counts.skip} 个文件已是最新）`,
  );

  const changed = plan.files.filter((file) => file.action !== "skip");
  for (const file of changed.slice(0, listLimit)) {
    lines.push(`  ${file.action === "create" ? "+" : "!"} ${file.relPath}`);
  }
  if (changed.length > listLimit) {
    lines.push(`  … 还有 ${changed.length - listLimit} 个文档`);
  }
  for (const rel of plan.stale.slice(0, 5)) {
    lines.push(`  - ${rel}（旧文件，替换时移除）`);
  }
  if (plan.stale.length > 5) {
    lines.push(`  … 还有 ${plan.stale.length - 5} 个旧文件`);
  }

  if (plan.mode === "replace" && hasChanges) {
    lines.push("  · 备份：docs/ → docs.bak-<时间戳>/，AGENTS.md → AGENTS.md.bak-<时间戳>");
  }
  return lines;
}

/** 供 `--dry-run` 展示的预览（只取前几个有变更的文件） */
export function previewPlan(
  plan: InitPlan,
  limit = 3,
): Array<{ relPath: string; content: string }> {
  return plan.files
    .filter((file) => file.action !== "skip")
    .slice(0, limit)
    .map((file) => ({ relPath: file.relPath, content: file.content }));
}
