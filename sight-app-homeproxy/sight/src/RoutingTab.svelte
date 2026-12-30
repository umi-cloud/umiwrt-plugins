<script>
	import RoutingForm from './RoutingForm.svelte';
	import DomainLists from './DomainLists.svelte';
	import RuleData from './RuleData.svelte';
	import LazyPanel from './LazyPanel.svelte';

	const loadCustomRouting = () => import('./CustomRouting.svelte');
	let { shared, isCustom = false, drawerError = '', resources, locked = false } = $props();
</script>

<div class="hp-stack">
	<RoutingForm {...shared} />
	{#if isCustom}
		<LazyPanel load={loadCustomRouting} props={{ ...shared, error: drawerError }} />
	{:else}
		<DomainLists {...shared} active={true} />
	{/if}
	<RuleData {resources} {locked} />
</div>
