import { useEffect, useRef } from "preact/hooks";
import { CARD_ZOOM_DELAYS, DEFAULT_PLAYER_OPTIONS, ICON_SCALE_MAX, ICON_SCALE_MIN, type PlayerOptions } from "../playerOptions.js";
import { MUSIC_CHOICES, type MusicChoice } from "../sound/music.js";

/** The ⚙ button in the header that opens the personal options. */
export function OptionsButton({ onClick, class: extra = "" }: { onClick: () => void; class?: string }) {
  return (
    <button
      type="button"
      id="btn-player-options"
      class={`btn btn-secondary help-btn ${extra}`.trim()}
      title="Options (this browser only)"
      aria-label="Options"
      onClick={onClick}
    >
      ⚙
    </button>
  );
}

interface PlayerOptionsDialogProps {
  options: PlayerOptions;
  onChange: (options: PlayerOptions) => void;
  onClose: () => void;
}

/**
 * Personal options (T93, sound T101), saved in this browser only. One section per topic. Closes on ✕, a tap outside the card or Esc.
 */
export function PlayerOptionsDialog({ options, onChange, onClose }: PlayerOptionsDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const percent = Math.round(options.iconScale * 100);

  return (
    <div class="howto-backdrop" onClick={onClose}>
      <div
        class="howto-card options-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="howto-head">
          <h2 id="options-title" class="howto-title">
            Options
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
          <section class="howto-section">
            <h3 class="howto-section-title">
              <span aria-hidden="true">🗺</span> Map
            </h3>
            <label class="options-row" for="opt-icon-scale">
              <span>Map icon size</span>
              <span class="options-value">{percent}%</span>
            </label>
            <div class="options-slider-row">
              <input
                id="opt-icon-scale"
                type="range"
                min={Math.round(ICON_SCALE_MIN * 100)}
                max={Math.round(ICON_SCALE_MAX * 100)}
                step={10}
                value={percent}
                onInput={(e) =>
                  onChange({ ...options, iconScale: Number((e.target as HTMLInputElement).value) / 100 })
                }
              />
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                disabled={percent === Math.round(DEFAULT_PLAYER_OPTIONS.iconScale * 100)}
                onClick={() => onChange({ ...options, iconScale: DEFAULT_PLAYER_OPTIONS.iconScale })}
              >
                Reset
              </button>
            </div>
            <p class="options-hint">
              Badges, planned move arrows, popup buttons and replay labels. Saved in this browser only.
            </p>
          </section>
          <section class="howto-section">
            <h3 class="howto-section-title">
              <span aria-hidden="true">🔭</span> Deep Space
            </h3>
            <label class="options-row options-check" for="opt-show-ranges">
              <span>Show hit and vision ranges</span>
              <input
                id="opt-show-ranges"
                type="checkbox"
                checked={options.showRanges}
                onChange={(e) => onChange({ ...options, showRanges: (e.target as HTMLInputElement).checked })}
              />
            </label>
            <p class="options-hint">
              Yellow dashed circles: a flight ending inside lands on that planet. Blue bands: what each of your fleets sees next
              round. Always on in the DEV view.
            </p>
          </section>
          <section class="howto-section">
            <h3 class="howto-section-title">
              <span aria-hidden="true">🂠</span> Cards
            </h3>
            <label class="options-row" for="opt-card-zoom-delay">
              <span>Card zoom delay</span>
              <select
                id="opt-card-zoom-delay"
                value={String(options.cardZoomDelayMs)}
                onChange={(e) => onChange({ ...options, cardZoomDelayMs: Number((e.target as HTMLSelectElement).value) })}
              >
                {CARD_ZOOM_DELAYS.map((ms) => (
                  <option key={ms} value={String(ms)}>
                    {ms === 0 ? "off (only the i button)" : `${ms} ms`}
                  </option>
                ))}
              </select>
            </label>
            <p class="options-hint">How long the mouse rests on a card before its enlarged view opens.</p>
          </section>
          <section class="howto-section">
            <h3 class="howto-section-title">
              <span aria-hidden="true">🔊</span> Sound
            </h3>
            <label class="options-row options-check" for="opt-sound-muted">
              <span>Mute all sounds</span>
              <input
                id="opt-sound-muted"
                type="checkbox"
                checked={options.soundMuted}
                onChange={(e) => onChange({ ...options, soundMuted: (e.target as HTMLInputElement).checked })}
              />
            </label>
            {VOLUME_SLIDERS.map(({ key, id, label }) => (
              <div key={key}>
                <label class="options-row" for={id}>
                  <span>{label}</span>
                  <span class="options-value">{options[key]}%</span>
                </label>
                <div class="options-slider-row">
                  <input
                    id={id}
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={options[key]}
                    disabled={options.soundMuted}
                    onInput={(e) => onChange({ ...options, [key]: Number((e.target as HTMLInputElement).value) })}
                  />
                </div>
              </div>
            ))}
            <label class="options-row" for="opt-music">
              <span>Music</span>
              <select
                id="opt-music"
                value={options.music}
                disabled={options.soundMuted}
                onChange={(e) => onChange({ ...options, music: (e.target as HTMLSelectElement).value as MusicChoice })}
              >
                {MUSIC_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label class="options-row" for="opt-volume-music">
              <span>Music volume</span>
              <span class="options-value">{options.musicVolume}%</span>
            </label>
            <div class="options-slider-row">
              <input
                id="opt-volume-music"
                type="range"
                min={0}
                max={100}
                step={5}
                value={options.musicVolume}
                disabled={options.soundMuted || options.music === "off"}
                onInput={(e) => onChange({ ...options, musicVolume: Number((e.target as HTMLInputElement).value) })}
              />
            </div>
            <p class="options-hint">
              One sound per kind of event when a round is replayed, then a bell. Interface: the click when you
              queue or remove an order or end your turn. Music plays in the game and its lobby. Saved in this browser
              only.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

const VOLUME_SLIDERS: { key: "masterVolume" | "effectsVolume" | "interfaceVolume"; id: string; label: string }[] = [
  { key: "masterVolume", id: "opt-volume-master", label: "Master volume" },
  { key: "effectsVolume", id: "opt-volume-effects", label: "Game sounds" },
  { key: "interfaceVolume", id: "opt-volume-interface", label: "Interface clicks" },
];
