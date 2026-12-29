#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
#
# Copyright (C) 2022-2025 ImmortalWrt.org

NAME="homeproxy"

RESOURCES_DIR="/etc/$NAME/resources"
mkdir -p "$RESOURCES_DIR"

RUN_DIR="/var/run/$NAME"
LOG_PATH="$RUN_DIR/$NAME.log"
mkdir -p "$RUN_DIR"

log() {
	echo -e "$(date "+%Y-%m-%d %H:%M:%S") $*" >> "$LOG_PATH"
}

to_upper() {
	echo -e "$1" | tr "[a-z]" "[A-Z]"
}

# 兼容 wget-ssl 与 OpenWrt 默认 uclient-fetch，限制重定向与超时
fetch_url() {
	local out="$1"
	local url="$2"
	local token="$3"
	if [ -x /usr/bin/wget ]; then
		if [ -n "$token" ]; then
			/usr/bin/wget --timeout=15 --tries=2 --max-redirect=5 -q --header="Authorization: Bearer $token" -O "$out" -- "$url"
		else
			/usr/bin/wget --timeout=15 --tries=2 --max-redirect=5 -q -O "$out" -- "$url"
		fi
	elif [ -x /bin/uclient-fetch ]; then
		if [ -n "$token" ]; then
			/bin/uclient-fetch -T 15 -q --header="Authorization: Bearer $token" -O "$out" -- "$url"
		else
			/bin/uclient-fetch -T 15 -q -O "$out" -- "$url"
		fi
	else
		return 127
	fi
}

# 校验下载后的规则文件：去 CR/空行、拦截 HTML 错误页与非法条目，防止破坏 fw4 / dnsmasq
sanitize_and_validate() {
	local listtype="$1"
	local src="$2"
	local clean="$3"
	local max_bytes="$4"
	local min_lines="$5"

	local bytes
	bytes=$(wc -c < "$src" 2>/dev/null || echo 0)
	if [ "$bytes" -le 0 ] || [ "$bytes" -gt "$max_bytes" ]; then
		return 1
	fi
	if grep -Eqi '<(!doctype|html|head|body)' "$src"; then
		return 1
	fi

	tr -d '\r' < "$src" | sed -e '/^[[:space:]]*$/d' > "$clean"
	if [ "$listtype" = "china_list" ]; then
		sed -i -e 's/^full://' -e '/:/d' "$clean"
	fi

	local lines
	lines=$(wc -l < "$clean" 2>/dev/null || echo 0)
	if [ "$lines" -lt "$min_lines" ]; then
		return 1
	fi

	case "$listtype" in
	"china_ip4")
		grep -Evq '^([0-9]{1,3}\.){3}[0-9]{1,3}(/[0-9]{1,2})?$' "$clean" && return 1
		;;
	"china_ip6")
		grep -Evq '^[0-9A-Fa-f:]+(/[0-9]{1,3})?$' "$clean" && return 1
		;;
	"gfw_list"|"china_list")
		grep -Evq '^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$' "$clean" && return 1
		;;
	esac
	return 0
}

check_list_update() {
	local listtype="$1"
	local listrepo="$2"
	local listref="$3"
	local listname="$4"
	local lock="$RUN_DIR/update_resources-$listtype.lock"
	local github_token="$(uci -q get homeproxy.config.github_token)"

	exec 200>"$lock"
	if ! flock -n 200 2>"/dev/null"; then
		log "[$(to_upper "$listtype")] A task is already running."
		return 2
	fi

	local list_info
	list_info="$(fetch_url - "https://api.github.com/repos/$listrepo/commits?sha=$listref&path=$listname&per_page=1" "$github_token")"
	local list_sha="$(printf '%s' "$list_info" | jsonfilter -qe "@[0].sha")"
	local list_ver="$(printf '%s' "$list_info" | jsonfilter -qe "@[0].commit.message" | grep -Eo "[0-9-]+" | tr -d '-')"
	if [ -z "$list_sha" ] || [ -z "$list_ver" ]; then
		log "[$(to_upper "$listtype")] Failed to get the latest version, please retry later."
		return 1
	fi

	local local_list_ver="$(cat "$RESOURCES_DIR/$listtype.ver" 2>"/dev/null" || echo "NOT FOUND")"
	if [ "$local_list_ver" = "$list_ver" ]; then
		log "[$(to_upper "$listtype")] Current version: $list_ver."
		log "[$(to_upper "$listtype")] You're already at the latest version."
		return 3
	else
		log "[$(to_upper "$listtype")] Local version: $local_list_ver, latest version: $list_ver."
	fi

	local raw="$RUN_DIR/$listname.raw"
	local clean="$RUN_DIR/$listname.clean"
	rm -f "$raw" "$clean"
	if ! fetch_url "$raw" "https://fastly.jsdelivr.net/gh/$listrepo@$list_sha/$listname" "" || [ ! -s "$raw" ]; then
		rm -f "$raw" "$clean"
		log "[$(to_upper "$listtype")] Update failed."
		return 1
	fi

	local max_bytes=2097152 min_lines=50
	case "$listtype" in
	"china_ip4") min_lines=100 ;;
	"gfw_list"|"china_list") max_bytes=4194304 ;;
	esac

	if ! sanitize_and_validate "$listtype" "$raw" "$clean" "$max_bytes" "$min_lines"; then
		rm -f "$raw" "$clean"
		log "[$(to_upper "$listtype")] Downloaded file failed validation; keeping existing list."
		return 1
	fi

	rm -f "$raw"
	mv -f "$clean" "$RESOURCES_DIR/$listtype.${listname##*.}"
	printf '%s\n' "$list_ver" > "$RESOURCES_DIR/$listtype.ver"
	log "[$(to_upper "$listtype")] Successfully updated."

	return 0
}

case "$1" in
"china_ip4")
	check_list_update "$1" "1715173329/IPCIDR-CHINA" "master" "ipv4.txt"
	;;
"china_ip6")
	check_list_update "$1" "1715173329/IPCIDR-CHINA" "master" "ipv6.txt"
	;;
"gfw_list")
	check_list_update "$1" "Loyalsoldier/v2ray-rules-dat" "release" "gfw.txt"
	;;
"china_list")
	check_list_update "$1" "Loyalsoldier/v2ray-rules-dat" "release" "direct-list.txt"
	;;
*)
	echo -e "Usage: $0 <china_ip4 / china_ip6 / gfw_list / china_list>"
	exit 1
	;;
esac
