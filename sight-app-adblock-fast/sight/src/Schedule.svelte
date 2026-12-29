<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, client, useEditor, editing, activity, Card, SettingsGroup, SettingRow, Select, Input, FormActions, Feedback } from '@sight/sdk';
	import { createSchedule, validTime } from './schedule.js';

	/* 自动更新：写 crontab 即时生效，不走暂存，所以有自己的保存按钮 */
	const svc = createSchedule(client);
	let sched = $state(null), base = $state(''), loadError = $state(''), notice = $state(null), busy = $state(false), alive = true;
	const locked = $derived(busy || activity.busy);
	const dirty = $derived(!!sched && JSON.stringify(sched) !== base);
	useEditor(() => ({ dirty, busy }));
	let seenDiscard = editing.discarded;
	$effect(() => {
		if (editing.discarded !== seenDiscard) {
			seenDiscard = editing.discarded;
			if (base) { sched = JSON.parse(base); notice = null; }
		}
	});
	onDestroy(() => { alive = false; });

	const timed = $derived(sched?.mode === 'daily' || sched?.mode === 'weekly');
	const timeError = $derived(timed && !validTime(sched.time) ? t('Invalid time') : '');
	const dayName = d => [t('Sunday'), t('Monday'), t('Tuesday'), t('Wednesday'), t('Thursday'), t('Friday'), t('Saturday')][d];

	async function load() {
		loadError = '';
		try {
			const s = await svc.load();
			if (alive) { sched = s; base = JSON.stringify(s); }
		} catch (e) { if (alive) loadError = errorText(e); }
	}
	load();

	async function save(event) {
		event.preventDefault();
		if (locked || timeError) return;
		busy = true; notice = null;
		try {
			await svc.save(sched);
			if (alive) { base = JSON.stringify(sched); notice = { tone: 'success', text: sched.mode === 'off' ? t('Automatic updates turned off.') : t('Automatic updates saved.') }; }
		} catch (e) { if (alive) notice = { tone: 'error', text: errorText(e) }; }
		finally { if (alive) busy = false; }
	}
</script>

<Card name="adblock-schedule">
	<SettingsGroup title={t('Automatic updates')} description={t('Download the block-lists again on a schedule so new ad and tracker domains are blocked. Runs only while ad blocking is on.')}>
		{#if loadError}
			<Feedback tone="error" message={loadError} onretry={load} compact />
		{:else if !sched}
			<Feedback tone="loading" message={t('Loading…')} compact />
		{:else}
			<form class="sched" onsubmit={save} aria-label={t('Automatic updates')}>
				{#if sched.mode === 'other'}
					<p class="muted" data-schedule="other">{t('A custom schedule is set: %s. Choose a new one below to replace it.', sched.line)}</p>
				{/if}
				<SettingRow id="adblock-sched-mode" label={t('Frequency')}>
					<Select id="adblock-sched-mode" bind:value={sched.mode} disabled={locked}>
						<option value="off">{t('Off')}</option>
						<option value="daily">{t('Every day')}</option>
						<option value="weekly">{t('Every week')}</option>
						{#if sched.mode === 'other'}<option value="other">{t('Custom')}</option>{/if}
					</Select>
				</SettingRow>
				{#if sched.mode === 'weekly'}
					<SettingRow id="adblock-sched-day" label={t('Day')}>
						<Select id="adblock-sched-day" bind:value={sched.day} disabled={locked}>
							{#each [1, 2, 3, 4, 5, 6, 0] as d}<option value={d}>{dayName(d)}</option>{/each}
						</Select>
					</SettingRow>
				{/if}
				{#if timed}
					<SettingRow id="adblock-sched-time" label={t('Time')} error={timeError}>
						<Input id="adblock-sched-time" type="time" bind:value={sched.time} disabled={locked} aria-invalid={!!timeError} aria-describedby={timeError ? 'adblock-sched-time-error' : undefined} />
					</SettingRow>
				{/if}
				{#if notice}<Feedback tone={notice.tone} message={notice.text} compact />{/if}
				<FormActions busy={locked} disabled={!dirty || !!timeError || sched.mode === 'other'} description={t('Takes effect immediately after saving.')} />
			</form>
		{/if}
	</SettingsGroup>
</Card>

<style lang="less">
	.sched { display: flex; flex-direction: column; gap: var(--sp-4); container-type: inline-size; }
	.muted { margin: 0; color: var(--text-muted); font-size: var(--fs-sm); }
</style>
