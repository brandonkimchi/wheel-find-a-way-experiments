<script lang="ts">
	// The WheelFindAWay logo: blue navigation arrow + "Wheel" (dark) "FindAWay" (blue).
	let { height = 24 }: { height?: number } = $props();
</script>

<span class="logo" style="--h: {height}px" aria-label="WheelFindAWay" role="img">
	<svg viewBox="0 0 200 200" aria-hidden="true">
		<path
			d="M8 80 L192 10 L116 190 L90 114 Z"
			fill="currentColor"
			stroke="currentColor"
			stroke-width="14"
			stroke-linejoin="round"
		/>
	</svg>
	<span class="word" aria-hidden="true"><span class="dark">Wheel</span>FindAWay</span>
</span>

<style>
	.logo {
		--blue: #0b63f3;
		--ink: #23272b;
		display: inline-flex;
		align-items: center;
		gap: calc(var(--h) * 0.35);
		color: var(--blue);
		line-height: 1;
	}
	svg {
		flex: none;
		width: calc(var(--h) * 0.85);
		height: calc(var(--h) * 0.85);
	}
	.word {
		font-size: var(--h);
		font-weight: 700;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}
	.dark {
		color: var(--ink);
	}
</style>
