<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, client, route, navigate, activity, useEditor, uci, pending, saveFlow, Tabs, Feedback } from '@sight/sdk';
	import { createHomeProxy } from './service.js';
	import { CUSTOM } from './constants.js';
	import { createResources } from './resources.svelte.js';
	import { createSubscriptions } from './subscriptions.svelte.js';
	import ProxyStatus from './ProxyStatus.svelte';
	import NodesPanel from './NodesPanel.svelte';
	import RoutingForm from './RoutingForm.svelte';
	import DomainLists from './DomainLists.svelte';
	import CustomRouting from './CustomRouting.svelte';
	import RuleData from './RuleData.svelte';
	import DeviceAccess from './DeviceAccess.svelte';
	import SubscriptionsPanel from './SubscriptionsPanel.svelte';
	import CoreStatus from './CoreStatus.svelte';
	import LogsPanel from './LogsPanel.svelte';

	/* 页面负责：加载数据、5 分区与地址同步（兼容旧 tab 书签）、配置保存（write）与即时操作（run）、
	   跨分区共享的规则库与订阅更新任务。顶部状态条常驻，配置保存即生效（带失联回滚）。 */
	const svc = createHomeProxy(client, uci);
	const resources = createResources(svc);
	const SECTIONS = ['nodes', 'subscriptions', 'routing', 'devices', 'maintenance'];
	const ALIASES = { rules: 'routing', core: 'maintenance', logs: 'maintenance' };
	const sectionOf = tab => {
		const mapped = ALIASES[tab] || tab;
		return SECTIONS.includes(mapped) ? mapped : 'nodes';
	};
	const tabsId = $props.id();
	let section = $state(sectionOf(route.params.tab));
	/* 不带 tab 的地址（如从侧栏进入）回到节点分区 */
	$effect(() => { section = sectionOf(route.params.tab); });
	async function changeSection(next) {
		const ok = await navigate(next === 'nodes' ? '/homeproxy' : `/homeproxy?tab=${next}`);
		if (!ok) section = sectionOf(route.params.tab);
		return ok;
	}

	let data = $state(undefined);   // undefined 加载中；null 未安装
	let error = $state('');
	let notice = $state(null);
	let saving = $state(false);
	let running = $state(0);        // 进行中的即时操作数
	let alive = true, version = 0;

	const notify = n => { notice = n; };
	const subs = createSubscriptions(svc, {
		getSubscriptions: () => data?.subscriptions || [],
		run: (...args) => run(...args),
		reload: () => load(),
		notify,
	});
	$effect(() => { if (section === 'subscriptions' && subs.status === undefined) subs.load(); });

	onDestroy(() => { alive = false; version++; resources.destroy(); subs.destroy(); });

	async function load() {
		const request = ++version;
		error = '';
		try {
			const r = await svc.load();
			if (alive && request === version) data = r;
		} catch (e) { if (alive && request === version) error = errorText(e); }
	}
	$effect(() => { pending.version; load(); });
	/* 代理开着或进入分流页时读取规则库版本 */
	$effect(() => { if (data && (data.enabled || section === 'routing') && !resources.versions && !resources.error) resources.load(); });

	useEditor(() => ({ busy: saving || running > 0 || subs.updating }));
	const locked = $derived(saving || running > 0 || activity.busy);
	const isCustom = $derived(data?.mode === CUSTOM);
	const tabs = $derived([
		{ value: 'nodes', label: t('Nodes'), count: data?.nodes.length ?? 0 },
		{ value: 'subscriptions', label: t('Subscriptions'), count: data?.subscriptions.length || undefined },
		{ value: 'routing', label: t('Routing') },
		{ value: 'devices', label: t('Devices') },
		{ value: 'maintenance', label: t('Maintenance') },
	]);
	/* 抽屉为模态，页面顶部的错误被遮挡：抽屉里的写入失败经它说明 */
	const drawerError = $derived(error || (notice?.tone === 'error' ? notice.text : ''));

	/** 配置保存：失败保留输入；onDone 在带回滚应用前执行（关闭抽屉/弹窗以免遮挡 ApplyBar），确认生效后再提示成功。@returns {Promise<boolean>} */
	async function write(action, success, { onDone } = {}) {
		if (locked) return false;
		const ok = await saveFlow(action, {
			busy: on => { saving = on; if (on) { error = ''; notice = null; } },
			fail: e => { error = errorText(e); },
			done: async () => { await onDone?.(); await load(); },
			alive: () => alive,
		});
		if (ok && alive && success && pending.phase === 'confirmed') notice = { tone: 'success', text: success };
		return ok;
	}
	/**
	 * 即时操作：进行中锁定页面；成功可附提示（文案或由结果算出）；失败默认在顶部提示，quiet 时交给调用方。
	 * @returns {Promise<{ ok: boolean, value?: any, error?: string }>}
	 */
	async function run(action, { success, quiet = false } = {}) {
		if (locked) return { ok: false, error: '' };
		running++; notice = null;
		try {
			const value = await action();
			if (alive && success) notice = { tone: 'success', text: typeof success === 'function' ? success(value) : success };
			return { ok: true, value };
		} catch (e) {
			const text = errorText(e);
			if (alive && !quiet) notice = { tone: 'error', text };
			return { ok: false, error: text };
		} finally { if (alive) running--; }
	}

	/* 订阅分区的「查看节点」：确认离开后再切到节点分区并按来源筛选 */
	let nodeSource = $state('all');
	async function showSource(source) { if (await changeSection('nodes')) nodeSource = source; }
	/* 诊断里的「查看日志」：切到维护页对应日志源 */
	let logName = $state('homeproxy');
	async function showLog(name) {
		if (name === 'syslog') { await navigate('/tools?tab=logs'); return; }
		if (await changeSection('maintenance')) logName = name;
	}
	const panel = $derived(Object.fromEntries(SECTIONS.map((s, i) => [s, { id: `${tabsId}-panel-${i}`, 'aria-labelledby': `${tabsId}-tab-${i}`, role: 'tabpanel', tabindex: '0', hidden: section !== s }])));
	const shared = $derived({ data, svc, locked, saving, write, run, notify, reload: load });
