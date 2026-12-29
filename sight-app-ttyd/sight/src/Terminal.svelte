<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, client, createPoller, Card, Button, Feedback, Badge } from '@sight/sdk';
	import { createTerminal } from './service.js';

	/* 路由器终端：设备端按需启动一次性的 ttyd 会话（只监听 LAN 侧地址、一次性令牌校验、只接受一个连接），
	   等待 ttyd 就绪后再在新标签页打开，以 root 登录。60 秒内没有连上或关掉标签页，会话自动结束。
	   本页启动的会话记在 sessionStorage，刷新后仍能查看状态与结束。 */
	const svc = createTerminal(client);
	const KEY = 'sight-ttyd-sessions';
	const READY_POLL_MS = 150, READY_ATTEMPTS = 65;
	let sessions = $state([]);   // [{ id, url?, session }]
	let error = $state('');
	let notice = $state('');
	let starting = $state(false);
	let stoppingId = $state('');
	let alive = true, version = 0, pendingWin = null;

	function remember() {
		try { sessionStorage.setItem(KEY, JSON.stringify(sessions.filter(s => s.session?.state !== 'ended').map(s => s.id))); } catch { /* 只影响刷新后的恢复 */ }
	}
	function restore() {
		try { return JSON.parse(sessionStorage.getItem(KEY) || '[]').filter(id => /^[a-f0-9]{16}$/.test(id)); } catch { return []; }
	}

	/* 有进行中的会话时按需轮询状态，跳过已结束会话；切换标签页后由 createPoller 自动暂停 */
	async function refresh() {
		const req = ++version;
		const snapshot = [...sessions];
		const next = [];
		for (const s of snapshot) {
			if (s.session?.state === 'ended') { next.push(s); continue; }
			try { next.push({ ...s, session: await svc.status(s.id) }); }
			catch (e) {
				if (e?.kind === 'status' && e.status === 4) next.push({ ...s, session: { ...s.session, state: 'ended', reason: s.session?.reason || 'gone' } });
				else next.push(s);
			}
		}
		if (!alive || req !== version) return;
		sessions = next;
		remember();
	}
	const poller = createPoller(refresh, 2000);
	$effect(() => { if (sessions.some(s => s.session?.state !== 'ended')) poller.start(); else poller.stop(); });
	onDestroy(() => { alive = false; version++; poller.stop(); pendingWin?.close(); pendingWin = null; });

	sessions = restore().map(id => ({ id, session: null }));

	async function waitReady(id, initial) {
		let cur = initial;
		for (let i = 0; i < READY_ATTEMPTS && alive && cur?.state === 'starting'; i++) {
			await new Promise(done => setTimeout(done, READY_POLL_MS));
			if (!alive) return null;
			try { cur = await svc.status(id); } catch { /* 短暂抖动继续等 */ }
		}
		return cur;
	}

	async function open() {
		if (starting) return;
		/* 弹窗须在点击时同步打开，ttyd 监听就绪后再导航，避免浏览器拦截或抢跑报拒绝连接 */
		const win = window.open('', '_blank');
		if (win) win.opener = null;
		pendingWin = win;
		starting = true; error = ''; notice = '';
		try {
			const r = await svc.start(window.location);
			if (!alive) { win?.close(); return; }
			version++;
			sessions = [{ id: r.session.id, url: r.url, session: r.session }, ...sessions.filter(s => s.session?.state !== 'ended')];
			remember();
			const ready = await waitReady(r.session.id, r.session);
			if (!alive) { win?.close(); return; }
			version++;
			if (ready) sessions = sessions.map(item => item.id === r.session.id ? { ...item, session: ready } : item);
			remember();
			if (ready?.state === 'ready') {
				if (win && !win.closed) { win.location.href = r.url; pendingWin = null; }
				else { pendingWin = null; notice = t('Your browser blocked the new tab. Click “Open the tab again” below.'); }
			} else {
				win?.close(); pendingWin = null;
				error = ready?.state === 'ended' ? t('The terminal failed to start.') : t('The terminal took too long to start.');
			}
		} catch (e) {
			win?.close(); pendingWin = null;
			if (alive) error = errorText(e);
		} finally { if (alive) starting = false; }
	}

	async function stop(s) {
		if (stoppingId) return;
		stoppingId = s.id; error = ''; notice = '';
		try { version++; await svc.stop(s.id); await refresh(); }
		catch (e) { if (alive) error = errorText(e); }
		finally { if (alive) stoppingId = ''; }
	}

	const status = s => !s.session ? t('Checking…')
		: s.session.state === 'ended' ? (s.session.reason === 'timeout' ? t('Ended because nobody connected within %d seconds.', s.session.timeout) : s.session.reason === 'failed' ? t('Failed to start.') : t('Ended.'))
		: s.session.connected ? t('Connected. Closing the terminal tab ends the session.') : t('Waiting for the terminal tab to connect.');
	const time = sec => sec ? new Date(sec * 1000).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
</script>

<div class="stack">
	<Card>
		<div class="intro">
			<p class="muted">{t('Opens a command line on the router as root in a new browser tab. Each session accepts one connection from this network and ends when you close its tab.')}</p>
			<Button variant="primary" disabled={starting} onclick={open} data-action="terminal">{starting ? t('Starting…') : t('Open terminal')}</Button>
		</div>
		{#if error}<Feedback tone="error" message={error} compact />{/if}
		{#if notice}<Feedback tone="info" message={notice} compact />{/if}
	</Card>

	{#if sessions.length}
		<Card icon="processes" title={t('Sessions')}>
			<ul class="sessions">
				{#each sessions as s (s.id)}
					{@const active = s.session && s.session.state !== 'ended'}
					<li data-session={s.id} data-state={s.session?.state || 'unknown'}>
						<div class="copy">
							<strong class="time">{s.session?.created ? t('Started at %s', time(s.session.created)) : t('Session %s', s.id.slice(0, 6))}</strong>
							<span class="muted" role="status">{status(s)}</span>
						</div>
						{#if !s.session}
							<Badge tone="info">{t('Checking…')}</Badge>
						{:else if active}
							<Badge tone={s.session.connected ? 'success' : 'info'}>{s.session.connected ? t('Connected') : t('Waiting')}</Badge>
							{#if s.url && !s.session.connected && s.session.state === 'ready'}<Button size="compact" href={s.url} target="_blank" rel="noopener noreferrer">{t('Open the tab again')}</Button>{/if}
							<Button size="compact" disabled={stoppingId === s.id} onclick={() => stop(s)}>{stoppingId === s.id ? t('Ending…') : t('End session')}</Button>
						{:else}
							<Badge>{t('Ended')}</Badge>
						{/if}
					</li>
				{/each}
			</ul>
		</Card>
	{/if}
</div>

<style lang="less">
	.stack { display: flex; flex-direction: column; gap: var(--sp-4); }
	.intro { display: flex; align-items: center; gap: var(--sp-4); flex-wrap: wrap; }
	.intro p { flex: 1 1 20rem; }
	.sessions { list-style: none; margin: 0; padding: 0; }
	.sessions li { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3) 0; border-top: 1px solid var(--border-subtle); flex-wrap: wrap; }
	.sessions li:first-child { border-top: 0; padding-top: 0; }
	.sessions li:last-child { padding-bottom: 0; }
	.copy { flex: 1 1 16rem; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.copy strong { color: var(--heading-color); font-weight: var(--fw-semibold); }
	.time { font-variant-numeric: tabular-nums; }
	.muted { margin: 0; color: var(--text-muted); font-size: var(--fs-sm); }
</style>
