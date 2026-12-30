<script>
	import { onDestroy } from 'svelte';
	import { t, requestLeave, Card, Button, Badge, Select, Input, Table, Toolbar, ToggleGroup, Feedback, Drawer, Dialog } from '@sight/sdk';
	import { URLTEST } from './constants.js';
	import { nodeGroups, sourceOf, MANUAL, ORPHAN } from './subscription.js';
	import { LATENCY_BATCH, PING_CONCURRENCY, latencyTone, sortByLatency, fastestNode, failedNodeIds } from './latency.js';
	import { latencyText, nodesText } from './labels.js';
	import LazyPanel from './LazyPanel.svelte';

	const loadNodeForm = () => import('./NodeForm.svelte');
	const loadImportLinks = () => import('./ImportLinks.svelte');
	const loadUrltestForm = () => import('./UrltestForm.svelte');
	const NODE_PAGE = 60;

	/* 节点分区：默认 3 列紧凑节点卡片网格，支持切换表格视图；按名称/地址/协议检索、按来源筛选、
	   测过延迟后自动按延迟排序并提供一键选用最快与清理失效节点；支持一键更新订阅、主节点自动选最快（URLTest）、
	   选用主节点、克隆节点、导入分享链接与抽屉编辑。 */
	let { data, svc, locked = false, saving = false, write, drawerError = '', source = $bindable('all'), subUpdating = false, onupdatesub } = $props();
	let alive = true;
	onDestroy(() => { alive = false; });

	const VIEW_KEY = 'sight-hp-nodes-view';
	let view = $state((() => {
		try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'cards'; }
		catch { return 'cards'; }
	})());
	$effect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch {} });

	const isCustom = $derived(data.mode === 'custom');
	const isUrltest = $derived(!isCustom && data.mainNode === URLTEST && data.enabled);
	/* 预建 O(1) 集合与索引，避免大节点列表在排序与渲染期间产生 O(N^2) 线性扫描 */
	const customUsedSet = $derived.by(() => {
		const s = new Set();
		for (const o of data.custom.outbounds) {
			if (!o.enabled) continue;
			if (o.node) s.add(o.node);
			for (const id of o.urltest) s.add(id);
		}
		return s;
	});
	const urltestSet = $derived(new Set(data.urltestNodes));
	const usedSet = $derived(new Set([...(data.used || []), data.mainNode, data.udpNode].filter(Boolean)));
	/* 节点在当前配置里的角色（显示用）；在用的节点不能删 */
	const useLabel = n => isCustom
		? (customUsedSet.has(n.id) ? t('Used by routing') : '')
		: isUrltest && urltestSet.has(n.id) ? t('Auto-select')
		: n.id === data.mainNode && data.enabled ? t('Main node')
		: n.id === data.udpNode ? t('UDP node') : '';
	const isDirectMain = n => !isCustom && n.id === data.mainNode && data.enabled;

	/* --- 列表 --- */
	let query = $state(''), sort = $state('default'), limit = $state(NODE_PAGE);
	/* 从订阅分区切过来时清掉检索词；筛选条件或视图变化时重置分页上限 */
	$effect(() => { source; query = ''; });
	$effect(() => { query; source; view; limit = NODE_PAGE; });
	const groups = $derived(nodeGroups(data.subscriptions, data.nodes));
	const hashes = $derived(new Set(groups.groups.map(g => g.hash)));
	const groupTitleByHash = $derived(new Map(groups.groups.map(g => [g.hash, g.title])));
	const rows = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const list = data.nodes.filter(n => (source === 'all' || sourceOf(n, hashes) === source) && (!q || `${n.label} ${n.type} ${n.address}`.toLowerCase().includes(q)));
		const byUse = [...list].sort((a, b) => !!useLabel(b) - !!useLabel(a));
		/* 测试进行中保持原顺序，避免卡片或行跳动 */
		return sort === 'latency' && !testing ? sortByLatency(byUse, latency) : byUse;
	});
	const visibleRows = $derived(rows.slice(0, limit));
	const remaining = $derived(Math.max(0, rows.length - visibleRows.length));
	const sourceName = n => { const src = sourceOf(n, hashes); return src === MANUAL ? t('Added manually') : src === ORPHAN ? t('Removed subscription') : groupTitleByHash.get(src); };
	const addrText = n => n.address ? `${n.address}:${n.port}` : '-';
	const cells = n => [{ text: n.label }, { text: n.type.toUpperCase(), nowrap: true }, { text: addrText(n), mono: true }, { text: '' }, { text: sourceName(n) }];
	const rowAttrs = n => ({ 'data-node': n.id, 'data-clickable': '', onclick: e => { if (!e.target.closest('button, a, input')) openNode(n); } });

	/* --- 延迟：按批测 TCP 握手；只走 UDP 的节点改为 ping。结果只保留在本页 --- */
	let latency = $state({});       // 节点 id → undefined | 'testing' | 毫秒 | 'timeout' | 'refused' | 'unresolved' | 'unsupported' | 'error'
	let testing = $state(false);
	const tested = $derived(Object.keys(latency).length > 0);
	const fastest = $derived(testing ? null : fastestNode(rows, latency));
	const reachableCount = $derived(rows.filter(n => typeof latency[n.id] === 'number').length);
	const failedIds = $derived(testing ? [] : failedNodeIds(rows, latency));
	const failedRemovable = $derived(failedIds.filter(id => !usedSet.has(id)));
	const failedKept = $derived(failedIds.length - failedRemovable.length);
	const showResultBar = $derived(tested && !testing && (!!fastest || failedIds.length > 0));

	async function testLatency() {
		if (testing) return;
		testing = true;
		const targets = [...rows], udp = [];
		latency = Object.fromEntries(targets.map(n => [n.id, 'testing']));
		for (let i = 0; i < targets.length && alive; i += LATENCY_BATCH) {
			const batch = targets.slice(i, i + LATENCY_BATCH);
			let r = {};
			try { r = await svc.measureLatency(batch.map(n => n.id)); } catch { /* 整批记为失败 */ }
			if (!alive) return;
			const next = { ...latency };
			for (const n of batch) { if (r[n.id] === 'udp') udp.push(n); else next[n.id] = r[n.id] ?? 'error'; }
			latency = next;
		}
		const worker = async () => {
			for (let n = udp.shift(); n && alive; n = udp.shift()) {
				let result;
				try { result = await svc.ping(n); } catch { result = 'error'; }
				if (alive) latency = { ...latency, [n.id]: result };
			}
		};
		await Promise.all(Array.from({ length: PING_CONCURRENCY }, worker));
		/* 测完直接按延迟排好，最快的在最前 */
		if (alive) { testing = false; sort = 'latency'; }
	}

	/* --- 添加 / 编辑 / 克隆 --- */
	let editing = $state(null);     // { id, raw, subscribed, label, cloning }
	async function openNode(n = null) {
		if (locked || !await requestLeave()) return;
		editing = n ? { id: n.id, raw: n.raw, subscribed: !!n.grouphash, label: n.label, cloning: false } : { id: '', raw: null, subscribed: false, label: '', cloning: false };
	}
	async function cloneNode(n) {
		if (locked || !await requestLeave()) return;
		const raw = { ...n.raw, label: t('%s (copy)', n.label) };
		delete raw['.name'];
		delete raw.grouphash;
		editing = { id: '', raw, subscribed: false, label: n.label, cloning: true };
	}
	async function closeNode() { if (!await requestLeave()) return; editing = null; }
	async function saveNode(plan) {
		const id = editing.id;
		await write(() => svc.saveNode(id, plan, data), id ? t('Node %s saved.', plan.values.label) : t('Node %s added.', plan.values.label), { onDone: () => { editing = null; } });
	}

	/* --- 自动选最快（URLTest） --- */
	let urltesting = $state(false);
	async function openUrltest() { if (locked || !await requestLeave()) return; urltesting = true; }
	async function closeUrltest() { if (!await requestLeave()) return; urltesting = false; }
	async function saveUrltest(form) {
		await write(() => svc.useUrltest(form, data.nodes), t('Auto-select enabled for %s.', nodesText(form.nodes.length)), { onDone: () => { urltesting = false; } });
	}

	/* --- 导入 --- */
	let importing = $state(false);
	async function openImport() { if (locked || !await requestLeave()) return; importing = true; }
	async function closeImport() { if (!await requestLeave()) return; importing = false; }
	async function doImport(nodes) {
		await write(() => svc.importNodes(nodes, data), t('Imported %s.', nodesText(nodes.length)), { onDone: () => { importing = false; } });
	}

	/* --- 删除单个 / 批量清理失效 --- */
	let removing = $state(null);
	async function removeNode() {
		const n = removing;
		if (!n) return;
		await write(() => svc.removeNodes([n.id], data), null, { onDone: () => {
			const next = { ...latency };
			delete next[n.id];
			latency = next;
			removing = null;
		} });
	}
	let cleaningFailed = $state(false);
	async function cleanFailed() {
		if (!failedRemovable.length) { cleaningFailed = false; return; }
		const ids = [...failedRemovable];
		await write(() => svc.removeNodes(ids, data), t('Deleted %s.', nodesText(ids.length)), { onDone: () => {
			const next = { ...latency };
			for (const id of ids) delete next[id];
			latency = next;
			cleaningFailed = false;
		} });
	}
