<script lang="ts">
	// The real stylesheet, so the indicator's clearance is what the Kiosk sees.
	import '../../routes/layout.css';
	import type { ComponentProps } from 'svelte';
	import PanelFrame from './PanelFrame.svelte';

	let props: Omit<ComponentProps<typeof PanelFrame<string>>, 'children'> = $props();
</script>

<div style="height: 400px; width: 400px; container-type: inline-size">
	<PanelFrame {...props}>
		{#snippet children(data)}
			<div data-testid="content" class="p-[3cqi]" data-clears-indicator>{data}</div>
		{/snippet}
	</PanelFrame>
</div>
