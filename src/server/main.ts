import { createHttpServer } from "./http.js";
import { loadServerConfig } from "./env.js";

function start(): void {
  const config = loadServerConfig(process.env);
  const server = createHttpServer({
    staticDir: config.staticDir,
    defaultGameConfig: config.gameConfig,
    devMode: config.devMode,
  });

  server.listen(config.port, () => {
    console.log(`Space Game server listening on http://0.0.0.0:${config.port}`);
  });

  // Graceful shutdown handling
  const shutdown = () => {
    console.log("\nShutting down Space Game server...");
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
