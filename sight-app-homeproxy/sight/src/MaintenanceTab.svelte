<script>
	import CoreStatus from './CoreStatus.svelte';
	import LogsPanel from './LogsPanel.svelte';

	let { shared, logName = 'homeproxy', onlogname } = $props();
</script>

<div class="hp-stack">
	<CoreStatus {...shared} active={true} />
	<LogsPanel {...shared} active={true} {logName} {onlogname} />
</div>
