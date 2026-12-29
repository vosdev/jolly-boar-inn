<script lang="ts">
  /**
   * The game's skull torch, from a player-owned house: a skull on a wall plate with two
   * flames in its open crown, seen from the front as it hangs on the flat wall.
   *
   * The view box reaches above the flames so they sit at its half height, where the light
   * comes from.
   */
  import flames from '../assets/sprites/skull-torch-flames.webp'
  import skull from '../assets/sprites/skull-torch.webp'

  let { side }: { side: 'left' | 'right' } = $props()
</script>

<svg viewBox="-20 -171 192 512" focusable="false">
  <image href={skull} width="152" height="341" />
  <image class={['flames', { late: side === 'right' }]} href={flames} width="152" height="341" />
</svg>

<style>
  svg {
    display: block;
    width: 100%;
  }

  /* The flames lick upward from the crown, out of step with the other torch. Their picture is
     as tall as the skull's, whose crown is at 48% of it. */
  .flames {
    transform-box: fill-box;
    transform-origin: 50% 48%;
    animation: lick 0.55s infinite alternate ease-in-out;
  }

  .late {
    animation-delay: -0.3s;
  }

  @keyframes lick {
    to {
      transform: scaleY(1.08);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .flames {
      animation: none;
    }
  }
</style>
