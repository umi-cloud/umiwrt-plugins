# SPDX-License-Identifier: GPL-2.0-only
#
# Copyright (C) 2022-2023 ImmortalWrt.org
#
# HomeProxy 后端（源自 immortalwrt/homeproxy）与它的 Sight 页面；不含 LuCI 界面。

include $(TOPDIR)/rules.mk

PKG_NAME:=sight-app-homeproxy
PKG_VERSION:=1.8.0
PKG_RELEASE:=1

PKG_LICENSE:=GPL-2.0-only
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

define Package/sight-app-homeproxy
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=HomeProxy (sing-box) for Sight
  PKGARCH:=all
  # 共享模块 sight.rpc（ensure_run_dir / task_alive）要求 sight >= 0.16.0，配置语法要求 sing-box >= 1.12.0
  EXTRA_DEPENDS:=sight (>=0.16.0), sing-box (>=1.12.0)
  DEPENDS:= \
	+sing-box \
	+ca-bundle \
	+firewall4 \
	+ip-full \
	+jsonfilter \
	+kmod-nft-tproxy \
	+ucode-mod-digest \
	+rpcd +rpcd-mod-ucode \
	+ucode-mod-fs \
	+ucode-mod-math \
	+ucode-mod-socket \
	+ucode-mod-ubus \
	+ucode-mod-uci \
	+sight
  # 只声明互斥，不 PROVIDES luci-app-homeproxy：否则会连带选中 LuCI 的翻译包
  CONFLICTS:=luci-app-homeproxy
endef

define Package/sight-app-homeproxy/description
  The HomeProxy proxy platform (sing-box client) managed from the Sight UI.
  Ships the HomeProxy backend and its Sight page; the LuCI views are not included.
endef

define Package/sight-app-homeproxy/conffiles
/etc/config/homeproxy
/etc/homeproxy/certs/
/etc/homeproxy/ruleset/
/etc/homeproxy/resources/direct_list.txt
/etc/homeproxy/resources/proxy_list.txt
endef

define Build/Compile
endef

define Package/sight-app-homeproxy/install
	$(INSTALL_DIR) $(1)/www
	$(CP) ./htdocs/* $(1)/www/
	$(CP) ./root/* $(1)/
endef

define Package/sight-app-homeproxy/postinst
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	/etc/init.d/rpcd reload
	# 把新装入的 /etc/config/homeproxy 写入 config.md5，避免装包后首次保存不触发 procd 重载
	/sbin/reload_config >/dev/null 2>&1 || true
fi
exit 0
endef

# 卸载后撤下本包注册的接口与权限；彻底卸载（非升级）时清理防火墙 include 规则
define Package/sight-app-homeproxy/postrm
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	if [ ! -e /etc/init.d/homeproxy ]; then
		uci -q batch <<-EOF >/dev/null 2>&1
			delete firewall.homeproxy_pre
			delete firewall.homeproxy_forward
			delete firewall.homeproxy_input
			delete firewall.homeproxy_post
			commit firewall
		EOF
		fw4 reload >/dev/null 2>&1 || true
	fi
	/etc/init.d/rpcd reload
fi
exit 0
endef

$(eval $(call BuildPackage,sight-app-homeproxy))
