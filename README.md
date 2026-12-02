# SiliconFlow Multimodal MCP Server (Zero-Dependency PoC)

A clean-room, zero-dependency Node.js (`>= 20`) Model Context Protocol (MCP) server wrapping SiliconFlow's Global (`https://api.siliconflow.com/v1`) and China (`https://api.siliconflow.cn/v1`) multimodal REST APIs.

## Included Tools (6)
- `sf_list_models` — Discover live text/image/audio/video models (`GET /v1/models`)
- `sf_generate_image` — Image generation (`POST /v1/images/generations`)
- `sf_create_speech` — Text-to-Speech returning binary/base64 metadata (`POST /v1/audio/speech`)
- `sf_list_voices` — List uploaded reference voices (`GET /v1/audio/voices`)
- `sf_submit_video` — Submit async Wan2.1/Wan2.2 video generation (`POST /v1/video/submit`)
- `sf_get_video_status` — Poll async video task status & download URL (`POST /v1/video/status`)

## Verification
```bash
npm test
```
