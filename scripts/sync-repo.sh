#!/bin/sh
# 将应用市场源（packages.adb、catalog.json、*.apk）同步到自建源服务器 repo.chinac.net（/srv/umiwrt-repo/apps/）。
# 用法：
#   ./scripts/sync-repo.sh                  # 从 origin/gh-pages 同步（兼容根目录与历史 sdk1/ 目录）
#   ./scripts/sync-repo.sh /path/to/out     # 从本地 build-repo.sh 输出目录增量同步
set -eu

REPO_HOST="${REPO_HOST:-173.242.120.232}"
REPO_USER="${REPO_USER:-root}"
REPO_PORT="${REPO_PORT:-22}"
REPO_PATH="${REPO_PATH:-/srv/umiwrt-repo/apps}"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname "$0")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
SSH_CMD="ssh -p $REPO_PORT -o BatchMode=yes -o ConnectTimeout=10"

if [ "${1:-}" != "" ]; then
	src="$1"
	[ -d "$src" ] || { echo "目录不存在: $src" >&2; exit 1; }
	$SSH_CMD "$REPO_USER@$REPO_HOST" "mkdir -p '$REPO_PATH'"
	rsync -av --chmod=D755,F644 -e "$SSH_CMD" "$src"/ "$REPO_USER@$REPO_HOST:$REPO_PATH/"
	$SSH_CMD "$REPO_USER@$REPO_HOST" "chown -R www-data:www-data '$REPO_PATH'"
else
	git -C "$REPO_ROOT" fetch origin gh-pages
	if git -C "$REPO_ROOT" ls-tree --name-only origin/gh-pages | grep -qx 'packages.adb'; then
		git -C "$REPO_ROOT" archive --format=tar origin/gh-pages | \
			$SSH_CMD "$REPO_USER@$REPO_HOST" "mkdir -p '$REPO_PATH' && tar -C '$REPO_PATH' --exclude='sdk*' --exclude='.nojekyll' -xf - && chown -R www-data:www-data '$REPO_PATH' && chmod -R a+rX '$REPO_PATH'"
	else
		git -C "$REPO_ROOT" archive --format=tar origin/gh-pages:sdk1 | \
			$SSH_CMD "$REPO_USER@$REPO_HOST" "mkdir -p '$REPO_PATH' && tar -C '$REPO_PATH' -xf - && chown -R www-data:www-data '$REPO_PATH' && chmod -R a+rX '$REPO_PATH'"
	fi
fi

$SSH_CMD "$REPO_USER@$REPO_HOST" "ls -la '$REPO_PATH' | head -n 20"
