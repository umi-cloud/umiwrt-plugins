<script>
	import { t, useEditor, Card, SettingsGroup, SettingRow, DynamicList, Button, Table, Dialog, FormActions } from '@sight/sdk';
	import { validateSubscriptions } from './service.js';
	import { nodeGroups, planRemoveGroup, nodeInUse, ORPHAN } from './subscription.js';
	import { localTime } from './format.js';
	import { nodesText } from './labels.js';
	import { createDraft, onDiscard } from './draft.svelte.js';
	import SubscriptionTools from './SubscriptionTools.svelte';

	/* 订阅分区第一张卡：订阅地址管理、立即更新与上次更新汇总，下方紧接按订阅归组的节点数、状态与快捷操作；
	   自动更新开关与过滤规则收在下方第二张卡（SubscriptionTools）。更新任务状态由 HomeProxy 统一维护。 */
	let { data, svc, locked = false, saving = false, write, status = null, updating = false, onupdate, onshow } = $props();

	const draft = createDraft(() => [...data.subscriptions]);
	$effect(() => { data; draft.sync(); });
	let input = $state(''), error = $state('');
	const dirty = $derived(draft.dirty || !!input.trim());
	useEditor(() => ({ dirty }));
	onDiscard(() => { input = ''; error = ''; });

	async function save(event) {
		event.preventDefault();
		/* 输入框里还没点「添加」的地址一并收入 */
		const d = input.trim();
		const next = d && !draft.value.includes(d) ? [...draft.value, d] : [...draft.value];
		const errs = validateSubscriptions(next);
		error = errs.length ? t(errs[0].msg) : '';
		if (!errs.length && await write(() => svc.saveSubscriptions(next))) input = '';
	}

	const statusText = s => s.result === 'error' ? t('Last update (%s) failed: %s', localTime(s.time), s.error || t('unknown error'))
		: s.result === 'no_nodes' ? t('Last update (%s) fetched no usable nodes; existing nodes were kept.', localTime(s.time))
		: t('Last updated %s: %s added, %s removed.', localTime(s.time), nodesText(s.added), nodesText(s.removed));

	/* --- 按订阅归组 --- */
	const groups = $derived(nodeGroups(data.subscriptions, data.nodes));
	const hashes = $derived(new Set(groups.groups.map(g => g.hash)));
	const rows = $derived([...groups.groups.map(g => ({ id: g.hash, title: g.title, url: g.url, count: g.count })),
		...(groups.orphan ? [{ id: ORPHAN, title: t('Removed subscriptions'), url: '', count: groups.orphan }] : [])]);
	const used = $derived(new Set(data.nodes.filter(n => nodeInUse(data, n.id)).map(n => n.id)));
	let removing = $state(null);
	const askRemove = row => { removing = { ...row, plan: planRemoveGroup(data.nodes, row.id, hashes, used) }; };
	async function confirmRemove() {
		const { plan } = removing;
		if (!plan.remove.length) { removing = null; return; }
		const kept = plan.kept.length ? (plan.kept.length === 1 ? t('1 node in use was kept.') : t('%d nodes in use were kept.', plan.kept.length)) : '';
		await write(() => svc.removeNodes(plan.remove, data), [t('Deleted %s.', nodesText(plan.remove.length)), kept].filter(Boolean).join(' '), { onDone: () => { removing = null; } });
	}
	/* 没取到节点时脚本保留该订阅原有的节点 */
	function lastUpdate(r) {
		if (r.id === ORPHAN) return { text: '' };
		const s = status?.subscriptions[r.id];
		if (!s) return { text: t('Not updated yet') };
		if (s.status === 'fetch_failed') return { text: t('Download failed'), badge: 'danger' };
		if (s.status !== 'ok') return { text: t('No usable nodes'), badge: 'danger' };
		return { text: t('Fetched %s', nodesText(s.nodes)), muted: s.total > s.nodes ? t('%d skipped', s.total - s.nodes) : '' };
	}
	const cells = r => [{ text: r.title, strong: true }, { text: r.url || t('Nodes whose subscription address was removed. They are deleted at the next successful update.'), mono: !!r.url }, { text: String(r.count) }, lastUpdate(r)];
</script>

{#snippet actions(r)}
	<Button size="compact" disabled={!r.count} onclick={() => onshow(r.id)}>{t('Show nodes')}</Button>
	<Button size="compact" disabled={locked || !r.count} onclick={() => askRemove(r)} aria-label={t('Delete nodes from %s', r.title)}>{t('Delete nodes')}</Button>
{/snippet}

<Dialog open={!!removing} tone="danger" busy={saving} title={t('Delete nodes from %s?', removing?.title ?? '')} confirmLabel={removing?.plan.remove.length ? t('Delete %s', nodesText(removing.plan.remove.length)) : t('OK')}
	cancelLabel={t('Cancel')} onconfirm={confirmRemove} onclose={() => { if (!saving) removing = null; }}>
	{#if removing}
		{#if removing.plan.kept.length}<p>{removing.plan.kept.length === 1 ? t('1 node is in use (main node, UDP node or a custom routing outbound) and will be kept.') : t('%d nodes are in use (main node, UDP node or a custom routing outbound) and will be kept.', removing.plan.kept.length)}</p>{/if}
		{#if !removing.plan.remove.length}<p>{t('There is nothing to delete.')}</p>
		{:else if removing.id !== ORPHAN}<p>{t('They come back at the next subscription update unless you also remove the subscription address.')}</p>{/if}
	{/if}
</Dialog>

<div class="hp-stack">
	<Card title={t('Subscriptions')} flush>
		<div class="sub-editor">
			<form class="hp-form" onsubmit={save} aria-label={t('Subscriptions')}>
				<SettingsGroup title={t('Subscription addresses')} description={t('Addresses from your provider. Save, then update to fetch nodes.')}>
					<SettingRow id="hp-subs" label={t('Address')} {error}>
						<DynamicList id="hp-subs" bind:values={draft.value} bind:draft={input} disabled={locked} placeholder="https://" aria-describedby={error ? 'hp-subs-error' : undefined} />
					</SettingRow>
				</SettingsGroup>
				<FormActions busy={saving} disabled={locked || !dirty} description={data.viaProxy ? t('Updating fetches nodes through the proxy; the service keeps running.') : t('Updating stops the proxy while nodes are fetched, then starts it again.')}>
					<Button onclick={onupdate} disabled={locked || updating || !data.subscriptions.length || dirty}>{updating ? t('Updating…') : t('Update now')}</Button>
				</FormActions>
			</form>
			{#if status && data.subscriptions.length}<p class="hp-note status" data-hp-sub-status={status.result}>{statusText(status)}</p>{/if}
		</div>
		{#if rows.length}
			<div class="sub-table">
				<Table headers={[t('Subscription'), t('Address'), t('Nodes'), t('Last update')]} rate={[2]} {rows} {cells} rowKey={r => r.id} rowAttrs={r => ({ 'data-hp-group': r.id })}
					{actions} actionsLabel={t('Actions')} />
			</div>
		{/if}
	</Card>
	<SubscriptionTools {data} {svc} {locked} {saving} {write} />
</div>

<style>
	.sub-editor { padding: var(--sp-4) var(--sp-5) var(--sp-5); container-type: inline-size; }
	.status { margin-top: var(--sp-3); }
	.sub-table { border-top: 1px solid var(--border-subtle); }
</style>
