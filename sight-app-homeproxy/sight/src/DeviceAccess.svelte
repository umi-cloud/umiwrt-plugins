<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, client, uci, createClients, isMac, useEditor, Card, RadioGroup, Checkbox, Field, Input, Button, Feedback, FormActions } from '@sight/sdk';
	import { ACCESS } from './constants.js';
	import { accessForm, macsForMode, deviceRows } from './access.js';
	import { accessLabel, accessHint, listText } from './labels.js';
	import { createDraft, onDiscard } from './draft.svelte.js';
	import DeviceRules from './DeviceRules.svelte';

	/* 设备分区：哪些设备走代理（按 MAC 的名单，多列紧凑设备网格），下面是按设备规则（DeviceRules）。设备列表为在线客户端加已保存的 MAC。 */
	let { data, svc, locked = false, saving = false, write, active = false } = $props();
	const clientsSvc = createClients(client, uci);
	let alive = true;
	onDestroy(() => { alive = false; });

	const draft = createDraft(() => accessForm(data.access));
	$effect(() => { data; draft.sync(); });
	const form = $derived(draft.value);
	let macDraft = $state(''), macError = $state('');
	const dirty = $derived(draft.dirty || !!macDraft.trim());
	useEditor(() => ({ dirty }));
	onDiscard(() => { macDraft = ''; macError = ''; });

	/* 读取失败单独提示并可重试，不显示成「没有设备」 */
	let clients = $state(null), clientsError = $state('');
	async function loadClients() {
		clientsError = '';
		try { const r = await clientsSvc.load(); if (alive) clients = r.clients; }
		catch (e) { if (alive) clientsError = errorText(e); }
	}
	$effect(() => { if (active && !clients && !clientsError) loadClients(); });
	const rows = $derived(deviceRows(clients || [], data.access, form.macs));

	function addMac() {
		const mac = macDraft.trim().toUpperCase();
		if (!isMac(mac)) { macError = t('Invalid MAC address'); return false; }
		macError = ''; macDraft = '';
		if (!form.macs.includes(mac)) form.macs = [...form.macs, mac];
		return true;
	}
	const toggleDevice = (mac, on) => { form.macs = on ? [...new Set([...form.macs, mac])] : form.macs.filter(m => m !== mac); };
	/* 切换名单类型时带出该名单已保存的设备 */
	const changeMode = mode => { form.macs = macsForMode(data.access, mode, form.macs); form.mode = mode; };
	async function save(event) {
		event.preventDefault();
		if (form.mode !== 'disabled' && macDraft.trim() && !addMac()) return;
		const { mode, macs } = form;
		await write(() => svc.saveAccess(mode, macs));
	}
	const deviceMeta = d => listText([d.ip, d.name || d.ip ? d.mac : '', d.online ? '' : t('Offline')].filter(Boolean));
</script>

<div class="hp-stack">
	<Card title={t('Devices using the proxy')}>
		<form class="hp-form" onsubmit={save} aria-label={t('Devices using the proxy')}>
			<RadioGroup name="hp-access" label={t('Which devices use the proxy')} value={form.mode} disabled={locked} onchange={changeMode} options={ACCESS.map(m => ({ value: m, label: accessLabel(m) }))} />
			<p class="hp-note">{accessHint(form.mode)}</p>
			{#if form.mode !== 'disabled'}
				<fieldset class="hp-fieldset" data-hp-devices>
					<legend>{form.mode === 'listed_only' ? t('Devices that use the proxy') : t('Devices that go out directly')}</legend>
					{#if clientsError}<Feedback tone="error" message={t('Devices could not be read: %s', clientsError)} onretry={loadClients} compact />
					{:else if clients === null}<Feedback tone="loading" message={t('Loading…')} compact />
					{:else if !rows.length}<Feedback tone="empty" message={t('No devices found')} compact />
					{:else}
						<div class="device-grid">
							{#each rows as d (d.mac)}
								<Checkbox checked={form.macs.includes(d.mac)} disabled={locked} onchange={e => toggleDevice(d.mac, e.currentTarget.checked)}>
									<span class="hp-device"><strong>{d.name || d.ip || d.mac}</strong><span class="hp-muted hp-mono">{deviceMeta(d)}</span></span>
								</Checkbox>
							{/each}
						</div>
					{/if}
				</fieldset>
				<Field id="hp-mac" label={t('Add a device by MAC address')} error={macError}>
					<div class="hp-add mac-add">
						<span class="hp-grow"><Input id="hp-mac" bind:value={macDraft} disabled={locked} placeholder="AA:BB:CC:DD:EE:FF" spellcheck="false" autocomplete="off" aria-invalid={!!macError}
							onkeydown={e => { if (e.key === 'Enter') { e.preventDefault(); addMac(); } }} /></span>
						<Button onclick={addMac} disabled={locked || !macDraft.trim()}>{t('Add')}</Button>
					</div>
				</Field>
			{/if}
			<FormActions busy={saving} disabled={locked || !dirty} description={t('Rules by IP address already in the configuration are kept unchanged.')} />
		</form>
	</Card>
	<DeviceRules {data} {svc} {locked} {saving} {write} devices={rows} loading={clients === null && !clientsError} />
</div>

<style>
	.device-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr)); gap: var(--sp-2); }
	.device-grid :global(label.checkbox) {
		align-items: flex-start;
		padding: var(--sp-2) var(--sp-3);
		background: var(--surface-muted);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-lg);
		cursor: pointer;
		transition: border-color var(--motion-fast), background-color var(--motion-fast);
	}
	.device-grid :global(label.checkbox:hover) { border-color: var(--border-strong); }
	.device-grid :global(label.checkbox:has(input:checked)) {
		background: color-mix(in srgb, var(--tint-info) 55%, var(--surface-color));
		border-color: var(--border-info);
	}
	.device-grid :global(label.checkbox input) { margin-top: .1875rem; flex-shrink: 0; }
	.device-grid :global(label.checkbox > span) { min-width: 0; }
	.mac-add { max-width: 28rem; }
</style>
