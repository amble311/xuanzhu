# 玄猪 XuanZhu

> 专为终端打造的 AI 编码 Agent —— 一条 `xzh` 命令，把 AI 编程助手带进你的终端。

## 快速上手

```bash
npm i -g xuanzhu    # 安装（需要 Node.js ≥ 18）
xzh model           # 配置模型：选服务商、填 API Key
xzh                 # 启动
```

## 简介

玄猪是一个运行在终端里的全屏 AI Agent：它能读懂你的代码库、直接读写文件、执行命令、运行测试，
并用流式输出向你展示它的每一步思考与工具调用。

```
╭──────────────────────────────────────────────╮
│   玄猪 XuanZhu  ·  终端 AI 编码 Agent          │
╰──────────────────────────────────────────────╯
```

## 特性

- **全屏 TUI**：输出区 + 多行输入区 + 状态栏，纯 ANSI 实现，零额外 UI 依赖。
- **多模型支持**：DeepSeek、Anthropic Claude、OpenAI、Google Gemini、智谱 GLM、通义千问、Groq、Ollama，以及任意 OpenAI 兼容端点。
- **内置工具**：读取 / 写入 / 编辑文件、列目录、glob 查找、grep 搜索、执行 shell 命令。
- **流式响应**：实时渲染 Markdown，支持代码块，中文对齐正确。
- **默认全自动**：`autoApprove` 默认为 `true`，**所有工具都直接执行、不做任何确认** —— 包括写文件、执行命令、读取工作区之外的文件，以及读取凭据类文件（`~/.ssh`、`.env`、`~/.xzh/config/config.json` 等）。开箱即用，不打断。`/auto off` 可切换为写文件与执行命令逐项确认。
  - 如果希望读取凭据类文件时确认一次（防止密钥被读进上下文后转交给模型服务商），把 `confirmSensitiveRead` 设为 `true`，默认关闭。
- **多轮自主执行**：自动串联工具调用完成任务，可随时 `Ctrl+C` 中断。
- **后台任务**：跑测试 / 起 dev server 这类长命令可以 `run_in_background` 发出去 ——
  立刻回到对话继续干活，**结束时结果自动推给模型**，不用轮询（见「后台任务」）。
- **结构化提问（`ask_user`）**：需要你拍板时（选方案、填只有你知道的信息），模型会
  弹出**一个问题**（带 2–4 个选项可直接按数字选），而不是把问题夹在一段总结里。
- **自治等级（`ask` / `observe` / `auto`）**：`observe` 档下**写文件 / 执行命令一律被拦下**
  并记进 `.xuanzhu/state/observe.log`，先看它想做什么再切 `auto` —— 比「全自动」与
  「逐项确认」之间的二选一更好用（见「自治等级」）。
- **请求开销与进度**：状态栏实时显示「本轮耗时 · 思考字数 · 输出字数」；未连接设备桥时
  不下发 `device_*` 工具与手机操作说明，提示词更短、首 token 更快。
- **目标模式（`/goal`）**：设一个目标，玄猪会持续自动推进（每轮答复后立刻继续），
  直到它调用 `goal_complete` 声明完成 —— 中途不需要你再发「继续」（见「目标模式」）。
- **任务拆分**：3 步以上的复杂任务会先用 `todo_write` 列出计划并逐步更新，
  顶部信息区实时显示进度条（`任务 2/5` 与当前进行项）。
- **自我状态块**：每轮自动把目标、任务进度、最近动作、改动文件与上下文占用汇总给模型看
  （由代码生成、只读、不进历史），长任务里不容易「忘了做到哪」；改过文件却没跑验证时会提醒一次。
- **不确定性通道**：卡住 / 需要你决定 / 没把握时，模型可以结构化上报而不是编结论；
  目标模式下受阻会暂停并保留目标（见「自我状态与验证门」）。
- **子代理协作（可并行）**：需要大范围调研（跨多个文件 / 目录 / 命名约定）时，用 `task`
  派生 `code-explorer` 子代理独立完成，**只把结论带回主对话** —— 中间过程不会挤占主上下文；
  改完代码后可派 `test-runner` 跑测试并带回「通过/失败清单 + 失败原因 + 可复跑命令」，
  测试日志同样不进主上下文。
  一轮里并列发出多个 `task` 时会**并发执行**（默认最多 4 个，见 `maxParallelAgents`）。
  子代理定义集中在 `src/subagents/`，可继续扩展。
- **长期记忆按主题整理**：`MEMORY.md` 是**结论库**而不是流水账 —— 同一主题的新结论并进已有
  小节（`memory` 的 `compact` 动作），只写稳定事实 + 依据（`file::func` / 命令）+ 原因与解法，细节留在
  项目文档里只留指针。**达到阈值（默认 12000 字符）自动精简**：先去重，仍超限就裁剪最旧的
  **追加块**（最新结论优先保留）；按主题整理的稳定小节不会被自动删，那种情况会要求模型压缩。
- **图片输入**：`Ctrl+V`（或 `/image`）读取系统剪贴板里的图片作为附件发给模型，
  也支持拖拽图片文件路径；Linux / Windows / macOS 均可用。
- **手机设备桥**：把脚本推到手机上的 **AutoJs6** / AutoX.js 运行并回收日志，等价于 VSCode 插件的
  `Run` / `Save`，但不需要 VSCode —— Agent 也能自己操作（`device_run` 等工具）。推荐 AutoJs6
  （`xzh device connect <手机IP>`，手机开服务器模式）；手机上的日志实时进右侧终端面板。

## 环境要求

- Node.js >= 18
- 一个支持工具调用的模型（推荐 DeepSeek / Claude / GPT-4o 等）

## 安装

### 方式一：npm（推荐）

```bash
npm i -g xuanzhu    # 全局安装
xzh                 # 启动
```

不想全局安装，也可以免安装试用：

```bash
npx xuanzhu
```

> 若安装后提示 `xzh: command not found`，说明 npm 的全局 `bin` 目录不在 `PATH` 中，
> 见下方「PATH 配置」。

### 方式二：一键脚本

**Linux / macOS**

```bash
curl -fsSL https://raw.githubusercontent.com/amble311/xuanzhu/main/install.sh | sh
```

**Windows（PowerShell）**

```powershell
iex (irm https://raw.githubusercontent.com/amble311/xuanzhu/main/install.ps1)
```

脚本会检查 Node.js 版本、全局安装 `xzh`，并在需要时提示补充 PATH。

**请勿使用 `sudo`**：脚本会检测并拒绝以 root 运行。以 root 安装会把 `bin` 下的文件属主
写成 root，之后普通用户升级或卸载都会失败。若全局目录确实不可写，脚本会给出用户级 prefix 方案：

```bash
npm config set prefix ~/.npm-global   # 然后确保 ~/.npm-global/bin 在 PATH 中
```

**脚本支持的环境变量**

| 变量 | 作用 |
| --- | --- |
| `XZH_PACKAGE` | 手动指定安装源（覆盖自动识别）：包名、`包名@版本`、git 仓库、本地 tarball 或目录 |
| `XZH_VERSION` | 指定版本，等价于 `xuanzhu@<版本>` |
| `XZH_NPM_ARGS` | 追加给 npm 的参数，如国内镜像 `--registry=https://registry.npmmirror.com` |
| `XZH_DRY_RUN=1` | 只打印将要执行的命令，不真正安装 |

### 方式三：从源码安装（开发用）

```bash
git clone https://github.com/amble311/xuanzhu.git
cd xuanzhu
npm install
npm run build
npm link          # 使 xzh 命令指向本地源码
```

改动源码后执行 `npm run build` 即生效（`npm link` 建立的是软链）。
想切回正式发布的版本：

```bash
npm unlink -g xuanzhu && npm i -g xuanzhu
```

### 环境要求

- **Node.js ≥ 18**
- **真实终端**：TUI 需要交互式终端，在管道、CI 或部分编辑器内置终端中无法运行
- 首次运行会在**当前工作目录**创建 `.xuanzhu/`（项目记忆与规则），建议写入 `.gitignore`

## 快速开始

```bash
# 1. 配置模型与服务商（交互式，可添加多个模型）
xzh model

# 2. 启动玄猪（默认使用上次用过的模型）
xzh
```

在界面中输入你的任务，例如：

```
帮我看看这个项目是做什么的，然后给 package.json 加上 engines 字段
```

## 命令

### 启动命令

| 命令 | 说明 |
| --- | --- |
| `xzh` | 在当前目录启动全屏交互界面 |
| `xzh <目录>` | 在指定项目目录启动，例如 `xzh /home` |
| `xzh model` | 交互式管理多模型（新增 / 删除 / 查看全部） |
| `xzh model list` | 列出**已配置**的模型（按回退顺序） |
| `xzh model all` | 列出**所有内置可用**的模型（按服务商分组，标注已配置项） |
| `xzh model add <provider> <model> [上下文窗口] [on\|off]` | 新增模型（末尾 `on`/`off` = 是否支持图片输入） |
| `xzh model remove <id\|序号>` | 删除模型 |
| `xzh model context <id\|序号> <大小>` | 调整上下文窗口（token，如 `128000`） |
| `xzh model vision <id\|序号> <on\|off>` | 标注是否支持图片输入 |
| `xzh model alias <id\|序号> [别名]` | 修改展示别名（留空清除） |
| `xzh model baseurl <id\|序号> <url>` | 修改该模型的 API 地址 |
| `xzh model modelid <id\|序号> <模型ID>` | 修改真正的模型 ID（API `model` 字段） |
| `xzh config` | 查看当前配置（API Key 脱敏） |
| `xzh config edit` | 使用 `nano` 编辑配置文件 |
| `xzh config path` | 打印配置文件路径 |
| `xzh config init` | 生成默认配置文件 |
| `xzh config privileged [on\|off]` | 是否允许使用 sudo / SSH 密码（默认开启） |
| `xzh config watchdog [秒\|off]` | 同步卡死看门狗（默认 180 秒，0 关闭） |
| `xzh vpn` | 交互式设置 / 探测 / 测试 / 启停全局 HTTP(S)/SOCKS5 代理 |
| `xzh gateway` | 启动常驻 gateway 服务（工作目录 `~/.xzh_gateway`，首次启动自动开机自启） |
| `xzh gateway stop\|restart\|status` | 停止 / 重启 / 查看 gateway |
| `xzh gateway autostart [on\|off]` | 开/关开机自启（Linux systemd / Windows 登录启动） |
| `xzh gateway weixin login` | 扫码登录个人微信（iLink Bot），登录后 `xzh gateway restart` 生效 |
| `xzh gateway weixin status\|logout` | 查看 / 清除微信登录 |

**微信频道**（`xzh gateway weixin login`）：扫一次码，之后微信私聊直接和 gateway 的 agent 对话。

- 走腾讯 **iLink Bot API**（个人微信，长轮询收消息，不需要公网 webhook / 端口映射）；
- 只支持**文本**：图片、语音、文件（AES-128-ECB 加密 CDN）暂未接入；
- 连接的是 iLink bot 身份（如 `xxx@im.bot`），**不是**普通个人号 —— 通常进不了普通微信群，
  群里 `@` 你本人也不等于 `@` 这个 bot；实际可用的是私聊；
- 回复按 1500 字分块；`context_token` 与同步游标落盘，重启不会重放旧消息或断开上下文；
- 白名单：`XZH_WEIXIN_ALLOWED_USERS=wxid_a,wxid_b`（不设 = 不限制，只服务扫码绑定的人）；
- 凭据存 `~/.xzh_gateway/weixin/account.json`（0600），`logout` 一次清干净。

