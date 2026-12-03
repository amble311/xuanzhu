import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { applyInit, planHasChanges, planInit } from "../src/init";
import { scanProject } from "../src/init/scan";

/**
 * `xzh init` / `/init` 的扫描、镜像生成与替换策略。
 *
 * 所有用例都跑在临时目录里 —— **绝不能对仓库自身执行**（会把本项目的
 * AGENTS.md / docs 当成测试夹具改掉）。
 */

const tmpProject = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "xzh-init-"));

const write = (root: string, rel: string, content: string | Buffer): void => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

/** 一个典型的 Node/TS 项目夹具 */
const makeNodeProject = (root: string): void => {
  write(
    root,
    "package.json",
    JSON.stringify(
      {
        name: "demo-app",
        version: "1.2.3",
        description: "演示项目",
        scripts: {
          dev: "vite",
          build: "tsc && vite build",
          test: "vitest run",
          lint: "eslint .",
        },
        devDependencies: { vitest: "^3.2.0", typescript: "^5.4.0" },
      },
      null,
      2,
    ),
  );
  write(root, "README.md", "# Demo\n\n这是演示项目的说明。\n");
  write(root, "tsconfig.json", "{\"compilerOptions\":{\"strict\":true}}\n");
  write(
    root,
    "src/index.ts",
    "/** 程序入口：拼装并启动应用。 */\n\nexport function main(): void {}\nexport const version = \"1.0.0\";\n",
  );
  write(root, "src/util.ts", "export const b = 2;\n");
  // 成员注释不是文件职责：没有任何「文件头」说明时按导出符号归纳
  write(
    root,
    "src/member.ts",
    "export class Widget {\n  /** 只是字段说明，不能当文件职责 */\n  size = 1;\n}\n",
  );
  write(root, "test/index.test.ts", "test('x', () => {});\n");
  // 必须被忽略
  write(root, "node_modules/pkg/index.js", "x\n");
  write(root, "dist/out.js", "x\n");
};

