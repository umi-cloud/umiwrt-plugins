<script>
	import { t, Button, Checkbox, Input, Field, Disclosure, ErrorSummary, FormActions } from '@sight/sdk';
	import { validateMainUrltest } from './traffic.js';
	import { latencyText, nodesText } from './labels.js';
	import { latencyTone } from './latency.js';
	import { createForm, showErrors } from './draft.svelte.js';

	/* 主节点自动选最快（URLTest）配置表单（放在节点页抽屉里）：
	   勾选参与测速的候选节点与可选的测速间隔/容差；保存后直接启用 main_node = urltest。 */
	let { data, latency = {}, locked = false, saving = false, onsubmit, oncancel } = $props();
	const reachable = $derived(data.nodes.filter(n => typeof latency[n.id] === 'number').map(n => n.id));
	const draft = createForm(() => ({
		nodes: data.urltestNodes.length ? [...data.urltestNodes] : (reachable.length >= 2 ? [...reachable] : data.nodes.slice(0, 6).map(n => n.id)),
		interval: data.urltestInterval || '',
		tolerance: data.urltestTolerance || '',
	}));
	const form = draft.value;
	const selectedSet = $derived(new Set(form.nodes));

	let errors = $state([]), summary = $state(), advancedOpen = $state(false);
	const fid = k => `hp-urltest-${k}`;
	const err = k => errors.find(e => e.field === fid(k))?.text || '';

	const toggle = (id, on) => {
		form.nodes = on ? [...new Set([...form.nodes, id])] : form.nodes.filter(x => x !== id);
	};

	async function submit(event) {
		event.preventDefault();
		if (locked) return;
		({ errors } = await showErrors(validateMainUrltest(form, data.nodes), fid, { summary, openAdvanced: () => advancedOpen = true }));
		if (errors.length) return;
		await onsubmit({ nodes: [...form.nodes], interval: form.interval, tolerance: form.tolerance });
	}
</script>

<form class="hp-form" onsubmit={submit} aria-label={t('Auto-select fastest')} data-hp-urltest-form>
	<ErrorSummary {errors} bind:this={summary} />
	<p class="hp-note">{t('Periodically tests the selected nodes and routes traffic through the fastest reachable one.')}</p>

	<fieldset class="hp-fieldset" id={fid('nodes')} tabindex="-1">
		<div class="pick-head">
			<legend>{t('Nodes to choose from')}</legend>
			<div class="pick-ops">
				<span class="hp-muted">{t('%d selected', form.nodes.length)}</span>
				<Button size="compact" variant="ghost" disabled={locked} onclick={() => form.nodes = data.nodes.map(n => n.id)}>{t('Select all')}</Button>
				{#if reachable.length >= 2}
					<Button size="compact" variant="ghost" disabled={locked} onclick={() => form.nodes = [...reachable]}>{t('Reachable only')}</Button>
				{/if}
				<Button size="compact" variant="ghost" disabled={locked || !form.nodes.length} onclick={() => form.nodes = []}>{t('Clear')}</Button>
			</div>
		</div>
		<div class="node-pick">
			{#each data.nodes as n (n.id)}
				{@const l = latency[n.id]}
				<Checkbox checked={selectedSet.has(n.id)} disabled={locked} onchange={e => toggle(n.id, e.currentTarget.checked)}>
					<span class="pick-row">
						<span class="pick-name">
							<strong>{n.label}</strong>
							<span class="hp-muted hp-mono">{n.type.toUpperCase()}</span>
						</span>
						{#if l !== undefined}
							<span class="lat" data-tone={latencyTone(l) || undefined}>{latencyText(l)}</span>
						{/if}
					</span>
				</Checkbox>
			{/each}
		</div>
		{#if err('nodes')}<small class="hp-error">{err('nodes')}</small>{/if}
	</fieldset>

	<Disclosure title={t('Advanced')} bind:open={advancedOpen}>
		<div class="hp-advanced">
			<Field id={fid('interval')} label={t('Test interval (seconds)')} error={err('interval')}>
				<Input id={fid('interval')} bind:value={form.interval} disabled={locked} inputmode="numeric" placeholder="180" spellcheck="false" autocomplete="off" aria-invalid={!!err('interval')} />
			</Field>
			<Field id={fid('tolerance')} label={t('Tolerance (ms)')} help={t('Switch only when another node is faster by more than this.')} error={err('tolerance')}>
				<Input id={fid('tolerance')} bind:value={form.tolerance} disabled={locked} inputmode="numeric" placeholder="50" spellcheck="false" autocomplete="off" aria-invalid={!!err('tolerance')} aria-describedby="{fid('tolerance')}-help" />
			</Field>
		</div>
	</Disclosure>

	<FormActions busy={saving} disabled={locked || (data.mainNode === 'urltest' && !draft.dirty)} {oncancel}
		saveLabel={data.mainNode === 'urltest' ? t('Save') : t('Enable auto-select (%s)', nodesText(form.nodes.length))}
		description={t('Changes take effect when you save. If the device becomes unreachable, they roll back automatically.')} />
</form>

<style>
	.pick-head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); flex-wrap: wrap; margin-bottom: var(--sp-2); }
	.pick-head legend { margin: 0; font-weight: var(--fw-medium); color: var(--heading-color); font-size: var(--fs-sm); }
	.pick-ops { display: flex; align-items: center; gap: var(--sp-1); flex-wrap: wrap; }
	.node-pick { display: flex; flex-direction: column; gap: var(--sp-2); max-height: 22rem; overflow: auto; padding-right: var(--sp-1); }
	.node-pick :global(label.checkbox) {
		padding: var(--sp-2) var(--sp-3); background: var(--surface-muted);
		border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); cursor: pointer;
	}
	.node-pick :global(label.checkbox:has(input:checked)) {
		background: color-mix(in srgb, var(--tint-info) 55%, var(--surface-color)); border-color: var(--border-info);
	}
	.node-pick :global(label.checkbox > span) { flex: 1; min-width: 0; }
	.pick-row { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); min-width: 0; }
	.pick-name { display: flex; align-items: baseline; gap: var(--sp-2); min-width: 0; overflow: hidden; }
	.pick-name strong { font-size: var(--fs-sm); font-weight: var(--fw-medium); color: var(--heading-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.lat { font-size: var(--fs-xs); font-weight: var(--fw-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--text-muted); }
	.lat[data-tone="fast"] { color: var(--status-success-text); }
	.lat[data-tone="fair"] { color: var(--status-warning-text); }
	.lat[data-tone="slow"], .lat[data-tone="failed"] { color: var(--status-danger-text); }
</style>