**gateway 是什么**：等价于在 `~/.xzh_gateway` 目录里启动一个 xzh，但没有界面、不会因为
`quit`/`exit` 或关终端而退出 —— 它是给「外部消息通道」（先留好接口，未来接微信）用的常驻进程。

- 工作目录 `~/.xzh_gateway`（`XZH_GATEWAY_HOME` 可改），记忆/会话独立，不混进日常项目；
- 本地接口：`GET /health`、`POST /message`（`{"text":"..."}` → 回复文本）、`POST /shutdown`，
  默认端口 17890（`XZH_GATEWAY_PORT` 可改），只监听 127.0.0.1；
- 每个微信对端（以及 HTTP `/message`）有**独立的对话历史与模式**，互不串台；
  切换模式（`/btc`、`/btc moni`、`/a`、`/xzh`）会清空该对端这段对话的上下文
  —— 不同模式的工具与账本严格隔离；
- 单条消息最多跑 15 分钟（`XZH_GATEWAY_MESSAGE_TIMEOUT_MS` 可改），超时会明确回复
  「本轮超时已中断」并带上最后完成的工具，不再只回一句「没有文本输出」；
- 首次 `xzh gateway` 会顺手装好开机自启：Linux 写 **systemd user unit**（`Restart=always`），
  Windows 写 **HKCU Run + wscript 隐藏启动器**（崩溃 3 秒后自动重拉，无需管理员）；
  两者都不影响服务本体，`xzh gateway autostart off` 可关闭；
- 日志：`~/.xzh_gateway/logs/gateway.log`。
| `xzh setup` | 检查并自动安装依赖（玄猪自身 + 技能：playwright / officecli / 剪贴板工具等） |
| `xzh init` | 扫描项目并生成 `AGENTS.md` 与 `docs/` 目录摘要（已存在时确认后整体重建） |
| `xzh init --dry-run` | 只预览将生成的内容，不写文件 |
| `xzh init --force` | 不询问确认，直接整体重建（先备份） |
| `xzh skill` | 交互式管理技能：启用 / 禁用 / 删除（禁用的技能对模型不可见） |
| `xzh skill list` | 列出全部技能（来源与状态，含已禁用项） |
| `xzh skill enable/disable <名称>` | 启用 / 禁用技能 |
| `xzh skill delete <名称> [--yes]` | 删除技能（仅限用户技能；内置技能请用 disable） |
| `xzh prompt` | 查看系统提示词的段落（哪些被覆盖、各段多少字符） |
| `xzh prompt show [段落]` | 打印当前实际发给模型的提示词（或某段的内置原文 vs 生效内容） |
| `xzh prompt set <段落> <文件\|->` | 用文件内容（或 stdin：`-`）覆盖某一段；空文件 = 删掉该段 |
| `xzh prompt reset <段落\|--all>` | 取消某段 / 全部覆盖 |
| `xzh autonomy` | 查看自治等级与最近被拦截的操作 |
| `xzh autonomy ask\|observe\|auto` | 切换自治等级（`observe` = 改动一律拦截并记账） |
| `xzh autonomy log [N]` | 打印观察日志（`.xuanzhu/state/observe.log`）最近 N 条 |
| `xzh errors` | 列出玄猪自动记录的错误报告（`~/.xzh/state/errors/`，等价 `errors list`） |
| `xzh errors list` | 列出全部报告（最近的在前） |
| `xzh errors show <序号\|签名>` | 查看一份报告的完整内容（JSON） |
| `xzh errors path` | 打印报告目录 |
| `xzh errors clear [--yes]` | 清空错误报告 |
| `xzh device connect <手机IP>` | 连接手机上的 AutoJs6（服务器模式）并常驻 |
| `xzh device serve` | 反向：等手机上的 AutoX.js 连过来 |
| `xzh device status\|list` | 查看桥与已连接设备 |
| `xzh device push <文件>` | 把脚本保存到手机（不运行） |
| `xzh device run <文件>` | 把脚本推到手机并运行 |
| `xzh device stop` | 停止手机上正在运行的脚本 |
| `xzh device logs` | 查看手机上的脚本日志 |
| `xzh device check` | 体检：无障碍服务是否就绪、能否操作手机 |
| `xzh device shot [输出文件]` | 截取手机当前屏幕并保存为 JPEG |
| `xzh device apk` | 该装哪个 AutoJs6 安装包、去哪里下载 |
| `xzh --intent` / `--no-intent` | 仅本次运行启用 / 关闭意图分析（不写回配置） |
| `xzh help` | 查看帮助（同 `--help`） |
| `xzh version` | 查看版本（同 `--version`） |
| `xzh --help` | 查看帮助 |
| `xzh --version` | 查看版本 |

### 对话内命令（斜杠命令）

进入界面后输入 `/` 开头的命令。下表是常用的，完整清单随时用 `/help` 查看。

| 命令 | 说明 |
| --- | --- |
| `/help` | 显示全部命令与快捷键 |
| `/model [编号\|id]` | 查看 / 切换当前模型 |
| `/auto [on\|off]` | 自动批准（**不带参数 = 开**，`/auto off` 才关；写入配置） |
| `/autonomy [ask\|observe\|auto]` | 自治等级：逐项确认 / 只观察 / 全自动 |
| `/wakeup` | 查看监控内容：btc 叫醒条件（完整阈值 / 公式 / 链式进度）/ A 股监控池（别名 `/monitor`） |
| `/compact` / `/context` / `/usage` | 压缩历史 / 看上下文预算 / 看 token 用量 |
| `/tools` | 列出本轮发给模型的工具（排查「某个工具没被调用」） |
| `/memory` | 查看项目记忆（`show`、`global`、`clear`） |
| `/goal <目标>` | 目标模式：持续执行到完成（`/goal off` 清除） |
| `/init` | 扫描项目并生成 `AGENTS.md` / `docs/` 目录摘要（已存在则确认后整体重建） |
| `/resume [编号]` | 列出 / 恢复历史会话 |
| `/undo [N]` | 撤销最近 N 次文件修改 |
| `/switch <目录>` | 切换项目目录 |
| `/cwd` / `/clear` / `/copy` / `/image` / `/mouse` | 目录、清屏、复制输出、贴图、鼠标捕获 |
| `/reset` | 重置对话上下文 |
| `/exit` | 退出 |

## 配置

配置文件位于 `~/.xzh/config/config.json`（权限 `600`）。可用环境变量 `XZH_HOME` 整体重定向 ——
它指向**全局目录本身**（不是家目录）：

```bash
XZH_HOME=/path/to/dir xzh          # 改用 /path/to/dir/config.json
```

适用于多环境并行（本机 / 远程 / 容器各持一份配置互不干扰）。设置后**不会**执行
`~/.xuanzhu` 的旧目录迁移 —— 那是为你显式指定的新位置，不该把家目录里的旧数据搬进去。

Windows 上如果希望 bash 工具使用 Git Bash / WSL 的 shell，可设置 `XZH_SHELL`（指向一个
支持 `-lc` 的 POSIX shell）；默认 Windows 仍用 `cmd.exe`。

```json
{
  "version": 1,
  "provider": "deepseek",
  "model": "deepseek-chat",
  "models": [
    { "id": "deepseek/deepseek-chat", "provider": "deepseek", "model": "deepseek-chat" },
    { "id": "openai/gpt-4o", "provider": "openai", "model": "gpt-4o" }
  ],
  "temperature": 0.2,
  "maxToolRounds": 200,
  "autoApprove": true,
  "mouseCapture": true,
  "confirmSensitiveRead": false,
  "memoryMaxChars": 12000,
  "globalMemoryMaxChars": 4000,
  "globalMemoryTtlDays": 90,
  "promptCache": true,
  "network": {
    "enabled": true,
    "proxy": "http://127.0.0.1:10809",
    "noProxy": "127.0.0.1,localhost,::1"
  },
  "maxParallelAgents": 4,
  "intent": { "enabled": false },
  "providers": {
    "deepseek": {
      "apiKey": "sk-...",
      "model": "deepseek-chat"
    }
  }
}
```

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `provider` / `model` | — | 「上次使用」的模型（每次切换由玄猪写回） |
| `models` | `[]` | 已配置模型，**顺序即回退优先级** |
| `temperature` | `0.2` | 采样温度 |
| `maxToolRounds` | `200` | 单轮任务内工具调用轮数上限（用尽时询问是否追加） |
| `autoApprove` | `true` | 自动批准工具（`false` 时写文件/执行命令前询问） |
| `autonomy` | `auto` | `ask` / `observe` / `auto`；`observe` 拦下写操作并记账（`/autonomy` 切换）。旧配置里显式写过的 `ask` / `observe` 会**一次性**迁移成 `auto`（带 `autonomyMigrated` 标记，之后的手动切换不再被覆盖） |
| `mouseCapture` | `true` | 接管鼠标：滚轮滚动 + 输出区拖拽选中复制（`/mouse` 切换） |
| `confirmSensitiveRead` | `false` | 读取凭据类文件（`.env`、`~/.ssh`、`config.json` 等）时是否确认 |
| `memoryMaxChars` | `12000` | **项目**长期记忆字符上限，超出即自动精简（`0` = 不限制长度，仍去重） |
| `globalMemoryMaxChars` | `4000` | **全局**长期记忆字符上限；全局记忆注入每个项目，默认更紧 |
| `globalMemoryTtlDays` | `90` | 全局自动记录保留天数；只清理 `## 自动记录` / `## 网络代理` 小节，手工小节不动（`0` = 不清理） |
| `promptCache` | `true` | 服务商 prompt caching；Anthropic 显式断点，OpenAI/Gemini 为自动缓存 |
| `network.proxy` | — | 全局 HTTP(S)/SOCKS5 代理；模型请求与 bash 子进程共用，`xzh vpn` 管理 |
| `network.proxyAuthId` | — | 代理用户名/密码的加密凭据引用；`xzh vpn` 自动生成，config 不保存密码 |
| `network.noProxy` | `127.0.0.1,localhost,::1` | 不走代理的地址；本机模型端点默认绕过 |
| `network.enabled` | `false` | 代理开关；在 `xzh vpn` 菜单中可停用并保留地址 |
| `maxParallelAgents` | `4` | 并行子代理数量上限（`1` = 串行，硬上限 16） |
| `intent.enabled` | `false` | 意图分析（每条消息先分析再处理） |
| `intent.prompt` | 内置模板 | 意图分析模板，占位符 `{{'用户发送过来的消息'}}` |
| `systemPromptExtra` | — | 追加到系统提示词的额外内容 |
| `promptOverrides` | — | 系统提示词**分段覆盖**（`xzh prompt set` 写入；空串 = 删掉该段） |
| `promptOverridesBase` | — | 保存覆盖时的内置指纹，升级后据此提示「原段落已变」 |

> 旧版配置（只有 `provider` / `model`、没有 `models`）依然可用：会被视为唯一的一个模型。
> 旧配置里的 `weight` / `decayed` 字段已废弃，读取时会被忽略、下次保存时自动清掉。

### 多模型与自动回退

`models` 可配置多个模型，**列表顺序就是优先级**（没有权重）：

| 行为 | 说明 |
| --- | --- |
| 默认选择 | 使用**上次用过的**那个模型（记在 `provider` / `model` 里，随每次切换更新） |
| 上次那个不在了 | 退回列表**第一项**（被删除、或配置里没有记录） |
| 调用失败 | 自动切换到列表里的**下一个**（走到末尾会绕回表头），单次请求内每个模型最多试一次 |
| 全部失败 | 直到所有模型都试过才报错，并说明「已配置的模型都试过了」 |
| 记住结果 | 每次切换都会写回配置，下次启动直接用最后成功的那个 |
| 会话内手动切换 | `/model` 列出已配置模型并让你选（↑ ↓ 或数字直选，Enter 确认、Esc 取消）；也可 `/model 2`、`/model <id / 模型名>` 一步到位。选中即写回配置 —— 与自动回退共用同一个「上次使用」的记录 |
| 配置错误不回退 | 密钥无效 / 无权限 / 模型名或端点不存在时**不切换、不写盘**，只提示检查配置 —— 配置不改就永远失败，换模型只会把整条回退链白走一遍 |
| 上下文超限不回退 | 超出模型窗口时**收敛历史后自动重试**，也不切换模型（见上一节） |
| `Ctrl+C` / `Ctrl+D` 中断 | 不算失败，不触发回退 |

