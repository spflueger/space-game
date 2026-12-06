import { useEffect, useRef } from "preact/hooks";
import { howToPlaySections, type HowToPlaySection } from "../howToPlay.js";

interface HowToPlayProps {
  /** Game config of the current room (numbers in the text follow it), `null` while unknown. */
  config: Record<string, any> | null;
  onClose: () => void;
}

/** Small `?` button that opens the [HowToPlay] dialog. */
export function HelpButton({ onClick, class: extra = "" }: { onClick: () => void; class?: string }) {
  return (
    <button
      type="button"
      class={`btn btn-secondary help-btn ${extra}`.trim()}
      title="How to play"
      aria-label="How to play"
      onClick={onClick}
    >
      ?
    </button>
  );
}

/**
 * Short rules dialog for players who do not know the game yet. Rendered at the app root (not
 * inside the header) so no parent stacking context can put it behind the map. It closes on `✕`,
 * a tap outside the card or Esc.
 */
export function HowToPlay({ config, onClose }: HowToPlayProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sections: HowToPlaySection[] = howToPlaySections(config);

  useEffect(() => {
    // Focus the close button, not an input: a phone must not open its keyboard.
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Capture phase, so the map's own Esc handler (clear selection) does not also run
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return (
    <div class="howto-backdrop" onClick={onClose}>
      <div
        class="howto-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="howto-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="howto-head">
          <h2 id="howto-title" class="howto-title">
            How to play
          </h2>
          <button
            ref={closeRef}
            type="button"
            class="btn btn-secondary howto-close"
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <div class="howto-body">
          {sections.map((s) => (
            <section key={s.title} class="howto-section">
              <h3 class="howto-section-title">
                <span aria-hidden="true">{s.icon}</span> {s.title}
              </h3>
              <ul class="howto-lines">
                {s.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
