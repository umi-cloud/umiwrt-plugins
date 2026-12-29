<script>
	import { onDestroy } from 'svelte';
	import { t, errorText, createPoller, Button, Feedback } from '@sight/sdk';

	/* 容器终端：设备端启动一次性的 ttyd 会话（只监听 LAN 侧地址、一次性令牌校验、只接受一个连接），
	   等 ttyd 监听就绪后再在新标签页打开；60 秒内没有连上或关掉标签页，会话自动结束。 */
	let { svc, container, locked = false } = $props();
	const READY_POLL_MS = 150, READY_ATTEMPTS = 65;
	let session = $state(null);      // 设备端会话（不含一次性路径）
	let url = $state('');            // 本页启动的会话地址
	let error = $state('');
	let notice = $state('');
	let starting = $state(false);
	let stopping = $state(false);
	let alive = true, version = 0, pendingWin = null;

	const active = $derived(!!session && session.state !== 'ended');
	/* 会话进行中按需轮询状态，隐藏标签页自动暂停；版本号防止旧响应覆盖新建会话 */
	async function refresh() {
		const req = ++version;
		try {
			const s = await svc.terminalStatus(container.id);
			if (alive && req === version) session = s;
		} catch { /* 只影响状态显示 */ }
	}
	const poller = createPoller(refresh, 2000);
	$effect(() => { if (active) poller.start(); else poller.stop(); });
	onDestroy(() => { alive = false; version++; poller.stop(); pendingWin?.close(); pendingWin = null; });
	refresh();

	async function waitReady(initial) {
		let cur = initial;
		for (let i = 0; i < READY_ATTEMPTS && alive && cur?.state === 'starting'; i++) {
			await new Promise(done => setTimeout(done, READY_POLL_MS));
			if (!alive) return null;
			try { cur = await svc.terminalStatus(container.id); } catch { /* 短暂抖动继续等 */ }
		}
		return cur;
	}

	async function open() {
		if (starting || stopping || locked) return;
		/* 弹窗须在点击时同步打开，ttyd 就绪后再导航，避免被浏览器拦截或抢跑报拒绝连接 */
		const win = window.open('', '_blank');
		if (win) win.opener = null;
		pendingWin = win;
		starting = true; error = ''; notice = ''; url = '';
		try {
			const r = await svc.terminalStart(container.id, window.location);
			if (!alive) { win?.close(); return; }
			version++;
			session = r.session; url = r.url;
			const ready = await waitReady(r.session);
			if (!alive) { win?.close(); return; }
			version++;
			if (ready) session = ready;
			if (ready?.state === 'ready') {
				if (win && !win.closed) { win.location.href = r.url; pendingWin = null; }
				else { pendingWin = null; notice = t('Your browser blocked the new tab. Click “Open the terminal tab again” below.'); }
			} else {
				win?.close(); pendingWin = null;
				error = ready?.state === 'ended' ? t('The terminal failed to start.') : t('The terminal took too long to start.');
			}
		} catch (e) {
			win?.close(); pendingWin = null;
			if (alive) error = errorText(e);
		} finally { if (alive) starting = false; }
	}
	async function stop() {
		if (stopping || starting) return;
		stopping = true; error = ''; notice = '';
		try { version++; await svc.terminalStop(container.id); url = ''; await refresh(); }
		catch (e) { if (alive) error = errorText(e); }
		finally { if (alive) stopping = false; }
	}
	const status = $derived(!session ? '' : session.state === 'ended'
		? (session.reason === 'timeout' ? t('The last session ended because nobody connected within %d seconds.', session.timeout) : session.reason === 'failed' ? t('The terminal failed to start.') : t('The last session has ended.'))
		: session.connected ? t('A terminal is connected. Closing its tab ends the session.') : t('Waiting for the terminal tab to connect. The session ends if nobody connects within %d seconds.', session.timeout));
</script>

<div class="terminal" data-terminal={session?.state || 'none'}>
	{#if error}<Feedback tone="error" message={error} compact />{/if}
	{#if notice}<Feedback tone="info" message={notice} compact />{/if}
	{#if status}<p class="muted" role="status">{status}</p>{/if}
	<div class="actions">
		{#if active}
			{#if url && !session.connected && session.state === 'ready'}<Button href={url} target="_blank" rel="noopener noreferrer" data-terminal-link>{t('Open the terminal tab again')}</Button>{/if}
			<Button disabled={stopping || starting} onclick={stop}>{stopping ? t('Ending…') : t('End session')}</Button>
		{:else}
			<Button disabled={starting || stopping || locked} onclick={open} data-action="terminal">{starting ? t('Starting…') : t('Open terminal')}</Button>
		{/if}
	</div>
</div>

<style lang="less">
	.terminal { display: flex; flex-direction: column; gap: var(--sp-3); }
	.actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
	.muted { margin: 0; color: var(--text-muted); font-size: var(--fs-sm); }
</style>