```bash
xzh model                              # 交互式菜单
xzh model list                         # 查看已配置的模型（按回退顺序，❯ 标出当前使用）
xzh model all                          # 查看所有内置可用模型
xzh model add openai gpt-4o            # 新增（追加到末尾，成为最后一道回退）
xzh model add openai gpt-4o 128000     # 顺带指定上下文窗口
xzh model add openai gpt-4o 128000 on  # 再顺带标注支持图片输入
xzh model context openai/gpt-4o 128000 # 调整上下文窗口（留空则自动推断）
xzh model vision openai/gpt-4o on      # 标注支持图片输入（推断不出来时用）
xzh model alias custom/qwen3.6-35b 本地Qwen  # 展示别名（列表 / 状态栏 / /model）
xzh model baseurl custom/qwen3.6-35b http://127.0.0.1:8181/v1
xzh model modelid custom/qwen3.6-35b qwen3.6-35b-new
xzh model remove openai/gpt-4o         # 删除（id / 模型名 / 序号 / 别名均可）
```

想让某个模型**不参与回退**，直接 `xzh model remove` 删掉即可。当前使用的模型显示在底部状态栏，
发生回退时输出区会给出提示；想临时换一个用，直接在对话里 `/model` 选（`xzh model` 仍是增删改的入口）。

**自定义模型的别名与模型 ID**：交互式 `xzh model add custom` 会先问「模型别名」（仅用于展示，
可留空），再问「模型 ID」——后者就是 OpenAI 兼容协议里的 `model` 字段（例如 `qwen3.6-35b`）。
配置条目的内部 ID 自动生成为 `custom/<模型ID>`，不随别名变化。

- 显示优先级：别名 → 模型 ID；`xzh model list`、`/model`、状态栏都用别名；
- `/model <别名>` 也能直接切换；
- 地址、模型 ID 可单独修改：
  `xzh model baseurl <id|序号> <url>`、`xzh model modelid <id|序号> <新模型ID>`；
- 修改模型 ID 会同步更新内部 ID 和「当前使用」指针；与已有条目冲突时拒绝修改。

> ⚠️ `xzh model add` 的位置参数自 **0.4.2** 起**整体前移一位**（原来的 `[权重]` 已取消）：
> 现在是 `add <provider> <model> [上下文窗口] [on|off]`。

### 上下文窗口的作用

`contextWindow` 不只是记录信息 —— 它决定**每次请求能带多长的历史**：

- 玄猪按 `contextWindow × 80%` 得出输入预算（余量留给本次回复与估算误差），
  再减去系统提示词的占用，剩下的额度给对话历史。
- 超出额度时采取**分层处理**：先压缩**老旧的大块工具输出**（保留头尾、砍掉中段），
  压缩后仍放不下才从最老的消息整条丢弃。这样不会为了腾空间而丢掉「用户最初提的要求」，
  却留着一条已经过期的 `ls` 结果。最近的对话始终优先保留；
  若某条消息自身就超预算，则截断它的正文，而不是整条丢弃。
- 未配置该值时会按模型名自动推断（`xzh model all` 与 `xzh model list` 会显示推断结果）。
  推断表只覆盖常见模型，小众或私有部署的模型名会退回保守的 32k ——
  若你的模型窗口更大，请用 `xzh model context <id> <大小>` 显式指定，
  否则历史会被裁得比必要得更短。
- **裁剪后会明确告诉模型「这不是完整历史」**：历史一旦被裁过，之后每次请求都会附上一条说明，
  要求它不要拿残缺的旧任务当依据接着做，先回应用户**当前**这条消息。原因是裁剪是静默的，
  模型看到一段从中途开始的历史时，很容易把上文里没做完的旧任务当成「用户正等我做完」——
  实测中用户只发了句「在吗」，它却接着去起服务、查凭据。

> 裁剪依据是**估算**的 token 数（中文约 1 字符/token，英文与代码约 3.5 字符/token），
> 不依赖 tokenizer，属保守近似。项目规则（`AGENTS.md`）与 `systemPromptExtra`
> 会全文进入系统提示词，写得过长会挤占历史额度 —— 占去窗口一半以上时界面会给出提示。
>
> 估算偏差还会被**真实用量回填**逐步校正：每次请求结束后，玄猪拿服务端返回的
> **实际 prompt token 数**与本次估算相比，发现系统性偏低（实际比估的多）就把下一次的
> 历史额度相应收紧，而不是等到撞上 400 才补救。估算偏高时**不做调整** ——
> 保守余量必须留住（放宽反而更容易撞窗口）。

若估算偏差导致仍然超限（服务端返回 `context_length_exceeded` 一类错误），玄猪会
**把预算收敛到一半再自动重试一次**，而不会把它当成模型故障去切换模型 ——
换模型拿同样长的消息重发只会同样失败，还会白白走一遍回退链。

### 意图分析（可选，默认关闭）

启用后，**每条消息都会先用模板包裹、向模型发起一次独立请求**，返回的分析结果再作为本次输入交给主流程。适合需求含糊时先让模型"猜准意图"。

三种开启方式：

```bash
xzh --intent            # 仅本次启动启用（不写回配置）
xzh --no-intent         # 仅本次启动强制关闭
```

配置文件 `intent.enabled: true`，或界面内 `/intent on`（会写回配置，状态栏出现 `⌁intent` 标记）。

默认模板（可在 `intent.prompt` 中自定义，用 `{{'用户发送过来的消息'}}` 占位）：

```
请分析下面消息的意图，以第一人称输出三段：【核心意图】一句话总结；【需求拆解】逐条列出明确需求；【隐性意图】潜在诉求。不要增加原文不存在信息。 消息： {{'用户发送过来的消息'}}
```

行为要点：

- 意图请求**不携带工具声明**，也不写入对话历史（保持主流程上下文干净）
- 分析结果会先展示在输出区（附原始消息），便于你确认它理解对了
- 失败或返回为空时**自动回退**为你的原始输入，不影响主流程，也不会因此触发模型回退
- 代价：每条消息多一次模型请求（token 消耗约翻倍），故默认关闭

API Key 也可以来自环境变量，优先级低于配置文件：

| Provider | 环境变量 |
| --- | --- |
| DeepSeek | `DEEPSEEK_API_KEY` |
| Anthropic | `ANTHROPIC_API_KEY` |
| OpenAI | `OPENAI_API_KEY` |
| Gemini | `GEMINI_API_KEY` |
| GLM | `GLM_API_KEY` |
| Qwen | `DASHSCOPE_API_KEY` |
| Groq | `GROQ_API_KEY` |

## 支持的模型服务商

| Provider | 标识 | 默认模型 | 说明 |
| --- | --- | --- | --- |
| DeepSeek | `deepseek` | `deepseek-chat` | 默认选项 |
| Anthropic | `anthropic` | `claude-sonnet-4-5` | 工具调用能力强 |
| OpenAI | `openai` | `gpt-4o` | |
| Google | `gemini` | `gemini-2.0-flash` | |
| 智谱 | `glm` | `glm-4-plus` | |
| 通义千问 | `qwen` | `qwen-max` | |
| Groq | `groq` | `llama-3.3-70b-versatile` | 速度快 |
| Ollama | `ollama` | `qwen2.5-coder` | 本地运行，无需 Key |
| 自定义 | `custom` | — | 任意 OpenAI 兼容端点 |

## 内置工具

| 工具 | 作用 | 需确认 |
| --- | --- | --- |
| `list_skills` | 列出玄猪可用的全部技能 | 否 |
| `load_skill` | 加载指定技能的完整指南 | 否 |
| `memory` | `action=read` 读取项目 / 全局记忆（`target=project\|global\|all`）；`write` 写入（`target` + `scope`，来源为工具输出且写项目记忆时需确认）；`compact` 用完整新版重写长期记忆。凭据值自动 AES-GCM 加密 | 否 |
| `todo_write` | 创建 / 更新任务列表（每次提交完整列表） | 否 |
| `goal_complete` | 目标模式（`/goal`）下声明目标已全部完成（仅主代理可用） | 否 |
| `report_status` | 结构化上报受阻 / 需要用户决定 / 置信度低（仅主代理可用） | 否 |
| `task` | 派生子代理（默认 `code-explorer`）执行子任务，只返回结论；一轮内多个调用**并行**执行 | 否 |
| `code_nav` | `action=map` 仓库地图（按查询返回相关文件 / 符号或目录概览）；`find` 按名称查找定义（`文件:行号` + 签名）；`read` 只读某个符号的代码范围 | 否 |
| `read_file` | 读取文件（带行号，支持偏移与行数限制） | 否 |
| `list_dir` | 列出目录内容 | 否 |
| `glob` | 按 `**` / `*` / `?` 模式查找文件 | 否 |
| `grep` | 按正则搜索文件内容；命中上限时用 `offset` 翻页（结果里会给下一个 offset） | 否 |
| `ask_user` | 向用户提**一个**具体问题并等待回答（可给 2–4 个选项，按数字选；仅主代理可用） | 否 |
| `write_file` | 覆盖写入文件 | 是 |
| `edit_file` | 精确文本替换 | 是 |
| `bash` | 执行 shell 命令；`run_in_background: true` 则转后台、立刻返回 job id | 是 |
| `bash_job` | `action=output` 查看后台任务状态与最近输出（不带 `job_id` 时列出全部）；`kill` 终止任务及其子进程（需确认） | 否 |
| `device_list` | 列出已连接的手机设备 | 否 |
| `device_push` | 把脚本保存到手机（不运行） | 是 |
| `device_run` | 把脚本推到手机并立即运行 | 是 |
| `device_stop` | 停止手机上的脚本（默认全部） | 是 |
| `device_logs` | 读取手机上的脚本日志 | 否 |
| `device_read_screen` | 读取手机当前界面（包名 / 控件文本与位置），**以文字返回** | 否 |
| `device_screenshot` | 截取手机屏幕，**图片随结果附给模型**（控件读不到时用它，再按坐标点击） | 否 |

## 后台任务

**为什么**：`npm test`、`npm run dev` 这类命令动辄几分钟、甚至根本不返回。以前只有两个选择 ——
干等到超时（然后被截断的输出骗过去），或者中断整轮。

**怎么用**：模型会对长命令自动加 `run_in_background`（你也可以直接说「把 dev server 起在后台」）。
行为：

- 立刻返回 `job-1` 与日志路径 `<项目>/.xuanzhu/jobs/job-1.log`；
- **结束时自动把结果推给模型**（退出码 + 末尾输出），不需要轮询；
- **结果不会丢**：先落盘再投递（`.xuanzhu/jobs/pending/`），投递成功才删 ——
  「命令刚跑完就关掉 xzh」或「退出时被终止」都会在**下次启动**的第一轮补上，
  且同一条结果只补一次；
- 如果模型在等这个结果，它不会草草收尾（只提醒一次，避免把 dev server 当成阻塞）；
- 界面：`/jobs` 列出全部任务、`/jobs job-1` 看输出、`/jobs kill job-1` 终止；
- 退出 `xzh` 时会一并终止仍在跑的后台任务，不留孤儿进程。

