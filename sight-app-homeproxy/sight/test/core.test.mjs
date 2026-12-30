import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coreUpdateState } from '../src/core.js';
import { localTime, versionText, durationParts } from '../src/format.js';

test('核心更新状态：不支持、未检查、进行中、有新版、已是最新、已更新、回滚、失败', () => {
	const meta = { hasApk: false, arch: '', hasBackup: false, backupVersion: '', currentVersion: '' };
	assert.deepEqual(coreUpdateState({ supported: false, task: null }), { kind: 'unsupported' });
	assert.deepEqual(coreUpdateState({ supported: true, task: null }), { kind: 'idle', ...meta });
	assert.deepEqual(coreUpdateState({ supported: true, task: { action: 'check', state: 'running' } }), { kind: 'running', action: 'check', source: 'binary', ...meta });
	assert.deepEqual(coreUpdateState({ supported: true, task: { action: 'check', source: 'apk', state: 'done', finished: 9, current: '1.12.25-r1', latest: '1.12.26-r1', update_code: 0 } }), { kind: 'available', source: 'apk', version: '1.12.26-r1', current: '1.12.25-r1', time: 9, stale: false, output: '', ...meta });
	assert.deepEqual(coreUpdateState({ supported: true, task: { action: 'check', source: 'apk', state: 'done', finished: 9, current: '1.12.25-r1', latest: '', update_code: 1 } }), { kind: 'latest', source: 'apk', time: 9, stale: true, output: '', ...meta });
	assert.deepEqual(coreUpdateState({ supported: true, task: { action: 'upgrade', state: 'done', finished: 9, from: 'a', current: 'b', restarted: false, restart_failed: true } }), { kind: 'upgraded', action: 'upgrade', source: 'binary', version: 'b', from: 'a', restarted: false, restartFailed: true, time: 9, output: '', ...meta });
	assert.equal(coreUpdateState({ supported: true, task: { action: 'upgrade', state: 'done', finished: 9, from: 'a', current: 'a' } }).kind, 'latest');
	assert.equal(coreUpdateState({ supported: true, task: { action: 'install_upload', state: 'done', finished: 9, from: 'a', current: 'a' } }).kind, 'upgraded');
	assert.equal(coreUpdateState({ supported: true, task: { action: 'rollback', state: 'done', finished: 9, from: 'b', current: 'a', restarted: true } }).kind, 'rolled_back');
	assert.deepEqual(coreUpdateState({ supported: true, task: { action: 'upgrade', state: 'failed', code: 1 }, output: 'ERROR: x' }), { kind: 'failed', action: 'upgrade', source: 'binary', output: 'ERROR: x', ...meta });
});

test('格式：本地时间、规则库版本时间戳、时长拆分', () => {
	assert.match(localTime(0), /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
	assert.equal(versionText('202610182205'), '2026-10-18 22:05');
	assert.equal(versionText('20261018220544'), '2026-10-18 22:05');
	assert.equal(versionText('v1'), 'v1');
	assert.deepEqual(durationParts(90061), { days: 1, hours: 1, minutes: 1 });
	assert.deepEqual(durationParts(5), { days: 0, hours: 0, minutes: 1 });
});

test('核心下载资产选择：主流架构只选 musl 静态包，不回退到 glibc 包', () => {
	const scriptPath = fileURLToPath(new URL('../../root/usr/libexec/sight-homeproxy-core', import.meta.url));
	execFileSync('sh', ['-n', scriptPath]);
	const src = readFileSync(scriptPath, 'utf8');
	const m = src.match(/asset_candidates\(\) \{[\s\S]*?\n\}/);
	assert.ok(m, 'missing asset_candidates()');
	const run = arch => execFileSync('sh', ['-c', `${m[0]}\nasset_candidates 1.14.12 "${arch}"`], { encoding: 'utf8' }).trim().split('\n');
	for (const arch of ['arm64', 'amd64', 'armv7', '386', 'riscv64', 'loong64']) {
		assert.deepEqual(run(arch), [`sing-box-1.14.12-linux-${arch}-musl.tar.gz`]);
	}
	assert.deepEqual(run('mipsle'), ['sing-box-1.14.12-linux-mipsle-softfloat-musl.tar.gz']);
	assert.deepEqual(run('armv6'), ['sing-box-1.14.12-linux-armv6.tar.gz']);
});
