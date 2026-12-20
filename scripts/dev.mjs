import { spawn } from "node:child_process";
import path from "node:path";

const port = 3000;
const codespace = process.env.CODESPACE_NAME;
const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN ?? "app.github.dev";

console.log(
  codespace
    ? `sigma-water dev: https://${codespace}-${port}.${domain}/`
    : `sigma-water dev: http://localhost:${port}/`,
);

const viteBin = path.resolve("node_modules", ".bin", "vite");
const child = spawn(viteBin, ["--host", "0.0.0.0", "--port", String(port), "--strictPort"], {
  stdio: "inherit",
  env: process.env,
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