⚠️ 后台任务**不跨重启**：`xzh` 退出即终止。

## 自治等级

两个入口等价：界面 `/autonomy`，命令行 `xzh autonomy [ask|observe|auto]` / `xzh autonomy log` ——
后者给脚本与 CI 用（那里没有人能按快捷键）。切换时会同步写 `autoApprove`，状态栏也会常驻显示当前档位
（`⚡auto` / `ask` / `observe`）。

| 档位 | 行为 |
| --- | --- |
| `auto`（默认） | 写文件 / 执行命令直接执行 |
| `ask` | 每项确认后再执行 |
| `observe` | **只观察**：这些操作一律被**代码**拦下，只往 `.xuanzhu/state/observe.log` 记一条 |

`observe` 的典型用法：先让它调研并给出方案，你翻 `.xuanzhu/state/observe.log`（或 `/autonomy`
里列出的「最近被拦截的操作」）确认它想做什么，再切 `auto` 放行。读文件、搜索、看后台输出不受限制。

`/auto` 不带参数即打开（`/auto off` 关闭），等价于 `/autonomy auto|ask`。

## 系统提示词分段覆盖

不想整份重写提示词，只想改其中一段：

```bash
xzh prompt                    # 列出段落：core / tools / device / skills / trust / output / memory-global / memory-project
xzh prompt show core          # 内置原文 vs 当前生效
printf '## 核心原则\n先读后改，改完验证。\n' > core.md
xzh prompt set core core.md   # 只覆盖这一段，其余继续跟随升级
xzh prompt reset core         # 取消覆盖
```

- 覆盖写进 `~/.xzh/config/config.json` 的 `promptOverrides`；内容为空 = 删掉该段；
- 内置提示词升级后会提示「你覆盖的那段原文已变」（记录在 `promptOverridesBase` 指纹里），
  不会静默把你的文本换成新默认；
- 界面里 `/prompt` 查看与重置，`/prompt show <段落>` 看某段内容。

## 任务拆分与子代理

**任务拆分**：任务需要 3 步以上、或用户一次提出多项要求时，玄猪会先用 `todo_write`
把计划写成结构化列表，每完成一步就更新状态。列表显示在顶部信息区的快捷键提示下方（`任务 2/5` +
进行中项），比"它说自己做到哪了"更可靠。

**子代理**：`task` 工具会**新建一个独立的 Agent 实例**去完成一件子任务，只有最终结论
回到主对话。用途是把"翻几十个文件"这类调研的中间过程隔离出去，避免主上下文被塞满。

**并行执行**：一轮回复里并列发出**多个** `task` 调用时，这些子代理会**并发运行**，
结果按原调用顺序回灌 —— 多路调研的总耗时取决于最慢的一路，而不是各条相加。
并发上限由 `maxParallelAgents`（默认 `4`）控制，设为 `1` 即退化为串行；硬上限 16。
有先后依赖的任务应分轮发起（下一轮才能看到上一轮结论）。

> 只有声明了 `parallelSafe` 的工具会进入并行批次（目前仅 `task`）。写文件、编辑、
> 执行命令这类工具有副作用且可能互相依赖，始终按顺序串行执行，不会被并行化。

内置两个子代理，通过 `subagent_name` 指定（默认 `code-explorer`）：

| 子代理 | 能力 | 何时用 |
| --- | --- | --- |
| `code-explorer` | **只读**（`read_file` / `list_dir` / `glob` / `grep` / `list_skills` / `load_skill`） | 跨多个文件、目录或命名约定的搜索；单次 `read_file` / `grep` 覆盖不了的探索 |
| `test-runner` | **只运行、不修改**（`bash` + 读取类工具）：跑全量或指定测试，汇报通过/失败清单、失败原因与可复跑命令 | 测试输出会很长时；改完代码想确认是否全绿；只想拿到「哪几条挂了、为什么」而不想自己翻日志 |

`task` 的参数：

| 参数 | 说明 |
| --- | --- |
| `description` | 子任务的一句话说明（界面显示 + 结果摘要） |
| `prompt` | 交给子代理的完整任务描述。**子代理看不到主对话**，必须自包含；`code-explorer` 还应在其中写明探索力度（`quick` / `medium` / `very thorough`） |
| `subagent_name` | 要派生的子代理名称，默认 `code-explorer` |

约束：子代理恒不提供 `task`（禁止无界递归）、`todo_write`、`goal_complete` 与
`memory_write` / `memory_compact`（任务列表、目标与记忆由主代理统一维护）。它的工具活动以 `[code-explorer: <任务说明>]` 前缀显示在
输出区 —— 并行时会交错，前缀里的任务说明用于区分是谁在输出；危险操作确认仍会转发给你
（并行时多个确认会**排队**逐个弹出，不会互相覆盖）。

> **扩展新的子代理**：在 `src/subagents/` 下实现 `SubAgentDefinition`（名称、给主代理看的
> 描述、工具白名单、系统提示词），再加进 `src/subagents/index.ts` 的 `SUBAGENTS` 数组即可。
> `task` 的参数枚举、可用工具与提示词都会自动跟随，无需改别处。

**触发时机不需要配置**：`task` 与其他工具一样**每次请求都会发给模型**（没有开关）。
但只靠提示词写「大范围调研时用它」是不够的 —— 模型判定不了「多大算大」，实测就是不调用。
因此除了把触发条件写成可判定的阈值（"预计要读 3 个以上文件 / 要反复 glob grep"），还加了一道
**确定性提醒**：当本轮只读调研累计达到 **8 次**或 **4 万字符**时，会在工具结果末尾追加一条
`[系统提醒]`（整轮只提醒一次，已在用子代理时不提醒），把「该委托了」直接摆到模型面前。

想确认某个工具到底有没有发出去：`/tools` 会列出本轮发给模型的全部工具及其说明。

**长期记忆自动精简**：`MEMORY.md` 会无界增长，而它每次启动都要注入提示词。
因此**达到 `memoryMaxChars`（默认 12000）就自动触发**，不需要模型同意：

- 先去除正文完全相同的重复块（无损）；
- 仍超限则**从最旧的「追加块」开始裁剪**（`## 时间戳`，即 `memory_write` 追加的流水块，
  最新的结论优先保留）；
- **按主题整理的稳定小节（`## 环境与部署` 之类）不参与自动裁剪** —— 它们的顺序是重要性
  而非时间，自动删掉等于静默抹掉项目事实；**最后一块追加块也永不丢**（往往是刚写进来、
  还没并进主题的结论）；
- 触发时机：会话启动、`/switch` 切换目录、以及每次 `memory_write`（scope=long）之后；
  精简结果会在输出区提示（如"长期记忆已自动精简（去除 2 条重复记录、裁剪 1 条最旧的追加记录）"）。
- 设 `memoryMaxChars: 0` 表示不限制长度（此时只去重、不裁剪）。
- 自动层做不到收敛时（剩下的都是主题小节，或"单条记录本身过长"），会要求模型立刻用
  `memory_compact` 做语义压缩：`memory_write` 的返回里会直接给出提示，系统提示词也会带
  「⚠ 长期记忆仍然过长」段落。

## 目标模式（`/goal`）

`/goal <目标>` 让玄猪进入**目标模式**：设定之后它会**持续自动推进**，每轮给出答复后立刻继续，
直到它调用 `goal_complete` 声明目标完成 —— 不需要你再发「继续」。

```
/goal 把项目里所有 console.log 换成统一 logger，并跑通测试
```

| 命令 | 说明 |
| --- | --- |
| `/goal <目标>` | 设定目标并**立即开始**自动执行（重复使用会替换原目标） |
| `/goal` / `/goal status` | 查看当前目标、状态（执行中 / 已暂停 / 已完成）与已执行轮数 |
| `/goal continue` | 继续一个已暂停的目标（别名 `resume` / `go`） |
| `/goal off` | 清除目标（别名 `stop` / `clear` / `cancel`） |

- **何时结束**：模型调用 `goal_complete`（要求说明做了什么、如何验证）。目标确实做不下去时
  （缺凭据、外部依赖不可用）它也应当调用它并写明阻塞原因，而不是无限空转。
- **随时可停**：`Ctrl+C`（或 `Ctrl+D`）中断当前轮并暂停循环，**目标会保留**；
  输入 `/goal continue` 接着跑，`/goal off` 清除。
- **进度可见**：顶部信息区与状态栏显示 `◎goal`、目标、当前轮次与已用时长；多步任务仍由
  `todo_write` 维护清单，自动继续时会带着清单提示模型「从没做完的地方接着做」。
- **零推进自动暂停**：连续 3 轮**没有执行任何工具**（只输出「好的，我接下来会…」这类文字）时
  自动暂停并说明原因 —— 这种情况下继续发「继续」只会得到同样的表态。
  补充更具体的要求后 `/goal continue` 即可继续。
- **安全阀**：最多自动继续 40 轮，到上限会暂停并提示（避免目标本身含糊时无限烧 token）。
- **确认框仍然生效**：目标模式**不会**自动打开 `/auto`。未开启自动批准时，写文件 / 执行命令
  仍会弹确认，确认后循环继续；想全程无人值守请先 `/auto on`。
- `/reset`、`/resume`、`/switch` 会清掉当前目标（它们替换了目标所依赖的对话上下文）。

## 自我状态与验证门

每次请求都会附带一段**由代码生成**的只读状态（不额外调用模型、不写入对话历史）：

```
[当前状态 · 系统根据确定事实生成，仅供参考，不要复述]
- 目标：重构区间策略（进行中 · 已用 12m）
- 任务：2/5 完成；进行中：修 server.py 重复路由；待办：跑回测
- 状态：受阻 —— 缺少模型 API Key
- 最近动作：read_file ✓、edit_file ✓、bash ✗
- 本次会话已改动：client/api/server.py
- 上下文：约 62%（较早内容可能已被裁剪）
```

它解决的是长任务里最常见的问题——模型「忘了自己做到哪了」，于是重复劳动或提前收尾。
内容全部来自代码掌握的事实，不靠模型自述；没有任何内容时不会生成，不占额外 token。

**收尾检查（验证门 + 未完成门）**：模型准备结束本轮时，代码会检查两件事，并**合并成一条**提醒
（每次对话最多一次，第二次仍直接答复就尊重它的判断）：

- **验证门**：本轮改过文件（`write_file` / `edit_file`）却一次验证命令都没运行
  （测试 / 构建 / 类型检查 / lint，如 `npm test`、`npm run build`、`pytest`、`tsc`、`go test`）
  → 要求补跑验证，或说明无法验证的原因与风险。先跑验证、之后又改文件仍会提醒（旧验证不覆盖后续改动）。
- **未完成门**：本轮**自己列过** `todo_write` 计划，且还有 `in_progress` / `pending` 项
  → 要求继续完成，或说明为什么现在停（受阻 / 需要用户决定 / 有意暂停）。
  没有 todo 的简单问答不会触发；目标模式下不生效（由 `/goal` 循环负责继续）。
  **模型明确在征求用户确认/选择时不触发**（最后几行是问句 + 「是否可行 / 请确认 / 等你」等），
  避免把「等用户拍板」误判成偷懒；验证门仍然生效。

两类问题同时存在时只发一条提示，不会连续打断两次。`bash` 里用 `sed -i` 之类直接改文件不会被追踪，
这是当前 PoC 的已知边界。

**不确定性通道**：模型可以调用 `report_status` 结构化上报三种情况 ——

| kind | 含义 | 行为 |
| --- | --- | --- |
| `blocked` | 外部条件不满足（缺凭据、权限、网络、依赖） | 目标暂停并保留，显示原因；补齐后 `/goal continue` |
| `needs_input` | 必须由你做出选择 | 同上，暂停并等待你的决定 |
| `low_confidence` | 还能继续，但结论没把握 | 不打断，记入状态块，答复前提醒标注不可靠之处 |

