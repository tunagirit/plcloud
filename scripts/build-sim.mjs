// Builds the PLCloudSim WebAssembly module into src/sim/pkg.
//
// Uses ../plcloudsim (or $PLCLOUDSIM_DIR) if it exists, otherwise clones
// https://github.com/tunagirit/plcloudsim into .cache/plcloudsim.
// Needs: Rust with the wasm32-unknown-unknown target, and wasm-bindgen-cli
// with the same version as the wasm-bindgen crate in PLCloudSim.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "src", "sim", "pkg");

function run(cmd, args, cwd) {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

function findSim() {
  const fromEnv = process.env.PLCLOUDSIM_DIR;
  if (fromEnv && !existsSync(join(fromEnv, "crates", "wasm", "Cargo.toml"))) {
    console.error(`❌ PLCLOUDSIM_DIR=${fromEnv} is not a PLCloudSim checkout`);
    process.exit(1);
  }
  const candidates = [fromEnv, join(root, "..", "plcloudsim")].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(join(dir, "crates", "wasm", "Cargo.toml"))) return resolve(dir);
  }
  const cache = join(root, ".cache", "plcloudsim");
  if (existsSync(join(cache, ".git"))) {
    run("git", ["pull", "--ff-only"], cache);
  } else {
    mkdirSync(dirname(cache), { recursive: true });
    run("git", ["clone", "--depth", "1", "https://github.com/tunagirit/plcloudsim.git", cache], root);
  }
  return cache;
}

function wasmBindgenVersion(sim) {
  const lock = readFileSync(join(sim, "Cargo.lock"), "utf8");
  return /name = "wasm-bindgen"\nversion = "([^"]+)"/.exec(lock)?.[1];
}

const sim = findSim();
console.log(`🧪 Building PLCloudSim from ${sim}`);

const wanted = wasmBindgenVersion(sim);
let installed = "";
try {
  installed = execFileSync("wasm-bindgen", ["--version"], { encoding: "utf8" }).trim().split(" ")[1];
} catch {
  console.error(`❌ wasm-bindgen not found. Install it with:\n   cargo install wasm-bindgen-cli --version ${wanted}`);
  process.exit(1);
}
if (wanted && installed !== wanted) {
  console.error(
    `❌ wasm-bindgen ${installed} is installed, PLCloudSim needs ${wanted}:\n   cargo install wasm-bindgen-cli --version ${wanted} --force`,
  );
  process.exit(1);
}

run("cargo", ["build", "-p", "plcloudsim-wasm", "--target", "wasm32-unknown-unknown", "--release"], sim);
run(
  "wasm-bindgen",
  [
    "--target", "web",
    "--out-dir", out,
    join(sim, "target", "wasm32-unknown-unknown", "release", "plcloudsim_wasm.wasm"),
  ],
  root,
);
console.log(`✅ Simulator ready in ${out}`);
