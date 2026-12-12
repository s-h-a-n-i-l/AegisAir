import chalk from "chalk";
import { createInterface } from "node:readline/promises";
import type { LocalMessage } from "../types/agent.js";
import { harvestTrace } from "../audit/trace_harvester.js";
import type { AgentDeps } from "../agent/loop.js";
import { MAX_REWRITE_ATTEMPTS, runUserTurn } from "../agent/loop.js";
import type { AgentEvent } from "../agent/events.js";
import { inert, promptApproval } from "./approval_prompt.js";
import { formatSummary } from "./summary.js";

export async function runRepl(deps: AgentDeps, io?: { input: NodeJS.ReadableStream; output: NodeJS.WritableStream }): Promise<void> {
  const input = io?.input ?? process.stdin;
  const output = io?.output ?? process.stdout;
  const rl = createInterface({ input, output });
  const isTTY = input === process.stdin ? Boolean(process.stdin.isTTY) : false;
  const wired: AgentDeps = {
    ...deps,
    async approveAction(call) {
      if (!isTTY || controller.signal.aborted) return false;
      const preview = JSON.stringify(call.input, null, 2).split("\n").map(inert).join("\n");
      output.write(`\n${call.name}\n${preview}\n`);
      return (await rl.question("Apply this action? [y/N] ", { signal: controller.signal })).trim().toLowerCase() === "y";
    },
    // All shell calls already require an interactive decision above.
    confirmShell: async () => !controller.signal.aborted,
    human: deps.mode === "hybrid-auto"
      ? { async decide() { return { action: "approve" }; } }
      : {
          async decide(request, signal) {
            if (signal.aborted) return { action: "reject" };
            return promptApproval(request, {
              isTTY,
              write: (text) => output.write(text),
              question: (prompt) => rl.question(prompt, { signal: controller.signal }),
            });
          },
        },
  };
  const controller = new AbortController();
  let messages: LocalMessage[] = [];
  const onSignal = () => {
    controller.abort();
    rl.close();
  };
  rl.once("SIGINT", onSignal);
  process.once("SIGINT", onSignal);
  output.write(`${chalk.bold("aegis")}  ${deps.mode}  ${deps.profile}  DeepSeek Harness · ${inert(deps.local.model)}${deps.readOnly ? " · read-only" : ""}\n/help for commands\n`);
  try {
    for await (const line of rl) {
      const text = line.trim();
      if (text.length === 0) continue;
      if (text === "/exit" || text === "exit") break;
      if (text === "/help") {
        output.write("/clear   Forget conversation history\n/status  Show session totals\n/verify  Save a verified training trace locally\n/exit    Quit\n");
        continue;
      }
      if (text === "/clear") {
        messages = [];
        output.write("Conversation cleared. Audit and session totals retained.\n");
        continue;
      }
      if (text === "/status") {
        output.write(`${formatSummary(deps.stats)}\n`);
        continue;
      }
      if (text === "/verify") {
        if (!messages.some((message) => message.role === "user")) {
          output.write("Nothing to record yet.\n");
          continue;
        }
        const trace = await harvestTrace({
          workspaceRoot: deps.workspaceRoot,
          profile: deps.profile,
          mode: deps.mode,
          messages,
          verification: { source: "user", command: "/verify" },
          ...(deps.bus ? { bus: deps.bus } : {}),
        });
        output.write(trace ? "Recorded a local training trace.\n" : "Trace was not recorded.\n");
        continue;
      }
      const turn = await runUserTurn(wired, messages, text, (event) => {
        const rendered = renderEvent(event);
        if (rendered) output.write(`${rendered}\n`);
      }, controller.signal);
      messages = turn.messages;
      if (controller.signal.aborted) break;
    }
  } finally {
    process.removeListener("SIGINT", onSignal);
    rl.close();
    output.write(`${formatSummary(deps.stats)}\n`);
  }
}

function renderEvent(event: AgentEvent): string | null {
  switch (event.kind) {
    case "local_tool":
      return `${chalk.cyan("[LOCAL]")} ${event.name}`;
    case "local_final":
      return `${chalk.cyan("[LOCAL]")} ${event.text.split("\n").map(inert).join("\n")}`;
    case "firewall_block":
      return `${chalk.red("[FIREWALL BLOCK]")} ${event.detail}`;
    case "firewall_pass":
      return chalk.green("[FIREWALL PASS]");
    case "oracle":
      return chalk.magenta("[ORACLE]");
    case "retry":
      return chalk.yellow(`[rewrite ${event.attempt}/${MAX_REWRITE_ATTEMPTS}]`);
    default:
      return null;
  }
}
