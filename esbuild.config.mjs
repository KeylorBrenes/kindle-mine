import { build } from "esbuild";
import { chmodSync } from "node:fs";

const outfile = "dist/kindle-mine.cjs";

await build({
  entryPoints: ["src/cli/main.ts"],
  outfile,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  banner: { js: "#!/usr/bin/env node" },
  // Optional native dependency of linkedom; it falls back to a stub.
  external: ["canvas"],
  logLevel: "warning",
});
chmodSync(outfile, 0o755);