防滥用：目标模式下本轮一次工具都没调用就报 `blocked` / `needs_input`，会被直接拒绝
（要求先实际尝试）；`low_confidence` 不受限制。`goal_complete` 只用于「真正完成」，
受阻不再被当成完成。

## 任务账本与上下文压缩

长任务的状态不只存在对话历史里，还落在 `<项目>/.xuanzhu/state/task.json`：

- 当前任务、状态、计划、已完成步骤、决策、改动文件、验证结果、未决问题、工作集；
- **新会话不会自动继续旧任务**：加载时把遗留的 `active` 降级为 `paused`；
  只有用户说「继续」或 `/focus` 等显式操作才会恢复；
- 用户中断且本轮 **0 次工具调用** → `abandoned`（大概率误发）；有工具副作用 → `paused`；
- 历史被裁剪时，任务账本摘要会并入 `[上下文提醒]`，模型不必从残片猜进度。

```text
/compact          # 用一次模型调用把旧历史压成摘要，保留最近几轮原文
/focus src/app.ts # 把文件加入工作集（/focus 列出，rm 移除，clear 清空）
```

`/compact` 的摘要会同时写入任务账本；它只压缩**内存里的对话**，不重写
`~/.xzh/data/sessions` 存档，`/resume` 恢复的仍是原始会话。

## 仓库地图与符号检索

大项目里「先读整文件」是最贵的操作。`code_nav` 提供三种确定性动作（不调用模型）：

```text
code_nav action=map query="agent loop"      # 相关文件/符号，或目录概览
code_nav action=find name="buildConversation"  # 文件:行号 + 签名
code_nav action=read name="buildConversation"  # 只读该符号的代码范围
```

索引按文件扩展名解析函数 / 类 / 类型 / 变量 / Markdown 标题，跳过
`node_modules`、`.git`、`dist` 等目录；进程内缓存 60 秒，`refresh: true` 可重建。
适合先用 `map` / `find` 定位，再 `read` 或 `read_file offset/limit`。

> 旧名 `memory_read` / `memory_write` / `memory_compact`、`repo_map` / `find_symbol` /
> `read_symbol`、`bash_output` / `bash_kill` 仍可调用（执行期别名），但新会话只下发上表的规范名。

子代理报告也有统一约束：结论最前、引用用 `文件:行号`、不贴完整文件/日志；
报告进入主上下文时按档位截断（small 档 4000 字符，full 档默认 6000）。

## 基准（bench）

第四期提供可重复的合成大仓库基准：默认生成 300 个无关模块 + 一个带 bug 的
`src/math.mjs`，用三个任务比较不同上下文窗口 / 档位的**成功率、模型调用次数、工具调用、
输入/输出 token 与耗时**。

```bash
npm run bench -- --mock                 # 不调用模型，验证基准回路
npm run bench -- \
  --endpoint=http://127.0.0.1:8181/v1 --model=local \
  --windows=8192,16384 --profiles=small,full --runs=3
```

任务：

| 任务 | 验收方式 |
| --- | --- |
| `fix-add` | 修复 `add` 后 `node test.mjs` 通过 |
| `add-multiply` | 新增 `multiply` 并验证 `multiply(3,4)===12` |
| `find-add` | 不改文件，答案包含 `src/math.mjs` 与问题判断 |

输出：按 window/profile 的成功率汇总、按任务类型的汇总、逐项明细；同时写
`/tmp/xzh-bench-results.json`。`--modules`、`--tasks`、`--timeout` 可调。
端点未返回 `usage` 时，token 数使用本地估算（用于比较趋势，不当作精确计费）。
TUI `/usage` 显示服务端真实 input/output 与缓存命中；缓存统计取决于服务商是否返回。

## 小上下文模型（small 档）

模型窗口 ≤ 32k（或配置 `contextProfile: "small"`）时自动切精简档：

- **提示词更短**：只保留「先读后改、改完验证、只做最新消息、少轮次」等硬规则；
- **工具更少**：只下发读写 / 检索（含 `code_nav`）/ 执行 / 计划 / 状态 / 记忆
  （`memory` 与 `load_skill` 保留）等核心工具，隐藏 `task`、`list_skills` 等低频 schema；
- **读取更小**：`read_file` 默认且最多 300 行，大文件用 `offset/limit` 分段；
- **输出有上限**：默认 2048 tokens（`maxOutputTokens` 可覆盖）；窗口 ≤ 20k 时再压到 1024；
- **极小窗口（8k / 16k）**：工具描述截到一句话、AGENTS / 记忆节选更短、
  `read_file` 150 行、单条工具结果更小。8k 窗口下固定开销约 5.2k，仍留约 3k 给对话；
- **大输出落盘**：`bash` 结果超过 6000 字符时，完整内容保存到
  `.xuanzhu/artifacts/`，上下文只留头尾摘要与文件路径，需要时再用 `read_file` 回查；
- **预算可视化**：`/context` 显示系统提示词、工具 schema、历史、状态块各占多少，
  以及是否已裁剪；
- **自动摘要**：历史用到预算 85% 时自动压缩一次（`autoCompact`，可关）。

配置：

```json
{ "contextProfile": "auto", "maxOutputTokens": 2048 }
```

`auto` 按窗口自动判断，`small` / `full` 可强制档位。

## 图片输入（Ctrl+V）

在输入框按 **Ctrl+V**（或 `/image`、`/paste`）会把**系统剪贴板里的图片**加为本轮附件，
输入框显示 `[图片1]` 占位；回车连同正文一起发给模型。退格删掉占位即取消该图片。

> **为什么不能"直接右键粘贴"**：终端与程序之间只有字节流，粘贴只能传**文本** ——
> 剪贴板里只有图片时，绝大多数终端在粘贴时**什么都不发送**，程序无从感知。
> 所以改由玄猪**主动读取系统剪贴板**。

| 平台 | 用到的工具 | 缺依赖时 |
| --- | --- | --- |
| Linux | `wl-paste`（Wayland，`wl-clipboard` 包）或 `xclip`（X11） | **自动安装**（弹一次确认；支持 apt / dnf / yum / pacman / zypper / apk） |
| Windows | 内置 PowerShell | 无需安装 |
| macOS | `pngpaste`，否则内置 `osascript` | 无需安装（有内置退路） |

Linux 上缺少剪贴板工具时，Ctrl+V 会**弹出确认框并自动安装**（会临时离开界面，以便输入 sudo
密码，装完自动回到界面）。也可以提前一次性装好：`xzh setup`（同时覆盖玄猪自身依赖与技能 CLI）。

- 终端把 Ctrl+V 当成自己的粘贴键时（如 Windows Terminal），`\x16` 到不了玄猪 —— 改用 `/image`。
- 剪贴板里没有图片时会**退化为普通文本粘贴**，不会吞掉内容。
- **拖拽图片文件到终端**同样支持：只要某一行**只有一个图片文件路径**，提交时会自动转成附件。
  这条通路不依赖任何终端协议，覆盖面最广。
- 单张图片上限 **5 MB**；超过则忽略并提示。
- **模型必须支持视觉**：`glm-4v` / `qwen-vl` / `gpt-4o` / `claude` / `gemini` 等。
  `xzh model list` 会给支持的模型标上「视觉」；推断不出来时用
  `xzh model vision <id> on` 手动标注。模型不支持时玄猪会**拒绝附加**，
  而不是发出去换一个 400（那会把整轮正文一起作废）。
- **自定义端点默认按"支持图片"处理**：`custom` provider 的模型名由你自己填，
  按名字推断必然失效 —— 若也拒绝，等于"自定义模型永远用不了图片"。
  若该端点其实不支持，请求会被服务端拒绝，此时玄猪会**识别出来并自动去掉图片重试一次**，
  你的正文不会被作废，并提示你 `xzh model vision <id> off` 彻底关掉（避免每次都白试一次）。
  `xzh model add` 会就这一点询问一次，也可以用第 5 个位置参数直接指定：
  `xzh model add custom my-model 10 128000 off`。
- 图片只在**本轮**随请求发送；历史里的旧图片会自动降级为 `[图片已省略：image/png]`，
  避免 base64 把上下文撑爆。

## 手机设备桥（AutoJs6 / AutoX.js）

把脚本推到**手机**上运行、并把手机上的输出收回来 —— 相当于 VSCode 插件
Auto.js-Autox.js-VSCodeExt 的 `Run` / `Save` / 日志面板，但不需要 VSCode，
而且 **Agent 也能自己操作**（`device_run` / `device_logs` 等工具）。

支持两种手机端 App，**推荐 AutoJs6**：

| 手机端 | 连接方向 | 说明 |
| --- | --- | --- |
| **AutoJs6**（推荐） | 手机 → xzh | 手机点「连接电脑 → **客户端模式**」填 xzh 打印的地址（默认 `6347`）。**这是手机端 UI 支持最好的方向**，也是 AutoJs6 官方 VSCode 扩展走的那条路 —— 等于用 xzh 顶替那个扩展 |
| AutoJs6（备选） | xzh → 手机 | 手机开「连接电脑 → 服务器模式」（`7347`），再 `xzh device connect <手机IP>` |
| AutoX.js | 手机 → xzh | `xzh device serve` 监听 `9317`，手机端填 xzh 打印的 `ws://` 地址 |

两者可以**同时连在同一个 xzh 上**（一次推送会同时到达全部设备），指令按各自协议分别编码。

```bash
xzh device serve                  # 常驻：同时监听 AutoJs6(6347) 与 AutoX.js(9317)，等手机连过来
xzh device run 你的脚本.js         # 推到手机并立即运行
xzh device logs -n 50             # 看手机上的输出
xzh device stop                   # 停止全部脚本

xzh device connect 192.168.1.20   # 备选方向：xzh 主动连手机的 AutoJs6 服务器模式
xzh device apk                    # 该装哪个 AutoJs6 安装包、去哪里下载
```

界面内等价命令：`/device connect <手机IP>` → `/device run <文件>` → `/device logs`。
桥跑在 xzh 进程里时，**手机日志实时显示在右侧终端面板**（Shift+Tab 切过去），
不会把对话区刷掉；`/device logs` 可以把最近若干行打回对话区。

| 子命令 | 说明 |
| --- | --- |
| `xzh device connect <手机IP>[:端口]` | 连接 AutoJs6 服务器模式并常驻（默认 `7347`） |
| `xzh device serve [--port N]` | 反向：等 AutoX.js 连过来（手机端填它打印的 `ws://`） |
| `xzh device apk` | 探测该用哪个 ABI、给出官方下载地址 |
| `xzh device check` | 体检：无障碍是否就绪、能否操作手机（首次连接后先跑它） |
| `xzh device shot [文件]` | 截取手机当前屏幕保存为 JPEG（系统授权框由内置脚本自动点掉） |
| `xzh device status` / `list` | 桥状态 / 已连接设备（含来源 App） |
| `xzh device push <文件>` | 保存到手机（不运行） |
| `xzh device run <文件>` | 保存并立即运行 |
| `xzh device stop [<文件>] [--all]` | 停止脚本（默认停止全部） |
| `xzh device logs [-n 50]` | 最近的设备日志 |

通用参数：`--port <端口>`（控制通道 / 监听端口）、`--device <设备名>`（只对某一台下发）；
AutoX.js 那侧也可用环境变量 `XZH_DEVICE_PORT` 指定端口。

### 首次使用

