<script>
	import { onDestroy } from 'svelte';
	import { t, Card, IconTile, Switch, Button, Badge, Callout } from '@sight/sdk';
	import { SITES, URLTEST } from './constants.js';
	import { modeLabel, outboundName, siteLabel, resourceLabel, diagnosisText, listText, nodesText } from './labels.js';

	/* 顶部紧凑状态栏：开关、当前主节点与分流模式、sing-box 版本、连通性快捷检测；
	   代理开着但 sing-box 没在运行时给出启动失败诊断与一键重启，当前模式缺规则库时提醒下载。 */
	let { data, svc, locked = false, write, run, reload, resources, onshowlog } = $props();
	let alive = true, restarting = $state(false);
	onDestroy(() => { alive = false; });

	async function restart() {
		if (!run || locked || restarting) return;
		restarting = true;
		await run(() => svc.restart(), { success: t('HomeProxy restarted.') });
		if (alive) { restarting = false; await reload?.(); }
	}

	const isCustom = $derived(data.mode === 'custom');
	const mainNode = $derived(data.nodes.find(n => n.id === data.mainNode) || null);
	const state = $derived(!data.enabled ? 'off' : data.running === false ? 'warning' : 'on');
	const statusText = $derived.by(() => {
		if (!data.enabled) return t('Off. All traffic goes out directly.');
		if (data.running === false) return t('On, but sing-box is not running. Check the logs.');
		if (isCustom) return t('On. Custom routing; unmatched traffic goes to %s.', outboundName(data.custom, data.custom.defaultOutbound));
		if (data.mainNode === URLTEST) return t('On. Using the fastest of %s.', nodesText(data.urltestNodes.length));
		return t('On. Using %s.', mainNode?.label || data.mainNode);
	});
	/* 打开代理时沿用关闭前的主节点，没有则用第一个节点；关闭时记住主节点。自定义模式下开关对应默认出站 */
	function toggle(on) {
		if (isCustom) { const c = data.custom; write(() => svc.setCustomPower(on, c)); return; }
		if (on && !data.nodes.length) return;
		const { mainNode: current, lastNode, nodes } = data;
		write(() => on ? svc.useNode(lastNode || nodes[0].id) : svc.turnOff(current));
	}

	/* 连通性：经代理访问站点，结果只保留在本页 */
	let checks = $state({});        // site → undefined（检查中）| true | false | 'error'
	async function check(site) {
		checks = { ...checks, [site]: undefined };
		let result;
		try { result = await svc.checkSite(site); } catch { result = 'error'; }
		if (alive) checks = { ...checks, [site]: result };
	}

	/* 代理开着但 sing-box 没在运行：从服务日志与系统日志里找原因；找不到时只保留状态栏提示 */
	let diagnosis = $state(null), diagVersion = 0;
	$effect(() => {
		if (data.enabled && data.running === false) loadDiagnosis();
		else { diagVersion++; diagnosis = null; }
	});
	async function loadDiagnosis() {
		const req = ++diagVersion;
		let d = null;
		try { d = await svc.readDiagnosis(); } catch { /* 诊断只是辅助信息 */ }
		if (alive && req === diagVersion) diagnosis = d;
	}

	const missing = $derived(data.enabled ? resources.missing(data.mode) : []);
	async function downloadMissing() { for (const r of missing) await resources.update(r); }
</script>

<Card>
	<div class="bar" data-state={state} data-homeproxy>
		<div class="lead">
			<IconTile name="proxy" size="lg" tone={{ on: 'success', warning: 'warning' }[state] || 'muted'} />
			<div class="copy">
				<div class="headline">
					<strong>{t('Proxy')}</strong>
					<Badge tone={{ on: 'success', warning: 'warning' }[state] || 'neutral'}>{modeLabel(data.mode)}</Badge>
					{#if data.version}<span class="ver">sing-box {data.version}</span>{/if}
				</div>
				<p class="status">{statusText}</p>
			</div>
		</div>
		<div class="controls">
			<div class="checks" role="group" aria-label={t('Connectivity')}>
				{#each SITES as site}
					<span class="check" data-check={site}>
						<Button size="compact" onclick={() => check(site)} disabled={site in checks && checks[site] === undefined}>{siteLabel(site)}</Button>
						{#if site in checks}
							{#if checks[site] === undefined}<span class="hp-muted">{t('Checking…')}</span>
							{:else if checks[site] === true}<Badge tone="success">{t('Reachable')}</Badge>
							{:else if checks[site] === false}<Badge tone="danger">{t('Unreachable')}</Badge>
							{:else}<Badge>{t('Check failed')}</Badge>{/if}
						{/if}
					</span>
				{/each}
			</div>
			<span class="sep" aria-hidden="true"></span>
			<Switch checked={data.enabled} disabled={locked || (!isCustom && !data.enabled && !data.nodes.length)} title={!isCustom && !data.enabled && !data.nodes.length ? t('Add a node before turning on the proxy') : undefined} aria-label={t('Proxy')} onchange={toggle} />
		</div>
	</div>
</Card>
{#if diagnosis}
	<Callout tone="danger" data-hp-diagnosis={diagnosis.reason} message={diagnosisText(diagnosis)}>
		<span class="diag-actions">
			{#if run}<Button size="compact" disabled={locked || restarting} onclick={restart}>{restarting ? t('Restarting…') : t('Restart')}</Button>{/if}
			<Button size="compact" onclick={() => onshowlog?.(diagnosis.log)}>{diagnosis.log === 'syslog' ? t('Open system log') : t('View log')}</Button>
		</span>
	</Callout>
{/if}
{#if missing.length}
	<Callout data-hp-missing message={t('Rule data needed by the current routing mode has not been downloaded (%s), so traffic may not be routed correctly.', listText(missing.map(resourceLabel)))}>
		<Button size="compact" disabled={locked || !!resources.busy} onclick={downloadMissing}>{resources.busy ? t('Updating…') : t('Download now')}</Button>
	</Callout>
{/if}

<style>
	.bar { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-4); flex-wrap: wrap; }
	.lead { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; flex: 1 1 20rem; }
	.copy { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
	.headline { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-2); }
	.headline strong { font-size: var(--fs-md); font-weight: var(--fw-semibold); color: var(--heading-color); }
	.ver { font-size: var(--fs-xs); color: var(--text-muted); font-family: var(--font-family-monospace); font-variant-numeric: tabular-nums; }
	.status { margin: 0; font-size: var(--fs-sm); color: var(--default); overflow-wrap: anywhere; }
	.controls { display: flex; align-items: center; gap: var(--sp-3); flex-wrap: wrap; }
	.checks { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
	.check { display: inline-flex; align-items: center; gap: var(--sp-2); }
	.diag-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
	.sep { width: 1px; height: 1.5rem; background: var(--border-subtle); }
	@container (max-width: 44rem) {
		.controls { width: 100%; justify-content: space-between; padding-top: var(--sp-3); border-top: 1px solid var(--border-subtle); }
		.sep { display: none; }
	}
</style>
