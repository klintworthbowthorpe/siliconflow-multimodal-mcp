import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  SiliconFlowClient,
  SILICONFLOW_GLOBAL_BASE,
  SILICONFLOW_CN_BASE,
} from "../src/siliconflow_client.mjs";
import { SiliconFlowMcpServer, TOOL_DEFINITIONS } from "../src/mcp_server.mjs";

function startMockSiliconFlowApi() {
  const recorded = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      recorded.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });

      if (req.headers.authorization !== "Bearer sf_secret_key") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid API key" }));
        return;
      }
      if (req.method === "GET" && req.url.startsWith("/v1/models")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "Wan-AI/Wan2.2-T2V-A14B", type: "video" }] }));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/images/generations") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ images: [{ url: "https://cdn.siliconflow.com/img_1.png" }] }));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/audio/speech") {
        res.writeHead(200, { "Content-Type": "audio/mpeg" });
        res.end(Buffer.from("FAKE_MP3_BYTES"));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/video/submit") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ requestId: "vid_req_999" }));
        return;
      }
      if (req.method === "POST" && req.url === "/v1/video/status") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "Succeed", results: { videos: [{ url: "https://cdn.siliconflow.com/v.mp4" }] } }));
        return;
      }
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        recorded,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test("SiliconFlowClient selects global vs CN endpoints", () => {
  assert.equal(new SiliconFlowClient({ apiKey: "k" }).baseUrl, SILICONFLOW_GLOBAL_BASE);
  assert.equal(new SiliconFlowClient({ apiKey: "k", region: "cn" }).baseUrl, SILICONFLOW_CN_BASE);
  assert.throws(() => new SiliconFlowClient({}), /SILICONFLOW_API_KEY/);
});

test("MCP initialize and tools/list expose 6 multimodal tools", async () => {
  const mcp = new SiliconFlowMcpServer(new SiliconFlowClient({ apiKey: "k" }));
  const init = await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(init.result.serverInfo.name, "siliconflow-multimodal-mcp-poc");
  const list = await mcp.handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, TOOL_DEFINITIONS.length);
  assert.equal(list.result.tools.length, 6);
});

test("End-to-end multimodal calls: models, image, binary TTS audio, async video submit & status", async () => {
  const mock = await startMockSiliconFlowApi();
  try {
    const mcp = new SiliconFlowMcpServer(
      new SiliconFlowClient({ apiKey: "sf_secret_key", baseUrl: mock.baseUrl }),
    );

    const r1 = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "sf_list_models", arguments: { type: "video" } },
    });
    assert.equal(JSON.parse(r1.result.content[0].text).data[0].id, "Wan-AI/Wan2.2-T2V-A14B");

    const r2 = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "sf_generate_image", arguments: { model: "black-forest-labs/FLUX.1-dev", prompt: "neon skyline" } },
    });
    assert.equal(JSON.parse(r2.result.content[0].text).images[0].url, "https://cdn.siliconflow.com/img_1.png");

    const r3 = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "sf_create_speech", arguments: { model: "FunAudioLLM/CosyVoice2-0.5B", input: "Hello world" } },
    });
    const tts = JSON.parse(r3.result.content[0].text);
    assert.equal(tts.content_type, "audio/mpeg");
    assert.equal(Buffer.from(tts.base64, "base64").toString(), "FAKE_MP3_BYTES");

    const r4 = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "sf_submit_video", arguments: { model: "Wan-AI/Wan2.2-T2V-A14B", prompt: "ocean drone shot" } },
    });
    const reqId = JSON.parse(r4.result.content[0].text).requestId;
    assert.equal(reqId, "vid_req_999");

    const r5 = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: { name: "sf_get_video_status", arguments: { request_id: reqId } },
    });
    assert.equal(JSON.parse(r5.result.content[0].text).status, "Succeed");
  } finally {
    await mock.close();
  }
});

test("Returns MCP isError on unauthorized API key", async () => {
  const mock = await startMockSiliconFlowApi();
  try {
    const mcp = new SiliconFlowMcpServer(new SiliconFlowClient({ apiKey: "wrong", baseUrl: mock.baseUrl }));
    const r = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: { name: "sf_list_models", arguments: {} },
    });
    assert.equal(r.result.isError, true);
    assert.equal(JSON.parse(r.result.content[0].text).status, 401);
  } finally {
    await mock.close();
  }
});
