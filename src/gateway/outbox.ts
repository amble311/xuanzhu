import * as fs from "fs";
import * as path from "path";
import { chunkText, type ChannelCapabilities } from "./channels";

/**
 * **单出站漏斗**（唯一出口）。
 *
 * 以前有两条出站路径：回复在 `channel.handle()` 里直接 `sendChunks`，巡检推送走
 * outbox —— 两者各有各的失败处理，互相插队，也没有共享「这个对端现在能不能发」的视图。
 * 2026-11-24 的故障正是这么来的：推送一直撞 `ret=-2`，而回复因为窗口刚好开着还能发，
 * 日志里一会儿「已送达」一会儿「未送达」，无法判断通道到底通不通。
 *
 * 现在所有出站（回复 / 成交 / 巡检 / 通知）都进这一个队列：
 *
 * ```
 * enqueue(msg) → 排序（优先级 + 时间）→ 闸门（会话窗口 / 探测退避）→ 分块发送 → 送达/延后/转摘要
 * ```
 *
 * 三条不变量：
 * 1. **按对端记录状态**：`lastInboundAt`（窗口）、`rejectStreak`（配额）；
 *    能否发送由状态**算出来**，而不是撞出来。
 * 2. **退避分两类**：`inspect` / `notice` 用 `nextProbeAt`（10/20/30 分钟探测）；
 *    `reply` / `trade` 用 `nextRetryAt`（15 秒–2 分钟）—— 一条巡检被拒收不能把用户
 *    正在等的回复也拖住 10 分钟（2026-12-05 修）。
 * 3. **断点续发**：正文被切块时记 `sent`，重试从下一块继续，不会把已送达的气泡重发。
 *
 * 另外有一个 30 秒的**积压看护**：队列堆起来时把「多少条、多少是必达类、最早等了多久、
 * 是否在退避」写进日志；每次底层 send 还有 75 秒硬上限，避免一次卡死占住整条队列。
 */

export type OutboundKind = "reply" | "trade" | "inspect" | "notice";

/** 优先级：数字越小越先发 */
const PRIORITY: Record<OutboundKind, number> = {
  reply: 0,
  trade: 1,
  notice: 2,
  inspect: 3,
};

/**
 * 没有任何类别可以因为「窗口关闭」被降级 —— 推送一律入队、按探测节奏补发。
 *
 * 2026-11-25 用户明确要求：微信侧不要依赖 `/digest`，三个模式的后台内容都要自动推过来。
 * 会话窗口关闭时硬发会被 iLink 以 `ret=-2` 拒收，但那只是「这次没成」：
 * `nextProbeAt` 会兜住节奏（10/20/30 分钟探测一次），用户一说话 `markInbound()` 立即补发。
 * 摘要箱只保留一个用途 —— 队列超限时把最老的消息存起来，避免静默丢弃。
 */

export interface OutboundMessage {
  id: string;
  text: string;
  kind: OutboundKind;
  /** 目标对端；不传表示「最近联系的对端」 */
  peer?: string;
  createdAt: string;
  /** 超过这个时间还没送达就放弃（可延迟内容用） */
  deadline?: string;
  /** 幂等键：同一轮同一段重复入队只保留一条 */
  dedupeKey?: string;
  attempts: number;
  nextAt: string;
  /** 已送达的分块数（正文超长被切块时断点续发） */
  sent: number;
}

/** 每个对端的投递状态：窗口 + 配额探测 */
export interface PeerState {
  lastInboundAt?: string;
  lastDeliveredAt?: string;
  /** 连续被服务端拒收（`ret=-2`）的次数 */
  rejectStreak: number;
  /**
   * 巡检类（`inspect` / `notice`）下一次允许探测的时间。
   *
   * 这类内容是「可延迟」的：被拒收后 10/20/30 分钟再试，避免刷额度。
   */
  nextProbeAt?: string;
  /**
   * 必达类（`reply` / `trade`）下一次允许重试的时间。
   *
   * 以前和 `nextProbeAt` 共用一把闸门 —— 一条巡检推送被拒收，用户刚问的回复
   * 也要跟着等 10 分钟，表现就是「回复越积越多、过一会儿才一次性涌出来」。
   * 现在两类各自退避：回复 / 成交 15 秒起步、最长 2 分钟。
   */
  nextRetryAt?: string;
  lastError?: string;
}

