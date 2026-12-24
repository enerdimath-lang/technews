// Starts the Command Center and the Job Finder together, and stops both with one Ctrl+C.
//   npm run dev:all     development (hot reload)
//   npm run start:all   production (run "npm run build" first)
//   npm run finder      only the Job Finder
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const mode = process.argv[2] ?? "dev";
const root = path.resolve(import.meta.dirname, "..");
const finderDir = path.join(root, "services", "job-finder");
const finderPort = process.env.FINDER_PORT ?? "3100";

const programs = [];
if (mode !== "finder") programs.push({ name: "command-center", cwd: root, args: [path.join(root, "node_modules/next/dist/bin/next"), mode === "start" ? "start" : "dev"], env: {} });
if (existsSync(path.join(finderDir, "src/index.js"))) {
  // The finder's own .env may say port 3000, which belongs to the Command Center here.
  programs.push({ name: "job-finder", cwd: finderDir, args: ["src/index.js"], env: { PORT: finderPort } });
} else console.log("[run-all] services/job-finder is missing, so only the Command Center starts.");

const children = programs.map(({ name, cwd, args, env }) => {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  const tag = (stream, out) => stream.on("data", (chunk) => { for (const line of String(chunk).split(/\r?\n/)) if (line.trim()) out.write(`[${name}] ${line}\n`); });
  tag(child.stdout, process.stdout);
  tag(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`[run-all] ${name} stopped${code ? ` with code ${code}` : ""}.`);
    // If one stops, stop the other too: half an app running is confusing.
    stop();
  });
  return child;
});
console.log(`[run-all] Command Center: http://localhost:${process.env.PORT ?? 3000}   Job Finder: http://localhost:${finderPort}`);

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
