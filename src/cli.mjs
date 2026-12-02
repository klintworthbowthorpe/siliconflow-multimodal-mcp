#!/usr/bin/env node
import readline from "node:readline";
import { SiliconFlowClient } from "./siliconflow_client.mjs";
import { SiliconFlowMcpServer } from "./mcp_server.mjs";

const apiKey = process.env.SILICONFLOW_API_KEY;
if (!apiKey) {
  process.stderr.write("Error: SILICONFLOW_API_KEY environment variable is required.\n");
  process.exit(1);
}

const client = new SiliconFlowClient({
  apiKey,
  region: process.env.SILICONFLOW_REGION === "cn" ? "cn" : "global",
  baseUrl: process.env.SILICONFLOW_BASE_URL || undefined,
});
const server = new SiliconFlowMcpServer(client);

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n",
    );
    return;
  }
  const resp = await server.handleMessage(req);
  if (resp !== null) process.stdout.write(JSON.stringify(resp) + "\n");
});
