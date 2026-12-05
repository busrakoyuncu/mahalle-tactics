// The build stamps the game with its version (the git commit, or APP_VERSION when the build has no
// git, as in Docker: `docker build --build-arg APP_VERSION=$(git rev-parse --short HEAD) .`), so a
// player's screenshot or error card says which build it was.
import { execSync } from "node:child_process";
import { defineConfig } from "vite";

function version(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

// Safari and iOS 16 (Vite's default build is for 16.4 and up): three.js's class static blocks
// are rewritten for them, where they'd stop the whole game with a syntax error before 16.4.
export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the game from /mahalle-tactics/ (`npm run build:pages`); the Docker image
  // and the offline zip serve it from the root.
  base: mode === "pages" ? "/mahalle-tactics/" : "/",
  define: { __APP_VERSION__: JSON.stringify(version()) },
  build: { target: ["es2022", "safari16", "ios16"] },
}));
