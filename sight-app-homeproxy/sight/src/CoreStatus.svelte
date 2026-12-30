<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, createPoller, Card, Button, Badge, Feedback, LogView, Dialog, DescriptionList, Disclosure, ToggleGroup, Input, Field, fmtBytes } from '@sight/sdk';
	import { CORE_FEATURES } from './constants.js';
	import { isValidMirror } from './core.js';
	import { localTime } from './format.js';
	import { featureLabel, featureHint, durationText } from './labels.js';

	/* 维护分区上半区：sing-box 运行概览与重启、二进制在线更新 / 本地上传 / 回滚（可选切回 apk）、默认折叠的编译特性网格。 */
	let { data, svc, locked = false, run, notify, reload, active = false } = $props();
	const POLL_MS = 2000;
	const MIRROR_KEY = 'sight.homeproxy.mirror';
	let alive = true, version = 0;
	let status = $state(null), task = $state(null), error = $state('');
	let source = $state('binary');
	let mirror = $state((() => { try { return localStorage.getItem(MIRROR_KEY) || ''; } catch { return ''; } })());
	let mirrorError = $state('');
	let uploading = $state(false);
	let uploadInput = $state();
	let confirmRestart = $state(false), confirmUpgrade = $state(false), confirmRollback = $state(false), restarting = $state(false);

	function saveMirror(v) {
		mirror = v;
		mirrorError = '';
		try {
			const s = v.trim();
			if (s) localStorage.setItem(MIRROR_KEY, s);
			else localStorage.removeItem(MIRROR_KEY);
		} catch { /* 忽略存储异常 */ }
	}

	async function load() {
		const req = ++version;
		error = '';
		try {
			const [s, u] = await Promise.all([svc.clientStatus(), svc.readCoreTask()]);
			if (!alive || req !== version) return;
			const finished = task?.kind === 'running' && u.kind !== 'running';
			status = s; task = u;
			if (!u.arch && u.hasApk) source = 'apk';
			/* 更新、上传安装或回滚完成后版本号与运行状态都变了：让页面重读 */
			if (finished) await reload();
		} catch (e) { if (alive && req === version) error = errorText(e); }
	}
	/* 进入分区和配置重载（开关代理等）后都重读 */
	$effect(() => { if (active && data) load(); });
	const poller = createPoller(load, POLL_MS);
	$effect(() => { if (active && task?.kind === 'running') poller.start({ immediate: false }); else poller.stop(); });
	onDestroy(() => { alive = false; version++; poller.stop(); });

	const busyTask = $derived(locked || uploading || task?.kind === 'running');

	async function start(action, extra = {}) {
		if (source === 'binary' && (action === 'check' || action === 'upgrade') && !isValidMirror(mirror)) {
			mirrorError = t('Mirror URL must start with https://');
			return;
		}
		confirmUpgrade = false;
		confirmRollback = false;
		const opts = (action === 'check' || action === 'upgrade')
			? { source, ...(source === 'binary' ? { mirror: mirror.trim(), ...extra } : {}) }
			: extra;
		const r = await run(() => svc.startCoreTask(action, opts));
		if (r.ok && r.value === false) notify({ tone: 'info', text: t('Another sing-box task is still running. Wait for it to finish.') });
		if (alive) await load();
	}

	function chooseBinary() {
		if (!busyTask) uploadInput?.click();
	}
	async function handleUpload(e) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file || busyTask) return;
		uploading = true;
		try {
			const r = await run(() => svc.uploadCoreBinary(file));
			if (r.ok && r.value === false) notify({ tone: 'info', text: t('Another sing-box task is still running. Wait for it to finish.') });
			if (alive) await load();
		} finally { if (alive) uploading = false; }
	}

	async function restart() {
		restarting = true;
		await run(() => svc.restart(), { success: t('HomeProxy restarted.') });
		if (alive) { restarting = false; confirmRestart = false; }
	}

	const missingCount = $derived(CORE_FEATURES.filter(f => !data.features[f]).length);
	const featuresSummary = $derived(missingCount ? t('%d missing', missingCount) : t('All %d available', CORE_FEATURES.length));
	let featuresOpen = $state(false);
	$effect(() => { if (missingCount > 0) featuresOpen = true; });

	const runText = () => !data.enabled ? t('Not running (proxy is off)') : status?.running ? t('Running') : t('Not running');
	const runningText = u => ({
		check: t('Checking for updates…'),
		upgrade: t('Updating sing-box…'),
		install_upload: t('Verifying and installing uploaded binary…'),
		rollback: t('Rolling back sing-box…'),
	}[u.action] || t('Updating sing-box…'));
	const failedText = u => ({
		check: t('Checking for updates failed.'),
		upgrade: t('The update failed.'),
		install_upload: t('Installing the uploaded binary failed.'),
		rollback: t('Rollback failed.'),
	}[u.action] || t('The update failed.'));
	const updateText = u => ({
		idle: t('Not checked yet.'),
		running: runningText(u),
		available: t('Version %s is available (installed: %s).', u.version, u.current || t('none')),
		latest: t('Up to date (checked %s).', localTime(u.time ?? 0)),
		upgraded: u.restartFailed ? t('Updated to %s, but HomeProxy failed to restart. Check the logs.', u.version) : u.restarted ? t('Updated to %s. HomeProxy was restarted to use it.', u.version) : t('Updated to %s. It is used the next time the proxy starts.', u.version),
		rolled_back: u.restartFailed ? t('Rolled back to %s, but HomeProxy failed to restart. Check the logs.', u.version) : u.restarted ? t('Rolled back to %s and restarted HomeProxy.', u.version) : t('Rolled back to %s.', u.version),
		failed: failedText(u),
	}[u.kind] + (u.stale ? ' ' + t('Some package sources could not be refreshed, so the result may be out of date.') : ''));
	const updateTone = u => u.kind === 'failed' || u.restartFailed ? 'danger' : u.kind === 'available' || u.kind === 'upgraded' || u.kind === 'rolled_back' ? 'strong' : 'muted';
