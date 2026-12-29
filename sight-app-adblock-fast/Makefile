# SPDX-License-Identifier: GPL-2.0-only
#
# 广告过滤的 Sight 页面与权限：服务本身由 adblock-fast 提供；状态读 procd 服务数据，启停用宿主的 sight.setInitAction；
# 域名检查与限时暂停由本包的 rpcd 对象 sight.adblock-fast 提供。
# 安装时一次性把默认拦截列表换成国内常用的（uci-defaults/95-sight-adblock-fast-lists）。

include $(TOPDIR)/rules.mk

PKG_NAME:=sight-app-adblock-fast
PKG_VERSION:=1.3.1
PKG_RELEASE:=2

PKG_LICENSE:=GPL-2.0-only
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

define Package/sight-app-adblock-fast
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=Ad blocking page for Sight
  PKGARCH:=all
  # 启动项接口 sight.setInitAction 与 sight.rpc（ensure_run_dir / task_lock）要求 sight-ui 0.16.0 及以上
  EXTRA_DEPENDS:=sight-ui (>=0.16.0)
  DEPENDS:=+adblock-fast +rpcd +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-uci +sight-ui
endef

define Package/sight-app-adblock-fast/description
  Manage adblock-fast from the Sight UI: turn ad blocking on or off or pause
  it for a while, pick or add block-lists, add blocked or allowed domains,
  check whether a domain is blocked and see the current state.
endef

define Build/Compile
endef

define Package/sight-app-adblock-fast/install
	$(INSTALL_DIR) $(1)/www
	$(CP) ./htdocs/* $(1)/www/
	$(CP) ./root/* $(1)/
endef

define Package/sight-app-adblock-fast/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || /etc/init.d/rpcd reload
exit 0
endef

# 卸载后终止残留暂停进程、清理运行目录并重载 rpcd
define Package/sight-app-adblock-fast/postrm
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	if [ -f /var/run/sight-adblock-fast/pid ]; then
		pid=$$(cat /var/run/sight-adblock-fast/pid 2>/dev/null)
		case "$$pid" in
			''|*[!0-9]*) ;;
			*)
				grep -q 'sight-adblock-pause' "/proc/$$pid/cmdline" 2>/dev/null && kill "$$pid" 2>/dev/null || true
				;;
		esac
	fi
	rm -rf /var/run/sight-adblock-fast
	/etc/init.d/rpcd reload
fi
exit 0
endef

$(eval $(call BuildPackage,sight-app-adblock-fast))
