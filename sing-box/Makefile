# SPDX-License-Identifier: GPL-2.0-only
#
# Copyright (C) 2022-2023 ImmortalWrt.org
# Copyright (C) 2026 UMI
#
# 按目标 $(ARCH) 映射 SagerNet 官方 musl 静态预编译二进制打包 sing-box（aarch64 / x86_64 / arm），
# 供应用源在线安装与 HomeProxy 页一键更新，避免受限 25.12 官方源的 1.12.x 旧版本。

include $(TOPDIR)/rules.mk

PKG_NAME:=sing-box
PKG_VERSION:=1.14.12
PKG_RELEASE:=1

ifeq ($(ARCH),aarch64)
  SING_BOX_ARCH:=arm64
  PKG_HASH:=2b082a0057182ef7aa8fce812739c5f82d9d4474365bf9a9b1747971705beec1
else ifeq ($(ARCH),x86_64)
  SING_BOX_ARCH:=amd64
  PKG_HASH:=af599c3122826740e6bf7fd17f5bda17727d997a7c84e915715ca2c3602568ba
else ifeq ($(ARCH),arm)
  SING_BOX_ARCH:=armv7
  PKG_HASH:=71f9e472b7a207e4438ceb3caa3a413490546acdd24bcf5a525d310ce9669c69
endif

PKG_SOURCE:=sing-box-$(PKG_VERSION)-linux-$(SING_BOX_ARCH)-musl.tar.gz
PKG_SOURCE_URL:=https://github.com/SagerNet/sing-box/releases/download/v$(PKG_VERSION)/

PKG_BUILD_DIR:=$(BUILD_DIR)/sing-box-$(PKG_VERSION)-linux-$(SING_BOX_ARCH)-musl

PKG_LICENSE:=GPL-3.0-or-later
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=UMI

# 官方预编译二进制已是 stripped 静态 ELF，跨架构 SDK 中跳过 strip 与依赖扫描
STRIP:=:
RSTRIP:=:
PKG_USE_MIPS16:=0

include $(INCLUDE_DIR)/package.mk

define Package/sing-box
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=The universal proxy platform (prebuilt)
  URL:=https://sing-box.sagernet.org/
  # 不强依赖 kmod-inet-diag/kmod-netlink-diag（仅进程名匹配可选，固件默认不带会导致在线装包失败）
  DEPENDS:=@(aarch64||x86_64||arm) +ca-bundle +kmod-tun
  CONFLICTS:=sing-box-tiny
  USERID:=sing-box=5566:sing-box=5566
endef

define Package/sing-box/description
  Sing-box is a universal proxy platform which supports hysteria, SOCKS, Shadowsocks,
  ShadowTLS, Tor, trojan, VLess, VMess, WireGuard and so on.
  Packaged from official SagerNet musl static release binaries.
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
