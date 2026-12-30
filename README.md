# umiwrt-plugins

UmiWrt 自维护的应用 feed。每个目录是一个 OpenWrt 包，连同它在 [Sight](https://github.com/umi-cloud/sight) 里的页面一起维护；许可证以各目录内的 LICENSE 为准。

| 目录 | 内容 | 上游与基线 |
|------|------|------------|
| `sight-app-homeproxy/` | HomeProxy 后端（sing-box 客户端）与 Sight 页面，不含 LuCI 界面，不依赖 luci-base | [immortalwrt/homeproxy](https://github.com/immortalwrt/homeproxy) `master` `fadaa67` |
| `sight-app-ddns/` | DDNS 的 Sight 页面、权限与状态接口 `sight.ddns`（移植自 luci-app-ddns，Apache-2.0）；服务由 `ddns-scripts` 提供 | 页面原创；`sight.ddns` 取自 luci-app-ddns |
| `sight-app-docker/` | Docker 的 Sight 页面、权限与引擎接口 `sight.docker.*`（移植自 luci-app-dockerman 的 rpcd 后端，Apache-2.0），以及本包新增的 `sight.docker`：日志（可按时间增量读取）、全部运行中容器的资源采样（`usage`）、经 dockerd 搜索 Docker Hub（`search`，限时 10 秒）、日志占用（`logs_usage`）、数据目录所在文件系统（`root_status`）、后台任务（`pull_start` 下载镜像、`recreate_start` 更新/编辑时重建容器并在失败时恢复原容器、`update_start` 批量更新或批量按新配置重建（如补日志上限）、`migrate_start` 换数据目录后按配置迁移网络/卷/容器/Compose 项目、`check_start` 向仓库查询镜像摘要检查更新（不下载，结果由 `check_list` 读取）、`compose_start` Compose 项目启停与更新，`task_status` 查询）、Compose 项目文件（`compose_list`/`compose_read`/`compose_write`，存 `/etc/sight-docker/compose/`）、一次性容器终端（`terminal_start`/`terminal_status`/`terminal_stop`，ttyd 只监听 LAN 侧地址）；装包时预置国内镜像加速（只做一次）。引擎由 `dockerd` 提供，终端依赖 `ttyd` 与 `docker`（CLI），Compose 依赖 `docker-compose`；与 luci-app-dockerman 互斥 | 页面原创；`sight.docker.*` 取自 luci-app-dockerman |
| `sight-app-ttyd/` | 路由器终端：按需启动一次性的 ttyd 会话（只监听 LAN 侧地址、一次性路径、只接受一个连接），以 root 登录；接口 `sight.ttyd` | 无（本仓库原创，会话机制同 sight-app-docker 的容器终端） |
| `sight-app-adblock-fast/` | 广告过滤：开关与限时暂停、拦截列表（含自加列表与内存估算）、域名检查、自定义拦截/放行域名、强制使用路由器 DNS、定时更新；服务由 `adblock-fast` 提供（状态读 procd 服务数据），检查与暂停为本包的 `sight.adblock-fast`；安装时一次性把自带的未开启预置列表换成 anti-AD（预先勾选）与 217heidai adblockfilters Lite | 无（本仓库原创） |
| `sing-box/` | `sing-box` 核心运行包（`aarch64_cortex-a53`，SagerNet 官方 `linux-arm64-musl` 静态预编译二进制 + OpenWrt 配置与 init 脚本），供应用市场随 HomeProxy 在线安装或一键升级 | [SagerNet/sing-box](https://github.com/SagerNet/sing-box) `v1.14.12` |

## 使用

```sh
echo "src-git umiwrt_plugins https://github.com/umi-cloud/umiwrt-plugins.git" >> feeds.conf.default
./scripts/feeds update umiwrt_plugins
./scripts/feeds install -a -p umiwrt_plugins
```

`sight-app-homeproxy` 声明了 `CONFLICTS luci-app-homeproxy`，与 luci feed 里的原包二选一。

`sight-app-homeproxy` 与它依赖的 `sing-box` 不进固件，由应用市场安装：本仓库同时提供 `aarch64_cortex-a53` 架构的最新 `sing-box` 预编译包（其它架构仍由设备自带的 OpenWrt/ImmortalWrt 软件源提供）。它依赖的内核模块（`kmod-nft-tproxy`、`kmod-tun`）必须与内核一致，由固件配置显式选入（见 UmiWrt 的 `bpi-r4*.config`）。

## 应用源

Sight 的应用市场从自建源安装插件。推送到 `master` 后 CI（`.github/workflows/publish.yml`）在 ImmortalWrt SDK 镜像里编出全部应用包与附带依赖包（`sing-box`），生成签名索引 `packages.adb` 与多语言目录 `catalog.json`（含中英文名称、简介与图标），发布到 `gh-pages` 并在配置 `REPO_SSH_KEY` 后自动同步到自建源固定路径：

```
https://repo.chinac.net/apps/packages.adb
```

- 应用源使用固定路径 `/apps/`，不再按 `SDK_VERSION` 变更目录名；构建时 `catalog.py` 仍校验全部插件的 `sdk` 版本一致，宿主与插件的最低版本兼容性通过 `manifest.json` 与 `EXTRA_DEPENDS` 约束。
- 签名私钥放在仓库 Secrets 的 `SIGHT_APPS_SIGN_KEY`，公钥随 `sight` 装到设备 `/etc/apk/keys/sight-apps.pem`。
- 发新版本要提高包的 `PKG_VERSION` 或 `PKG_RELEASE`，设备上才会出现「有更新」。
- 本机手动同步到自建源：`./scripts/sync-repo.sh`（默认拉取 `origin/gh-pages`，也可传入本地 `build-repo.sh` 输出目录）。
- 本地生成测试源：`SIGN_KEY="$(cat 私钥.pem)" docker run --rm -e SIGN_KEY -v $PWD:/src:ro -v /tmp/repo:/out immortalwrt/sdk:x86-64-openwrt-25.12 sh /src/scripts/build-repo.sh /src /out`（`/tmp/repo` 需对容器内 uid 1000 可写）。

## 包的结构

```
sight-app-<id>/
  Makefile
  root/                          后端：init 脚本、配置生成、rpcd 方法、默认配置（只带页面的包没有这部分，后端由依赖的包提供）
  root/usr/share/rpcd/acl.d/sight-plugin-<id>.json   Sight 页面所需的权限
  sight/                         Sight 页面源码（不进固件）
    plugin.json  src/  i18n/  test/  scripts/
  htdocs/sight-plugins/<id>/     页面构建产物，提交入库
```

页面与 Sight 共用运行时和组件，约定见 sight 的 `docs/plugins.md`。

打包约定：

- 不依赖 LuCI（`luci-base`、`luci-app-*`）。需要的 LuCI 后端移植进本包，保留原版权与许可声明，`PKG_LICENSE` 列出全部许可证；`LICENSE` 放在包目录。
- rpcd 对象一律叫 `sight.<id>`（子对象 `sight.<id>.<x>`），失败用 ubus 状态码，公共辅助从宿主的 `sight.rpc` 引用，约定见 sight 的 `docs/rpc.md`；启动项操作调宿主的 `sight.setInitAction`，包里用 `EXTRA_DEPENDS:=sight (>=0.16.0)` 约束宿主版本。
- 与提供同名 rpcd 对象的 LuCI 包用 `CONFLICTS` 互斥，不写 `PROVIDES luci-app-*`（会连带选中 LuCI 翻译包）。
- `postinst`、`postrm` 都重载 rpcd，装卸后接口与权限即时生效或撤下。
- 不移植把参数直接拼进 shell 的方法；需要执行命令时用参数数组。

## 开发

以下命令里 `SIGHT_UI` 指向 `umi-cloud/sight` 仓库的本地检出。

```sh
# 构建页面（必须用 sight 的工具，保证与宿主同一版本的 Svelte）
cd $SIGHT_UI && PLUGIN_DIR=/path/to/umiwrt-plugins/sight-app-homeproxy docker compose run --rm plugin-build

# 单元测试
cd sight-app-homeproxy && node --import $SIGHT_UI/scripts/sdk-register.mjs --test sight/test/*.test.mjs

# 真实流程（专用测试容器，会修改并恢复配置）
SIGHT_UI=$SIGHT_UI LUCI_URL=http://127.0.0.1:8143 CONTAINER=<容器名> node sight/scripts/flow-check.mjs
```

改了 `sight/` 下的源码后要重新构建并提交 `htdocs/sight-plugins/`。sight 递增 `SDK_VERSION` 后，所有页面都要重新构建。

## 跟进上游

各包保留上游提交历史，按子目录合并：

```sh
git remote add homeproxy-upstream https://github.com/immortalwrt/homeproxy.git
git fetch homeproxy-upstream
git merge -X subtree=sight-app-homeproxy homeproxy-upstream/master
```

本仓库删掉了上游的 LuCI 界面（`htdocs/luci-static`、`menu.d`、`po/`）并重写了 `Makefile`，上游改到这些文件时合并会报冲突，保持删除、保留本仓库的 `Makefile` 即可。`root/etc/homeproxy/scripts/homeproxy.uc` 自带 URL 编解码（取代 `luci.http`，`update_subscriptions.uc` 改从 `homeproxy` 导入），上游改到这两处的 import 时保留本仓库的写法。`update_subscriptions.uc` 另外每次运行都把结果写进 `/etc/homeproxy/subscription_status.json`（`write_status`，Sight 页面按订阅展示更新结果），合并时保留这几处调用。它还在删除节点前跳过被自定义分流出站引用的节点（`custom_used`），合并时同样保留。Sight 不管理服务端，删掉了 `generate_server.uc`、init/防火墙/日志清理里的服务端（`sing-box-s`）分支，以及 `sight.homeproxy` 里上游的 `certificate_write`、`singbox_generator` 与 `sing-box-s` 日志类型。合并后更新上表的基线。
