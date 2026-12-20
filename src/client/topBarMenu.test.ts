import { describe, expect, it } from "vitest";
import { topBarMenuItems, type TopBarMenuOptions } from "./topBarMenu.js";

const none: TopBarMenuOptions = {
  replayRound: null,
  viewToggle: false,
  devView: false,
  postGame: false,
  cards: false,
  options: false,
  help: false,
  surrender: false,
  endMatch: false,
  quit: false,
};
const all: TopBarMenuOptions = { ...none, replayRound: 3, viewToggle: true, cards: true, options: true, help: true, surrender: true, endMatch: true, quit: true };

describe("topBarMenuItems (the top bar's ☰ menu)", () => {
  it("lists map actions, then dialogs, then the ways out of the game", () => {
    expect(topBarMenuItems(all).map((i) => i.id)).toEqual(["replay", "view", "cards", "options", "help", "surrender", "end-match", "quit"]);
  });

  it("leaves out what is not offered", () => {
    expect(topBarMenuItems(none)).toEqual([]);
    expect(topBarMenuItems({ ...none, help: true, quit: true }).map((i) => i.id)).toEqual(["help", "quit"]);
  });

  it("names the round a replay shows", () => {
    expect(topBarMenuItems({ ...none, replayRound: 7 })[0].label).toContain("round 7");
  });

  it("marks Surrender as danger and ending the match as warning", () => {
    const items = topBarMenuItems(all);
    expect(items.find((i) => i.id === "surrender")?.tone).toBe("danger");
    expect(items.find((i) => i.id === "end-match")?.tone).toBe("warning");
  });

  it("reads Review after the game and DEV view on a DEV_MODE server, lit while on", () => {
    const review = topBarMenuItems({ ...none, viewToggle: true, postGame: true })[0];
    expect(review.label).toContain("Review");
    expect(review.active).toBe(false);
    const dev = topBarMenuItems({ ...none, viewToggle: true, devView: true })[0];
    expect(dev.label).toContain("DEV view");
    expect(dev.active).toBe(true);
  });

  it("lets a spectator browse the past rounds and a watcher stop watching (SPEC §3.5)", () => {
    const browse = topBarMenuItems({ ...none, viewToggle: true, spectating: true })[0];
    expect(browse.label).toContain("Browse past rounds");
    expect(topBarMenuItems({ ...none, viewToggle: true, spectating: true, devView: true })[0].label).toContain("Hide past rounds");
    // After the game a spectator reviews it like everyone
    expect(topBarMenuItems({ ...none, viewToggle: true, spectating: true, postGame: true })[0].label).toContain("Review");
    expect(topBarMenuItems({ ...none, quit: true, watching: true })).toEqual([expect.objectContaining({ id: "quit", label: "👁 Stop watching" })]);
    expect(topBarMenuItems({ ...none, quit: true })[0].label).toContain("Quit Game");
  });
});
