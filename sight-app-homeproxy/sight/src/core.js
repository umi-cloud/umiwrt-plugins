/*
 * sing-box 核心的检查、二进制/apk 更新与回滚（sight.homeproxy core_task / core_start）的纯函数。
 */

const MIRROR_RE = /^https:\/\/[A-Za-z0-9._:/-]+$/;

/** 纯函数：校验可选 GitHub 镜像前缀（留空合法，否则须为无空白的 https:// 地址且 <= 200 字符） */
export function isValidMirror(url) {
	const s = String(url ?? '').trim();
	return !s || (s.length <= 200 && MIRROR_RE.test(s));
}

/**
 * 纯函数：core_task 的返回 → 更新区的状态。
 * kind：unsupported 设备既无支持架构也无 apk；idle 还没检查过；running 任务进行中；
 * available 有新版 version；latest 已是最新；upgraded 已更新/安装到 version；
 * rolled_back 已回滚到 version；failed 失败，output 为命令输出。
 */
export function coreUpdateState(r) {
	if (!r?.supported) return { kind: 'unsupported' };
	const meta = {
		hasApk: !!r.has_apk,
		arch: r.arch || '',
		hasBackup: !!r.has_backup,
		backupVersion: r.backup_version || '',
		currentVersion: r.current_version || '',
	};
	const task = r.task;
	if (!task) return { kind: 'idle', ...meta };
	const source = task.source || 'binary';
	if (task.state === 'running') return { kind: 'running', action: task.action, source, ...meta };
	if (task.state !== 'done') return { kind: 'failed', action: task.action, source, output: r.output || '', ...meta };
	const stale = task.update_code != null && task.update_code !== 0;
	if (task.action === 'rollback') {
		return {
			kind: 'rolled_back', action: task.action, source, version: task.current || meta.currentVersion,
			from: task.from || '', restarted: !!task.restarted, restartFailed: !!task.restart_failed,
			time: task.finished, output: r.output || '', ...meta,
		};
	}
	if (task.action === 'upgrade' || task.action === 'install_upload') {
		const changed = task.current && task.current !== task.from;
		return (changed || task.action === 'install_upload')
			? {
				kind: 'upgraded', action: task.action, source, version: task.current, from: task.from,
				restarted: !!task.restarted, restartFailed: !!task.restart_failed,
				time: task.finished, output: r.output || '', ...meta,
			}
			: { kind: 'latest', source, time: task.finished, output: r.output || '', ...meta };
	}
	return task.latest
		? { kind: 'available', source, version: task.latest, current: task.current, time: task.finished, stale, output: r.output || '', ...meta }
		: { kind: 'latest', source, time: task.finished, stale, output: r.output || '', ...meta };
}