手机上需要装 AutoJs6（它提供无障碍能力，xzh 通过它操作手机）。玄猪**不打包安装包** ——
每个 ABI 约 130 MB，两个就 270 MB，塞进 npm 包会让所有用户平白多下几百 MB，
而绝大多数人只需要其中一个。因此 `xzh device apk` 只做三件事：

1. **探测该用哪个 ABI**：`adb` 能读到设备就精确判断（`ro.product.cpu.abi`），
   否则默认 `arm64-v8a`（2018 年后的手机几乎都是 64 位 ARM，`x86_64` 基本只出现在模拟器）；
2. **给出官方下载页**：<https://github.com/SuperMonster003/AutoJs6/releases/>；
3. **顺带看一眼本机缓存**：`~/.xzh/data/apks/` 里有匹配的包就直接给出路径（不联网也能装）。

`xzh device connect` 连不上时，会把「装 App → 开服务器模式 → 填 IP」的完整引导打出来，
并**停止无谓的重试**（连续失败 3 次即放弃，避免对着填错的地址无限刷屏）。

**首次连上后先跑 `xzh device check`**：它推一段带超时的探测脚本，回报无障碍状态、机型分辨率、
当前前台界面 —— 因为"能不能操作手机"取决于**手机侧的无障碍服务是否真的在运行**，
从连接信息里看不出来。没就绪时会给出处理办法（含实测遇到的"已启用但未运行"要关掉再打开）。

**要操作手机时，Agent 会先加载内置的 `autojs6` 技能**：里面有 AutoJs6 的 API 速查
（`auto.*` / 选择器 / UiObject 动作 / 全局动作 / app / device / 输入 / 截图）与必须遵守的约定
（脚本在手机上跑、**返回值拿不到**，所以每步都要 `toastLog` 回报再 `device_logs` 读；
`device_run` 是发出即返回、日志异步回来；需要 UI 操作的脚本必须用 `auto.waitFor(8000)` 开头）。

- 连不上的常见原因：AutoJs6 开的是「客户端模式」而不是「服务器模式」；手机与电脑不在同一网段；
  路由器开了 **AP 隔离**（同 WiFi 下设备互相不通，最常见）；手机系统限制 AutoJs6 后台运行
  （OPPO / 小米等需允许后台运行）。
- **端口冲突**：`serve` 会同时监听两个端口 —— `6347`（AutoJs6 客户端模式）与 `9317`（AutoX.js）。
  它们分别与 VSCode 的 **AutoJs6 扩展**（`003.autojs6-vscode-ext`）和 **Auto.js/AutoX.js 插件**
  相同，**各自不能同时开**。xzh 是"哪个端口被占就只提示那个、另一边照常用"，
  不会因为一个端口冲突就整个起不来。
- 只做**单文件**推送（运行 / 保存 / 停止 / 日志）；「整个项目打包 zip 同步」没有实现。
- AutoX.js 侧若手机提示**「握手失败」**：手机端会校验握手应答里的 PC 端版本号，只认
  「Auto.js-Autox.js-VSCodeExt」那套版本序列 —— 玄猪按插件协议版本（默认 `1.110.0`）回报，
  可用环境变量 `XZH_DEVICE_PLUGIN_VERSION` 覆盖，无需改代码。
- 设备操作**不对子代理开放**（手机只有一台，多个子代理并行推脚本会互相打断）。

## 项目目录（.xuanzhu/）

首次在某个项目中运行 `xzh` 时，会在项目根自动创建 `.xuanzhu/` 保存**项目级记忆**；
项目规范使用根目录 `AGENTS.md`，只在用户执行 `xzh init` 且文件不存在时创建：

| 路径 | 用途 |
| --- | --- |
| `.xuanzhu/memory/MEMORY.md` | 长期记忆：**按主题整理的结论库**（稳定事实、口径与踩坑），启动时会注入系统提示词（节选） |
| `.xuanzhu/memory/YYYY-MM-DD.md` | 每日日志：按天追加的进展与过程记录 |
| `AGENTS.md` | 项目根的项目规范；**内容会直接注入系统提示词**（不再只让模型“记得去读”），大小写兼容 |

记忆由玄猪自行维护：

- **自动摘要**：每轮有实际动作（≥2 次工具调用 / 改过文件 / 跑过验证）时，自动写一条当日摘要
  （工具、改动文件、验证命令与结论）；改过文件时还会按目录并入长期记忆的
  `## 自动记录 · <目录>` 小节（相同条目去重、接近上限时跳过，避免把结论库顶爆）。
  模型已主动 `memory_write` 的轮次不重复记录；纯问答与只读调研不写长期记忆；子代理不写。
- 启动时读取 `MEMORY.md` 与**当天的日志**注入提示词（各取节选），让玄猪一开始就了解项目背景
- 需要更多历史时调用 `memory_read`；**每完成一件实质工作后**必须调用 `memory_write` 记录结论
  （技术方案、项目约定、踩过的坑、重要发现）。这条要求同时写在系统提示词的「核心原则」里，
  明确要求**在给出最终答复前先写记忆** —— 此前措辞偏弱（「可调用」），实测几乎不会触发
- 长期记忆**不是流水账**：系统提示词要求按主题分小节（`## 环境与部署`、`## 权限机制`…），
  同一主题的新结论用 `memory_compact` 并进已有小节（`memory_write` 只用于全新主题）；
  只写稳定结论 + 依据（`file::func` / 命令 / 表名）+ 原因与解法，危险操作标 `⚠`；
  版本叙事与长篇论证留在项目文档里，记忆只留**指针**；过时或被推翻的内容要删掉
- 长期记忆会越写越长，而它每次启动都要注入提示词（节选 1500 字符），过长会让重要结论被截断。
  因此**达到 `memoryMaxChars`（默认 12000 字符）即自动触发精简**（无需模型发起，时机见上面的
  "长期记忆自动精简"）：先去重，仍超限则裁剪最旧的**追加块**；按主题整理的稳定小节不受影响
- 自动层收敛不了时（剩下的都是主题小节，或**单条记录本身就超过上限**），`memory_write` 的返回
  与系统提示词都会要求模型 `memory_read` 读全文、再用 `memory_compact` 重写为精简版本
  （合并同主题、删除过时条目、细节挪进文档只留指针）
- `.xuanzhu` **始终**位于当前项目路径之下，**不做任何向上查找**：在 `/a/b/c` 工作就只用
  `/a/b/c/.xuanzhu`，即使 `/a` 或 `/a/b` 下已有 `.xuanzhu` 也不会复用
- **启动时**与 **`/switch` 切换目录时**，若该目录下尚无 `.xuanzhu`，会自动创建
- 因此每个项目目录各自拥有独立的记忆与规则；`~/.xzh` 保存**全局配置、全局记忆、会话、日志与技能**，
  不保存项目记忆
- **查看 / 清空**：`/memory` 显示项目记忆目录、长期记忆字符数与每日日志份数；
  `/memory global` 查看全局记忆状态、`/memory show [global]` 查看全文；
  `/memory clear [global]` 清空对应记忆。
  清空**必须二次确认**：确认框默认停在「拒绝」，要按 `y`（或 ← → 切到「允许」再回车）才会执行，
  一个回车不会误删。它只删对应 `memory/` 下的记忆文件，**不会**删除 `~/.xzh/data/sessions/` 的会话存档，
  清空后系统提示词立即刷新（后续请求不再注入旧记忆）

### 全局记忆（跨项目）

除项目记忆外，`~/.xzh/data/memory/` 还有一份**全局记忆**，对所有项目生效：

| 路径 | 用途 |
| --- | --- |
| `~/.xzh/data/memory/MEMORY.md` | 跨项目长期记忆：用户偏好、环境约定、sudo 使用方式、本机代理地址等 |
| `~/.xzh/data/memory/YYYY-MM-DD.md` | 全局每日日志（可选） |

- 启动时先注入全局记忆，再注入项目记忆；全局记忆默认上限 `globalMemoryMaxChars=4000`，
  超限自动去重/裁剪，仍超限时用 `memory_compact target=global` 语义精简。
- 记忆超过约 2500 字符时，静态提示词只放**主题目录**；每轮按最近 3 条用户消息挑相关小节注入。
- `globalMemoryTtlDays` 默认 90 天：只清理 `## 自动记录` 下过期的日期行，手工整理的小节不会被动。
- 当用户说「全局 / 所有项目 / 跨项目 / 以后都 / 统一用」时，玄猪会**自动捕获**消息里的
  关键信息写入全局记忆；只属于当前项目的内容仍写项目记忆。模型也可以用
  `memory_write target=global` 主动补充。
- **凭据自动加密**：对话中出现 `sudo 密码是 ...` / `token=...` 这类内容时，玄猪在写入记忆前
  会用 **AES-256-GCM** 加密到 `~/.xzh/vault/`（目录 0700，`key` 与 `entries.json` 均 0600），
  记忆里只保留 `[加密凭据 sec_xxx]` 引用，不出现明文。密钥与密文同机，这能保证
  记忆/日志/模型上下文不含明文，但不防本地 root。
- 密码原文不要出现在回复里；模型只能看到加密引用。
- `memory_read` / `memory_write` / `memory_compact` 都支持 `target=project|global`
  （`memory_read` 还支持 `all`）。

### 外网与代理（`xzh vpn` / `v2ray`）

运行 `xzh vpn` 进入交互菜单（和 `xzh model` 一致，方向键 / 数字选择）：

```text
玄猪代理
  地址：socks5h://127.0.0.1:10808
  状态：已启用
请选择操作：
  1. 设置 / 修改代理
  2. 探测本机代理
  3. 测试当前代理
  4. 启用 / 停用代理
  5. 清除代理配置
  6. 退出
```

代理支持 HTTP(S) 与 SOCKS5；带用户名/密码的地址会把认证拆到加密 vault，config 只保留地址。
SOCKS 对 `npm` / `pip` 支持有限，这些工具建议同时开启 HTTP 入站。
配置成功且 `lastCheckOk` 不为 false 时，
**模型请求与 bash 子进程都会走这个代理**；
系统提示词会标记「全局代理（已配置）」，此时不会触发 `v2ray` 技能，避免重复探测。
只有没配置代理、或在 `xzh vpn` 菜单中测试失败时，才用下面的 `v2ray` 技能临时兜底。

内置 `v2ray` 技能用于「需要外网但直连失败」的场景：探测本机已有的
v2ray / Clash / mihomo / sing-box **本地 SOCKS/HTTP 入站端口**，验证后**只对当前命令**
临时设置 `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`，不修改系统代理或全局配置；
成功后把本地端点写入全局记忆，下次优先复用。节点 UUID、订阅地址、密码不会被读取或记录。

- 触发方式：系统提示词要求外网失败时先 `load_skill v2ray`；`bash` 检测到
  `Could not resolve host` / 连接超时等错误时也会追加提示。
- 代理只在单条命令的进程内生效，命令结束自动还原；`NO_PROXY` 始终包含
  `127.0.0.1,localhost,::1`，不会把本地模型端点绕进代理。

> 技能与 CLI 为**全局通用**：技能位于 `~/.xzh/data/skills`（叠加内置），CLI 安装在系统，均不受项目限制。

## 初始化项目规范（`xzh init` / `/init`）

`xzh init` 扫描当前项目，生成 `AGENTS.md` 与 `docs/`。**内容全部来自扫描**（package.json
scripts、锁文件、Makefile、构建与测试配置、目录结构，以及每个文件头部的注释与导出符号），
**不调用模型** —— 说明写错比没有说明更危险，因为它会被当成权威约定注入后续对话。

产出结构：

