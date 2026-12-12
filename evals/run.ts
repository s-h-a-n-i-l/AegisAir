import { pathToFileURL } from "node:url";
import { main } from "./run_eval.js";

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Evaluation failed.";
      process.stderr.write(`${message}\n`);
      process.exitCode = 1;
    });
}
