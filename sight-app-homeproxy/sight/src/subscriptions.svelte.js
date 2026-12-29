/*
 * 订阅更新任务的状态与轮询：供节点页快捷按钮与订阅页共用，由页面创建一份。
 */
import { t, createPoller } from '@sight/sdk';
import { failedSubscriptions } from './subscription.js';
import { nodesText, listText } from './labels.js';

export function createSubscriptions(svc, { getSubscriptions, run, reload, notify }) {
	let status = $state(undefined); // undefined 未读取，null 还没更新过
	let updating = $state(false);
	let alive = true, before = null;

	async function load() {
		let s = null, busy = false;
		try { [s, busy] = await Promise.all([svc.subscriptionStatus(), svc.subscriptionUpdating().catch(() => false)]); }
		catch { /* 读不到时不显示更新结果 */ }
		if (!alive) return null;
		status = s;
		if (busy && !updating) {
			before = s?.time ?? null;
			updating = true;
			poller.start();
		}
		return s;
	}

	function noticeOf(s) {
		if (!s) return { tone: 'error', text: t('The update finished without recording a result. Check the service log.') };
		if (s.result === 'error') return { tone: 'error', text: t('Subscription update failed: %s', s.error || t('unknown error')) };
		if (s.result === 'no_nodes') return { tone: 'error', text: t('No usable nodes were fetched from any subscription. Existing nodes were kept.') };
		const failed = failedSubscriptions(s, getSubscriptions());
		const counts = t('%s added, %s removed', nodesText(s.added), nodesText(s.removed));
		if (failed.length) return { tone: 'error', text: t('Subscriptions updated: %s. Nothing usable was fetched from %s, so its existing nodes were kept.', counts, listText(failed.map(g => g.title))) };
		return { tone: 'success', text: t('Subscriptions updated: %s.', counts) };
	}

	const poller = createPoller(async () => {
		let busy = true;
		try { busy = await svc.subscriptionUpdating(); } catch { /* 下次再查 */ }
		if (!alive || busy) return;
		poller.stop();
		const s = await load();
		if (!alive) return;
		updating = false;
		await reload();
		if (alive) notify(noticeOf(s && s.time !== before ? s : null));
	}, 2000);

	async function update() {
		if (updating || !getSubscriptions().length) return;
		if (status === undefined) await load();
		before = status?.time ?? null;
		const r = await run(() => svc.startSubscriptionUpdate());
		if (!r.ok || !alive) return;
		if (r.value === false) {
			notify({ tone: 'info', text: t('A subscription update is already running.') });
			updating = true;
			poller.start();
			return;
		}
		updating = true;
		poller.start();
	}

	return {
		get status() { return status; },
		get updating() { return updating; },
		load,
		update,
		destroy() { alive = false; poller.stop(); },
	};
}
