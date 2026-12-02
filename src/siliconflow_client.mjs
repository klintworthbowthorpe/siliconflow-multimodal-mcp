/**
 * Zero-dependency SiliconFlow Multimodal REST API Client.
 * Supports Global (https://api.siliconflow.com/v1) and China (https://api.siliconflow.cn/v1).
 */

export const SILICONFLOW_GLOBAL_BASE = "https://api.siliconflow.com/v1";
export const SILICONFLOW_CN_BASE = "https://api.siliconflow.cn/v1";

export class SiliconFlowApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "SiliconFlowApiError";
    this.status = status;
    this.body = body;
  }
}

export class SiliconFlowClient {
  constructor({ apiKey, region = "global", baseUrl, fetchImpl = globalThis.fetch } = {}) {
    if (!apiKey || typeof apiKey !== "string") {
      throw new Error("SILICONFLOW_API_KEY is required");
    }
    this.apiKey = apiKey.trim();
    const defaultBase = region === "cn" ? SILICONFLOW_CN_BASE : SILICONFLOW_GLOBAL_BASE;
    this.baseUrl = (baseUrl || defaultBase).replace(/\/+$/, "");
    this.fetchImpl = fetchImpl;
  }

  async request(method, path, { query, body } = {}) {
    const url = new URL(`${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    const init = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const res = await this.fetchImpl(url.toString(), init);
    const contentType = res.headers?.get?.("content-type") || "";
    if (!res.ok) {
      const errText = await res.text();
      let parsed;
      try {
        parsed = errText ? JSON.parse(errText) : null;
      } catch {
        parsed = errText;
      }
      throw new SiliconFlowApiError(
        `SiliconFlow API ${method} ${path} failed with HTTP ${res.status}`,
        res.status,
        parsed,
      );
    }

    if (contentType.includes("audio/") || contentType.includes("application/octet-stream")) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { content_type: contentType, bytes: buf.length, base64: buf.toString("base64") };
    }
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return text;
    }
  }

  listModels({ type, subType } = {}) {
    return this.request("GET", "/models", { query: { type, sub_type: subType } });
  }

  generateImage({ model, prompt, imageSize = "1024x1024", numInferenceSteps, seed, negativePrompt } = {}) {
    if (!model || !prompt) throw new Error("model and prompt are required");
    const payload = { model, prompt, image_size: imageSize };
    if (numInferenceSteps !== undefined) payload.num_inference_steps = numInferenceSteps;
    if (seed !== undefined) payload.seed = seed;
    if (negativePrompt) payload.negative_prompt = negativePrompt;
    return this.request("POST", "/images/generations", { body: payload });
  }

  createSpeech({ model, input, voice, responseFormat = "mp3", speed = 1.0 } = {}) {
    if (!model || !input) throw new Error("model and input are required");
    const payload = { model, input, response_format: responseFormat, speed };
    if (voice) payload.voice = voice;
    return this.request("POST", "/audio/speech", { body: payload });
  }

  listVoices() {
    return this.request("GET", "/audio/voices");
  }

  submitVideo({ model, prompt, imageSize = "1280x720", image, seed } = {}) {
    if (!model || !prompt) throw new Error("model and prompt are required");
    const payload = { model, prompt, image_size: imageSize };
    if (image) payload.image = image;
    if (seed !== undefined) payload.seed = seed;
    return this.request("POST", "/video/submit", { body: payload });
  }

  getVideoStatus({ requestId } = {}) {
    if (!requestId) throw new Error("requestId is required");
    return this.request("POST", "/video/status", { body: { requestId } });
  }
}