export interface OutboxStats {
  delivered: number;
  dropped: number;
  lastDeliveredAt?: string;
  lastError?: string;
  lastErrorAt?: string;
}

interface OutboxFile {
  version: 2;
  items: OutboundMessage[];
  peers: Record<string, PeerState>;
  stats: OutboxStats;
}

export type OutboxSendResult =
  | boolean
  | { ok: boolean; error?: string; ret?: number; errcode?: number };

export type OutboxSend = (peer: string | undefined, text: string) => Promise<OutboxSendResult>;

const QUEUE_FILE = "outbox.json";
const MAX_ITEMS = 200;
/** 网络类失败：5s 起步，最长 5 分钟一次 */
const TRANSIENT_MAX_MS = 5 * 60_000;
/** 服务端拒收：10 分钟起步，最长 30 分钟一次（探测节奏） */
const THROTTLE_MIN_MS = 10 * 60_000;
const THROTTLE_MAX_MS = 30 * 60_000;
/**
 * 必达类（回复 / 成交）的退避：**明显短于巡检**。
 *
 * 用户问完话就在等回复，把它和巡检放在同一个 10/20/30 分钟的探测节奏里，
 * 表现就是「回复压在队列里，直到用户再发一条消息才突然全部到达」。
 */
const URGENT_RETRY_MIN_MS = 15_000;
const URGENT_RETRY_MAX_MS = 2 * 60_000;
/** 单次底层发送的硬上限：客户端本身 15s 超时，这里只兜「逻辑层卡死」 */
const SEND_TIMEOUT_MS = 75_000;
/** 积压看护：队列最早一条超过这么久就记一行日志（同类日志至少间隔同样时间） */
const BACKLOG_WARN_MS = 5 * 60_000;
/** 看护定时器间隔 */
const WATCHDOG_INTERVAL_MS = 30_000;
/**
 * 拒收多少次算「通道失效」。
 *
 * 实测 `ret=-2` 不是偶发抖动（2026-11-24 连续拒收 3 小时、1130 次），所以**一次**
 * 就应当如实上报状态（期间仍按 10/20/30 分钟节奏探测），否则用户看到的仍是
 * 「一切正常、消息在队列里」。
 */
export const BLOCK_AFTER_REFUSALS = 1;
/** 同类合并窗口与上限 */
const MERGE_WINDOW_MS = 10 * 60_000;
/** 等回复送达的最长时间（超时后消息仍在队列里重试） */
const REPLY_WAIT_MS = 60_000;

function queuePath(gatewayHome: string): string {
  return path.join(gatewayHome, "run", QUEUE_FILE);
}

function emptyStats(): OutboxStats {
  return { delivered: 0, dropped: 0 };
}

/**
 * 读队列（兼容 v1：旧版直接存一个数组）。
 *
 * 迁移是**只读兼容 + 下次写入自动升级**，不需要单独迁移脚本。
 */
export function readOutboxState(gatewayHome: string): OutboxFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(queuePath(gatewayHome), "utf8")) as unknown;
    if (Array.isArray(parsed)) {
      return {
        version: 2,
        items: parsed.filter((item): item is OutboundMessage => Boolean(item?.text)),
        peers: {},
        stats: emptyStats(),
      };
    }
    const file = parsed as Partial<OutboxFile>;
    return {
      version: 2,
      items: Array.isArray(file.items)
        ? file.items.filter((item) => item && typeof item.text === "string")
        : [],
      peers: file.peers && typeof file.peers === "object" ? file.peers : {},
      stats: { ...emptyStats(), ...(file.stats ?? {}) },
    };
  } catch {
    return { version: 2, items: [], peers: {}, stats: emptyStats() };
  }
}

/** 只读队列条目（doctor / 测试用） */
export function readOutbox(gatewayHome: string): OutboundMessage[] {
  return readOutboxState(gatewayHome).items;
}

function writeOutbox(gatewayHome: string, state: OutboxFile): void {
  const file = queuePath(gatewayHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, file);
}

/** 必达类：回复与成交。它们不该跟巡检一起等 10 分钟的探测节奏 */
function isUrgent(kind: OutboundKind): boolean {
  return kind === "reply" || kind === "trade";
}

