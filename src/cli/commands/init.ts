import { applyInit, planHasChanges, planInit, previewPlan, summarizePlan } from "../../init";
import { ansi } from "../../utils/ansi";
import { promptConfirm } from "../prompt";

/**
 * `xzh init` —— 扫描项目并生成 AGENTS.md 与 docs/ 目录摘要。
 *
 * 安全策略：
 * - 项目里既没有 `AGENTS.md` 也没有 `docs/` 时**直接创建**（没有可丢的内容）；
 * - 已存在时必须确认，确认后**整体替换**，旧 `docs/` 先备份成 `docs.bak-<时间戳>/`；
 * - `--force` / `--yes` 跳过确认（脚本 / CI 用），默认确认是「否」；
 * - `--dry-run` 只打印预览、不写盘。
 */

function colorize(line: string): string {
  if (line.trimStart().startsWith("+")) return `${ansi.green}${line}${ansi.reset}`;
  if (line.trimStart().startsWith("!")) return `${ansi.brightYellow}${line}${ansi.reset}`;
  if (line.trimStart().startsWith("- ")) return `${ansi.red}${line}${ansi.reset}`;
  if (line.trimStart().startsWith("·")) return `${ansi.gray}${line}${ansi.reset}`;
  return line;
}

function printHelp(): void {
  process.stdout.write(`
${ansi.bold}xzh init${ansi.reset} ${ansi.gray}—— 扫描项目并生成 AGENTS.md 与 docs/ 目录摘要${ansi.reset}

${ansi.bold}用法${ansi.reset}
  ${ansi.green}xzh init${ansi.reset}                 生成规范（首次直接创建；已存在则确认后整体替换）
  ${ansi.green}xzh init --dry-run${ansi.reset}       只预览将生成的内容，不写任何文件
  ${ansi.green}xzh init --force${ansi.reset}         不询问确认，直接整体替换（先备份）
  ${ansi.green}xzh init --yes${ansi.reset}           跳过确认（脚本 / CI）

${ansi.bold}产出${ansi.reset}
  · AGENTS.md：重要提示 + 整体架构 + 「细节在哪」；
  · docs/：项目目录树的镜像摘要 —— 每个文件一页 docs/<原路径>.md，每个目录一份 INDEX.md；
  · 内容全部来自扫描（scripts / 配置 / 目录 / 文件头注释 / 导出符号），不调用模型、不猜测；
  · 整体替换前会备份：docs/ → docs.bak-<时间戳>/，AGENTS.md → AGENTS.md.bak-<时间戳>；
  · 重复运行是幂等的：内容没有变化时不写盘、不产生备份。
`);
}

export async function initCommand(args: string[]): Promise<void> {
  const flags = new Set(args);
  if (flags.has("--help") || flags.has("-h")) {
    printHelp();
    return;
  }

  const allowed = new Set([
    "--dry-run",
    "-n",
    "--force",
    "-f",
    "--yes",
    "-y",
  ]);
  const unknown = args.filter((arg) => !allowed.has(arg));
  if (unknown.length > 0) {
    process.stdout.write(
      `${ansi.red}未知参数：${unknown.join(" ")}${ansi.reset}\n` +
        `${ansi.gray}用法：xzh init [--dry-run] [--force] [--yes]${ansi.reset}\n`,
    );
    process.exitCode = 1;
    return;
  }

  const dryRun = flags.has("--dry-run") || flags.has("-n");
  const yes = flags.has("--yes") || flags.has("-y") || flags.has("--force") || flags.has("-f");

  const plan = planInit(process.cwd());
  process.stdout.write("\n");
  for (const line of summarizePlan(plan)) {
    process.stdout.write(`${colorize(line)}\n`);
  }

  if (!planHasChanges(plan)) {
    process.stdout.write(
      `${ansi.gray}项目规范已是最新，未修改任何文件。${ansi.reset}\n\n`,
    );
    return;
  }

  if (dryRun) {
    for (const preview of previewPlan(plan)) {
      process.stdout.write(
        `\n${ansi.bold}----- ${preview.relPath} -----${ansi.reset}\n`,
      );
      const content =
        preview.content.length > 4000
          ? `${preview.content.slice(0, 4000)}\n…（已截断）`
          : preview.content;
      process.stdout.write(`${content}\n`);
    }
    process.stdout.write(
      `${ansi.gray}\n预览结束，未写入任何文件。去掉 --dry-run 即按上述计划写入。${ansi.reset}\n\n`,
    );
    return;
  }

  // 首次初始化：没有可丢的内容，直接创建；已存在则必须确认
  if (plan.mode === "replace" && !yes) {
    const approved = await promptConfirm(
      `将整体替换 ${plan.cwd} 下的 AGENTS.md 与 docs/（旧内容先备份），继续？`,
      false,
    );
    if (!approved) {
      process.stdout.write(`${ansi.gray}已取消，未修改任何文件。${ansi.reset}\n\n`);
      return;
    }
  }

  let result;
  try {
    result = applyInit(plan);
  } catch (err) {
    process.stdout.write(
      `${ansi.red}写入失败：${err instanceof Error ? err.message : String(err)}${ansi.reset}\n\n`,
    );
    process.exitCode = 1;
    return;
  }

  process.stdout.write("\n");
  const created = result.written.filter((item) => item.action === "create").length;
  const replaced = result.written.filter((item) => item.action === "replace").length;
  process.stdout.write(
    `${ansi.green}✓ 已写入 ${result.written.length} 个文件（新建 ${created} · 替换 ${replaced}）` +
      `${result.removed > 0 ? `，移除旧文档 ${result.removed} 个` : ""}${ansi.reset}\n`,
  );
  for (const backup of result.backups) {
    process.stdout.write(`${ansi.gray}  备份：${backup}${ansi.reset}\n`);
  }
  process.stdout.write(
    `${ansi.gray}\n后续直接编辑 AGENTS.md 与 docs/；结构变化后重新运行 xzh init 会按当前项目整体重建。${ansi.reset}\n\n`,
  );
}
