import type { ActionBubble as ActionBubbleModel } from "../render.js";
import { BUBBLE_GEOMETRY } from "../render.js";

interface ActionBubbleProps {
  bubble: ActionBubbleModel;
  scale?: number;
  onActivate: (evt: MouseEvent) => void;
  onContextMenu: (evt: MouseEvent) => void;
  /** Only the Generate bubble handles the mouse wheel (scroll up = +1, down = -1). */
  onWheel?: (evt: WheelEvent) => void;
  onStep: (type: "decrement" | "increment", evt: MouseEvent) => void;
}

/**
 * One quick-action bubble (Generate or Scan) drawn as a single SVG group.
 *
 * Everything inside, i.e. glow ring, disc, icon, label, badge and steppers, is laid out
 * around the local origin and the group is placed on the map with one translate.
 * Typography and text alignment come from CSS (`.bubble-label` etc.) rather than
 * per-element attributes. Note that Preact does not translate camelCase SVG props
 * (`textAnchor` and `fontSize` end up as literal, ignored attributes).
 */
export function ActionBubble({
  bubble,
  scale = 1,
  onActivate,
  onContextMenu,
  onWheel,
  onStep,
}: ActionBubbleProps) {
  const { radius, glowRadius, iconY, iconScale, labelY, badge, stepperRadius } = BUBBLE_GEOMETRY;
  const isGen = bubble.type === "GENERATE";
  const classes = [
    "action-bubble",
    "interactive",
    isGen ? "action-bubble-gen" : "action-bubble-scan",
    bubble.isActive ? "action-bubble-active" : "",
    bubble.disabled ? "action-bubble-disabled" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const transform =
    scale !== 1
      ? `translate(${bubble.x}, ${bubble.y}) scale(${scale})`
      : `translate(${bubble.x}, ${bubble.y})`;

  return (
    <g
      class={classes}
      transform={transform}
      onClick={onActivate}
      onContextMenu={onContextMenu}
      onWheel={onWheel}
    >
      <title>{bubble.tooltip}</title>

      <circle class="bubble-glow-ring" cx="0" cy="0" r={glowRadius} />
      <circle class="bubble-bg" cx="0" cy="0" r={radius} />

      {/* Icon: outer group positions and scales, inner group is free for CSS hover effects */}
      <g transform={`translate(0, ${iconY}) scale(${iconScale})`}>
        <g class="bubble-vector-icon">
          {isGen ? (
            <path class="bubble-icon-gen" d="M-1 -8 L3 -8 L0.5 -1 L4 -1 L-2.5 8 L-1 1 L-4 1 Z" />
          ) : (
            <>
              <path
                class="bubble-icon-scan"
                d="M-5 -4 A7 7 0 0 1 5 -4 M-3 -1 A3.5 3.5 0 0 1 3 -1"
              />
              <circle class="bubble-icon-scan-dot" cx="0" cy="3" r="1.8" />
            </>
          )}
        </g>
      </g>

      <text class="bubble-label" x="0" y={labelY} dy="0.35em">
        {bubble.label}
      </text>

      {bubble.isActive && (
        <g class="bubble-active-badge">
          <circle
            class={bubble.stackCount > 1 ? "badge-bg badge-stack" : "badge-bg badge-check"}
            cx={badge.x}
            cy={badge.y}
            r={bubble.stackCount > 1 ? badge.radius : badge.radius - 1}
          />
          <text class="badge-label" x={badge.x} y={badge.y} dy="0.35em">
            {bubble.stackCount > 1 ? `×${bubble.stackCount}` : "✓"}
          </text>
        </g>
      )}

      {bubble.steppers.map((s) => (
        <g
          key={s.type}
          class={`bubble-stepper bubble-stepper-${s.type} interactive`}
          transform={`translate(${s.x}, ${s.y})`}
          onClick={(e) => onStep(s.type, e)}
        >
          <title>{s.tooltip}</title>
          {/* Extended invisible touch target for finger friendliness */}
          <circle cx="0" cy="0" r={Math.max(18, stepperRadius + 4)} fill="rgba(0,0,0,0.001)" />
          <circle class="stepper-bg" cx="0" cy="0" r={stepperRadius} />
          <text class="stepper-label" x="0" y="0" dy="0.35em">
            {s.label}
          </text>
        </g>
      ))}
    </g>
  );
}

/** The ✓ that closes the action popup (T94); the map background, the same planet and Esc also do. */
export function ActionPopupClose({
  x,
  y,
  scale = 1,
  onClose,
}: {
  x: number;
  y: number;
  scale?: number;
  onClose: (evt: MouseEvent) => void;
}) {
  return (
    <g
      class="action-popup-close interactive"
      transform={`translate(${x}, ${y}) scale(${scale})`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <title>Done: close the planet popup (Esc)</title>
      <circle r={18} fill="rgba(0,0,0,0.001)" />
      <circle class="action-popup-close-bg" r={12} />
      <text class="action-popup-close-label" y={0} dy="0.35em">
        ✓
      </text>
    </g>
  );
}
