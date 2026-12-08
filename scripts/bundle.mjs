import { build } from "esbuild";

await build({
  entryPoints: ["src/node/cli.ts"],
  outfile: "dist/gatecrasher.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  legalComments: "none",
});
