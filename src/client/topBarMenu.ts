/**
 * The top bar's ☰ menu (SPEC §3.9, owner request 2026-12-19): everything but Ready and Pause, so
 * the bar has room on every screen. Which entries show, in which order, as a pure function.
 */

export type TopBarMenuItemId = "replay" | "view" | "cards" | "options" | "help" | "surrender" | "end-match" | "quit";

export interface TopBarMenuItem {
  id: TopBarMenuItemId;
  label: string;
  title: string;
  /** "warning" and "danger" entries leave the game for one player or everyone */
  tone: "normal" | "warning" | "danger";
  /** A toggle that is on (the DEV / review view) */
  active?: boolean;
}

export interface TopBarMenuOptions {
  /** The round the last replay shows; null = nothing to replay yet */
  replayRound: number | null;
  /** The USER / DEV view toggle is offered (DEV_MODE server, or after the game) */
  viewToggle: boolean;
  devView: boolean;
  /** The toggle is offered because the game is over: it reads "Review", not "DEV view" */
  postGame: boolean;
  /** The toggle is offered to a spectator (SPEC §3.5): it opens the past rounds of the running game */
  spectating?: boolean;
  cards: boolean;
  options: boolean;
  help: boolean;
  surrender: boolean;
  /** The creator (or a DEV_MODE seat) may end the match for everyone */
  endMatch: boolean;
  quit: boolean;
  /** Watching without a seat (SPEC §3.5 "Watching"): the way out reads "Stop watching" */
  watching?: boolean;
}

/** Map actions and views first, then the dialogs, then the ways out of the game. */
export function topBarMenuItems(o: TopBarMenuOptions): TopBarMenuItem[] {
  const items: TopBarMenuItem[] = [];
  if (o.replayRound !== null) {
    items.push({
      id: "replay",
      label: `↺ Replay round ${o.replayRound}`,
      title: `Replay round ${o.replayRound} movements, battles and outcomes on the map`,
      tone: "normal",
    });
  }
  if (o.viewToggle) {
    items.push(
      o.spectating && !o.postGame
        ? {
            id: "view",
            label: o.devView ? "👁 Hide past rounds" : "👁 Browse past rounds",
            title: o.devView
              ? "Close the round history and keep watching live"
              : "Go back through the rounds played so far; the history grows as the game goes on",
            tone: "normal",
            active: o.devView,
          }
        : o.postGame
        ? {
            id: "view",
            label: o.devView ? "👁 Back to your view" : "👁 Review the game",
            title: o.devView
              ? "Back to your own view with fog"
              : "Game over: see everything without fog and replay the whole game round by round",
            tone: "normal",
            active: o.devView,
          }
        : {
            id: "view",
            label: o.devView ? "👁 DEV view: on" : "👁 DEV view: off",
            title: o.devView
              ? "DEV view: everything visible plus the game history. Click: back to the USER view"
              : "USER view: the game as designed, with fog. Click: DEV view (god mode and history)",
            tone: "normal",
            active: o.devView,
          }
    );
  }
  if (o.cards) items.push({ id: "cards", label: "🂠 Cards", title: "Look through your decks", tone: "normal" });
  if (o.options) items.push({ id: "options", label: "⚙ Options", title: "Options (this browser only)", tone: "normal" });
  if (o.help) items.push({ id: "help", label: "? How to play", title: "How to play", tone: "normal" });
  if (o.surrender) items.push({ id: "surrender", label: "🏳 Surrender", title: "Give up this game", tone: "danger" });
  if (o.endMatch) {
    items.push({
      id: "end-match",
      label: "🔄 End & Return to Lobby",
      title: "Cancel the current match and return all players to the lobby",
      tone: "warning",
    });
  }
  if (o.quit) {
    items.push(
      o.watching
        ? { id: "quit", label: "👁 Stop watching", title: "Stop watching this game and return to the room list", tone: "normal" }
        : { id: "quit", label: "🚪 Quit Game", title: "Leave this match and return to the game lobby", tone: "normal" }
    );
  }
  return items;
}
