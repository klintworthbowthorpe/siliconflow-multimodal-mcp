/**
 * Zero-dependency MCP JSON-RPC 2.0 Server wrapping SiliconFlow Multimodal REST APIs.
 */

export const SERVER_INFO = {
  name: "siliconflow-multimodal-mcp-poc",
  version: "0.1.0",
};

export const PROTOCOL_VERSION = "2024-11-05";

export const TOOL_DEFINITIONS = [
  {
    name: "sf_list_models",
    description: "List active SiliconFlow models, optionally filtered by type (text, image, audio, video).",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["text", "image", "audio", "video"] },
        sub_type: { type: "string" },
      },
    },
  },
  {
    name: "sf_generate_image",
    description: "Generate images via SiliconFlow /v1/images/generations (FLUX, Qwen-Image, Kolors, etc.).",
    inputSchema: {
      type: "object",
      required: ["model", "prompt"],
      properties: {
        model: { type: "string" },
        prompt: { type: "string" },
        image_size: { type: "string", default: "1024x1024" },
        num_inference_steps: { type: "integer", minimum: 1, maximum: 100 },
        seed: { type: "integer" },
        negative_prompt: { type: "string" },
      },
    },
  },
  {
    name: "sf_create_speech",
    description: "Synthesize speech (TTS) via /v1/audio/speech and return base64 audio metadata.",
    inputSchema: {
      type: "object",
      required: ["model", "input"],
      properties: {
        model: { type: "string" },
        input: { type: "string" },
        voice: { type: "string" },
        response_format: { type: "string", enum: ["mp3", "opus", "wav", "pcm"], default: "mp3" },
        speed: { type: "number", minimum: 0.25, maximum: 4.0, default: 1.0 },
      },
    },
  },
  {
    name: "sf_list_voices",
    description: "Retrieve uploaded reference voices for CosyVoice / voice cloning.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sf_submit_video",
    description: "Submit an asynchronous text-to-video or image-to-video job (Wan2.1/Wan2.2) returning requestId.",
    inputSchema: {
      type: "object",
      required: ["model", "prompt"],
      properties: {
        model: { type: "string" },
        prompt: { type: "string" },
        image_size: { type: "string", default: "1280x720" },
        image: { type: "string", description: "Optional base64 or URL for image-to-video" },
        seed: { type: "integer" },
      },
    },
  },
  {
    name: "sf_get_video_status",
    description: "Poll an async video generation job by requestId to fetch status and output video URL.",
    inputSchema: {
      type: "object",
      required: ["request_id"],
      properties: {
        request_id: { type: "string" },
      },
    },
  },
];

export class SiliconFlowMcpServer {
  constructor(client) {
    this.client = client;
  }

  async handleMessage(msg) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
      return {
        jsonrpc: "2.0",
        id: msg?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
      };
    }
    if (msg.id === undefined && msg.method?.startsWith("notifications/")) {
      return null;
    }

    const { id, method, params = {} } = msg;
    try {
      if (method === "initialize") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      }
      if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
      if (method === "tools/list") {
        return { jsonrpc: "2.0", id, result: { tools: TOOL_DEFINITIONS } };
      }
      if (method === "tools/call") {
        const data = await this.dispatchTool(params?.name, params?.arguments || {});
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] },
        };
      }
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    } catch (err) {
      if (method === "tools/call") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({ error: err.message, status: err.status ?? null, details: err.body ?? null }, null, 2),
              },
            ],
          },
        };
      }
      return { jsonrpc: "2.0", id, error: { code: -32603, message: err.message } };
    }
  }

  async dispatchTool(name, args) {
    switch (name) {
      case "sf_list_models":
        return this.client.listModels({ type: args.type, subType: args.sub_type });
      case "sf_generate_image":
        return this.client.generateImage({
          model: args.model,
          prompt: args.prompt,
          imageSize: args.image_size,
          numInferenceSteps: args.num_inference_steps,
          seed: args.seed,
          negativePrompt: args.negative_prompt,
        });
      case "sf_create_speech":
        return this.client.createSpeech({
          model: args.model,
          input: args.input,
          voice: args.voice,
          responseFormat: args.response_format,
          speed: args.speed,
        });
      case "sf_list_voices":
        return this.client.listVoices();
      case "sf_submit_video":
        return this.client.submitVideo({
          model: args.model,
          prompt: args.prompt,
          imageSize: args.image_size,
          image: args.image,
          seed: args.seed,
        });
      case "sf_get_video_status":
        return this.client.getVideoStatus({ requestId: args.request_id });
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }
}