</script>

{#snippet cell(raw, n, col)}
	{#if col === 0}
		{@const use = useLabel(n)}
		<span class="hp-name"><strong>{raw.text}</strong>{#if use}<Badge tone="success">{use}</Badge>{/if}</span>
	{:else if col === 3}
		{@const l = latency[n.id]}
		<span class="latency" data-latency={typeof l === 'number' ? 'ok' : l || 'none'} data-tone={latencyTone(l) || undefined}>{latencyText(l)}</span>
	{:else}{raw.text}{/if}
{/snippet}

{#snippet actions(n)}
	{#if !isDirectMain(n) && !isCustom}<Button size="compact" disabled={locked} onclick={() => write(() => svc.useNode(n.id))}>{t('Use')}</Button>{/if}
	<Button size="compact" disabled={locked} onclick={() => cloneNode(n)} aria-label={t('Copy node %s', n.label)}>{t('Copy')}</Button>
	<Button size="compact" disabled={locked} onclick={() => openNode(n)} aria-label={t('Edit node %s', n.label)}>{t('Edit')}</Button>
	{#if isDirectMain(n)}<span class="hp-muted">{t('In use')}</span>
	{:else if !usedSet.has(n.id)}<Button size="compact" disabled={locked} onclick={() => removing = n} aria-label={t('Delete node %s', n.label)}>{t('Delete')}</Button>{/if}
{/snippet}

<Dialog open={!!removing} tone="danger" busy={saving} title={t('Delete node %s?', removing?.label ?? '')} confirmLabel={t('Delete')} cancelLabel={t('Cancel')}
	onconfirm={removeNode} onclose={() => { if (!saving) removing = null; }}>
	{removing?.grouphash ? t('This node came from a subscription and may come back at the next subscription update.') : t('The node will be removed.')}
</Dialog>

<Dialog open={cleaningFailed} tone="danger" busy={saving} title={t('Clean failed nodes?')} confirmLabel={t('Delete %s', nodesText(failedRemovable.length))} cancelLabel={t('Cancel')}
	onconfirm={cleanFailed} onclose={() => { if (!saving) cleaningFailed = false; }}>
	<p>{t('Deletes %s that failed the latency test. Nodes from subscriptions may come back at the next subscription update.', nodesText(failedRemovable.length))}</p>
	{#if failedKept}<p>{failedKept === 1 ? t('1 node is in use (main node, UDP node or a custom routing outbound) and will be kept.') : t('%d nodes are in use (main node, UDP node or a custom routing outbound) and will be kept.', failedKept)}</p>{/if}
</Dialog>

<Card flush>
	<div class="nodes-toolbar">
		<Toolbar label={t('Node tools')} count={t('%d of %d nodes', rows.length, data.nodes.length)}>
			{#snippet search()}<Input type="search" size="compact" bind:value={query} placeholder={t('Name, address or protocol')} aria-label={t('Search nodes')} />{/snippet}
			{#if groups.groups.length || groups.orphan}
				<Select size="compact" bind:value={source} aria-label={t('Source')} data-hp-source>
					<option value="all">{t('All sources')}</option>
					<option value={MANUAL}>{t('Added manually')} ({groups.manual})</option>
					{#each groups.groups as g (g.hash)}<option value={g.hash}>{g.title} ({g.count})</option>{/each}
					{#if groups.orphan}<option value={ORPHAN}>{t('Removed subscription')} ({groups.orphan})</option>{/if}
				</Select>
			{/if}
			{#if tested}
				<Select size="compact" bind:value={sort} disabled={testing} aria-label={t('Sort nodes')} data-hp-sort>
					<option value="default">{t('In use first')}</option>
					<option value="latency">{t('Fastest first')}</option>
				</Select>
			{/if}
			{#snippet actions()}
				<ToggleGroup label={t('View mode')} size="compact" bind:value={view} options={[{ value: 'cards', label: t('Cards') }, { value: 'list', label: t('List') }]} />
				{#if data.subscriptions.length && onupdatesub}
					<Button size="compact" onclick={onupdatesub} disabled={locked || subUpdating}>{subUpdating ? t('Updating…') : t('Update subscriptions')}</Button>
				{/if}
				{#if !isCustom && data.nodes.length >= 2}
					<Button size="compact" onclick={openUrltest} disabled={locked}>{t('Auto-select')}</Button>
				{/if}
				<Button size="compact" onclick={testLatency} disabled={testing || !rows.length} title={t('Connects from the router to each node’s server port and measures the TCP handshake. It shows whether the server is online and how far it is, not how fast the proxy is. UDP-only nodes (Hysteria2, TUIC) are pinged instead.')}>{testing ? t('Testing…') : t('Test latency')}</Button>
				<Button size="compact" onclick={openImport} disabled={locked}>{t('Import links')}</Button>
				<Button variant="primary" size="compact" onclick={() => openNode()} disabled={locked}>{t('Add node')}</Button>
			{/snippet}
		</Toolbar>
	</div>
	{#if isCustom}
		<div class="sub-bar"><span class="hp-note">{t('Custom routing is in use: rules send traffic to outbounds, which use these nodes.')}</span></div>
	{:else if isUrltest}
		<div class="sub-bar" data-hp-urltest-bar>
			<span class="sub-copy">
				<Badge tone="success">{t('Auto-select')}</Badge>
				<span class="hp-note">{t('Testing %s and switching automatically to the fastest one.', nodesText(data.urltestNodes.length))}</span>
			</span>
			<Button size="compact" disabled={locked} onclick={openUrltest}>{t('Edit auto-select')}</Button>
		</div>
	{/if}
	{#if showResultBar}
		<div class="sub-bar" data-hp-latency-bar>
			<span class="sub-copy hp-note">
				{#if fastest}
					{t('Fastest: %s (%d ms)', fastest.label, latency[fastest.id])}
					{#if failedIds.length} · {t('%d reachable, %d failed', reachableCount, failedIds.length)}{/if}
				{:else}
					{t('%d reachable, %d failed', reachableCount, failedIds.length)}
				{/if}
			</span>
			<span class="hp-actions">
				{#if !isCustom && fastest && fastest.id !== data.mainNode}
					<Button size="compact" disabled={locked} onclick={() => write(() => svc.useNode(fastest.id), t('Switched to %s.', fastest.label))}>{t('Use fastest')}</Button>
				{/if}
				{#if failedRemovable.length}
					<Button size="compact" disabled={locked} onclick={() => cleaningFailed = true}>{t('Clean failed (%d)', failedRemovable.length)}</Button>
				{/if}
			</span>
		</div>
	{/if}
	{#if view === 'list'}
		<Table headers={[t('Node'), t('Protocol'), t('Address'), t('Latency'), t('Source')]} rate={[3]} rows={visibleRows} {cells} rowKey={n => n.id}
			{rowAttrs} cellContent={cell} {actions} actionsLabel={t('Actions')}
			empty={data.nodes.length ? t('No matching nodes') : t('No nodes yet. Add a node, import share links or add a subscription.')} />
	{:else if !rows.length}
		<Feedback tone="empty" message={data.nodes.length ? t('No matching nodes') : t('No nodes yet. Add a node, import share links or add a subscription.')} inset />
	{:else}
		<div class="grid-body">
			<ul class="node-grid" data-hp-nodes="cards">
				{#each visibleRows as n (n.id)}
					{@const use = useLabel(n)}
					{@const l = latency[n.id]}
					{@const addr = addrText(n)}
					<li class="node-card" data-node={n.id} data-active={use ? 'yes' : undefined}>
						<div class="node-main" role="presentation" onclick={e => { if (!e.target.closest('button, a, input')) openNode(n); }}>
							<div class="node-head">
								<div class="node-title">
									<strong>{n.label}</strong>
									{#if use}<Badge tone="success">{use}</Badge>{/if}
								</div>
								<span class="latency" data-latency={typeof l === 'number' ? 'ok' : l || 'none'} data-tone={latencyTone(l) || undefined}>{latencyText(l)}</span>
							</div>
							<div class="node-meta">
								<span class="proto">{n.type.toUpperCase()}</span>
								<span class="addr" title={addr}>{addr}</span>
							</div>
							<span class="src">{sourceName(n)}</span>
						</div>
						<div class="node-foot">
							<div class="foot-left">
								{#if !isDirectMain(n) && !isCustom}
									<Button size="compact" disabled={locked} onclick={() => write(() => svc.useNode(n.id))}>{t('Use')}</Button>
								{:else if isDirectMain(n)}
									<span class="in-use">{t('In use')}</span>
								{/if}
							</div>
							<div class="foot-ops">
								<Button size="compact" variant="ghost" disabled={locked} onclick={() => cloneNode(n)} aria-label={t('Copy node %s', n.label)}>{t('Copy')}</Button>
								<Button size="compact" variant="ghost" disabled={locked} onclick={() => openNode(n)} aria-label={t('Edit node %s', n.label)}>{t('Edit')}</Button>
								{#if !use && !usedSet.has(n.id)}
									<Button size="compact" variant="ghost" disabled={locked} onclick={() => removing = n} aria-label={t('Delete node %s', n.label)}>{t('Delete')}</Button>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	{#if remaining > 0}
		<div class="more-bar">
			<Button size="compact" onclick={() => limit += NODE_PAGE}>{t('Show more (%d remaining)', remaining)}</Button>
			<Button size="compact" variant="ghost" onclick={() => limit = rows.length}>{t('Show all')}</Button>
		</div>
	{/if}
</Card>

<Drawer error={drawerError} open={!!editing} title={editing?.id ? t('Edit node %s', editing.label) : editing?.cloning ? t('Copy node %s', editing.label) : t('Add node')} onclose={closeNode}>
	{#if editing}<LazyPanel load={loadNodeForm} props={{ target: editing, features: data.features, locked, saving, onsubmit: saveNode, oncancel: closeNode }} />{/if}
</Drawer>

<Drawer error={drawerError} open={importing} title={t('Import share links')} onclose={closeImport}>
	{#if importing}<LazyPanel load={loadImportLinks} props={{ features: data.features, locked, saving, onsubmit: doImport, oncancel: closeImport }} />{/if}
</Drawer>

<Drawer error={drawerError} open={urltesting} title={t('Auto-select fastest')} onclose={closeUrltest}>
	{#if urltesting}<LazyPanel load={loadUrltestForm} props={{ data, latency, locked, saving, onsubmit: saveUrltest, oncancel: closeUrltest }} />{/if}
</Drawer>

<style>
	.nodes-toolbar :global(.fields) { flex: 1 1 auto; }
	.nodes-toolbar :global(.search) { flex: 1 1 12rem; max-width: 18rem; }
	.sub-bar {
		display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); flex-wrap: wrap;
		padding: var(--sp-2) var(--sp-5); background: var(--surface-muted); border-bottom: 1px solid var(--border-subtle);
	}
	.sub-copy { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--sp-2); min-width: 0; font-variant-numeric: tabular-nums; }
	.grid-body { padding: var(--sp-4) var(--sp-5) var(--sp-5); }
	.node-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19.5rem), 1fr)); gap: var(--sp-3); }
	.node-card {
		display: flex; flex-direction: column; min-width: 0;
		background: var(--surface-muted); border: 1px solid var(--border-subtle); border-radius: var(--radius-lg);
		transition: border-color var(--motion-fast), background-color var(--motion-fast);
	}
	.node-card:hover { border-color: var(--border-strong); }
	.node-card[data-active="yes"] {
		background: color-mix(in srgb, var(--tint-success) 38%, var(--surface-color));
		border-color: var(--border-success);
	}
	.node-main { display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-4) var(--sp-4) var(--sp-3); cursor: pointer; min-width: 0; }
	.node-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-2); min-width: 0; }
	.node-title { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-2); min-width: 0; }
	.node-title strong { font-size: var(--fs-base); font-weight: var(--fw-semibold); color: var(--heading-color); overflow-wrap: anywhere; }
	.node-meta { display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
	.proto {
		flex-shrink: 0; padding: .0625rem .375rem; border-radius: var(--radius-sm);
		background: var(--surface-subtle); border: 1px solid var(--border-subtle);
		font-family: var(--font-family-monospace); font-size: var(--fs-xs); font-weight: var(--fw-semibold); color: var(--default);
	}
	.addr { font-family: var(--font-family-monospace); font-size: var(--fs-xs); color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
	.src { font-size: var(--fs-xs); color: var(--text-muted); }
	.node-foot {
		margin-top: auto; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-4); border-top: 1px solid var(--border-subtle);
	}
	.foot-left, .foot-ops { display: flex; align-items: center; gap: var(--sp-1); }
	.in-use { font-size: var(--fs-xs); font-weight: var(--fw-medium); color: var(--status-success-text); }
	.latency { font-size: var(--fs-xs); font-weight: var(--fw-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--text-muted); }
	.latency[data-tone="fast"] { color: var(--status-success-text); }
	.latency[data-tone="fair"] { color: var(--status-warning-text); }
	.latency[data-tone="slow"], .latency[data-tone="failed"] { color: var(--status-danger-text); }
	.more-bar {
		display: flex; align-items: center; justify-content: center; gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-5); border-top: 1px solid var(--border-subtle);
	}
</style>
