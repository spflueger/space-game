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
  onCancel,
}: {
  targeting: CardTargeting | null;
  touch: boolean;
  onCancel: () => void;
}) {
  const text = targetBannerText(targeting, touch);
  if (!text) return null;
  return (
    <div class="target-banner" id="card-targeting" role="status" aria-live="polite">
      <span class="target-banner-text">
        <b class="target-banner-card">{text.card}</b> {text.prompt}
      </span>
      <button type="button" class="btn btn-secondary target-banner-cancel card-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
