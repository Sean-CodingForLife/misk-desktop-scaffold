# 全量审计与优化计划

## 目标

对 `misk-desktop-scaffold` 做一次只读全量审计，识别并规划可落地的优化项，覆盖性能、内存、正确性、安全性、可维护性、测试、构建与可访问性。本计划不修改源码；实施需切换到具备写权限的 agent。

## 范围

- 主进程：`src/main/**`（窗口、IPC、服务、安全、协议）
- 预加载：`src/preload/index.ts`
- 共享层：`src/shared/**`
- 渲染层：`src/renderer/src/**`（壳、核心、模块）
- 配置与脚本：`biome.json`、`tsconfig.json`、`vitest.config.mts`、`electron.vite.config.ts`、`scripts/*`
- 测试：`tests/**`

## 审计方法

- 目录与文件结构盘点
- 关键路径阅读：IPC 契约、设置/会话、工作区、文件、命令/路由/标签、启动流程
- 静态模式扫描：`console.*`、`any`、`TODO/FIXME`、禁用的 lint 规则、覆盖率阈值
- 对照测试覆盖范围，识别未覆盖的高风险模块

## 优先级定义

- **P0**：影响数据完整性、安全边界或主路径性能，应在下一轮优先处理
- **P1**：明显性能/内存/健壮性收益，可独立分批实施
- **P2**：工程化、可维护性、测试与体验改进，可长期推进

## P0 任务

- [ ] **OPT-01** `src/main/services/fs-utils.ts:10-24`：原子写入每次执行 `fs.copyFile(file, ${file}.bak)`，双倍 I/O 且遗留 `.bak`。改为可选备份（默认关闭或仅在显式请求时执行），并清理失败时的 `.tmp` 残留。
- [ ] **OPT-02** `src/main/services/workspace.ts:199-200`：`findFiles` 使用 `queue.shift()`，大目录扫描为 O(n²)。改为索引游标遍历。
- [ ] **OPT-03** `src/main/services/workspace.ts:111-154`：`list` 串行 `fs.stat`。改为并发 stat（带并发上限）或缓存 mtime/size。
- [ ] **OPT-04** `src/main/services/diagnostics.ts:54-61`：`readLogTail` 读取整份日志（最多 5MB）再切片。改为读取文件尾部固定字节数。
- [ ] **OPT-05** `src/main/services/path-guard.ts:43-44`：每次 `assertRealInside` 都 `fs.realpath(root)`。按 root 缓存已解析根路径（失效时回退重解析）。
- [ ] **OPT-06** `src/main/services/files.ts:98-114`：`read` 可按 `maxBytes` 分配超大 Buffer。增加硬上限并拒绝异常输入。
- [ ] **OPT-07** `src/main/services/files.ts:123-135` 与 `src/main/ipc/register.ts`：`files:write`、`settings:export/import`、`diagnostics:export` 使用非原子写入。统一走 `writeFileAtomic`。
- [ ] **OPT-08** `src/main/app-protocol.ts:46-72`：`mimeFor` 与 `src/shared/mime.ts` 重复。复用 `mimeForPath`，避免漂移与重复包体。

## P1 任务

### 性能与内存

- [ ] **OPT-09** `src/renderer/src/shell/layout/ViewStack.tsx:86-89`：非激活标签默认 `keepAlive` 为 true，所有视图常驻。改为默认不保留（按视图声明 opt-in），并更新需要状态保留的视图。
- [ ] **OPT-10** `src/renderer/src/shell/overlays/CommandPalette.tsx:54-56`：recent 查找为 `commands.find` 嵌套，O(n²)。构建 `Map<string, PaletteCommand>`。
- [ ] **OPT-11** `src/renderer/src/shell/hooks/useGlobalKeybindings.ts:45-57`：每次 keydown 遍历全部命令并重复解析绑定。预计算绑定映射，仅在 settings 变更时重建。
- [ ] **OPT-12** `src/renderer/src/core/toast/store.ts:24-26`：自动关闭定时器在手动关闭时未清除，长会话泄漏。按 toast id 跟踪 timer 并在 `dismiss` 中清理。
- [ ] **OPT-13** `src/renderer/src/modules/tasks/BoardView.tsx:236-240`：`TasksStatusItem` 每次渲染过滤全部任务。改为 zustand 选择器或 `useMemo`。
- [ ] **OPT-14** `src/renderer/src/modules/workspace/WorkspacePanel.tsx:29`：`FileIcon` 每次调用重建正则。提升到模块作用域。
- [ ] **OPT-15** `src/main/services/workspace.ts:195`：每次 `findFiles` 重建 `Set`。拆分常量集合与用户 ignore，合并一次。
- [ ] **OPT-16** `src/main/services/workspace.ts:233-259`：`fs.watch({ recursive: true })` 对大目录开销高。增加可配置的监听开关/忽略规则，并在 Linux 明确降级（recursive 不支持）。
- [ ] **OPT-17** `src/main/services/path-guard.ts:43-55`：`reveal`/`openExternal` 未对真实路径做逃逸校验。对所有对外暴露路径调用 `assertRealInside`。