function backoffMs(attempts: number, refused: boolean, kind: OutboundKind): number {
  if (isUrgent(kind)) {
    if (refused) {
      return Math.min(
        URGENT_RETRY_MAX_MS,
        URGENT_RETRY_MIN_MS * 2 ** Math.min(attempts - 1, 3),
      );
    }
    return Math.min(60_000, 3_000 * 2 ** Math.min(attempts, 4));
  }
  if (refused) {
    return Math.min(THROTTLE_MAX_MS, THROTTLE_MIN_MS * 2 ** Math.min(attempts - 1, 2));
  }
  return Math.min(TRANSIENT_MAX_MS, 5_000 * 2 ** Math.min(attempts, 6));
}

/** 这次失败是不是「服务端拒收」（而不是网络没通） */
export function isThrottleFailure(result: {
  error?: string;
  ret?: number;
  errcode?: number;
}): boolean {
  if (result.ret === -2 || result.errcode === -2) return true;
  const error = result.error ?? "";
  return /ret=-2\b|prepare failed|限频|会话.*(失效|过期)/i.test(error);
}

/** `[A 股巡检结论 · 2/2]` → `[A 股巡检结论]`；无标题返回空串 */
function bubbleTitle(text: string): string {
  const first = (text.split("\n")[0] ?? "").trim();
  if (!/^\[[^\]]+\]$/.test(first)) return "";
  return first.replace(/\s*·\s*\d+\/\d+\]$/, "]");
}

function bubbleBody(text: string): string {
  const lines = text.split("\n");
  return (bubbleTitle(text) ? lines.slice(1) : lines).join("\n").trim();
}

/** 会话窗口是否开着（`pushWindowMs = null` 的通道永远算开） */
export function windowOpen(
  peer: string | undefined,
  peers: Record<string, PeerState>,
  capabilities: ChannelCapabilities,
  now = Date.now(),
): boolean {
  if (capabilities.pushWindowMs === null) return true;
  const at = Date.parse(peers[peer ?? ""]?.lastInboundAt ?? "");
  return Number.isFinite(at) && now - at <= capabilities.pushWindowMs;
}

/**
 * 这个对端当前的某类消息是否被退避挡住。
 *
 * 必达类看 `nextRetryAt`（短退避），巡检类看 `nextProbeAt`（10/20/30 分钟）。
 * 两类分开之后，一条巡检被拒收不会再拖住用户正在等的回复。
 */
export function probeBlockedAt(
  peer: string | undefined,
  peers: Record<string, PeerState>,
  now = Date.now(),
  kind: OutboundKind = "inspect",
): number | null {
  const state = peers[peer ?? ""];
  const at = Date.parse((isUrgent(kind) ? state?.nextRetryAt : state?.nextProbeAt) ?? "");
  return Number.isFinite(at) && at > now ? at : null;
}

export interface EnqueueInput {
  text: string;
  kind: OutboundKind;
  peer?: string;
  deadline?: string;
  dedupeKey?: string;
}

export interface Outbox {
  enqueue: (input: EnqueueInput) => string;
  /** 回复：入队并等送达（或首次失败）后返回是否已送达 */
  enqueueReply: (peer: string | undefined, text: string) => Promise<boolean>;
  /** 入站消息到达：刷新窗口、清掉退避、立刻放行积压 */
  markInbound: (peer: string) => void;
  stats: () => OutboxStats & {
    size: number;
    oldestAt?: string;
    blockedPeers: string[];
  };
  readonly size: number;
  readonly blocked: boolean;
  stop: () => void;
}