</script>

<Dialog open={confirmRestart} busy={restarting} title={t('Restart HomeProxy?')} confirmLabel={t('Restart')} cancelLabel={t('Cancel')}
	onconfirm={restart} onclose={() => { if (!restarting) confirmRestart = false; }}>
	{t('The proxy stops for a few seconds and open connections are dropped.')}
</Dialog>

<Dialog open={confirmUpgrade} title={t('Update sing-box to %s?', task?.version ?? '')} confirmLabel={t('Update')} cancelLabel={t('Cancel')}
	onconfirm={() => start('upgrade', source === 'binary' ? { version: task?.version || '' } : {})} onclose={() => confirmUpgrade = false}>
	{data.enabled ? t('The new version is downloaded and verified against your configuration before replacing /usr/bin/sing-box, then HomeProxy restarts.') : t('The new version is downloaded and verified before replacing /usr/bin/sing-box. It is used the next time the proxy is turned on.')}
</Dialog>

<Dialog open={confirmRollback} tone="danger" title={task?.backupVersion ? t('Roll back sing-box to %s?', task.backupVersion) : t('Roll back sing-box?')} confirmLabel={t('Roll back')} cancelLabel={t('Cancel')}
	onconfirm={() => start('rollback')} onclose={() => confirmRollback = false}>
	{t('Restores the previous /usr/bin/sing-box binary from the backup taken before the last update.')}
</Dialog>

