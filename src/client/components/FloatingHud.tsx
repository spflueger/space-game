import { useState, useEffect, useRef } from "preact/hooks";
import { calculateForcePresets } from "../render.js";

interface FloatingHudProps {
  originId: string | null;
  targetId: string | null;
  targetName: string;
  availableForces: number;
  targetNodeRect: DOMRect | null;
  mapContainerRect: DOMRect | null;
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
  onSend,
  onCancel,
}: FloatingHudProps) {
  const [amount, setAmount] = useState<number>(1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const defaultAmount = Math.max(1, Math.floor(availableForces * 0.5));
    setAmount(defaultAmount);
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [originId, targetId, availableForces]);

  if (!originId || !targetId || !targetNodeRect || !mapContainerRect) {
    return null;
  }

  const left = targetNodeRect.left + targetNodeRect.width / 2 - mapContainerRect.left;
  const top = targetNodeRect.top - mapContainerRect.top;

  const presets = calculateForcePresets(availableForces);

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
    }
  };

  return (
    <div
      id="floating-hud"
      style={{
        display: "flex",
        left: `${left}px`,
        top: `${top}px`,
      }}
    >
      <div class="hud-title">
        <span id="hud-target-name">→ {targetName}</span>
        <span id="hud-avail-forces" style={{ fontSize: "11px", color: "#8b949e" }}>
          Avail: {availableForces}
        </span>
      </div>
      <div class="hud-presets">
        <button
          type="button"
          class="preset-btn"
          onClick={() => onSend(originId, targetId, presets.quarter)}
        >
          25%
        </button>
        <button
          type="button"
          class="preset-btn"
          onClick={() => onSend(originId, targetId, presets.half)}
        >
          50%
        </button>
        <button
          type="button"
          class="preset-btn"
          onClick={() => onSend(originId, targetId, presets.allMinusOne)}
        >
          All-1
        </button>
        <button
          type="button"
          class="preset-btn"
          onClick={() => onSend(originId, targetId, presets.all)}
        >
          ALL
        </button>
      </div>
      <div class="hud-controls">
        <button type="button" class="hud-stepper-btn" onClick={handleStepDown}>
          -
        </button>
        <input
          ref={inputRef}
          type="number"
          id="hud-amount-input"
          min={1}
          max={availableForces}
          value={amount}
          onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value))}
          onKeyDown={handleKeyDown}
        />
        <button type="button" class="hud-stepper-btn" onClick={handleStepUp}>
          +
        </button>
      </div>
      <div class="hud-actions">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          style={{ flex: 1 }}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-sm"
          style={{ flex: 1 }}
          onClick={handleConfirm}
        >
          Send ↵
        </button>
      </div>
      <div class="hud-hint">Shift+Move = ALL · Ctrl/Alt = 50%</div>
    </div>
  );
}
