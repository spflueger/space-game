import { targetBannerText, type CardTargeting } from "../cards.js";

/**
 * Banner over the map's bottom edge while a card play waits for its target (SPEC §3.8.1): the card
 * and what to pick, with Cancel. It replaces the prompt in the card panel, so the panel keeps its
 * height and, on phones, the sheet can close while the player picks a planet. Only Cancel takes
 * pointer events; the map under the banner stays usable.
 */
export function TargetBanner({
  targeting,
  touch,
  deepSpace = false,
  miss = 0,
  onCancel,
}: {
  targeting: CardTargeting | null;
  touch: boolean;
  /** Deep Space: an Assault waits for a fleet, not a planet (DDR-012 §7) */
  deepSpace?: boolean;
  /** Taps on invalid planets so far: each new one shakes the banner */
  miss?: number;
  onCancel: () => void;
}) {
  const text = targetBannerText(targeting, touch, deepSpace);
  if (!text) return null;
  return (
    <div key={miss} class={`target-banner${miss > 0 ? " target-banner-miss" : ""}`} id="card-targeting" role="status" aria-live="polite">
      <span class="target-banner-text">
        <b class="target-banner-card">{text.card}</b> {text.prompt}
      </span>
      <button type="button" class="btn btn-secondary target-banner-cancel card-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
