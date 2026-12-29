# SPDX-License-Identifier: GPL-3.0-only
#
# Copyright (C) 2022-2023 ImmortalWrt.org
# Copyright (C) 2026 UMI
#
# 使用 SagerNet 官方 linux-arm64-musl 静态预编译二进制打包 sing-box（aarch64_cortex-a53），
# 供应用源在线安装与 HomeProxy 页一键更新，避免受限 25.12 官方源的 1.12.x 旧版本。

include $(TOPDIR)/rules.mk

PKG_NAME:=sing-box
PKG_VERSION:=1.14.12
PKG_RELEASE:=1

PKG_SOURCE:=sing-box-$(PKG_VERSION)-linux-arm64-musl.tar.gz
PKG_SOURCE_URL:=https://github.com/SagerNet/sing-box/releases/download/v$(PKG_VERSION)/
PKG_HASH:=2b082a0057182ef7aa8fce812739c5f82d9d4474365bf9a9b1747971705beec1

PKG_BUILD_DIR:=$(BUILD_DIR)/sing-box-$(PKG_VERSION)-linux-arm64-musl

PKG_LICENSE:=GPL-3.0-or-later
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=UMI

# 官方预编译二进制已是 stripped 的 aarch64 静态 ELF，跨架构 SDK 中跳过 strip 与依赖扫描
STRIP:=:
RSTRIP:=:
PKG_USE_MIPS16:=0

include $(INCLUDE_DIR)/package.mk

define Package/sing-box
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=The universal proxy platform (prebuilt aarch64)
  URL:=https://sing-box.sagernet.org/
  DEPENDS:=+ca-bundle +kmod-inet-diag +kmod-netlink-diag +kmod-tun
  CONFLICTS:=sing-box-tiny
  USERID:=sing-box=5566:sing-box=5566
  PKGARCH:=aarch64_cortex-a53
endef

define Package/sing-box/description
  Sing-box is a universal proxy platform which supports hysteria, SOCKS, Shadowsocks,
  ShadowTLS, Tor, trojan, VLess, VMess, WireGuard and so on.
  Packaged from official SagerNet linux-arm64-musl static release binary.
endef

define Package/sing-box/conffiles
/etc/config/sing-box
/etc/sing-box/
endef

define Build/Configure
endef

define Build/Compile
endef

define Package/sing-box/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/sing-box $(1)/usr/bin/sing-box

	$(INSTALL_DIR) $(1)/etc/sing-box
	$(INSTALL_DATA) ./files/config.json $(1)/etc/sing-box/config.json

	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./files/sing-box.conf $(1)/etc/config/sing-box

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/sing-box.init $(1)/etc/init.d/sing-box
endef

$(eval $(call BuildPackage,sing-box))
