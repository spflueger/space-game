import { useState, useEffect, useRef } from "preact/hooks";
import { calculateForcePresets } from "../render.js";

interface FloatingHudProps {
  originId: string | null;
  targetId: string | null;
  targetName: string;
  availableForces: number;
  targetNodeRect: DOMRect | null;
  mapContainerRect: DOMRect | null;
  compact?: boolean;
  onSend: (originId: string, targetId: string, amount: number) => void;
  onCancel: () => void;
}

export function FloatingHud({
  originId,
  targetId,
  targetName,
  availableForces,
  targetNodeRect,
  mapContainerRect,
  compact = false,
  onSend,
  onCancel,
}: FloatingHudProps) {
  const [amount, setAmount] = useState<number>(1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const defaultAmount = Math.max(1, Math.floor(availableForces * 0.5));
    setAmount(defaultAmount);
    const isCoarse =
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (!isCoarse && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [originId, targetId, availableForces]);

  if (!originId || !targetId || !targetNodeRect || !mapContainerRect) {
    return null;
  }

  const rawLeft = targetNodeRect.left + targetNodeRect.width / 2 - mapContainerRect.left;
  const rawTop = targetNodeRect.top - mapContainerRect.top;

  // If the target planet is near the top edge, flip the HUD below the planet
  const isFlipped = rawTop < 190;
  const hudWidth = 230;

  // Clamped horizontal position so the popup never cuts off the screen edges
  const left = Math.max(hudWidth / 2 + 12, Math.min(mapContainerRect.width - (hudWidth / 2 + 12), rawLeft));
  const top = isFlipped
    ? rawTop + targetNodeRect.height + 12
    : Math.max(12, rawTop - 12);

  const presets = calculateForcePresets(availableForces);
  const percentSelected = Math.min(100, Math.max(0, Math.round((amount / (availableForces || 1)) * 100)));

  const handleStepDown = () => {
    setAmount((prev) => Math.max(1, prev - 1));
  };

  const handleStepUp = () => {
    setAmount((prev) => Math.min(availableForces, prev + 1));
  };

  const handleConfirm = () => {
    if (amount > 0 && amount <= availableForces) {
      onSend(originId, targetId, amount);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleConfirm();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      handleStepUp();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      handleStepDown();
    }
  };

  return (
    <div
      id="floating-hud"
      class={`${compact ? "hud-sheet" : isFlipped ? "hud-flipped" : ""}`}
      style={
        compact
          ? { display: "flex" }
          : {
              display: "flex",
              left: `${left}px`,
              top: `${top}px`,
            }
      }
    >
      <div class="hud-header">
        <div class="hud-route-badge">
          <span class="hud-route-icon">✈</span>
          <span id="hud-target-name">{targetName}</span>
        </div>
        <div class="hud-avail-pill">
          Avail: <strong id="hud-avail-forces">{availableForces}</strong>
        </div>
      </div>

      <div class="hud-presets">
        <button
          type="button"
          class={`preset-btn ${amount === presets.quarter ? "active" : ""}`}
          onClick={() => {
            setAmount(presets.quarter);
            onSend(originId, targetId, presets.quarter);
          }}
          title={`Send 25% of forces (${presets.quarter})`}
        >
          25% <span class="preset-count">{presets.quarter}</span>
        </button>
        <button
          type="button"
          class={`preset-btn ${amount === presets.half ? "active" : ""}`}
          onClick={() => {
            setAmount(presets.half);
            onSend(originId, targetId, presets.half);
          }}
          title={`Send 50% of forces (${presets.half})`}
        >
          50% <span class="preset-count">{presets.half}</span>
        </button>
        <button
          type="button"
          class={`preset-btn ${amount === presets.allMinusOne ? "active" : ""}`}
          onClick={() => {
            setAmount(presets.allMinusOne);
            onSend(originId, targetId, presets.allMinusOne);
          }}
          title={`Send All forces except 1 (${presets.allMinusOne})`}
        >
          All-1 <span class="preset-count">{presets.allMinusOne}</span>
        </button>
        <button
          type="button"
          class={`preset-btn ${amount === presets.all ? "active" : ""}`}
          onClick={() => {
            setAmount(presets.all);
            onSend(originId, targetId, presets.all);
          }}
          title={`Send 100% of available forces (${presets.all})`}
        >
          ALL <span class="preset-count">{presets.all}</span>
        </button>
      </div>

      <div class="hud-stepper-wrapper">
        <div class="hud-stepper-control">
          <button
            type="button"
            class="hud-stepper-btn hud-minus"
            onClick={handleStepDown}
            title="Decrease count (−)"
            disabled={amount <= 1}
          >
            −
          </button>
          <div class="hud-amount-display">
            <input
              ref={inputRef}
              type="number"
              id="hud-amount-input"
              min={1}
              max={availableForces}
              value={amount}
              onInput={(e) => {
                const val = Number((e.target as HTMLInputElement).value);
                if (!isNaN(val)) {
                  setAmount(Math.max(1, Math.min(availableForces, val)));
                }
              }}
              onKeyDown={handleKeyDown}
            />
            <span class="hud-amount-max">/ {availableForces}</span>
          </div>
          <button
            type="button"
            class="hud-stepper-btn hud-plus"
            onClick={handleStepUp}
            title="Increase count (+)"
            disabled={amount >= availableForces}
          >
            +
          </button>
        </div>
        <div class="hud-bar-container">
          <div
            class="hud-bar-fill"
            style={{ width: `${percentSelected}%` }}
          />
        </div>
      </div>

      <div class="hud-actions">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          onClick={onCancel}
        >
          Cancel [Esc]
        </button>
        <button
          type="button"
          class="btn btn-primary btn-sm hud-confirm-btn"
          onClick={handleConfirm}
        >
          Dispatch Fleet ↵
        </button>
      </div>

      <div class="hud-hint">
        <span>Shift = ALL</span>
        <span>·</span>
        <span>Ctrl/Alt = 50%</span>
        <span>·</span>
        <span>↑/↓ = Adjust</span>
      </div>
    </div>
  );
}