<Card title="sing-box">
	{#if error}<div class="err"><Feedback tone="error" message={t('sing-box status could not be read: %s', error)} onretry={load} compact /></div>{/if}
	<div class="core-box" data-hp-core={status?.running ? 'running' : 'stopped'}>
		<DescriptionList columns={4} items={[
			{ label: t('Version'), value: data.version || '-' },
			{ label: t('Status'), value: runText() },
			{ label: t('Running for'), value: status?.running && status.uptime != null ? durationText(status.uptime) : '-' },
			{ label: t('Memory'), value: status?.running && status.memory ? fmtBytes(status.memory) : '-' },
		]} />
		<Button size="compact" disabled={busyTask || !data.enabled} onclick={() => confirmRestart = true}>{restarting ? t('Restarting…') : t('Restart')}</Button>
	</div>

	<div class="section">
		{#if !task}<Feedback tone="loading" message={t('Loading…')} compact />
		{:else if task.kind === 'unsupported'}<Feedback tone="info" message={t('This device architecture is not supported for sing-box updates.')} compact />
		{:else}
			<div class="source-bar">
				{#if task.arch && task.hasApk}
					<ToggleGroup label={t('Update method')} size="compact" bind:value={source} options={[
						{ value: 'binary', label: t('Binary (GitHub)') },
						{ value: 'apk', label: t('Package (apk)') },
					]} />
				{/if}
				{#if source === 'binary'}
					<div class="mirror-box">
						<Field id="hp-core-mirror" label={t('Download mirror prefix (optional)')} error={mirrorError}>
							<Input id="hp-core-mirror" size="compact" value={mirror} oninput={e => saveMirror(e.currentTarget.value)} placeholder="https://ghfast.top/" disabled={busyTask} spellcheck="false" autocomplete="off" aria-invalid={!!mirrorError} />
						</Field>
					</div>
				{/if}
			</div>

			<div class="update-row" data-hp-core-update={task.kind}>
				<div class="update-copy">
					<span class={updateTone(task)}>{updateText(task)}</span>
					<p class="hp-note">
						{#if source === 'binary'}
							{t('Downloads the official musl binary (%s) or installs an uploaded sing-box / .tar.gz file. Verified before replacement with automatic rollback on start failure.', task.arch || '-')}
						{:else}
							{t('Updates come from the device’s package sources. If the proxy stops working after an update, the reason is shown at the top of this page.')}
						{/if}
					</p>
				</div>
				<span class="hp-actions">
					<input bind:this={uploadInput} type="file" hidden onchange={handleUpload} data-hp-core-upload />
					<Button size="compact" disabled={busyTask} onclick={() => start('check')}>{task.kind === 'running' && task.action === 'check' ? t('Checking…') : t('Check for updates')}</Button>
					{#if task.kind === 'available' && task.source === source}<Button variant="primary" size="compact" disabled={busyTask} onclick={() => confirmUpgrade = true}>{t('Update to %s', task.version)}</Button>{/if}
					<Button size="compact" variant="ghost" disabled={busyTask} onclick={chooseBinary}>{uploading ? t('Uploading…') : t('Upload binary…')}</Button>
					{#if task.hasBackup}<Button size="compact" variant="ghost" disabled={busyTask} onclick={() => confirmRollback = true}>{task.backupVersion ? t('Roll back (%s)', task.backupVersion) : t('Roll back')}</Button>{/if}
				</span>
			</div>
			{#if task.kind === 'failed' && task.output?.trim()}<div class="out"><LogView text={task.output} label={t('Command output')} tail maxHeight="16rem" /></div>{/if}
		{/if}
	</div>

	<Disclosure title={t('Supported features')} description={featuresSummary} bind:open={featuresOpen}>
		<div class="feature-grid">
			{#each CORE_FEATURES as f}
				{@const ok = !!data.features[f]}
				<div class="feature-tile" data-feature={f} data-ok={ok ? 'yes' : 'no'}>
					<div class="feature-head">
						<strong>{featureLabel(f)}</strong>
						<Badge tone={ok ? 'success' : 'danger'}>{ok ? t('Available') : t('Missing')}</Badge>
					</div>
					<p class="hp-note">{featureHint(f, ok)}</p>
				</div>
			{/each}
		</div>
	</Disclosure>
</Card>

<style>
	.err { margin-bottom: var(--sp-3); }
	.core-box {
		display: flex; align-items: center; justify-content: space-between; gap: var(--sp-4); flex-wrap: wrap;
		padding: var(--sp-3) var(--sp-4); background: var(--surface-muted);
		border: 1px solid var(--border-subtle); border-radius: var(--radius-lg);
	}
	.core-box > :global(dl) { flex: 1; min-width: min(100%, 26rem); }
	@media (max-width: 600px) {
		.core-box > :global(dl.dl[data-columns="4"]) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	.section { margin: var(--sp-4) 0; padding-top: var(--sp-4); border-top: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: var(--sp-3); }
	.source-bar { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--sp-3); flex-wrap: wrap; }
	.mirror-box { flex: 1 1 16rem; max-width: 24rem; min-width: 0; }
	.update-row { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-4); flex-wrap: wrap; }
	.update-copy { display: flex; flex-direction: column; gap: var(--sp-1); min-width: 0; flex: 1 1 20rem; font-size: var(--fs-sm); }
	.strong { font-weight: var(--fw-medium); color: var(--heading-color); }
	.muted { color: var(--text-muted); }
	.danger { color: var(--status-danger-text); }
	.out { margin-top: var(--sp-1); }
	.feature-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: var(--sp-3); }
	.feature-tile {
		display: flex; flex-direction: column; gap: var(--sp-1); min-width: 0;
		padding: var(--sp-3) var(--sp-4); background: var(--surface-muted);
		border: 1px solid var(--border-subtle); border-radius: var(--radius-lg);
	}
	.feature-tile[data-ok="no"] {
		background: color-mix(in srgb, var(--tint-danger) 45%, var(--surface-color));
		border-color: var(--border-danger);
	}
	.feature-head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); }
	.feature-head strong { font-size: var(--fs-sm); font-weight: var(--fw-semibold); color: var(--heading-color); }
</style>
