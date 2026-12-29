<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, createPoller, Card, Button, Badge, Feedback, LogView, Dialog, DescriptionList, Disclosure, fmtBytes } from '@sight/sdk';
	import { CORE_FEATURES } from './constants.js';
	import { localTime } from './format.js';
	import { featureLabel, featureHint, durationText } from './labels.js';

	/* 维护分区上半区（单卡紧凑整合）：sing-box 运行概览与重启、apk 检查与更新、默认折叠的编译特性网格（缺项时自动展开）。 */
	let { data, svc, locked = false, run, notify, reload, active = false } = $props();
	const POLL_MS = 2000;
	let alive = true, version = 0;
	let status = $state(null), task = $state(null), error = $state('');
	let confirmRestart = $state(false), confirmUpgrade = $state(false), restarting = $state(false);

	async function load() {
		const req = ++version;
		error = '';
		try {
			const [s, u] = await Promise.all([svc.clientStatus(), svc.readCoreTask()]);
			if (!alive || req !== version) return;
			const finished = task?.kind === 'running' && u.kind !== 'running';
			status = s; task = u;
			/* 更新完成后版本号与运行状态都变了：让页面重读 */
			if (finished) await reload();
		} catch (e) { if (alive && req === version) error = errorText(e); }
	}
	/* 进入分区和配置重载（开关代理等）后都重读 */
	$effect(() => { if (active && data) load(); });
	const poller = createPoller(load, POLL_MS);
	$effect(() => { if (active && task?.kind === 'running') poller.start(); else poller.stop(); });
	onDestroy(() => { alive = false; version++; poller.stop(); });

	async function start(action) {
		confirmUpgrade = false;
		const r = await run(() => svc.startCoreTask(action));
		if (r.ok && r.value === false) notify({ tone: 'info', text: t('Another sing-box task is still running. Wait for it to finish.') });
		if (alive) await load();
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
	const updateText = u => ({
		idle: t('Not checked yet.'),
		running: u.action === 'upgrade' ? t('Updating sing-box…') : t('Checking for updates…'),
		available: t('Version %s is available (installed: %s).', u.version, u.current),
		latest: t('Up to date (checked %s).', localTime(u.time ?? 0)),
		upgraded: u.restartFailed ? t('Updated to %s, but HomeProxy failed to restart. Check the logs.', u.version) : u.restarted ? t('Updated to %s. HomeProxy was restarted to use it.', u.version) : t('Updated to %s. It is used the next time the proxy starts.', u.version),
		failed: u.action === 'upgrade' ? t('The update failed.') : t('Checking for updates failed.'),
	}[u.kind] + (u.stale ? ' ' + t('Some package sources could not be refreshed, so the result may be out of date.') : ''));
	const updateTone = u => u.kind === 'failed' || u.restartFailed ? 'danger' : u.kind === 'available' || u.kind === 'upgraded' ? 'strong' : 'muted';
</script>

<Dialog open={confirmRestart} busy={restarting} title={t('Restart HomeProxy?')} confirmLabel={t('Restart')} cancelLabel={t('Cancel')}
	onconfirm={restart} onclose={() => { if (!restarting) confirmRestart = false; }}>
	{t('The proxy stops for a few seconds and open connections are dropped.')}
</Dialog>

<Dialog open={confirmUpgrade} title={t('Update sing-box to %s?', task?.version ?? '')} confirmLabel={t('Update')} cancelLabel={t('Cancel')}
	onconfirm={() => start('upgrade')} onclose={() => confirmUpgrade = false}>
	{data.enabled ? t('The new version is downloaded and installed, then HomeProxy restarts. The proxy stops for a few seconds.') : t('The new version is downloaded and installed. It is used the next time the proxy is turned on.')}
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
		<Button size="compact" disabled={locked || !data.enabled || task?.kind === 'running'} onclick={() => confirmRestart = true}>{restarting ? t('Restarting…') : t('Restart')}</Button>
	</div>

	<div class="section">
		{#if !task}<Feedback tone="loading" message={t('Loading…')} compact />
		{:else if task.kind === 'unsupported'}<Feedback tone="info" message={t('This device does not use apk, so sing-box cannot be updated here.')} compact />
		{:else}
			<div class="update-row" data-hp-core-update={task.kind}>
				<div class="update-copy">
					<span class={updateTone(task)}>{updateText(task)}</span>
					<p class="hp-note">{t('Updates come from the device’s package sources. If the proxy stops working after an update, the reason is shown at the top of this page.')}</p>
				</div>
				<span class="hp-actions">
					<Button size="compact" disabled={locked || task.kind === 'running'} onclick={() => start('check')}>{task.kind === 'running' && task.action === 'check' ? t('Checking…') : t('Check for updates')}</Button>
					{#if task.kind === 'available'}<Button variant="primary" size="compact" disabled={locked} onclick={() => confirmUpgrade = true}>{t('Update to %s', task.version)}</Button>{/if}
				</span>
			</div>
			{#if task.kind === 'failed' && task.output.trim()}<div class="out"><LogView text={task.output} label={t('Command output')} tail maxHeight="16rem" /></div>{/if}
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
	.section { margin: var(--sp-4) 0; padding-top: var(--sp-4); border-top: 1px solid var(--border-subtle); }
	.update-row { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-4); flex-wrap: wrap; }
	.update-copy { display: flex; flex-direction: column; gap: var(--sp-1); min-width: 0; flex: 1 1 20rem; font-size: var(--fs-sm); }
	.strong { font-weight: var(--fw-medium); color: var(--heading-color); }
	.muted { color: var(--text-muted); }
	.danger { color: var(--status-danger-text); }
	.out { margin-top: var(--sp-3); }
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