### 正确性与健壮性

- [ ] **OPT-18** `src/renderer/src/core/close-guards.ts:10-20`：守卫串行执行。评估改为 `Promise.all` 并保留拒绝短路语义；至少避免单个异常阻断后续守卫。
- [ ] **OPT-19** `src/renderer/src/core/navigation.ts:278-287`：会话恢复 activeIndex 在过滤后可能指向错误标签。重新计算 active id 对应索引，避免越界/错位。
- [ ] **OPT-20** `src/main/services/session.ts:41-50`：`patch` 的 `sessionSchema.parse` 可抛 ZodError，IPC 虽捕获但会话状态已部分更新。改为先校验再提交 `this.value`。
- [ ] **OPT-21** `src/renderer/src/shell/hooks/useSessionPersistence.ts`：卸载时仅清定时器，可能丢失最后一次变更。在卸载/关闭前 `flush` 一次。

## P2 任务

### 可维护性与一致性

- [ ] **OPT-22** `biome.json:29-37`：`noNonNullAssertion`、`useExhaustiveDependencies`、多条 a11y 规则被关闭。逐步修复代码并重新启用，避免长期技术债。
- [ ] **OPT-23** `vitest.config.mts:39-44`：覆盖率阈值偏低（55/50/45/55）。随测试补齐逐步提高。
- [ ] **OPT-24** `electron.vite.config.ts:36-40`：renderer 无手动分包。增加 vendor chunks（react、router、query、radix 等）提升缓存复用。
- [ ] **OPT-25** `src/main/services/secrets.ts`：`set/get/delete` 缺少 key 校验与并发保护；与 settings/session 一致化，增加 key pattern 校验。
- [ ] **OPT-26** `src/shared/constants.ts` 与 `src/main/services/workspace.ts`：扫描/列表上限硬编码。暴露为可配置设置或至少集中常量并文档化。

### 测试缺口

- [ ] **OPT-27** 主进程服务无单测：`path-guard` 已测，但 `fs-utils`、`storage`、`settings`、`session`、`workspace.findFiles/list` 未覆盖。补充 Vitest（node 环境）测试。
- [ ] **OPT-28** 渲染层高风险逻辑未测：`navigation`（openView/closeTab/restoreSessionTabs）、`commands/registry`、`ViewRegistry`。补充组件/单元测试。
- [ ] **OPT-29** E2E 仅覆盖启动与截图。增加工作区打开、标签切换、命令面板、设置导入导出的 Playwright 用例。

### 可访问性与交互

- [ ] **OPT-30** `src/renderer/src/modules/workspace/WorkspacePanel.tsx`：树节点使用 `button` 但缺少 roving tabindex/aria-level。按 WAI-ARIA tree pattern 补充键盘导航。
- [ ] **OPT-31** `src/renderer/src/shell/overlays/CommandPalette.tsx`：recent 与 groups 的键盘导航/aria 标注不完整。补充 `aria-label` 与焦点管理。
- [ ] **OPT-32** 全局快捷键在可编辑元素中的判断仅基于标签名。扩展到 `contenteditable` 与自定义输入组件。

## 跨切面风险

- 修改 `keepAlive` 默认值会影响视图状态保留，需要逐视图评估并提供迁移说明。
- 工作区监听改为可配置后，文件树刷新策略需同步调整，避免 stale 数据。
- 提高覆盖率阈值前必须先补齐测试，否则 `npm run verify` 会失败。

## 验证计划

- 运行 `npm run lint`、`npm run typecheck`、`npm run test:coverage`、`npm run build`（需具备执行权限）
- 对 P0/P1 项补充针对性单测与 e2e
- 使用大目录（>10k 文件）与多标签场景做手动性能对比
- 检查 `.bak`/`.tmp` 残留与内存占用（Chrome DevTools / Electron process metrics）

## 范围外

- 托盘、全局快捷键、多窗口、自动更新、运行时插件、遥测等 README 明确“有意不做”的能力
- 全面 UI 重设计与主题系统重构

## 未决问题

1. 工作区监听是否应改为默认关闭、由用户显式开启？（影响文件树实时性）
2. `keepAlive` 默认值变更是否接受破坏性体验变化？（影响内存与状态保留）
3. 覆盖率目标提升到多少（建议 lines ≥ 70、branches ≥ 60）？
