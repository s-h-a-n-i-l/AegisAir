import { pathToFileURL } from "node:url";
import { main } from "./cli/index.js";

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "AegisAir failed.";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
