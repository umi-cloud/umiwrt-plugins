<script>
	import { t, Feedback } from '@sight/sdk';

	/* 按需懒加载二级分区或抽屉组件，并在模块级 WeakMap 缓存解析结果，切回已访问面板零闪烁 */
	let { load, props = {} } = $props();
	let retry = $state(0);
	let loaded = $state(null);
	let failed = $state(false);

	$effect(() => {
		const fn = load;
		retry;
		const cached = cache.get(fn);
		if (cached) { loaded = cached; failed = false; return; }
		let active = true;
		loaded = null; failed = false;
		fn().then(mod => {
			const comp = mod?.default || mod;
			if (typeof comp !== 'function') { if (active) failed = true; return; }
			cache.set(fn, comp);
			if (active) loaded = comp;
		}).catch(() => { if (active) failed = true; });
		return () => { active = false; };
	});
</script>

<script module>
	const cache = new WeakMap();
</script>

{#if loaded}
	{@const Component = loaded}
	<Component {...props} />
{:else if failed}
	<Feedback tone="error" message={t('Could not load this page. Retry to reload it.')} onretry={() => retry++} />
{:else}
	<Feedback tone="loading" message={t('Loading…')} compact />
{/if}
