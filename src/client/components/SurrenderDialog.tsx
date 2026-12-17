import { useEffect, useRef } from "preact/hooks";

interface SurrenderDialogProps {
  casual: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation before surrendering (SPEC §3.5). Focus starts on Cancel; Esc cancels. */
export function SurrenderDialog({ casual, onConfirm, onCancel }: SurrenderDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div class="modal-backdrop" onClick={onCancel}>
      <div
        class="modal-card surrender-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="surrender-title"
        aria-describedby="surrender-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="surrender-title">🏳 Surrender this game?</h2>
        <div id="surrender-desc">
          <p>At the end of this round all your planets turn neutral and keep their units. Your fleets in flight are recalled. This cannot be undone.</p>
          <p>
            {casual
              ? "You can stay and watch the rest of the game with the whole map revealed."
              : "You can stay and watch, with your current fog of war (competitive game)."}
          </p>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" ref={cancelRef} onClick={onCancel}>
            Keep playing
          </button>
          <button type="button" class="btn btn-danger" id="btn-confirm-surrender" onClick={onConfirm}>
            Surrender
          </button>
        </div>
      </div>
    </div>
  );
}