export function startOutbox(options: {
  gatewayHome: string;
  capabilities: ChannelCapabilities;
  send: OutboxSend;
  /**
   * 没有显式指定 `peer` 的消息（巡检推送）落给谁。
   *
   * 必须在**入队时**解析成具体对端并写进消息：会话窗口与拒收退避都是按对端记的，
   * 若一直留空，`peers[""]` 会把「用户刚说过话」的窗口判定丢掉 —— 结果就是
   * 巡检结论全被降级成摘要、一条也发不出去。
   */
  defaultPeer?: () => string | undefined;
  log?: (message: string) => void;
  /** 被降级成摘要的内容（`inspect` / `notice` 窗口关闭时） */
  onDigest?: (message: { kind: OutboundKind; text: string; reason: string }) => void;
  /** 通道被连续拒收 / 恢复时上报（gateway 写进状态文件） */
  onBlocked?: (reason: string | null) => void;
  intervalMs?: number;
  now?: () => number;
}): Outbox {
  const caps = options.capabilities;
  const now = options.now ?? Date.now;
  const state = readOutboxState(options.gatewayHome);
  let items = state.items;
  let peers = state.peers;
  let counters = state.stats;
  let stopped = false;
  let sending = false;
  let blockedReported = false;
  const waiters = new Map<string, (ok: boolean) => void>();

  const persist = (): void => {
    writeOutbox(options.gatewayHome, { version: 2, items, peers, stats: counters });
  };

  const settle = (id: string, ok: boolean): void => {
    const waiter = waiters.get(id);
    if (!waiter) return;
    waiters.delete(id);
    waiter(ok);
  };

  const blockedNow = (): boolean =>
    Object.values(peers).some((peer) => peer.rejectStreak >= BLOCK_AFTER_REFUSALS);

  const reportBlocked = (): void => {
    const blocked = blockedNow();
    if (blocked === blockedReported) return;
    blockedReported = blocked;
    options.onBlocked?.(
      blocked
        ? `微信推送通道被拒收（iLink ret=-2）：巡检类按 10/20/30 分钟探测，` +
            `回复与成交按 15 秒–2 分钟重试；给 bot 发一条消息可立即全部恢复。`
        : null,
    );
  };

  const enqueue = (input: EnqueueInput): string => {
    const text = input.text.trim();
    if (!text) return "";
    const ts = now();
    const message: OutboundMessage = {
      id: `${ts}-${Math.random().toString(16).slice(2, 8)}`,
      text,
      kind: input.kind,
      peer: input.peer ?? options.defaultPeer?.(),
      createdAt: new Date(ts).toISOString(),
      deadline: input.deadline,
      dedupeKey: input.dedupeKey,
      attempts: 0,
      nextAt: new Date(ts).toISOString(),
      sent: 0,
    };

    if (input.dedupeKey) {
      const existing = items.find((item) => item.dedupeKey === input.dedupeKey);
      if (existing) return existing.id;
    }

    // 同类合并：同标题、同类别、同对端，且上一条还没开始重试
    const last = items[items.length - 1];
    if (
      last &&
      last.kind === message.kind &&
      last.peer === message.peer &&
      last.attempts === 0 &&
      last.sent === 0 &&
      ts - Date.parse(last.createdAt) <= MERGE_WINDOW_MS
    ) {
      const title = bubbleTitle(text);
      if (title && title === bubbleTitle(last.text)) {
        const merged = `${title}\n${bubbleBody(last.text)}\n${bubbleBody(text)}`.trim();
        if (merged.length <= caps.maxLen) {
          last.text = merged;
          persist();
          options.log?.(`出站队列合并同类消息（${merged.length} 字）`);
          void tick();
          return last.id;
        }
      }
    }

    // 巡检推送不再因为「窗口关闭」被降级成摘要，只记录一句排队说明：
    // 窗口内会立刻发；窗口外按探测节奏补发，用户一发言 markInbound 立即全部补发。
    if (
      message.kind === "inspect" &&
      !windowOpen(message.peer, peers, caps, ts)
    ) {
      options.log?.("巡检推送入队（会话窗口关闭，先排队；下次发言会立即补发）");
    }

    items.push(message);
    if (items.length > MAX_ITEMS) {
      // 超限时**不静默丢弃**：最老的转进摘要箱（内容仍可取回），队列继续滚动
      const overflow = items.slice(0, items.length - MAX_ITEMS);
      items = items.slice(-MAX_ITEMS);
      counters.dropped += overflow.length;
      for (const item of overflow) {
        options.onDigest?.({ kind: item.kind, text: item.text, reason: "出站队列超限" });
        settle(item.id, false);
      }
      options.log?.(`出站队列超限，最老 ${overflow.length} 条转入摘要箱`);
    }
    persist();
    // 刚入队就探一次：回复不该多等一个 tick（3 秒）
    void tick();
    return message.id;
  };

  const markPeerError = (
    peer: string | undefined,
    refused: boolean,
    error: string,
    attempts: number,
    kind: OutboundKind,
  ): void => {
    const key = peer ?? "";
    const current = peers[key] ?? { rejectStreak: 0 };
    if (refused) {
      current.rejectStreak += 1;
      // 巡检类的探测节奏（10/20/30 分钟）始终记录：它是「通道是否真的被限频」的依据
      current.nextProbeAt = new Date(
        now() + backoffMs(current.rejectStreak, true, "inspect"),
      ).toISOString();
      // 必达类单独用短退避，避免被巡检的探测节奏拖住
      if (isUrgent(kind)) {
        current.nextRetryAt = new Date(
          now() + backoffMs(attempts, true, kind),
        ).toISOString();
      }
    } else {
      // 网络抖动不算「拒收」：不动窗口判定，但同类消息仍要退避
      const at = new Date(now() + backoffMs(attempts, false, kind)).toISOString();
      if (isUrgent(kind)) current.nextRetryAt = at;
      else current.nextProbeAt = at;
    }
    current.lastError = error;
    peers[key] = current;
    counters.lastError = error;
    counters.lastErrorAt = new Date(now()).toISOString();
  };

  const tick = async (): Promise<void> => {
    if (stopped || sending) return;
    sending = true;
    try {
      const at = now();
      // 过期的可延迟内容直接放弃（已经进了摘要或用户不再需要）
      const expired = items.filter(
        (item) => item.deadline && Date.parse(item.deadline) <= at,
      );
      for (const item of expired) {
        items = items.filter((entry) => entry.id !== item.id);
        counters.dropped += 1;
        settle(item.id, false);
        options.log?.(`出站消息过期丢弃（${item.kind}，${item.text.length} 字）`);
      }
      if (expired.length > 0) persist();

      const order = [...items].sort((a, b) => {
        const byPriority = PRIORITY[a.kind] - PRIORITY[b.kind];
        if (byPriority !== 0) return byPriority;
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      });

      for (const message of order) {
        if (Date.parse(message.nextAt) > at) continue;
        // 必达类看短退避，巡检类看 10/20/30 分钟的探测节奏
        const probeAt = probeBlockedAt(message.peer, peers, at, message.kind);
        if (probeAt !== null) continue;

        const chunks = chunkText(message.text, caps.maxLen);
        let failed = false;
        for (let index = message.sent; index < chunks.length; index += 1) {
          let raw: OutboxSendResult;
          try {
            // 底层客户端有 15s 超时；这里再兜一层「逻辑层卡死」，避免一次 send 永久占住队列
            raw = await withTimeout(
              options.send(message.peer, chunks[index]),
              SEND_TIMEOUT_MS,
            );
          } catch (err) {
            raw = { ok: false, error: err instanceof Error ? err.message : String(err) };
          }
          const ok = typeof raw === "boolean" ? raw : raw.ok;
          if (!ok) {
            const detail: { error?: string; ret?: number; errcode?: number } =
              typeof raw === "boolean" ? {} : raw;
            const refused = isThrottleFailure(detail);
            const error = detail.error ?? "发送失败";
            message.attempts += 1;
            message.nextAt = new Date(
              now() + backoffMs(message.attempts, refused, message.kind),
            ).toISOString();
            markPeerError(
              message.peer,
              refused,
              error,
              message.attempts,
              message.kind,
            );
            options.log?.(
              `出站消息未送达（第 ${message.attempts} 次尝试，${message.kind}，` +
                `${message.text.length} 字${refused ? "，服务端拒收 ret=-2" : ""}）：${error}`,
            );
            // 回复：第一次失败就结算，避免把长轮询的 handle() 拖住（消息仍在队列重试）
            settle(message.id, false);
            persist();
            reportBlocked();
            failed = true;
            break;
          }
          message.sent = index + 1;
          persist();
          if (index + 1 < chunks.length) {
            await sleep(caps.chunkDelayMs);
          }
        }
        // 一条失败只影响它自己的对端（闸门已按类设置），不中断本轮其它对端
        if (failed) continue;

        if (message.sent >= chunks.length) {
          items = items.filter((item) => item.id !== message.id);
          counters.delivered += 1;
          counters.lastDeliveredAt = new Date(now()).toISOString();
          const key = message.peer ?? "";
          const peer = peers[key];
          if (peer) {
            peer.rejectStreak = 0;
            peer.nextProbeAt = undefined;
            peer.nextRetryAt = undefined;
            peer.lastDeliveredAt = counters.lastDeliveredAt;
          }
          persist();
          options.log?.(
            `出站消息已送达（${message.kind}，${message.text.length} 字` +
              `${message.attempts > 0 ? `，重试 ${message.attempts} 次` : ""}）`,
          );
          settle(message.id, true);
          reportBlocked();
          // 一轮只发一条，避免瞬间把窗口额度用光
          return;
        }
      }
    } finally {
      sending = false;
    }
  };

  const timer = setInterval(() => void tick(), options.intervalMs ?? 3_000);
  timer.unref?.();

  /**
   * 积压看护（30 秒一次）。
   *
   * 它不改发送节奏（节奏由上面的闸门决定），只负责在「队列堆起来」时把原因写清楚：
   * 多少条、其中多少是用户在等的回复、最早等了多久、是不是对端在退避。
   * 排查「微信没收到」时不必再去猜是没 tick 还是被拒收。
   */
  let lastBacklogWarnAt = 0;
  const watchdog = setInterval(() => {
    if (items.length === 0) return;
    const at = now();
    const oldest = items
      .map((item) => Date.parse(item.createdAt))
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b)[0];
    if (!Number.isFinite(oldest) || at - oldest < BACKLOG_WARN_MS) return;
    if (at - lastBacklogWarnAt < BACKLOG_WARN_MS) return;
    lastBacklogWarnAt = at;

    const urgent = items.filter((item) => isUrgent(item.kind)).length;
    const blocked = Object.values(peers).some(
      (peer) => peer.rejectStreak >= BLOCK_AFTER_REFUSALS,
    );
    options.log?.(
      `出站队列积压 ${items.length} 条（必达类 ${urgent} 条，最早 ${Math.max(
        1,
        Math.round((at - oldest) / 60_000),
      )} 分钟前）` +
        (blocked
          ? "；对端被拒收后退避中，给 bot 发一条消息可立即补发"
          : "；仍在按节奏重试"),
    );
  }, WATCHDOG_INTERVAL_MS);
  watchdog.unref?.();

  void tick();

  return {
    enqueue,
    enqueueReply: (peer, text) =>
      new Promise<boolean>((resolve) => {
        const id = enqueue({ text, kind: "reply", peer });
        if (!id) {
          resolve(false);
          return;
        }
        waiters.set(id, resolve);
        const guard = setTimeout(() => {
          if (waiters.delete(id)) resolve(false);
        }, REPLY_WAIT_MS);
        guard.unref?.();
      }),
    markInbound: (peer) => {
      const at = new Date(now()).toISOString();
      const current = peers[peer] ?? { rejectStreak: 0 };
      current.lastInboundAt = at;
      current.rejectStreak = 0;
      current.nextProbeAt = undefined;
      current.nextRetryAt = undefined;
      peers[peer] = current;
      // 窗口刚打开：把该对端的积压拨到「现在」，按优先级逐条补发
      items = items.map((item) =>
        (item.peer ?? "") === peer ? { ...item, nextAt: at } : item,
      );
      persist();
      reportBlocked();
      void tick();
    },
    stats: () => {
      const oldest = items
        .map((item) => Date.parse(item.createdAt))
        .filter((value) => Number.isFinite(value))
        .sort((a, b) => a - b)[0];
      return {
        ...counters,
        size: items.length,
        oldestAt: Number.isFinite(oldest) ? new Date(oldest).toISOString() : undefined,
        blockedPeers: Object.entries(peers)
          .filter(([, peer]) => peer.rejectStreak >= BLOCK_AFTER_REFUSALS)
          .map(([key]) => key),
      };
    },
    get size() {
      return items.length;
    },
    get blocked() {
      return blockedNow();
    },
    stop: () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(watchdog);
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

/** 给底层 send 加硬上限：超时按发送失败处理，避免一次调用永久占住 `sending` */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`发送超时（${Math.round(ms / 1000)}s 未返回）`));
    }, ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
