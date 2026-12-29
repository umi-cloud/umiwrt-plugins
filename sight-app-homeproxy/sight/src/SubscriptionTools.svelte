<script>
	import { t, useEditor, Card, Switch, Select, DynamicList, Input, FormActions, SettingRow, SettingsGroup, Disclosure, ErrorSummary } from '@sight/sdk';
	import { FILTER_MODES, filtered, validateFilter } from './subscription.js';
	import { createDraft, onDiscard, showErrors } from './draft.svelte.js';

	/* 订阅分区第二张卡：更新策略（自动更新、每日更新时间、经代理更新、允许跳过证书校验）与节点名称过滤、User-Agent 设置。 */
	let { data, svc, locked = false, saving = false, write } = $props();

	const HOURS = Array.from({ length: 24 }, (_, i) => String(i));
	const hourText = h => `${String(h).padStart(2, '0')}:00`;
	const saveOptions = patch => write(() => svc.saveSubscriptionOptions({
		autoUpdate: data.autoUpdate, autoUpdateTime: data.autoUpdateTime, viaProxy: data.viaProxy, allowInsecure: data.allowInsecure, ...patch,
	}));

	/* --- 过滤设置 --- */
	const snapshot = f => ({ mode: f.mode, keywords: [...f.keywords], userAgent: f.userAgent });
	const draft = createDraft(() => snapshot(data.filter));
	$effect(() => { data; draft.sync(); });
	const filter = $derived(draft.value);
	let keywordDraft = $state(''), errors = $state([]), summary = $state();
	const dirty = $derived(draft.dirty || !!keywordDraft.trim());
	useEditor(() => ({ dirty }));
	onDiscard(() => { keywordDraft = ''; errors = []; });
	const keywords = $derived(keywordDraft.trim() && !filter.keywords.includes(keywordDraft.trim()) ? [...filter.keywords, keywordDraft.trim()] : filter.keywords);
	const subscribed = $derived(data.nodes.filter(n => n.grouphash));
	const skipped = $derived(subscribed.filter(n => filtered(n.label, filter.mode, keywords)).length);
	const modeLabel = m => ({ disabled: t('Keep all nodes'), blacklist: t('Skip nodes whose names match'), whitelist: t('Keep only nodes whose names match') }[m]);
	const fid = k => `hp-filter-${k === 'userAgent' ? 'ua' : k}`;
	async function saveFilter(event) {
		event.preventDefault();
		if (locked) return;
		const f = { mode: filter.mode, keywords, userAgent: filter.userAgent };
		({ errors } = await showErrors(validateFilter(f), fid, { summary }));
		if (errors.length) return;
		if (await write(() => svc.saveFilter(f))) keywordDraft = '';
	}
</script>

<Card title={t('Updates & filtering')}>
	<div class="groups">
		<!-- 开关与更新时间即时生效，放在表单外，不与未保存的过滤草稿混在一起 -->
		<SettingsGroup title={t('Update options')}>
			<SettingRow id="homeproxy-update-automatically" label={t('Update automatically')} description={t('Fetch rule data and subscription nodes every day at %s, while the proxy is on.', hourText(data.autoUpdateTime))}>
				<Switch id="homeproxy-update-automatically" aria-describedby="homeproxy-update-automatically-description" checked={data.autoUpdate} disabled={locked} aria-label={t('Update automatically')} onchange={on => saveOptions({ autoUpdate: on })} />
			</SettingRow>
			{#if data.autoUpdate}
				<SettingRow id="homeproxy-update-time" label={t('Daily update time')} description={t('Hour of the day (router local time) for automatic updates.')}>
					<Select id="homeproxy-update-time" value={data.autoUpdateTime} disabled={locked} aria-describedby="homeproxy-update-time-description" onchange={e => saveOptions({ autoUpdateTime: e.currentTarget.value })}>
						{#each HOURS as h}<option value={h}>{hourText(h)}</option>{/each}
					</Select>
				</SettingRow>
			{/if}
			<SettingRow id="homeproxy-update-through-the-proxy" label={t('Update through the proxy')} description={t('Use when the subscription address cannot be reached directly. New nodes are used after the next restart of the proxy.')}>
				<Switch id="homeproxy-update-through-the-proxy" aria-describedby="homeproxy-update-through-the-proxy-description" checked={data.viaProxy} disabled={locked} aria-label={t('Update through the proxy')} onchange={on => saveOptions({ viaProxy: on })} />
			</SettingRow>
			<SettingRow id="homeproxy-allow-insecure" label={t('Allow insecure certificates')} description={t('Skip TLS certificate verification on nodes fetched from subscriptions or imported from share links.')}>
				<Switch id="homeproxy-allow-insecure" aria-describedby="homeproxy-allow-insecure-description" checked={data.allowInsecure} disabled={locked} aria-label={t('Allow insecure certificates')} onchange={on => saveOptions({ allowInsecure: on })} />
			</SettingRow>
		</SettingsGroup>
		<SettingsGroup title={t('Subscription filter')}>
			<form class="hp-form" onsubmit={saveFilter} aria-label={t('Subscription filter')} data-hp-filter>
				<ErrorSummary {errors} bind:this={summary} />
				<SettingRow id="hp-filter-mode" label={t('Nodes to keep')} description={t('Applied by name each time subscriptions are updated.')}>
					<Select id="hp-filter-mode" bind:value={filter.mode} disabled={locked} aria-describedby="hp-filter-mode-description">
						{#each FILTER_MODES as m}<option value={m}>{modeLabel(m)}</option>{/each}
					</Select>
				</SettingRow>
				{#if filter.mode !== 'disabled'}
					<SettingRow id="hp-filter-keywords" label={t('Keywords')} description={t('Regular expressions are allowed, for example %s or %s. Use plain patterns: \\d, \\b and (?…) are not supported.', '到期|剩余', '^HK')} error={errors.find(e => e.field === 'hp-filter-keywords')?.text || ''}>
						<DynamicList id="hp-filter-keywords" bind:values={filter.keywords} bind:draft={keywordDraft} disabled={locked} spellcheck="false" autocomplete="off" aria-describedby="hp-filter-keywords-description" />
					</SettingRow>
					{#if subscribed.length}<p class="hp-note" data-hp-filter-preview>{t('With these settings, %d of the %d current subscription nodes would be skipped.', skipped, subscribed.length)}</p>{/if}
				{/if}
				<Disclosure title={t('Advanced')}>
					<SettingRow id="hp-filter-ua" label="User-Agent" description={t('Some providers return different formats depending on the client name.')}>
						<Input id="hp-filter-ua" bind:value={filter.userAgent} disabled={locked} placeholder="Wget/1.21 (HomeProxy, like v2rayN)" spellcheck="false" autocomplete="off" aria-describedby="hp-filter-ua-description" />
					</SettingRow>
				</Disclosure>
				<FormActions busy={saving} disabled={locked || !dirty} description={t('Takes effect at the next subscription update.')} />
			</form>
		</SettingsGroup>
	</div>
</Card>

<style>
	.groups { display: flex; flex-direction: column; gap: var(--sp-5); }
</style>
