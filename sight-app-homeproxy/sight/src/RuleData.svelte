<script>
	import { onDestroy } from 'svelte';
	import { t, Card, Button, Feedback } from '@sight/sdk';
	import { RESOURCES } from './constants.js';
	import { versionText } from './format.js';
	import { resourceLabel, updateResultLabel } from './labels.js';

	/* 规则库版本与更新（收纳在分流页底部）：2×2 紧凑磁贴网格，支持单项与一键全部更新。 */
	let { resources, locked = false } = $props();
	let alive = true, updatingAll = $state(false);
	onDestroy(() => { alive = false; });

	const versionOf = r => resources.error ? t('Unknown')
		: resources.versions === null ? t('Loading…')
		: resources.versions[r] ? t('Version %s', versionText(resources.versions[r]))
		: t('Not downloaded');

	async function updateAll() {
		if (updatingAll || locked || resources.busy) return;
		updatingAll = true;
		try {
			for (const r of RESOURCES) {
				if (!alive) break;
				await resources.update(r);
			}
		} finally { if (alive) updatingAll = false; }
	}
</script>

<Card title={t('Routing rule data')}>
	{#snippet actions()}
		<Button size="compact" disabled={locked || !!resources.busy || updatingAll} onclick={updateAll}>{updatingAll ? t('Updating…') : t('Update all')}</Button>
	{/snippet}
	<p class="hp-note lead">{t('Address and domain lists that decide what goes direct. Updating downloads the latest lists.')}</p>
	{#if resources.error}<Feedback tone="error" message={t('Rule data versions could not be read: %s', resources.error)} onretry={() => resources.load()} compact />{/if}
	<div class="rule-grid">
		{#each RESOURCES as r}
			{@const result = resources.results[r]}
			<div class="tile" data-resource={r}>
				<div class="meta">
					<strong>{resourceLabel(r)}</strong>
					<span class="ver" data-result={result || undefined}>
						{versionOf(r)}{#if result} · <span class="res">{updateResultLabel(result)}</span>{/if}
					</span>
				</div>
				<Button size="compact" disabled={locked || !!resources.busy} onclick={() => resources.update(r)}>{resources.busy === r ? t('Updating…') : t('Update')}</Button>
			</div>
		{/each}
	</div>
</Card>

<style>
	.lead { margin-bottom: var(--sp-3); }
	.rule-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: var(--sp-3); }
	.tile {
		display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); min-width: 0;
		padding: var(--sp-3) var(--sp-4); background: var(--surface-muted);
		border: 1px solid var(--border-subtle); border-radius: var(--radius-lg);
	}
	.meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.meta strong { font-size: var(--fs-sm); font-weight: var(--fw-semibold); color: var(--heading-color); }
	.ver { font-size: var(--fs-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
	.ver[data-result="updated"] .res { color: var(--status-success-text); }
	.ver[data-result="failed"] .res { color: var(--status-danger-text); }
	@container (max-width: 40rem) { .rule-grid { grid-template-columns: 1fr; } }
</style>
