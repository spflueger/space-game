import { describe, it, expect } from "vitest";
import { loadServerConfig } from "./env.js";
import { DEFAULT_CONFIG } from "../config.js";

describe("loadServerConfig", () => {
  it("loads defaults when env is empty", () => {
    const config = loadServerConfig({});
    expect(config.port).toBe(3000);
    expect(config.staticDir).toBe("dist/client");
    expect(config.devMode).toBe(false);
    expect(config.gameConfig).toEqual(DEFAULT_CONFIG);
  });

  it("parses DEV_MODE correctly", () => {
    expect(loadServerConfig({ DEV_MODE: "true" }).devMode).toBe(true);
    expect(loadServerConfig({ DEV_MODE: "True" }).devMode).toBe(true);
    expect(loadServerConfig({ DEV_MODE: "1" }).devMode).toBe(true);
    expect(loadServerConfig({ DEV_MODE: "false" }).devMode).toBe(false);
    expect(loadServerConfig({ DEV_MODE: "0" }).devMode).toBe(false);
    expect(loadServerConfig({ DEV_MODE: "random" }).devMode).toBe(false);
  });

  it("parses valid PORT", () => {
    const config = loadServerConfig({ PORT: "8080" });
    expect(config.port).toBe(8080);
  });

  it("rejects invalid PORT values", () => {
    expect(() => loadServerConfig({ PORT: "0" })).toThrow("Invalid PORT");
    expect(() => loadServerConfig({ PORT: "70000" })).toThrow("Invalid PORT");
    expect(() => loadServerConfig({ PORT: "abc" })).toThrow("Invalid PORT");
    expect(() => loadServerConfig({ PORT: "3000.5" })).toThrow("Invalid PORT");
  });

  it("merges valid GAME_CONFIG partial overrides", () => {
    const json = JSON.stringify({
      roundDurationSeconds: 45,
      planetCount: 16,
      playerCount: 4,
    });

    const config = loadServerConfig({ GAME_CONFIG: json });
    expect(config.gameConfig.roundDurationSeconds).toBe(45);
    expect(config.gameConfig.planetCount).toBe(16);
    expect(config.gameConfig.playerCount).toBe(4);
    // Unspecified knobs retain defaults
    expect(config.gameConfig.startingForces).toBe(DEFAULT_CONFIG.startingForces);
  });

  it("throws on malformed JSON in GAME_CONFIG", () => {
    expect(() => loadServerConfig({ GAME_CONFIG: "{ broken json" })).toThrow("Malformed JSON");
  });

  it("throws on invalid knob in GAME_CONFIG", () => {
    const invalidJson = JSON.stringify({
      playerCount: 5, // invalid (2-4)
    });
    expect(() => loadServerConfig({ GAME_CONFIG: invalidJson })).toThrow("Invalid GAME_CONFIG parameters");
  });
});