describe("项目扫描", () => {
  it("识别技术栈、命令、目录，并收集逐文件摘要", () => {
    const root = tmpProject();
    makeNodeProject(root);

    const facts = scanProject(root);

    expect(facts.name).toBe("demo-app");
    expect(facts.version).toBe("1.2.3");
    expect(facts.description).toBe("演示项目");
    expect(facts.languages).toContain("Node.js");
    expect(facts.languages).toContain("TypeScript");
    expect(facts.packageManager).toBe("npm");
    expect(facts.testFramework).toBe("vitest");

    expect(facts.commands.map((command) => command.name)).toContain("安装依赖");
    expect(facts.commands.find((command) => command.name === "测试")?.command).toBe(
      "npm run test",
    );

    const dirNames = facts.directories.map((dir) => dir.name);
    expect(dirNames).toContain("src");
    expect(dirNames).not.toContain("node_modules");
    expect(dirNames).not.toContain("dist");

    // 逐文件摘要：注释优先，其次按导出符号归纳
    const entry = facts.files.find((file) => file.rel === "src/index.ts")!;
    expect(entry.summary).toBe("程序入口：拼装并启动应用。");
    expect(entry.symbols).toEqual(expect.arrayContaining(["main", "version"]));
    expect(entry.tests).toContain("test/index.test.ts");

    const util = facts.files.find((file) => file.rel === "src/util.ts")!;
    expect(util.summary).toContain("导出");
    expect(util.summary).toContain("b");

    const member = facts.files.find((file) => file.rel === "src/member.ts")!;
    expect(member.summary).toBe("导出 `Widget`");
    expect(member.summary).not.toContain("字段说明");

    const readme = facts.files.find((file) => file.rel === "README.md")!;
    expect(readme.summary).toContain("Demo");

    // AGENTS.md 与 docs/ 不进镜像；依赖 / 构建产物也不进
    expect(facts.files.map((file) => file.rel)).not.toContain("AGENTS.md");
    expect(facts.files.map((file) => file.rel).some((rel) => rel.startsWith("docs/"))).toBe(false);
    expect(facts.files.map((file) => file.rel)).not.toContain("node_modules/pkg/index.js");
    expect(facts.files.map((file) => file.rel)).not.toContain("dist/out.js");

    // 目录清单包含空的 / 只有子目录的层级
    expect(facts.dirs).toContain("src");
    expect(facts.dirs).toContain("test");
  });

  it("二进制文件只标注类型，不尝试解析内容", () => {
    const root = tmpProject();
    write(root, "public/logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));

    const facts = scanProject(root);
    const logo = facts.files.find((file) => file.rel === "public/logo.png")!;
    expect(logo.summary).toBe("二进制文件（不解析内容）");
    expect(logo.symbols).toEqual([]);
  });
});

describe("计划与写入", () => {
  it("空项目：生成 AGENTS.md 与逐文件镜像，但计划阶段不写盘", () => {
    const root = tmpProject();
    makeNodeProject(root);

    const plan = planInit(root);
    const rels = plan.files.map((file) => file.relPath);

    expect(plan.mode).toBe("fresh");
    expect(rels).toContain("AGENTS.md");
    expect(rels).toContain("docs/INDEX.md");
    expect(rels).toContain("docs/src/INDEX.md");
    expect(rels).toContain("docs/src/index.ts.md");
    expect(rels).toContain("docs/package.json.md");
    expect(rels).toContain("docs/README.md.md");
    // 不镜像 docs 自身与 AGENTS.md
    expect(rels).not.toContain("docs/docs/INDEX.md");
    expect(rels).not.toContain("docs/AGENTS.md.md");

    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false);

    const agents = plan.files.find((file) => file.relPath === "AGENTS.md")!;
    expect(agents.action).toBe("create");
    expect(
      agents.content.startsWith(
        "（必须执行）本文档只设计与记录重要说明、详细设计文档位置的映射、总体框架等\n" +
          "（必须执行）改动代码时同步更新此设计文档与文档中对应的docs下的明细设计文档；\n",
      ),
    ).toBe(true);
    // 第三条硬规则：改文件必须回来更新镜像骨架
    expect(agents.content).toContain("必须同步更新 `docs/` 下与它一一对应的骨架页");
    expect(agents.content).toContain("# demo-app 开发规范");
    expect(agents.content).toContain("## 整体架构");
    expect(agents.content).toContain("## 文档地图");
    expect(agents.content).toContain("`docs/src/INDEX.md`");
    expect(agents.content).toContain("`npm run test`");
    // AGENTS 不放文件级说明
    expect(agents.content).not.toContain("程序入口：拼装并启动应用。");
    expect(agents.content).not.toContain("| 用途 | 命令 | 来源 |");
  });

  it("镜像页：职责 / 关键符号 / 相关测试，目录页逐条列出文件", () => {
    const root = tmpProject();
    makeNodeProject(root);
    const plan = planInit(root);

    const fileDoc = plan.files.find((file) => file.relPath === "docs/src/index.ts.md")!;
    expect(fileDoc.content).toContain("# `src/index.ts`");
    expect(fileDoc.content).toContain("程序入口：拼装并启动应用。");
    expect(fileDoc.content).toContain("`main`");
    expect(fileDoc.content).toContain("test/index.test.ts");
    expect(fileDoc.content).toContain("## 修改时注意");

    const dirDoc = plan.files.find((file) => file.relPath === "docs/src/INDEX.md")!;
    expect(dirDoc.content).toContain("`index.ts`");
    expect(dirDoc.content).toContain("./index.ts.md");
    expect(dirDoc.content).toContain("`util.ts`");

    const rootDoc = plan.files.find((file) => file.relPath === "docs/INDEX.md")!;
    expect(rootDoc.content).toContain("## 项目概览");
    expect(rootDoc.content).toContain("## 子目录");
    expect(rootDoc.content).toContain("`src/`");
    expect(rootDoc.content).toContain("`package.json`");
  });

  it("写入后再次计划：全部无变化（不写盘、不产生备份）", () => {
    const root = tmpProject();
    makeNodeProject(root);

    applyInit(planInit(root));
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(true);
    expect(fs.existsSync(path.join(root, "docs/src/index.ts.md"))).toBe(true);

    const second = planInit(root);
    expect(second.mode).toBe("replace");
    expect(second.files.every((file) => file.action === "skip")).toBe(true);
    expect(planHasChanges(second)).toBe(false);

    const result = applyInit(second);
    expect(result.written).toEqual([]);
    expect(result.backups).toEqual([]);
  });

  it("已有 AGENTS.md / docs：确认后整体替换，旧内容进备份", () => {
    const root = tmpProject();
    makeNodeProject(root);
    write(root, "AGENTS.md", "# 旧规范\n\n手写内容\n");
    write(root, "docs/old.md", "# 旧文档\n");

    const plan = planInit(root);
    expect(plan.mode).toBe("replace");
    expect(plan.files.find((file) => file.relPath === "AGENTS.md")!.action).toBe("replace");
    expect(plan.stale).toContain("docs/old.md");

    const result = applyInit(plan);
    expect(result.removed).toBe(1);
    expect(fs.existsSync(path.join(root, "docs/old.md"))).toBe(false);

    const docsBackup = result.backups.find((item) => item.includes("docs.bak-"));
    expect(docsBackup).toBeTruthy();
    expect(fs.readFileSync(path.join(docsBackup!, "old.md"), "utf8")).toContain("旧文档");

    const agentsBackup = result.backups.find((item) => item.includes("AGENTS.md.bak-"));
    expect(agentsBackup).toBeTruthy();
    expect(fs.readFileSync(agentsBackup!, "utf8")).toContain("旧规范");

    const after = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
    expect(after).toContain("# demo-app 开发规范");
    expect(after).not.toContain("旧规范");

    // 备份目录不会被下一次扫描当成项目内容
    const next = planInit(root);
    expect(next.files.map((file) => file.relPath).some((rel) => rel.includes("docs.bak-"))).toBe(
      false,
    );
    expect(next.facts.dirs.some((dir) => dir.startsWith("docs.bak-"))).toBe(false);
  });

  it("Python 项目：识别 pytest / pip 命令", () => {
    const root = tmpProject();
    write(root, "pyproject.toml", "[project]\nname = \"demo\"\n");
    write(root, "requirements.txt", "pytest\n");
    write(root, "tests/test_app.py", "def test_x(): pass\n");

    const facts = scanProject(root);
    expect(facts.commands.map((command) => command.command)).toContain("pytest");
    expect(facts.commands.map((command) => command.command)).toContain(
      "pip install -r requirements.txt",
    );

    const plan = planInit(root);
    const agents = plan.files.find((file) => file.relPath === "AGENTS.md")!;
    expect(agents.content).toContain("`pytest`");
    expect(agents.content).toContain("`pip install -r requirements.txt`");
    expect(plan.files.map((file) => file.relPath)).toContain("docs/tests/test_app.py.md");
  });
});