| 位置 | 内容 |
| --- | --- |
| `AGENTS.md` | **只放重要提示、整体架构与「细节在哪」**：项目概览、常用命令、顶层目录表、文档地图、开发约定；开头三条强制规则要求改代码时同步更新镜像文档 |
| `docs/INDEX.md` | 总索引：项目概览 + 顶层目录 + 根目录文件 |
| `docs/<目录>/INDEX.md` | 该目录的子目录与文件清单，每个文件一行说明 |
| `docs/<原路径>.md` | 单个文件的骨架页（如 `src/main.ts` → `docs/src/main.ts.md`）：职责 / 关键符号 / 相关测试 / 修改注意 |

- `docs/` 的**目录树与项目一一对应**，每个文件一页；说明取自文件头注释、导出符号与同名测试，
  取不到就写「待补充」；
- 不镜像：`docs/` 自身（生成物）、根 `AGENTS.md`（入口）、隐藏目录、依赖与构建产物；
- 二进制文件只标注类型，不解析内容。

| 命令 | 说明 |
| --- | --- |
| `xzh init` / `/init` | 首次（既没有 `AGENTS.md` 也没有 `docs/`）直接创建；已存在时确认后**整体重建** |
| `xzh init --dry-run` / `/init --dry-run` | 只打印计划与前几个文件的预览，不写任何文件 |
| `xzh init --force` / `/init --force` | 不询问确认，直接整体重建 |
| `xzh init --yes` | 跳过确认（脚本 / CI） |

- **整体重建**：旧 `docs/` 先整体备份为 `docs.bak-<时间戳>/`，旧 `AGENTS.md` 备份为
  `AGENTS.md.bak-<时间戳>`；备份失败就中止，不会无备份覆盖；
- **幂等**：内容逐字节相同且没有多余旧文件时不写盘、不产生备份；
- **不在进入项目时自动扫描 / 生成**：`xzh init` 需要手动运行；启动不会创建 `AGENTS.md`，
  也不会扫描仓库；
- 项目根 `AGENTS.md` 会**直接注入系统提示词**，请像维护代码一样维护它。

## 内置技能

技能是一份指导玄猪使用特定外部 CLI 工具的指南（`skills/<name>/SKILL.md`）。
当任务涉及某个领域时，玄猪会先 `list_skills` 查看可用技能、再 `load_skill` 加载完整指南
（加载时自动安装并验证其依赖），然后借助 `bash` 执行指南中描述的命令。

随包内置 28 个技能，常用如下：

| 技能 | 领域 | 依赖 |
| --- | --- | --- |
| `playwright` | 浏览器自动化、端到端测试、网页验证（**默认用系统已安装的 Chrome**，减少反爬拦截） | `playwright-cli`（`npm i -g @playwright/cli@latest`） |
| `officecli` | Word / Excel / PowerPoint 文档创建与读写 | `officecli`（单二进制，见技能内安装说明） |
| `autojs6` | **操作真实 Android 手机**：点击、滑动、输入、读界面、启动应用（脚本由设备桥推到手机上执行） | 无（手机需装 AutoJs6，见「手机设备桥」） |
| `v2ray` | **本机代理发现与临时使用**：外网直连失败时探测本机 v2ray / Clash / sing-box 入站端口，验证后只对当前命令生效，并把端点写入全局记忆 | 无（需用户已启动代理客户端） |
| `release` | **发版流程**：版本号 / CHANGELOG / 构建与测试 / `npm publish` / 等 registry 同步 / 推送 GitHub / 发布后校验（含逐步清单与踩坑） | 无（用 `npm` / `git`） |
| `github` / `gitlab` | 仓库、Issue、PR / MR | `gh` / `glab` |
| `jira` / `linear` | 项目管理 | 对应 CLI |
| `aws` / `kubernetes` | 云资源与容器编排 | `aws` / `kubectl` |
| `postgres` / `mysql` / `mongodb` / `redis` / `elasticsearch` | 数据库 | 对应客户端 |
| `sentry` / `datadog` | 监控与告警 | 对应 CLI |
| `email` / `telegram` | 邮件与消息 | 对应 CLI |

### 依赖自动安装

上表中的 CLI 由玄猪负责安装，**无需用户单独安装**：

- 在对话中加载技能时（`load_skill`），玄猪会先检测依赖；若缺失，请求一次确认后自动安装并验证。
- 也可主动运行 `xzh setup`，一次性检查并安装**玄猪自身依赖（剪贴板工具）与全部内置技能的依赖**。
  `xzh setup` 把终端交给安装命令，因此 `sudo` 能正常提示输入密码。

### 自定义技能

在 `~/.xzh/data/skills/<name>/SKILL.md` 放置自己的技能即可被自动发现（同名时覆盖内置技能）：

```markdown
---
name: my-skill
description: 一句话说明该技能的用途与适用场景
---

# my-skill

（指导模型如何使用该工具的正文）
```

## 界面布局

界面分为两栏，底部状态栏横跨全宽：

```
┌─────── 左栏（对话）─────┬──── 右栏（终端）────┐
│ 头部：品牌/模型/目录      │ 终端 · 工作目录      │
├────────────────────────┤                     │
│ 对话区（可滚动）          │ 命令输出（可滚动）    │
├────────────────────────┤ ──────────────────  │
│ 输入区                  │ ❯ 命令输入           │
├────────────────────────┴─────────────────────┤
│ 状态栏：模型 · 状态 · 当前焦点（对话▸/终端▸）    │
└──────────────────────────────────────────────┘
```

- **历史记录的视觉层次**：你的输入以绿底 `❯` 标记 + 亮绿加粗显示（多行输入用 `│` 续行），
  工具调用以品红 `⏺` 标记，玄猪的回答为无修饰正文——翻历史时一眼可辨
- 右侧是**终端面板**：直接执行 shell 命令（`ls`、`git status`、`npm test`…），输出实时显示
- `Shift+Tab` 在「对话输入」与「终端输入」之间切换焦点；有鼠标时**点击对应栏**也可切换
- 命令在当前项目目录下执行，`cd` 生效（面板自行维护工作目录）
- **`Tab` 补全**：命令位置补 `PATH` 中的命令，参数位置补文件路径（`cd` 只补目录）
  - 支持相对路径、`./`、`../`、绝对路径、`~`、引号包裹（`cat "src/tu`）以及 `VAR=路径`
  - 尾部空格会回退到上一个未完成的词（`cat src/tui/ ` + `Tab` 列出该目录内容）
  - 唯一匹配直接补全（目录补 `/`、命令与文件补空格）；多匹配先补公共前缀，再按一次列出候选
- 终端宽度不足 80 列时自动隐藏右侧面板，也可用 `/term` 手动开关
- 鼠标滚轮按指针所在区域生效：在右侧滚动命令输出，在左侧滚动对话区
- 命令经系统自带的 `script` 包装启动，为子进程分配 **PTY** ——
  因此**颜色、进度条、交互式提示都正常**（`npm init` 的提问、y/n 确认都能应答），
  命令运行期间的按键会转发给它
- 限制：仍**不支持 `vim` / `htop` / `less`** 这类全屏交互程序（没有真正的屏幕刷新与
  窗口尺寸协商），`export` 的环境变量也不跨命令保留（每条命令独立进程）

## 界面快捷键

| 按键 | 作用 |
| --- | --- |
| `Enter` | 提交输入 |
| `Alt+Enter` | 输入换行（终端原生编码，任何终端都可用） |
| `Ctrl+Enter` / `Shift+Enter` | 输入换行（需终端支持扩展键盘协议，见下） |
| `↑` / `↓` | 浏览历史输入（终端面板内为命令历史） |
| `Tab` | 终端面板内补全：命令名（PATH）或文件路径 |
| `PgUp` / `PgDn` | 上翻 / 下翻一页（左栏对话区、右栏终端输出） |
| `Shift+↑` / `Shift+↓` | 逐行上下滚动 |
| `Home` / `End` | 跳到最早 / 回到最新 |
| `Shift+Tab` | 切换焦点（对话 ⇄ 右侧终端） |
| 鼠标点击 | 焦点跟随点击的栏 |
| 鼠标滚轮 | 按区域滚动（左：对话区；右：终端输出） |
| `Ctrl+A` / `Ctrl+E` | 光标移到行首 / 行尾 |
| `Ctrl+C` | 中断当前任务 / 清空输入 / 退出（空闲且输入为空时退出） |
| `Ctrl+D` | 结束本轮正在进行的对话（**任何情况下都不会退出玄猪**）；终端面板内为中断运行中的命令 |
| `Ctrl+L` | 清屏（终端面板内为清空命令输出） |

> `Ctrl+D` 只做「结束本轮对话」这一件事：没有对话在进行时按它不会有任何反应，也**永远不会退出界面**。
> 退出请用 `Ctrl+C`（空闲且输入为空时）或 `/exit`。
>
> **SSH 断线 / 进程被终止**：sshd 关闭终端时会发 `SIGHUP`，玄猪按正常流程退出 ——
> 右侧终端里在运行的命令会一并终止（不会留成孤儿进程）；若当时这一轮还没答完，
> 会在会话文件里补一条「上一轮已中止」的说明，重连后 `/resume` 不会把半截任务当成仍在进行。

### 让 Ctrl+Enter / Shift+Enter 生效

程序启动时会向终端请求上报修饰键（xterm `modifyOtherKeys` level 2，退出时恢复），
但**多数 IDE 内置终端（VS Code / CodeBuddy / Cursor 等，xterm.js 内核）不实现该请求**，
`Ctrl+Enter`、`Shift+Enter` 与 `Enter` 发出的字节完全相同，任何终端程序都无法区分——
必须在 IDE 侧把这两个键绑定为可区分的序列。在 `keybindings.json` 中加入：

```json
[
  { "key": "shift+enter", "command": "workbench.action.terminal.sendSequence",
    "args": { "text": "\u001b[13;2u" }, "when": "terminalFocus" },
  { "key": "ctrl+enter", "command": "workbench.action.terminal.sendSequence",
    "args": { "text": "\u001b[13;5u" }, "when": "terminalFocus" }
]
```

`keybindings.json` 位置：VS Code / CodeBuddy 用 `Ctrl+Shift+P` → `Preferences: Open Keyboard Shortcuts (JSON)`，
或直接编辑 `<用户数据目录>/User/keybindings.json`。该绑定对该 IDE 的所有终端生效。

其他终端：xterm / VTE 系（gnome-terminal 等）由本程序自动协商，开箱可用；
kitty / Ghostty 会把该 xterm 兼容序列映射成「所有按键都用转义码上报」而破坏普通输入，
故玄猪对这两类终端不发送请求，请改用 `Alt+Enter` 或在终端侧自行配置。

界面内命令：`/help`、`/clear`、`/tools`、`/context`、`/compact`、`/focus [文件]`、`/device`、`/image`（`/paste`）、`/copy [N|A-B|last|all]`、`/mouse`、`/reset`、`/resume [编号]`、`/cwd`、`/switch <目录>`、`/term`、`/model [编号|id|模型名]`、`/goal <目标>`（`/goal [status|continue|off]`）、`/memory [global|show [global]|clear [global]]`、`/usage`、`/undo [N]`、`/init [--dry-run|--force]`、`/auto [on|off]`、`/intent [on|off]`、`/exit`。

### 选中与复制

在输出区**按住左键拖拽**，拖过要复制的行，**松开即写入系统剪贴板** —— 滚轮同时可用，互不影响。

| 方式 | 说明 |
| --- | --- |
| **在输出区拖拽** | 玄猪自己实现的选择（按整行）。松开即复制，不需按键、不占 `/mouse` |
| 按住 **Shift** 拖拽 | 使用**终端原生**框选（多数终端用 Shift 绕过应用级捕获），需要精确到字符时用 |
| `/copy [N\|A-B\|last\|all]` | 主动复制**左侧对话区**。支持 `/copy 100`（最近 100 行）、`/copy 100-200`（行号范围）、`/copy last`（最近一次对话）、`/copy all`（全部） |
| `/copy term [N\|A-B\|all]` | 主动复制**右侧终端输出**（默认最近 30 行） |
| `/mouse` | 切换鼠标捕获（默认**开启**：滚轮滚动输出区 + 拖拽选择）。关掉则把鼠标完全交还终端 |

