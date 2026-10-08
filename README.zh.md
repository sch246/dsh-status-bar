# 可配置 Web 状态栏

[English](README.md)

此 Bundle 增强 DeepSeek Harness 原生 Composer，提供 17 个可独立开关、排序的遥测段。精确支持 Harness `0.2.1-alpha.1` 与 Cordis `4.0.5-alpha.1`。插件不拥有 Harness 源码补丁或逆向收据。

默认启用状态、模型、回合/步骤、耗时、速度、缓存命中、token、上下文、实时吞吐、会话时间、任务、队列、错误 13 段；标题、工作目录、预设、估算费用默认关闭。缺少数据的段不显示。默认换行，并将每段限制在 Composer 宽度内。

## 安装与移除

先在隔离目录构建，再通过内建 Harness CLI 操作明确指定的 Home 和 profile。安装前检查精确原生 peer 版本。所有修改使用官方 `dsh plugin` 事务；检查包含 manifest、lock importer、安装模块与 Bundle 成员关系。移除后仍可解析或悬空的插件链接会导致检查失败。

```sh
pnpm install --frozen-lockfile
DSH_CHECKOUT=/absolute/harness pnpm run build
export DSH_CHECKOUT=/absolute/harness
export DSH_HOME=/absolute/private-home
export DSH_PROFILE=web
pnpm run setup -- --install
pnpm run inspect
pnpm run remove -- --remove
```

未带显式修改参数的 `setup`、`remove` 只检查。安装前先由目标 Harness 准备 profile。Bundle 成员变化后，重启已获授权的实例；本包命令不会重启托管服务。

插件用生命周期注册接管原生 `activity` dock，并抑制 `usage` dock。卸载释放两项注册，恢复官方统计。总开关隐藏自定义状态栏；Bundle 仍加载时，Host 用量账本继续运行。

## 偏好与遥测

专用状态栏设置页与 Composer 齿轮共用 `localStorage["dsh.statusBar.v1"]`，保存总开关、换行、段顺序、币种和逐模型价目本。全部段关闭后重载仍保持空列表。重置恢复 13 段与空价目本。价目是本地用户偏好，不是提供方账单；只有 token 用量与配置价格允许估算时才显示费用，并以 `≈` 标识。

各段数据来源见 [英文参考表](README.md#preferences-and-telemetry)。实时吞吐来自官方瞬态 Assistant 流，重试按 attempt 身份重置，结束后归零；队列来自原生 Composer 输入状态。模型和逐模型用量来自合法 Session 事件投影，统计、token、上下文、任务沿用原生公开数据。

用量弹窗包含 token 汇总、近期步骤与本地用量图。图表只请求 Harness 同源 `/status-bar/api/usage`。原生 Connection 服务在返回任何图表数据前执行 Host/Origin 检查和浏览器认证；关闭认证时仍执行 Host/Origin 检查。插件不会向外部发送请求，也不读取凭据。

Host 历史位于 `<DSH_HOME>/dsh-status-bar/usage.jsonl`，默认 `~/.dsh/dsh-status-bar/usage.jsonl`。字段仅为时间戳、模型 id、输入/缓存读取/缓存写入/输出 token 数，不保存 prompt、response 或文件内容。路径与记录格式继承保留的 0.1.6 部署；Home 不变时无物理迁移。Home 改变时，应在停止旧写入方后明确复制这一账本到新 Home 的对应位置；不要为遥测复制 Session 对话。卸载保留账本与浏览器偏好。

## 开发

`DSH_CHECKOUT` 必须指定绝对原生源码目录。`pnpm run build` 根据原生源码别名检查 Host/Client 类型，输出包声明与 Host 模块，并构建真实 ModuleLoader 浏览器产物 `lib/client.js`。vendor 保持自身编译选项。构建只写插件目录与本地依赖链接，不在 Harness 内建立 junction。

```sh
DSH_CHECKOUT=/absolute/harness pnpm run typecheck
DSH_CHECKOUT=/absolute/harness pnpm run verify
```

提交的 `lib/` 让本地/Git 安装无需安装时构建。`verify` 重建并拒绝产物漂移。运行验收仍需私有 Web 与浏览器交互，产物一致不能单独建立运行验收。
