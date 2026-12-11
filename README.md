# Magpie Native MMSP Provider Plugin (`mmsp-provider.mjs`)

Native Magpie provider plugin for **MMSP** (`@prismshadow/mmsp` / **Penguin Go** `https://go.penguin.ooo/api/v1` and local MMSP servers such as `http://127.0.0.1:25752/v1`).

## Features

- **Native Magpie Provider (`mmsp`)**:
  - Registers provider `mmsp` (`MMSP (Penguin Go)`) in Magpie with `@ai-sdk/anthropic` gateway compatibility and OpenAI Chat Completions fallback.
  - Exposes all 6 MMSP reasoning levels (`none`, `low`, `medium`, `high`, `xhigh`, `max`) and `fast_mode` (`magpie <agent> fast mmsp/<model> on`).
- **3 Sign-In Modes**:
  1. **MMSP API Key & Base URL**: Sign in with an MMSP API key and any MMSP endpoint (defaults to `https://go.penguin.ooo/api/v1`).
  2. **Penguin Go (Browser Sign-In)**: One-click OAuth browser login via `https://go.penguin.ooo/desktop/authorize`.
  3. **Local / Open MMSP Server (No API Key)**: Keyless sign-in for local MMSP servers (defaults to `http://127.0.0.1:25752/v1`).
- **Dynamic Model Discovery & Balance**:
  - Automatically syncs the full model catalog, context windows, vision capabilities, and pricing from Penguin Go (`GET /api/client/models` with `x-penguin-protocol: mmsp`) or standard MMSP servers (`GET {baseUrl}/models`), with 21 built-in MMSP models as offline fallback.
  - Queries Penguin Go CNY wallet balance (`GET /api/me/by-key`) for Magpie's quota/usage display (`magpie quota mmsp`).
- **Full MMSP `/stream` Wire Protocol Translation**:
  - Bidirectional conversion between Anthropic Messages API / OpenAI Chat Completions and MMSP `POST {baseUrl}/stream` SSE:
    - Text (`text.delta` / `text.done`)
    - Reasoning / Thinking (`thinking.delta` / `thinking.done`, `fidelity.signature`, and `_REDACTED_THINKING`)
    - Multimodal image inputs (`image_url.done` base64 data URIs & URLs) and generated inline images (`inline_data.done`)
    - Tool definitions, tool choice (`auto`, `none`, `required`, `[name]`), tool calls (`tool_call.delta` / `tool_call.done`), and tool results (`tool_result.done` with text and images)
    - Token usage accounting (`prompt_tokens`, `response_tokens`, `thoughts_tokens`, `cached_tokens`)

## Usage with Magpie CLI

```bash
# 1. Install directly from GitHub (or local path ./mmsp-provider.mjs)
magpie plugin add github:yeeming0771/magpie-mmsp-provider

# 2. Check plugin status
magpie plugin list

# 3. Sign in to MMSP (interactive CLI or in Magpie GUI -> Providers -> MMSP)
magpie plugin login mmsp

# 4. Switch an agent (e.g. Claude Code, Codex, OpenCode) to an MMSP model
magpie claude mmsp/claude-sonnet-4-6
magpie codex mmsp/gpt-5.4

# 5. Configure plugin options (optional)
magpie plugin options magpie-mmsp-provider '{"fastMode":true,"forwardTemperature":false}'
```
