import { SETTING_HELP } from "../settingHelp.js";

/**
 * A small "?" next to a lobby setting that opens its help with examples. A <details> element, so
 * it works by keyboard and touch, and also for read-only viewers (inside a disabled fieldset).
 */
export function HelpTip({ field }: { field: string }) {
  const help = SETTING_HELP[field];
  if (!help) return null;
  return (
    <details class="help-tip">
      <summary aria-label={`Help: ${field}`} title="What does this do?">
        ?
      </summary>
      <div class="help-tip-body" role="note">
        <p>{help.summary}</p>
        <ul>
          {help.examples.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}