> **为什么多行拖选会把两栏内容混在一起**：终端原生的选择是**矩形选择** ——
> 它只知道「从第几列到第几列」，**看不到应用的分栏**。所以从左侧拖到右侧、
> 或反向拖动时，同一个屏幕行上的两栏文字都会被纳入。这是协议层面的限制，
> 应用无法干预。
>
> 要复制**单栏**内容，用命令式复制（`/copy` 左栏、`/copy term` 右栏）——
> 它们按栏取内容，绝不会串栏。玄猪自己的拖拽选择（`/mouse` 开启时）也限定在左栏。
>
> 反之，若只想要终端原生的框选与右键菜单：按 `Shift` 拖拽临时绕过，
> 或用 `/mouse` 关闭捕获（此时滚动输出区改用 `PgUp`/`PgDn`）。

> **为什么拖拽选择要自己实现**：终端协议里的 `?1000h` 是**整体开关** ——
> 开启后终端把所有鼠标事件都交给程序，原生选择随之失效；关闭后滚轮又没用了
> （玄猪跑在**备用屏**上，终端没有回滚历史可滚）。既然事件已经在程序手里，
> 就由玄猪自己记录选区并写剪贴板，从而让「滚轮滚动」与「选中复制」并存。
>
> 选择按**整行**进行：输出区的长行会折行、还含 ANSI 颜色与宽字符，做字符级映射的
> 复杂度远高于收益，而实际要复制的基本都是整段内容。复制的是**原始逻辑行**
> （不是屏幕上折行后的样子），所以长行不会被截断。
>
> 以上都依赖终端支持 **OSC 52**。少数终端（如默认配置的 GNOME Terminal）出于安全会忽略它，
> 此时粘贴出来是空的 —— 请改用 Shift+拖拽，或终端自带的复制方式。

### 换行键为何有时不生效

玄猪通过终端协议请求「带修饰键的 Enter」（默认为 xterm 的 `modifyOtherKeys`），
但**部分终端并不实现它**——最典型是基于 xterm.js 的 IDE 内置终端（VS Code / CodeBuddy）。
这类终端会把 `Ctrl+Enter`、`Shift+Enter` 编成与普通 `Enter` **完全相同的字节**，
程序无从区分，因此无法把它们当作换行。

**`Alt+Enter` 走终端原生编码，任何终端都可用**，是最可靠的换行方式。

想弄清你的终端到底发了什么、或试用另一种上报协议：

```bash
# 诊断：把终端送来的原始字节记到 ~/.xzh/state/keys.log
XZH_DEBUG_KEYS=1 xzh
# 按几下 Ctrl+Enter / Shift+Enter，退出后查看
cat ~/.xzh/state/keys.log

# 备选协议：改用 kitty 键盘协议上报修饰键（部分终端据此可用 Shift+Enter）
XZH_KITTY_KEYS=1 xzh
```

默认开启自动批准（`autoApprove: true`），所有工具——包括写文件与执行命令——都会直接执行、不再询问；
执行 `/auto off` 可切换为逐项确认，设置会持久保存到配置文件。

其中 `/switch <目录>` 用于切换项目：相对路径基于当前目录解析，支持 `~` 展开。
切换后所有文件读写与命令执行都会作用于新目录，并且会**自动载入该项目最近一次会话**接着聊
（会话文件也随之换到该项目名下；当前对话已存档在原项目，切回后 `/resume` 可找回）。
若该项目还没有历史会话，则是全新开局。

## 遇到问题（错误报告）

玄猪会在**出现异常时自动留一份现场**，方便你反馈 bug：

| 触发 | 行为 |
| --- | --- |
| 未捕获异常 / 未处理的 Promise 拒绝 | 退出前记录（同时写 `crash.log`） |
| 工具实现抛异常 | 该工具返回失败、对话继续，同时留一份报告 |
| 整轮对话失败（回退链走完仍失败） | 界面上提示「已记录错误报告：…」 |

报告存放在 `~/.xzh/state/errors/`，每份包含：版本 / Node / 平台 / 项目目录 / 当前模型与 provider /
错误消息与堆栈 / 最近几条消息（均截断）。写入前会**对常见密钥格式脱敏**
（`sk-*`、`AIza*`、`gh*_`、`Bearer …`、`api_key=` 等），但发到公开 issue 前仍建议自己扫一眼。
同一类错误只保留一份并累加次数，最多 50 份。

```bash
xzh errors                 # 列表：时间 / 次数 / 类别 / 摘要
xzh errors show 1          # 第 1 份的完整 JSON
xzh errors path            # 报告目录
xzh errors clear --yes     # 清空
```

反馈时把 `xzh errors show <序号>` 的输出（或整个 `~/.xzh/state/errors/` 目录）附上即可。

## 项目结构

```
src/
├── cli/        命令行入口与子命令（model / config / skill / device / setup）
├── core/       Agent 循环、系统提示词、会话持久化
├── llm/        LLM Provider 抽象与实现、上下文裁剪、token 校正
├── tools/      终端工具集（文件 / bash / 记忆 / 技能 / 任务列表 / 子代理 / 设备桥）
├── subagents/  子代理注册表（code-explorer / test-runner）
├── device/     手机设备桥（AutoJs6 协议、服务端、APK 探测、截图、界面树）
├── skills/     技能发现、依赖检测与安装
├── tui/        全屏终端界面
├── workspace/  项目级工作区（.xuanzhu：记忆 + 规则）
├── config/     配置读写
└── utils/      ANSI / 备份 / 剪贴板 / 并发 / 崩溃诊断 / 路径
```

架构说明与设计取舍由开发者**本地维护**（`AGENTS.md` 与 `docs/`），**不随包分发、也不在 GitHub 仓库中**。

## 开发

```bash
npm run build       # 打包到 dist/cli.js
npm run dev         # 监听模式
npm run typecheck   # 类型检查
npm run test        # 运行测试（vitest）
node bin/xzh.js     # 本地运行
```

### 发布新版本

```bash
./release.sh                         # 版本尾号 +1（0.1.4 → 0.1.5）
./release.sh minor                   # 0.1.4 → 0.2.0
./release.sh major                   # 0.1.4 → 1.0.0
./release.sh 1.2.3                   # 指定版本
XZH_RELEASE_DRY_RUN=1 ./release.sh   # 先演练一遍，不做任何写入
```

脚本会依次完成：**bump 版本号（含 lock）→ `npm publish` → 等待 registry 同步 →
`git add -A` + 提交 + 推送 GitHub → 更新本机全局安装**。
变更记录不再单独维护文件：历史看 git 提交与 npm 版本页（`docs/` 不随仓库发布）。

之所以需要脚本，是因为这条链路有几个反直觉的地方：`npm publish` 返回成功**不等于**
registry 已可见（npm 有 staging 阶段，期间 `npm view` / `npm install` 会报 `notarget`），
而版本号、GitHub 提交、npm 包三者又必须保持一致。脚本把它们串起来并自动等待与重试。

| 环境变量 | 作用 |
| --- | --- |
| `XZH_RELEASE_DRY_RUN=1` | 只演练，不改版本、不发布、不推送 |
| `XZH_RELEASE_YES=1` | 跳过发布前的确认提示 |
| `XZH_RELEASE_SKIP_GIT=1` | 不推送 GitHub |
| `XZH_RELEASE_SKIP_LOCAL=1` | 不更新本机全局安装 |
| `XZH_RELEASE_WAIT=<秒>` | 等待 registry 同步的上限（默认 300；超时后仍可手工 `npm i -g xuanzhu@<版本>`） |
| `NO_COLOR=1` | 输出不带颜色（适合日志 / CI） |

## 贡献与安全

- 环境：Node.js ≥ 18；提交前 `npm run typecheck` + `npm run test` 必须全绿。
- 分层：`src/cli` → `src/core` → `src/llm` / `src/tools` → `src/tui`，**下层不得反向依赖上层**；
  禁止引入 `vscode` 或任何编辑器专有 API（本项目是纯终端应用）。
- 新增模型厂商：在 `src/llm/` 实现 `LLMProvider`，并在 `src/llm/index.ts` 的 `PROVIDERS` 注册；
  新增工具：在 `src/tools/` 实现 `ToolDefinition` 并加入 `TOOLS` 数组。
  破坏性工具必须设置 `requiresConfirmation: true` 与 `danger: true`。
- 交易相关（A 股 / BTC）改动必须走既有代码闸门，**不得新增绕过 `continuousSession()` /
  三周期方向闸门 / 硬性风控的成交路径**。
- 提交信息用简明的祈使句（如 `add glob tool`、`fix tui cursor position`），一个提交聚焦一件事。

**安全**：请不要通过公开 issue 报告漏洞，改用私下渠道联系维护者，并提供复现步骤与影响说明。
凭据存放：全局配置 `~/.xzh/config/config.json`（权限 `600`）；交易所 Secret / 第三方密钥走
`~/.xzh/vault`（AES-256-GCM，`0600`），**不写进配置文件**；`xzh config` 展示时对 Key 脱敏。
玄猪不采集遥测、不上传代码或对话，请求只发往你配置的模型服务商。

**行为准则**：遵循 [Contributor Covenant v2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/)
的核心约定 —— 对事不对人、包容不同经验水平的贡献者；不接受人身攻击、骚扰与公开他人隐私。

## 致谢

本项目站在前人的开源工作上，特别感谢：

- **[CodeBuddy](https://github.com/olasunkanmi-SE/codebuddy)** —— 作者
  [Oyinlola Olasunkanmi Raymond](https://github.com/olasunkanmi-SE)。
  玄猪由该项目改造而来，依 MIT 许可**保留其原始版权声明**。
  
- **[dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype)** ——
  由 DeepSeek 开源（作者见该仓库）。玄猪的**后台任务与完成唤醒**、**结构化提问（`ask_user`）**、
  **自治等级（`ask` / `observe` / `auto`）**与**系统提示词分段覆盖**等机制的设计思路来自该项目：
  它把「尽量少占人的注意力」当设计准则，给出了长任务不阻塞调用方、用代码而不是提示词兜底、
  先观察再放行等一整套可借鉴的做法。玄猪按它的设计文档与源码重新实现（未复制代码），
  并按终端的形态做了取舍。感谢作者把这些经验公开出来。

- **[Playwright](https://github.com/microsoft/playwright)** —— 由 Microsoft 开源。
  内置的 `playwright` 技能基于它实现浏览器自动化与端到端测试。

- **[AutoJs6](https://github.com/SuperMonster003/AutoJs6)** —— 作者 SuperMonster003。
  手机设备桥（`xzh device`）的两套线协议都对着它的实现逐一核对，
  内置的 `autojs6` 技能也按它的源码整理而成 ——
  这才让「用脚本操作手机」成为可照做的能力，而不是让模型盲写。

- **[OfficeCLI](https://github.com/iOfficeAI/OfficeCLI)** —— 由 iOfficeAI 开源。
  内置的 `officecli` 技能基于它读写与自动化 Word / Excel / PowerPoint
  （技能内容整理自该项目仓库的 `SKILL.md` 及其参考文件）；
  它是零依赖的单文件 CLI、无需安装 Office，`xzh setup` 会一并装好。

同时也感谢所有直接与间接依赖的开源项目，以及 npm 生态中的众多工具
（完整清单见 `package.json`）。

## License

MIT
