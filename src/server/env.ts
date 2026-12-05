import { DEFAULT_CONFIG, validateConfig, type GameConfig } from "../config.js";

export interface ServerConfig {
  port: number;
  staticDir: string;
  devMode: boolean;
  gameConfig: GameConfig;
}

/**
 * Pure function parsing environment variables into a validated ServerConfig.
 *
 * Variables:
 * - PORT: integer in [1, 65535], default 3000.
 * - STATIC_DIR: directory for static files, default "dist/client".
 * - DEV_MODE: boolean ("true", "1", case-insensitive), default false.
 * - GAME_CONFIG: optional JSON partial merged over DEFAULT_CONFIG.
 *
 * Throws an Error on invalid PORT, malformed JSON, or invalid game config.
 */
export function loadServerConfig(env: Record<string, string | undefined>): ServerConfig {
  let port = 3000;
  if (env.PORT !== undefined && env.PORT.trim() !== "") {
    const parsedPort = Number(env.PORT);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error(`Invalid PORT environment variable: '${env.PORT}' (must be integer between 1 and 65535)`);
    }
    port = parsedPort;
  }

  const staticDir = env.STATIC_DIR || "dist/client";

  const devModeRaw = env.DEV_MODE?.trim().toLowerCase();
  const devMode = devModeRaw === "true" || devModeRaw === "1";

  let gameConfig: GameConfig = { ...DEFAULT_CONFIG };

  if (env.GAME_CONFIG !== undefined && env.GAME_CONFIG.trim() !== "") {
    let parsedPartial: unknown;
    try {
      parsedPartial = JSON.parse(env.GAME_CONFIG);
    } catch (err) {
      throw new Error(`Malformed JSON in GAME_CONFIG environment variable: ${(err as Error).message}`);
    }

    if (typeof parsedPartial !== "object" || parsedPartial === null || Array.isArray(parsedPartial)) {
      throw new Error("GAME_CONFIG must be a valid JSON object");
    }

    gameConfig = { ...DEFAULT_CONFIG, ...(parsedPartial as Partial<GameConfig>) };

    const validationErrors = validateConfig(gameConfig);
    if (validationErrors.length > 0) {
      const messages = validationErrors.map((e) => `${e.field}: ${e.message}`).join(", ");
      throw new Error(`Invalid GAME_CONFIG parameters: ${messages}`);
    }
  }

  return {
    port,
    staticDir,
    devMode,
    gameConfig,
  };
}