</script>

{#if error}<Feedback tone="error" message={error} onretry={load} />{/if}
{#if notice}<Feedback tone={notice.tone} message={notice.text} />{/if}
{#if data === undefined && !error}
	<Feedback tone="loading" message={t('Loading…')} />
{:else if data === null}
	<Feedback tone="info" message={t('The HomeProxy service is not available on this device. Reinstall sight-app-homeproxy.')} />
{:else if data}
	<div class="hp-stack">
		<ProxyStatus {...shared} {resources} onshowlog={showLog} />

		<div class="workspace-tabs"><Tabs id={tabsId} label={t('HomeProxy')} items={tabs} bind:value={section} variant="underline" onchange={changeSection} /></div>

		<div {...panel.nodes}>
			<NodesPanel {...shared} {drawerError} bind:source={nodeSource} subUpdating={subs.updating} onupdatesub={() => { if (!locked) subs.update(); }} />
		</div>

		<div {...panel.subscriptions}>
			<SubscriptionsPanel {...shared} status={subs.status} updating={subs.updating} onupdate={() => { if (!locked) subs.update(); }} onshow={showSource} />
		</div>

		<div {...panel.routing}>
			<div class="hp-stack">
				<RoutingForm {...shared} />
				{#if isCustom}
					<CustomRouting {...shared} error={drawerError} />
				{:else}
					<DomainLists {...shared} active={section === 'routing'} />
				{/if}
				<RuleData {resources} {locked} />
			</div>
		</div>

		<div {...panel.devices}>
			<DeviceAccess {...shared} active={section === 'devices'} />
		</div>

		<div {...panel.maintenance}>
			<div class="hp-stack">
				<CoreStatus {...shared} active={section === 'maintenance'} />
				<LogsPanel {...shared} active={section === 'maintenance'} bind:logName />
			</div>
		</div>
	</div>
{/if}
