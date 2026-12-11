import crypto from "node:crypto"

const PROVIDER_ID = "mmsp"
const DEFAULT_BASE_URL = "https://go.penguin.ooo/api/v1"
const LOCAL_BASE_URL = "http://127.0.0.1:25752/v1"
const PENGUIN_GO_ORIGIN = "https://go.penguin.ooo"

// Built-in preset MMSP models (used before sign-in or when the server does not expose /models)
const PRESET_MODELS = [
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", context: 1000000, output: 64000, vision: true },
  { id: "claude-opus-4-6", name: "Claude Opus 4.6", context: 1000000, output: 64000, vision: true },
  { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5", context: 200000, output: 64000, vision: true },
  { id: "gpt-5.4", name: "GPT-5.4", context: 1050000, output: 128000, vision: true },
  { id: "gpt-5.4-mini", name: "GPT-5.4 Mini", context: 400000, output: 128000, vision: true },
  { id: "gpt-5.3-codex", name: "GPT-5.3 Codex", context: 400000, output: 128000, vision: true },
  { id: "gpt-5.2", name: "GPT-5.2", context: 400000, output: 128000, vision: true },
  { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", context: 1048576, output: 65536, vision: true },
  { id: "gemini-3-flash-preview", name: "Gemini 3 Flash Preview", context: 1048576, output: 65536, vision: true },
  { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", context: 1048576, output: 65536, vision: true },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", context: 1048576, output: 65536, vision: true },
  { id: "deepseek-reasoner", name: "DeepSeek R1 / Reasoner", context: 128000, output: 64000, vision: false },
  { id: "deepseek-chat", name: "DeepSeek V3 / Chat", context: 128000, output: 32000, vision: false },
  { id: "kimi-k2.5", name: "Kimi K2.5", context: 262144, output: 65536, vision: true },
  { id: "glm-5", name: "GLM-5", context: 200000, output: 65536, vision: false },
  { id: "MiniMax-M2.7", name: "MiniMax M2.7", context: 204800, output: 65536, vision: false },
  { id: "MiniMax-M2.5", name: "MiniMax M2.5", context: 204800, output: 65536, vision: false },
  { id: "mimo-v2-pro", name: "MiMo V2 Pro", context: 1048576, output: 65536, vision: false },
  { id: "qwen3.5-plus", name: "Qwen 3.5 Plus", context: 1000000, output: 65536, vision: true },
  { id: "doubao-seed-2-0-pro-260215", name: "Doubao Seed 2.0 Pro", context: 256000, output: 65536, vision: true },
  { id: "grok-4", name: "Grok 4", context: 256000, output: 65536, vision: true },
]

export function normalizeBaseUrl(raw) {
  const trimmed = String(raw ?? "").trim().replace(/\/+$/, "")
  if (!trimmed) return DEFAULT_BASE_URL
  try {
    const u = new URL(trimmed)
    const cleanPath = u.pathname.replace(/\/+$/, "")
    if (u.origin === PENGUIN_GO_ORIGIN && (!cleanPath || cleanPath === "/api")) {
      u.pathname = "/api/v1"
      return u.toString().replace(/\/+$/, "")
    }
    if (!cleanPath) {
      u.pathname = "/v1"
      return u.toString().replace(/\/+$/, "")
    }
    return u.toString().replace(/\/+$/, "")
  } catch {
    return trimmed
  }
}

function isPenguinGoUrl(baseUrl) {
  try {
    return new URL(baseUrl).origin === PENGUIN_GO_ORIGIN
  } catch {
    return false
  }
}

function buildModelEntry(m, baseUrl = DEFAULT_BASE_URL) {
  const id = String(m.id || m.modelId || "").trim()
  const name = String(m.name || m.displayName || id).trim()
  const context = Number(m.context || m.contextWindow) > 0 ? Number(m.context || m.contextWindow) : 200000
  const output = Number(m.output || m.maxOutputTokens) > 0 ? Number(m.output || m.maxOutputTokens) : 64000
  const vision = typeof m.vision === "boolean" ? m.vision : typeof m.supportsVision === "boolean" ? m.supportsVision : true
  const pricing = m.pricing || m.listPricing || {}
  const inputCost = Number(pricing.input ?? pricing.cacheWrite ?? 0) || 0
  const outputCost = Number(pricing.output ?? 0) || 0
  const cacheReadCost = Number(pricing.cacheRead ?? 0) || 0
  const cacheWriteCost = Number(pricing.cacheWrite ?? inputCost) || 0

  return {
    id,
    providerID: PROVIDER_ID,
    name,
    api: {
      id,
      url: baseUrl,
      npm: "@ai-sdk/anthropic",
    },
    status: "active",
    headers: {},
    options: {},
    cost: {
      input: inputCost,
      output: outputCost,
      cache: {
        read: cacheReadCost,
        write: cacheWriteCost,
      },
    },
    limit: {
      context,
      output,
    },
    capabilities: {
      temperature: true,
      reasoning: true,
      attachment: vision,
      toolcall: true,
      input: {
        text: true,
        image: vision,
        audio: false,
        video: false,
        pdf: false,
      },
      output: {
        text: true,
        image: false,
        audio: false,
        video: false,
        pdf: false,
      },
      interleaved: true,
    },
    fast: true,
    variants: {
      none: {},
      low: {},
      medium: {},
      high: {},
      xhigh: {},
      max: {},
    },
  }
}

function buildDefaultModelsMap(baseUrl = DEFAULT_BASE_URL) {
  const out = {}
  for (const m of PRESET_MODELS) {
    out[m.id] = buildModelEntry(m, baseUrl)
  }
  return out
}

function extractCredentials(auth) {
  const baseUrl = normalizeBaseUrl(
    auth?.metadata?.baseUrl ||
      auth?.baseUrl ||
      process.env.MMSP_BASE_URL ||
      DEFAULT_BASE_URL,
  )
  let apiKey = ""
  if (auth?.type === "api" && typeof auth.key === "string") {
    apiKey = auth.key.trim()
  } else if (auth?.type === "oauth" && typeof auth.access === "string") {
    apiKey = auth.access.trim()
  } else if (typeof process.env.MMSP_API_KEY === "string") {
    apiKey = process.env.MMSP_API_KEY.trim()
  }
  if (apiKey === "open" || apiKey === "none" || apiKey === "-") {
    apiKey = ""
  }
  return { baseUrl, apiKey }
}

// Ensure tool_call.done arguments is always a valid JSON string representing an object
export function ensureJsonObjectString(input) {
  if (typeof input === "string") {
    const trimmed = input.trim()
    if (!trimmed) return "{}"
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        return trimmed
      }
      return JSON.stringify({ value: parsed })
    } catch {
      return JSON.stringify({ raw: input })
    }
  }
  if (input !== null && typeof input === "object" && !Array.isArray(input)) {
    try {
      return JSON.stringify(input)
    } catch {
      return "{}"
    }
  }
  return "{}"
}

function isUtilityNonChatModel(id) {
  const low = String(id || "").toLowerCase()
  return (
    low.endsWith("-asr") ||
    low.endsWith("-tts") ||
    low.endsWith("-search") ||
    low.endsWith("-fetch") ||
    low.includes("-embedding")
  )
}

function stripModelPrefix(model) {
  let id = String(model || "").trim()
  if (id.startsWith(`${PROVIDER_ID}/`)) {
    id = id.slice(PROVIDER_ID.length + 1)
  }
  const atIdx = id.indexOf("@")
  if (atIdx > 0) {
    id = id.slice(0, atIdx)
  }
  const bracketIdx = id.indexOf("[")
  if (bracketIdx > 0) {
    id = id.slice(0, bracketIdx)
  }
  return id || "claude-sonnet-4-6"
}

function mapThinkingBudgetToLevel(budgetTokens) {
  const n = Number(budgetTokens)
  if (!Number.isFinite(n) || n <= 0) return "high"
  if (n <= 2048) return "low"
  if (n <= 8192) return "medium"
  if (n <= 24576) return "high"
  if (n <= 49152) return "xhigh"
  return "max"
}

function normalizeThinkingLevel(raw) {
  const v = String(raw || "").trim().toLowerCase()
  if (["none", "low", "medium", "high", "xhigh", "max"].includes(v)) return v
  if (v === "minimal") return "low"
  if (v === "ultra" || v === "maximum") return "max"
  return undefined
}

// Convert Anthropic Messages API request body to MMSP /stream payload
export function anthropicToMmspRequest(body, pluginOptions = {}) {
  const model = stripModelPrefix(body?.model)
  const config = {}

  // 1. System prompt
  if (typeof body?.system === "string" && body.system.trim()) {
    config.system_prompt = body.system
  } else if (Array.isArray(body?.system)) {
    const sysParts = body.system
      .map((b) => (typeof b === "string" ? b : b?.type === "text" && typeof b.text === "string" ? b.text : ""))
      .filter(Boolean)
    if (sysParts.length > 0) {
      config.system_prompt = sysParts.join("\n\n")
    }
  }

  // 2. Max tokens & temperature (omitted by default so MMSP applies each model family's native protocol default)
  if (
    pluginOptions?.forwardMaxTokens === true &&
    Number.isFinite(Number(body?.max_tokens)) &&
    Number(body.max_tokens) > 0
  ) {
    config.max_tokens = Math.round(Number(body.max_tokens))
  }
  if (pluginOptions?.forwardTemperature === true && typeof body?.temperature === "number" && Number.isFinite(body.temperature)) {
    config.temperature = body.temperature
  }

  // 3. Thinking level
  if (body?.thinking && typeof body.thinking === "object") {
    if (body.thinking.type === "disabled") {
      config.thinking_level = "none"
    } else if (body.thinking.type === "enabled") {
      config.thinking_level = mapThinkingBudgetToLevel(body.thinking.budget_tokens)
    } else if (body.thinking.type === "adaptive") {
      config.thinking_level = normalizeThinkingLevel(body.thinking.effort || body?.output_config?.effort) || "high"
    }
  } else if (body?.output_config?.effort) {
    const lvl = normalizeThinkingLevel(body.output_config.effort)
    if (lvl) config.thinking_level = lvl
  } else if (body?.reasoning_effort) {
    const lvl = normalizeThinkingLevel(body.reasoning_effort)
    if (lvl) config.thinking_level = lvl
  }

  // 4. Tools & tool_choice
  if (Array.isArray(body?.tools) && body.tools.length > 0) {
    const tools = []
    for (const t of body.tools) {
      if (!t || typeof t !== "object") continue
      const name = String(t.name || t.function?.name || "").trim()
      if (!name) continue
      const description = String(t.description ?? t.function?.description ?? "")
      const parameters = t.input_schema ?? t.parameters ?? t.function?.parameters ?? { type: "object", properties: {} }
      tools.push({ name, description, parameters })
    }
    if (tools.length > 0) {
      config.tools = tools
    }
  }

  if (body?.tool_choice) {
    const tc = body.tool_choice
    if (typeof tc === "string") {
      if (["auto", "none", "required"].includes(tc)) config.tool_choice = tc
      else if (tc === "any") config.tool_choice = "required"
    } else if (tc && typeof tc === "object") {
      if (tc.type === "auto") config.tool_choice = "auto"
      else if (tc.type === "any" || tc.type === "required") config.tool_choice = "required"
      else if (tc.type === "none") config.tool_choice = "none"
      else if (tc.type === "tool" && typeof tc.name === "string" && tc.name.trim()) {
        config.tool_choice = [tc.name.trim()]
      }
    }
  }

  // 5. Fast mode
  if (
    pluginOptions?.fastMode === true ||
    body?.service_tier === "priority" ||
    body?.speed === "fast" ||
    body?.fast_mode === true
  ) {
    config.fast_mode = true
  }

  // 6. Messages
  const messages = []
  const rawMessages = Array.isArray(body?.messages) ? body.messages : []

  for (const msg of rawMessages) {
    if (!msg || typeof msg !== "object") continue
    const role = msg.role === "assistant" ? "assistant" : "user"
    const items = []

    if (typeof msg.content === "string") {
      if (msg.content.length > 0) {
        items.push({ type: "text.done", text: msg.content })
      }
    } else if (Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (!block || typeof block !== "object") continue
        if (block.type === "text") {
          if (typeof block.text === "string" && block.text.length > 0) {
            items.push({ type: "text.done", text: block.text })
          }
        } else if (block.type === "image") {
          const src = block.source
          if (src?.type === "base64" && src.data) {
            const mime = src.media_type || "image/png"
            items.push({ type: "image_url.done", image_url: `data:${mime};base64,${src.data}` })
          } else if (src?.type === "url" && src.url) {
            items.push({ type: "image_url.done", image_url: src.url })
          }
        } else if (block.type === "thinking") {
          const thinkingText = typeof block.thinking === "string" ? block.thinking : ""
          const sig = typeof block.signature === "string" && block.signature ? block.signature : undefined
          if (thinkingText || sig) {
            items.push({
              type: "thinking.done",
              thinking: thinkingText,
              ...(sig ? { fidelity: { signature: sig } } : {}),
            })
          }
        } else if (block.type === "redacted_thinking") {
          const sig = typeof block.data === "string" && block.data ? block.data : undefined
          items.push({
            type: "thinking.done",
            thinking: "_REDACTED_THINKING",
            ...(sig ? { fidelity: { signature: sig } } : {}),
          })
        } else if (block.type === "tool_use") {
          items.push({
            type: "tool_call.done",
            tool_call_id: String(block.id || `call_${crypto.randomUUID().slice(0, 8)}`),
            name: String(block.name || "tool"),
            arguments: ensureJsonObjectString(block.input),
          })
        } else if (block.type === "tool_result") {
          let text = ""
          const images = []
          if (typeof block.content === "string") {
            text = block.content
          } else if (Array.isArray(block.content)) {
            const textParts = []
            for (const sub of block.content) {
              if (!sub || typeof sub !== "object") continue
              if (sub.type === "text" && typeof sub.text === "string") {
                textParts.push(sub.text)
              } else if (sub.type === "image" && sub.source) {
                if (sub.source.type === "base64" && sub.source.data) {
                  const mime = sub.source.media_type || "image/png"
                  images.push(`data:${mime};base64,${sub.source.data}`)
                } else if (sub.source.type === "url" && sub.source.url) {
                  images.push(sub.source.url)
                }
              }
            }
            text = textParts.join("\n")
          } else if (block.content !== undefined && block.content !== null) {
            text = JSON.stringify(block.content)
          }
          if (block.is_error && !text) {
            text = "Tool execution failed."
          }
          items.push({
            type: "tool_result.done",
            tool_call_id: String(block.tool_use_id || ""),
            text: text || "",
            ...(images.length > 0 ? { images } : {}),
          })
        }
      }
    }

    if (items.length === 0) continue

    const prev = messages[messages.length - 1]
    if (prev && prev.role === role) {
      prev.content_items.push(...items)
    } else {
      messages.push({ role, content_items: items })
    }
  }

  if (messages.length === 0) {
    messages.push({
      role: "user",
      content_items: [{ type: "text.done", text: " " }],
    })
  }

  return { model, messages, config }
}

// Convert OpenAI Chat Completions API request body to MMSP /stream payload
export function openaiChatToMmspRequest(body, pluginOptions = {}) {
  const model = stripModelPrefix(body?.model)
  const config = {}
  const systemParts = []
  const messages = []

  const rawMessages = Array.isArray(body?.messages) ? body.messages : []
  for (const msg of rawMessages) {
    if (!msg || typeof msg !== "object") continue
    if (msg.role === "system" || msg.role === "developer") {
      if (typeof msg.content === "string" && msg.content.trim()) {
        systemParts.push(msg.content)
      } else if (Array.isArray(msg.content)) {
        const text = msg.content
          .map((p) => (typeof p === "string" ? p : p?.type === "text" ? p.text : ""))
          .filter(Boolean)
          .join("\n")
        if (text.trim()) systemParts.push(text)
      }
      continue
    }

    if (msg.role === "tool") {
      let text = ""
      if (typeof msg.content === "string") text = msg.content
      else if (Array.isArray(msg.content)) {
        text = msg.content.map((p) => p?.text || "").join("\n")
      } else if (msg.content != null) {
        text = JSON.stringify(msg.content)
      }
      const item = {
        type: "tool_result.done",
        tool_call_id: String(msg.tool_call_id || ""),
        text,
      }
      const prev = messages[messages.length - 1]
      if (prev && prev.role === "user") {
        prev.content_items.push(item)
      } else {
        messages.push({ role: "user", content_items: [item] })
      }
      continue
    }

    const role = msg.role === "assistant" ? "assistant" : "user"
    const items = []

    if (role === "assistant" && typeof msg.reasoning_content === "string" && msg.reasoning_content) {
      items.push({
        type: "thinking.done",
        thinking: msg.reasoning_content,
        ...(typeof msg.signature === "string" && msg.signature ? { fidelity: { signature: msg.signature } } : {}),
      })
    }

    if (typeof msg.content === "string" && msg.content.length > 0) {
      items.push({ type: "text.done", text: msg.content })
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (!part || typeof part !== "object") continue
        if (part.type === "text" && typeof part.text === "string" && part.text.length > 0) {
          items.push({ type: "text.done", text: part.text })
        } else if (part.type === "image_url" && part.image_url) {
          const url = typeof part.image_url === "string" ? part.image_url : part.image_url.url
          if (url) items.push({ type: "image_url.done", image_url: url })
        }
      }
    }

    if (role === "assistant" && Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        if (!tc || typeof tc !== "object") continue
        items.push({
          type: "tool_call.done",
          tool_call_id: String(tc.id || `call_${crypto.randomUUID().slice(0, 8)}`),
          name: String(tc.function?.name || tc.name || "tool"),
          arguments: ensureJsonObjectString(tc.function?.arguments ?? tc.arguments),
        })
      }
    }

    if (items.length === 0) continue
    const prev = messages[messages.length - 1]
    if (prev && prev.role === role) {
      prev.content_items.push(...items)
    } else {
      messages.push({ role, content_items: items })
    }
  }

  if (systemParts.length > 0) {
    config.system_prompt = systemParts.join("\n\n")
  }
  const maxTok = Number(body?.max_completion_tokens ?? body?.max_tokens)
  if (pluginOptions?.forwardMaxTokens === true && Number.isFinite(maxTok) && maxTok > 0) {
    config.max_tokens = Math.round(maxTok)
  }
  if (pluginOptions?.forwardTemperature === true && typeof body?.temperature === "number" && Number.isFinite(body.temperature)) {
    config.temperature = body.temperature
  }
  if (body?.reasoning_effort) {
    const lvl = normalizeThinkingLevel(body.reasoning_effort)
    if (lvl) config.thinking_level = lvl
  }
  if (Array.isArray(body?.tools) && body.tools.length > 0) {
    const tools = []
    for (const t of body.tools) {
      const fn = t?.function ?? t
      const name = String(fn?.name || "").trim()
      if (!name) continue
      tools.push({
        name,
        description: String(fn?.description ?? ""),
        parameters: fn?.parameters ?? fn?.input_schema ?? { type: "object", properties: {} },
      })
    }
    if (tools.length > 0) config.tools = tools
  }
  if (body?.tool_choice) {
    const tc = body.tool_choice
    if (typeof tc === "string" && ["auto", "none", "required"].includes(tc)) {
      config.tool_choice = tc
    } else if (tc?.type === "function" && tc.function?.name) {
      config.tool_choice = [tc.function.name]
    }
  }
  if (pluginOptions?.fastMode === true || body?.service_tier === "priority" || body?.fast_mode === true) {
    config.fast_mode = true
  }
  if (messages.length === 0) {
    messages.push({
      role: "user",
      content_items: [{ type: "text.done", text: " " }],
    })
  }

  return { model, messages, config }
}

// Parse SSE events from an MMSP /stream ReadableStream
async function* parseMmspSseStream(readableBody) {
  const decoder = new TextDecoder("utf-8")
  let buffer = ""
  for await (const chunk of readableBody) {
    buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true })
    let lineEnd
    while ((lineEnd = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, lineEnd).replace(/\r$/, "")
      buffer = buffer.slice(lineEnd + 1)
      if (!line.startsWith("data:")) continue
      const dataStr = line.slice(5).trim()
      if (!dataStr || dataStr === "[DONE]") continue
      try {
        yield JSON.parse(dataStr)
      } catch {
        // Ignore malformed non-JSON comments
      }
    }
  }
  buffer += decoder.decode()
  for (const rawLine of buffer.split("\n")) {
    const line = rawLine.replace(/\r$/, "")
    if (!line.startsWith("data:")) continue
    const dataStr = line.slice(5).trim()
    if (!dataStr || dataStr === "[DONE]") continue
    try {
      yield JSON.parse(dataStr)
    } catch {}
  }
}

function mapStopReasonToAnthropic(reason) {
  if (reason === "tool_call") return "tool_use"
  if (reason === "length") return "max_tokens"
  return "end_turn"
}

function mapStopReasonToOpenAI(reason) {
  if (reason === "tool_call") return "tool_calls"
  if (reason === "length") return "length"
  return "stop"
}

// Transform MMSP SSE stream into Anthropic Messages SSE stream
function createAnthropicSseStreamFromMmsp(mmspBody, model) {
  const encoder = new TextEncoder()
  const msgId = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`

  return new ReadableStream({
    async start(controller) {
      const sendSse = (event, data) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }

      let startedMessage = false
      let blockIndex = -1
      let activeBlockType = null // "thinking" | "text" | "tool_use"
      let activeThinkingSignature = ""
      let activeToolStreamedArgs = false
      let sawToolUse = false

      const ensureMessageStart = (usageMeta) => {
        if (startedMessage) return
        startedMessage = true
        sendSse("message_start", {
          type: "message_start",
          message: {
            id: msgId,
            type: "message",
            role: "assistant",
            model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: {
              input_tokens: usageMeta?.prompt_tokens ?? 0,
              output_tokens: 0,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: usageMeta?.cached_tokens ?? 0,
            },
          },
        })
      }

      const closeActiveBlock = () => {
        if (activeBlockType === null) return
        sendSse("content_block_stop", {
          type: "content_block_stop",
          index: blockIndex,
        })
        activeBlockType = null
        activeThinkingSignature = ""
        activeToolStreamedArgs = false
      }

      try {
        for await (const ev of parseMmspSseStream(mmspBody)) {
          if (ev?.error) {
            const errMsg = ev.error.message || JSON.stringify(ev.error)
            const errType = ev.error.type || "api_error"
            closeActiveBlock()
            sendSse("error", {
              type: "error",
              error: {
                type: errType,
                message: errMsg,
              },
            })
            controller.close()
            return
          }

          if (ev?.event_type === "delta" && Array.isArray(ev.content_items)) {
            ensureMessageStart(ev.usage_metadata)
            for (const item of ev.content_items) {
              if (!item || typeof item !== "object") continue

              if (item.type === "thinking.delta") {
                if (item.thinking === "_REDACTED_THINKING") {
                  closeActiveBlock()
                  blockIndex++
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "redacted_thinking",
                      data: item.fidelity?.signature || "",
                    },
                  })
                  sendSse("content_block_stop", {
                    type: "content_block_stop",
                    index: blockIndex,
                  })
                  continue
                }

                if (activeBlockType !== "thinking") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "thinking"
                  activeThinkingSignature = ""
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "thinking",
                      thinking: "",
                    },
                  })
                }
                if (typeof item.thinking === "string" && item.thinking.length > 0) {
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "thinking_delta",
                      thinking: item.thinking,
                    },
                  })
                }
                if (typeof item.fidelity?.signature === "string" && item.fidelity.signature.length > 0) {
                  activeThinkingSignature = item.fidelity.signature
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "signature_delta",
                      signature: item.fidelity.signature,
                    },
                  })
                }
              } else if (item.type === "thinking.done") {
                if (item.thinking === "_REDACTED_THINKING") {
                  if (activeBlockType === "thinking") {
                    closeActiveBlock()
                  } else {
                    blockIndex++
                    sendSse("content_block_start", {
                      type: "content_block_start",
                      index: blockIndex,
                      content_block: {
                        type: "redacted_thinking",
                        data: item.fidelity?.signature || "",
                      },
                    })
                    sendSse("content_block_stop", {
                      type: "content_block_stop",
                      index: blockIndex,
                    })
                  }
                  continue
                }

                if (activeBlockType !== "thinking") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "thinking"
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "thinking",
                      thinking: "",
                    },
                  })
                  if (typeof item.thinking === "string" && item.thinking.length > 0) {
                    sendSse("content_block_delta", {
                      type: "content_block_delta",
                      index: blockIndex,
                      delta: {
                        type: "thinking_delta",
                        thinking: item.thinking,
                      },
                    })
                  }
                }
                const sig = item.fidelity?.signature
                if (typeof sig === "string" && sig.length > 0 && sig !== activeThinkingSignature) {
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "signature_delta",
                      signature: sig,
                    },
                  })
                }
                closeActiveBlock()
              } else if (item.type === "text.delta") {
                if (typeof item.text !== "string" || item.text.length === 0) continue
                if (activeBlockType !== "text") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "text"
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "text",
                      text: "",
                    },
                  })
                }
                sendSse("content_block_delta", {
                  type: "content_block_delta",
                  index: blockIndex,
                  delta: {
                    type: "text_delta",
                    text: item.text,
                  },
                })
              } else if (item.type === "text.done") {
                if (activeBlockType !== "text" && typeof item.text === "string" && item.text.length > 0) {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "text"
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "text",
                      text: "",
                    },
                  })
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "text_delta",
                      text: item.text,
                    },
                  })
                }
                if (activeBlockType === "text") {
                  closeActiveBlock()
                }
              } else if (item.type === "tool_call.delta") {
                sawToolUse = true
                if (item.name || item.tool_call_id || activeBlockType !== "tool_use") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "tool_use"
                  activeToolStreamedArgs = false
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "tool_use",
                      id: item.tool_call_id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
                      name: item.name || "tool",
                      input: {},
                    },
                  })
                }
                if (typeof item.arguments === "string" && item.arguments.length > 0) {
                  activeToolStreamedArgs = true
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "input_json_delta",
                      partial_json: item.arguments,
                    },
                  })
                }
              } else if (item.type === "tool_call.done") {
                sawToolUse = true
                const rawArgs =
                  typeof item.arguments === "string"
                    ? item.arguments
                    : item.arguments && typeof item.arguments === "object"
                      ? JSON.stringify(item.arguments)
                      : "{}"
                if (activeBlockType !== "tool_use") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "tool_use"
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "tool_use",
                      id: item.tool_call_id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
                      name: item.name || "tool",
                      input: {},
                    },
                  })
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "input_json_delta",
                      partial_json: rawArgs,
                    },
                  })
                } else if (!activeToolStreamedArgs && rawArgs) {
                  sendSse("content_block_delta", {
                    type: "content_block_delta",
                    index: blockIndex,
                    delta: {
                      type: "input_json_delta",
                      partial_json: rawArgs,
                    },
                  })
                }
                closeActiveBlock()
              } else if (item.type === "inline_data.done" && item.data) {
                const mime = item.mime_type || "image/png"
                const md = `\n![generated](data:${mime};base64,${item.data})\n`
                if (activeBlockType !== "text") {
                  closeActiveBlock()
                  blockIndex++
                  activeBlockType = "text"
                  sendSse("content_block_start", {
                    type: "content_block_start",
                    index: blockIndex,
                    content_block: {
                      type: "text",
                      text: "",
                    },
                  })
                }
                sendSse("content_block_delta", {
                  type: "content_block_delta",
                  index: blockIndex,
                  delta: {
                    type: "text_delta",
                    text: md,
                  },
                })
                closeActiveBlock()
              }
            }
          } else if (ev?.event_type === "stop") {
            ensureMessageStart(ev.usage_metadata)
            closeActiveBlock()
            const usage = ev.usage_metadata || {}
            const inputTokens = Number(usage.prompt_tokens ?? 0) || 0
            const outputTokens = (Number(usage.response_tokens ?? 0) || 0) + (Number(usage.thoughts_tokens ?? 0) || 0)
            const cacheReadTokens = Number(usage.cached_tokens ?? 0) || 0
            const stopReason = sawToolUse && ev.finish_reason !== "length" ? "tool_use" : mapStopReasonToAnthropic(ev.finish_reason)

            sendSse("message_delta", {
              type: "message_delta",
              delta: {
                stop_reason: stopReason,
                stop_sequence: null,
              },
              usage: {
                input_tokens: inputTokens,
                output_tokens: outputTokens,
                cache_creation_input_tokens: 0,
                cache_read_input_tokens: cacheReadTokens,
              },
            })
            sendSse("message_stop", {
              type: "message_stop",
            })
            controller.close()
            return
          }
        }

        if (startedMessage) {
          closeActiveBlock()
          sendSse("message_delta", {
            type: "message_delta",
            delta: {
              stop_reason: sawToolUse ? "tool_use" : "end_turn",
              stop_sequence: null,
            },
            usage: {
              output_tokens: 0,
            },
          })
          sendSse("message_stop", { type: "message_stop" })
        }
        controller.close()
      } catch (err) {
        try {
          sendSse("error", {
            type: "error",
            error: {
              type: "api_error",
              message: err?.message ?? String(err),
            },
          })
        } catch {}
        controller.close()
      }
    },
  })
}

// Collect MMSP SSE stream into a single non-streaming Anthropic Message JSON response
async function collectAnthropicJsonFromMmsp(mmspBody, model) {
  const msgId = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`
  const content = []
  let finishReason = "stop"
  let usage = { prompt_tokens: 0, response_tokens: 0, thoughts_tokens: 0, cached_tokens: 0 }

  let accThinking = ""
  let accSignature = ""
  let accText = ""
  let activeTool = null

  const flushThinking = () => {
    if (!accThinking && !accSignature) return
    if (accThinking === "_REDACTED_THINKING") {
      content.push({ type: "redacted_thinking", data: accSignature })
    } else {
      content.push({
        type: "thinking",
        thinking: accThinking,
        ...(accSignature ? { signature: accSignature } : {}),
      })
    }
    accThinking = ""
    accSignature = ""
  }

  const flushText = () => {
    if (!accText) return
    content.push({ type: "text", text: accText })
    accText = ""
  }

  const flushTool = () => {
    if (!activeTool) return
    let parsedInput = {}
    if (activeTool.inputObj && typeof activeTool.inputObj === "object") {
      parsedInput = activeTool.inputObj
    } else if (activeTool.rawArgs) {
      try {
        parsedInput = JSON.parse(activeTool.rawArgs)
      } catch {
        parsedInput = { raw: activeTool.rawArgs }
      }
    }
    content.push({
      type: "tool_use",
      id: activeTool.id,
      name: activeTool.name,
      input: parsedInput,
    })
    activeTool = null
  }

  for await (const ev of parseMmspSseStream(mmspBody)) {
    if (ev?.error) {
      const err = new Error(ev.error.message || "MMSP upstream error")
      err.status = Number(ev.error.status) || 400
      err.type = ev.error.type || "api_error"
      throw err
    }
    if (ev?.event_type === "delta" && Array.isArray(ev.content_items)) {
      for (const item of ev.content_items) {
        if (!item || typeof item !== "object") continue
        if (item.type === "thinking.delta") {
          flushText()
          flushTool()
          if (typeof item.thinking === "string") accThinking += item.thinking
          if (typeof item.fidelity?.signature === "string") accSignature = item.fidelity.signature
        } else if (item.type === "thinking.done") {
          flushText()
          flushTool()
          if (!accThinking && typeof item.thinking === "string") accThinking = item.thinking
          if (typeof item.fidelity?.signature === "string") accSignature = item.fidelity.signature
          flushThinking()
        } else if (item.type === "text.delta") {
          flushThinking()
          flushTool()
          if (typeof item.text === "string") accText += item.text
        } else if (item.type === "text.done") {
          flushThinking()
          flushTool()
          if (!accText && typeof item.text === "string") accText = item.text
          flushText()
        } else if (item.type === "tool_call.delta") {
          flushThinking()
          flushText()
          if (item.name || item.tool_call_id || !activeTool) {
            flushTool()
            activeTool = {
              id: item.tool_call_id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
              name: item.name || "tool",
              rawArgs: "",
              inputObj: null,
            }
          }
          if (typeof item.arguments === "string") {
            activeTool.rawArgs += item.arguments
          }
        } else if (item.type === "tool_call.done") {
          flushThinking()
          flushText()
          if (!activeTool) {
            activeTool = {
              id: item.tool_call_id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
              name: item.name || "tool",
              rawArgs: typeof item.arguments === "string" ? item.arguments : "",
              inputObj: item.arguments && typeof item.arguments === "object" ? item.arguments : null,
            }
          } else if (item.arguments && typeof item.arguments === "object") {
            activeTool.inputObj = item.arguments
          } else if (!activeTool.rawArgs && typeof item.arguments === "string") {
            activeTool.rawArgs = item.arguments
          }
          flushTool()
        }
      }
    } else if (ev?.event_type === "stop") {
      finishReason = ev.finish_reason || "stop"
      if (ev.usage_metadata) usage = ev.usage_metadata
    }
  }

  flushThinking()
  flushText()
  flushTool()

  const hasToolUse = content.some((b) => b.type === "tool_use")
  return {
    id: msgId,
    type: "message",
    role: "assistant",
    model,
    content: content.length > 0 ? content : [{ type: "text", text: "" }],
    stop_reason: hasToolUse && finishReason !== "length" ? "tool_use" : mapStopReasonToAnthropic(finishReason),
    stop_sequence: null,
    usage: {
      input_tokens: Number(usage.prompt_tokens ?? 0) || 0,
      output_tokens: (Number(usage.response_tokens ?? 0) || 0) + (Number(usage.thoughts_tokens ?? 0) || 0),
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: Number(usage.cached_tokens ?? 0) || 0,
    },
  }
}

// Transform MMSP SSE stream into OpenAI Chat Completions SSE stream
function createOpenAiSseStreamFromMmsp(mmspBody, model) {
  const encoder = new TextEncoder()
  const chatId = `chatcmpl-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`
  const created = Math.floor(Date.now() / 1000)

  return new ReadableStream({
    async start(controller) {
      const sendChunk = (delta, finishReason = null, usage = undefined) => {
        const payload = {
          id: chatId,
          object: "chat.completion.chunk",
          created,
          model,
          choices: delta
            ? [{ index: 0, delta, finish_reason: finishReason }]
            : [],
          ...(usage ? { usage } : {}),
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }

      let sentRole = false
      let toolIndex = -1
      let activeToolStreamed = false
      let sawToolCall = false

      const ensureRole = () => {
        if (sentRole) return
        sentRole = true
        sendChunk({ role: "assistant", content: "" })
      }

      try {
        for await (const ev of parseMmspSseStream(mmspBody)) {
          if (ev?.error) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  error: {
                    message: ev.error.message || "MMSP upstream error",
                    type: ev.error.type || "api_error",
                  },
                })}\n\n`,
              ),
            )
            controller.enqueue(encoder.encode("data: [DONE]\n\n"))
            controller.close()
            return
          }

          if (ev?.event_type === "delta" && Array.isArray(ev.content_items)) {
            ensureRole()
            for (const item of ev.content_items) {
              if (!item || typeof item !== "object") continue
              if (item.type === "thinking.delta" && typeof item.thinking === "string" && item.thinking !== "_REDACTED_THINKING" && item.thinking.length > 0) {
                sendChunk({ reasoning_content: item.thinking })
              } else if (item.type === "text.delta" && typeof item.text === "string" && item.text.length > 0) {
                sendChunk({ content: item.text })
              } else if (item.type === "tool_call.delta") {
                sawToolCall = true
                if (item.name || item.tool_call_id) {
                  toolIndex++
                  activeToolStreamed = false
                  sendChunk({
                    tool_calls: [
                      {
                        index: toolIndex,
                        id: item.tool_call_id || `call_${crypto.randomUUID().slice(0, 8)}`,
                        type: "function",
                        function: {
                          name: item.name || "tool",
                          arguments: typeof item.arguments === "string" ? item.arguments : "",
                        },
                      },
                    ],
                  })
                  if (typeof item.arguments === "string" && item.arguments.length > 0) {
                    activeToolStreamed = true
                  }
                } else if (typeof item.arguments === "string" && item.arguments.length > 0) {
                  activeToolStreamed = true
                  sendChunk({
                    tool_calls: [
                      {
                        index: Math.max(0, toolIndex),
                        function: { arguments: item.arguments },
                      },
                    ],
                  })
                }
              } else if (item.type === "tool_call.done" && !activeToolStreamed) {
                sawToolCall = true
                toolIndex++
                const rawArgs =
                  typeof item.arguments === "string"
                    ? item.arguments
                    : item.arguments && typeof item.arguments === "object"
                      ? JSON.stringify(item.arguments)
                      : "{}"
                sendChunk({
                  tool_calls: [
                    {
                      index: toolIndex,
                      id: item.tool_call_id || `call_${crypto.randomUUID().slice(0, 8)}`,
                      type: "function",
                      function: {
                        name: item.name || "tool",
                        arguments: rawArgs,
                      },
                    },
                  ],
                })
              }
            }
          } else if (ev?.event_type === "stop") {
            ensureRole()
            const u = ev.usage_metadata || {}
            const promptTokens = Number(u.prompt_tokens ?? 0) || 0
            const completionTokens = (Number(u.response_tokens ?? 0) || 0) + (Number(u.thoughts_tokens ?? 0) || 0)
            const cachedTokens = Number(u.cached_tokens ?? 0) || 0
            const finishReason = sawToolCall && ev.finish_reason !== "length" ? "tool_calls" : mapStopReasonToOpenAI(ev.finish_reason)
            sendChunk({}, finishReason, {
              prompt_tokens: promptTokens,
              completion_tokens: completionTokens,
              total_tokens: promptTokens + completionTokens,
              prompt_tokens_details: { cached_tokens: cachedTokens },
              completion_tokens_details: { reasoning_tokens: Number(u.thoughts_tokens ?? 0) || 0 },
            })
            controller.enqueue(encoder.encode("data: [DONE]\n\n"))
            controller.close()
            return
          }
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        controller.close()
      } catch {
        controller.close()
      }
    },
  })
}

async function collectOpenAiJsonFromMmsp(mmspBody, model) {
  const anth = await collectAnthropicJsonFromMmsp(mmspBody, model)
  let text = ""
  let reasoning = ""
  const toolCalls = []

  for (const b of anth.content) {
    if (b.type === "thinking") reasoning += b.thinking || ""
    else if (b.type === "text") text += b.text || ""
    else if (b.type === "tool_use") {
      toolCalls.push({
        id: b.id,
        type: "function",
        function: {
          name: b.name,
          arguments: JSON.stringify(b.input ?? {}),
        },
      })
    }
  }

  const promptTokens = anth.usage.input_tokens
  const completionTokens = anth.usage.output_tokens
  return {
    id: `chatcmpl-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: text || (toolCalls.length > 0 ? null : ""),
          ...(reasoning ? { reasoning_content: reasoning } : {}),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: toolCalls.length > 0 ? "tool_calls" : anth.stop_reason === "max_tokens" ? "length" : "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
      prompt_tokens_details: {
        cached_tokens: anth.usage.cache_read_input_tokens ?? 0,
      },
    },
  }
}

function formatPenguinGoCnyBalance(unitsStr) {
  try {
    const units = BigInt(String(unitsStr).trim())
    const SCALE = 1000000000000n // 1e12 units = 1 CNY
    const negative = units < 0n
    const abs = negative ? -units : units
    const whole = abs / SCALE
    const frac = ((abs % SCALE) * 10000n) / SCALE // 4 decimal places
    const fracStr = frac.toString().padStart(4, "0").replace(/0+$/, "")
    const numStr = fracStr.length > 0 ? `${whole}.${fracStr.slice(0, Math.max(2, fracStr.length))}` : `${whole}.00`
    const numeric = Number(whole) + Number(abs % SCALE) / 1e12
    return {
      text: `${negative ? "-" : ""}¥${numStr}`,
      numeric: negative ? -numeric : numeric,
    }
  } catch {
    return null
  }
}

export async function MmspProviderPlugin({ client, magpie } = {}, _options = {}) {
  return {
    async config(cfg) {
      cfg.provider ??= {}
      const existing = cfg.provider[PROVIDER_ID] ?? {}
      cfg.provider[PROVIDER_ID] = {
        name: "MMSP (Penguin Go)",
        npm: "@ai-sdk/anthropic",
        api: DEFAULT_BASE_URL,
        website: "https://go.penguin.ooo/",
        ...existing,
        models: {
          ...buildDefaultModelsMap(DEFAULT_BASE_URL),
          ...(existing.models ?? {}),
        },
      }
    },

    provider: {
      id: PROVIDER_ID,
      async models(_provider, { auth, signal } = {}) {
        const { baseUrl, apiKey } = extractCredentials(auth)
        const out = {}

        // 1. If pointing to Penguin Go and we have an API key, try Penguin Go's rich catalog (/api/client/models)
        if (isPenguinGoUrl(baseUrl) && apiKey) {
          try {
            const origin = new URL(baseUrl).origin
            const res = await fetch(`${origin}/api/client/models`, {
              method: "GET",
              headers: {
                authorization: `Bearer ${apiKey}`,
                "x-penguin-protocol": "mmsp",
              },
              signal,
            })
            if (res.status === 401 || res.status === 403) {
              const err = new Error("MMSP API key was rejected by Penguin Go (HTTP " + res.status + ")")
              err.status = res.status
              throw err
            }
            if (res.ok) {
              const body = await res.json()
              const resolvedBaseUrl = normalizeBaseUrl(body?.endpoints?.mmsp || baseUrl)
              if (Array.isArray(body?.models) && body.models.length > 0) {
                for (const m of body.models) {
                  if (!m?.modelId || isUtilityNonChatModel(m.modelId)) continue
                  out[m.modelId] = buildModelEntry(m, resolvedBaseUrl)
                }
                if (Object.keys(out).length > 0) return out
              }
            }
          } catch (e) {
            if (e?.status === 401 || e?.status === 403) throw e
          }
        }

        // 2. Try standard MMSP GET {baseUrl}/models
        if (auth || process.env.MMSP_BASE_URL || process.env.MMSP_API_KEY) {
          try {
            const headers = {}
            if (apiKey) headers.authorization = `Bearer ${apiKey}`
            const res = await fetch(`${baseUrl}/models`, {
              method: "GET",
              headers,
              signal,
            })
            if (res.status === 401 || res.status === 403) {
              const err = new Error(`MMSP server rejected key (HTTP ${res.status})`)
              err.status = res.status
              throw err
            }
            if (res.ok) {
              const body = await res.json()
              const list = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : []
              for (const item of list) {
                const id = String(item?.id || item?.modelId || "").trim()
                if (!id || isUtilityNonChatModel(id)) continue
                const preset = PRESET_MODELS.find((p) => p.id.toLowerCase() === id.toLowerCase())
                out[id] = buildModelEntry(
                  {
                    ...(preset ?? {}),
                    ...item,
                    id,
                    name: item.name || item.displayName || preset?.name || id,
                  },
                  baseUrl,
                )
              }
              if (Object.keys(out).length > 0) return out
            }
          } catch (e) {
            if (e?.status === 401 || e?.status === 403) throw e
          }
        }

        // 3. Fallback to built-in preset MMSP catalog
        const fallback = buildDefaultModelsMap(baseUrl)
        fallback[Symbol.for("magpie.fellBack")] = true
        return fallback
      },
    },

    auth: {
      provider: PROVIDER_ID,
      options: [
        {
          key: "forwardTemperature",
          label: "Forward temperature parameter",
          labels: {
            zh: "透传 temperature 参数",
          },
          description:
            "Forward temperature to MMSP upstream. Off by default because reasoning models (Claude Thinking, GPT-5, Gemini 3) reject custom temperatures in MMSP.",
          descriptions: {
            zh: "将 temperature 参数转发给 MMSP 上游。默认关闭，因为 Claude Thinking、GPT-5、Gemini 3 等推理模型在 MMSP 中不支持非默认温度。",
          },
          default: false,
        },
        {
          key: "fastMode",
          label: "Enable MMSP Fast Mode (fast_mode)",
          labels: {
            zh: "开启 MMSP 极速模式 (fast_mode)",
          },
          description: "Send config.fast_mode = true on MMSP /stream requests.",
          descriptions: {
            zh: "在 MMSP /stream 请求中默认启用 config.fast_mode = true。",
          },
          default: false,
        },
        {
          key: "forwardMaxTokens",
          label: "Forward max_tokens parameter",
          labels: {
            zh: "透传 max_tokens 参数",
          },
          description:
            "Forward max_tokens to MMSP upstream. Off by default because health probes (max_tokens: 1) and mismatched model limits cause UpstreamError on reasoning models.",
          descriptions: {
            zh: "将 max_tokens 参数转发给 MMSP 上游。默认关闭，使用 MMSP 各模型的原生默认最大输出长度（避免健康检查探测 max_tokens=1 导致推理模型报错）。",
          },
          default: false,
        },
      ],
      methods: [
        {
          type: "api",
          label: "MMSP API Key & Base URL",
          labels: {
            zh: "MMSP 密钥与服务地址",
          },
          prompts: [
            {
              type: "text",
              key: "baseUrl",
              message: "MMSP Base URL (leave blank for Penguin Go https://go.penguin.ooo/api/v1)",
              messages: {
                zh: "MMSP 服务地址（留空默认 Penguin Go https://go.penguin.ooo/api/v1）",
              },
              placeholder: DEFAULT_BASE_URL,
            },
          ],
          async authorize(inputs) {
            const baseUrl = normalizeBaseUrl(inputs?.baseUrl || DEFAULT_BASE_URL)
            return {
              type: "success",
              metadata: { baseUrl },
            }
          },
        },
        {
          type: "oauth",
          label: "Penguin Go (Browser Sign-In)",
          labels: {
            zh: "Penguin Go 浏览器一键登录",
          },
          async authorize(_inputs, { signal } = {}) {
            const code = `${crypto.randomBytes(4).toString("hex").toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
            const deviceSecret = crypto.randomBytes(24).toString("base64url")

            const startRes = await fetch(`${PENGUIN_GO_ORIGIN}/api/auth/desktop/start`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-penguin-protocol": "mmsp",
              },
              body: JSON.stringify({
                code,
                deviceSecret,
                client: { id: "penguin-harness" },
              }),
              signal,
            })

            if (!startRes.ok) {
              throw new Error(`Penguin Go sign-in failed to start (HTTP ${startRes.status})`)
            }

            const authorizeUrl = `${PENGUIN_GO_ORIGIN}/desktop/authorize?code=${encodeURIComponent(code)}`
            return {
              url: authorizeUrl,
              method: "auto",
              instructions: `Complete sign-in in your browser (Verification code: ${code})`,
              async callback(_code, { signal: pollSignal } = {}) {
                const deadline = Date.now() + 5 * 60 * 1000
                let intervalMs = 2000
                while (Date.now() < deadline) {
                  if (pollSignal?.aborted) return { type: "failed", error: "Sign-in cancelled" }
                  await new Promise((r) => setTimeout(r, intervalMs))
                  if (pollSignal?.aborted) return { type: "failed", error: "Sign-in cancelled" }

                  const pollRes = await fetch(`${PENGUIN_GO_ORIGIN}/api/auth/desktop/poll`, {
                    method: "POST",
                    headers: {
                      "content-type": "application/json",
                      "x-penguin-protocol": "mmsp",
                    },
                    body: JSON.stringify({ code, deviceSecret }),
                    signal: pollSignal,
                  })

                  if (pollRes.status === 429) {
                    intervalMs = Math.min(intervalMs + 1000, 8000)
                    continue
                  }
                  if (!pollRes.ok) {
                    return { type: "failed", error: `Penguin Go poll failed (HTTP ${pollRes.status})` }
                  }

                  const data = await pollRes.json()
                  if (data?.status === "pending") continue
                  if (data?.status === "expired") {
                    return { type: "failed", error: "Penguin Go authorization code expired" }
                  }
                  if (data?.status === "completed" && typeof data.apiKey === "string" && data.apiKey) {
                    const resolvedBaseUrl = normalizeBaseUrl(data?.catalog?.endpoints?.mmsp || DEFAULT_BASE_URL)
                    return {
                      type: "success",
                      key: data.apiKey,
                      metadata: {
                        baseUrl: resolvedBaseUrl,
                        user: "Penguin Go",
                      },
                    }
                  }
                }
                return { type: "failed", error: "Penguin Go sign-in timed out" }
              },
            }
          },
        },
        {
          type: "api",
          keyless: true,
          label: "Local / Open MMSP Server (No API Key)",
          labels: {
            zh: "本地或免密 MMSP 服务（无需密钥）",
          },
          prompts: [
            {
              type: "text",
              key: "baseUrl",
              message: "Local MMSP Base URL",
              messages: {
                zh: "本地 MMSP 服务地址",
              },
              placeholder: LOCAL_BASE_URL,
            },
          ],
          async authorize(inputs) {
            const baseUrl = normalizeBaseUrl(inputs?.baseUrl || LOCAL_BASE_URL)
            return {
              type: "success",
              key: "open",
              metadata: {
                baseUrl,
                user: baseUrl,
              },
            }
          },
        },
      ],

      async usage(getAuth, _provider, opts) {
        const auth = await getAuth()
        if (!auth) return { error: "not signed in", signIn: "kept" }
        const { baseUrl, apiKey } = extractCredentials(auth)

        if (isPenguinGoUrl(baseUrl) && apiKey) {
          try {
            const origin = new URL(baseUrl).origin
            const res = await fetch(`${origin}/api/me/by-key`, {
              method: "GET",
              headers: {
                authorization: `Bearer ${apiKey}`,
              },
              signal: opts?.signal,
            })
            if (res.status === 401 || res.status === 403) {
              return { error: "API key rejected by Penguin Go", signIn: "expired" }
            }
            if (res.ok) {
              const body = await res.json()
              const parsed = body?.balance?.units !== undefined ? formatPenguinGoCnyBalance(body.balance.units) : null
              if (parsed) {
                return {
                  plan: "Penguin Go (MMSP)",
                  user: auth?.metadata?.user || "Penguin Go",
                  balance: parsed.text,
                  signIn: "kept",
                  windows: [
                    {
                      name: "Balance",
                      balance: parsed.numeric,
                      balanceText: parsed.text,
                      unit: body?.balance?.currency || "CNY",
                    },
                  ],
                }
              }
            }
          } catch (e) {
            return {
              plan: "Penguin Go (MMSP)",
              error: e?.message ?? String(e),
              signIn: "kept",
            }
          }
        }

        // For non-Penguin-Go MMSP servers, verify reachability via /models
        try {
          const headers = {}
          if (apiKey) headers.authorization = `Bearer ${apiKey}`
          const res = await fetch(`${baseUrl}/models`, {
            method: "GET",
            headers,
            signal: opts?.signal,
          })
          if (res.status === 401 || res.status === 403) {
            return { error: `HTTP ${res.status}`, signIn: "expired" }
          }
        } catch {}

        return {
          plan: "MMSP",
          user: baseUrl,
          signIn: "kept",
        }
      },

      async loader(getAuth, _provider) {
        const auth = await getAuth()
        const { baseUrl, apiKey } = extractCredentials(auth)

        return {
          baseURL: baseUrl,
          apiKey: apiKey || "mmsp",
          async fetch(input, init) {
            const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url || baseUrl
            let pathname = ""
            try {
              pathname = new URL(rawUrl).pathname
            } catch {
              pathname = String(rawUrl)
            }

            const method = String(init?.method || "POST").toUpperCase()
            const curAuth = (await getAuth()) || auth
            const creds = extractCredentials(curAuth)
            const targetBaseUrl = creds.baseUrl || baseUrl
            const targetKey = creds.apiKey || apiKey
            const pluginOptions = magpie?.options?.(PROVIDER_ID) ?? {}

            // Handle GET /models
            if (method === "GET" && pathname.endsWith("/models")) {
              const headers = { accept: "application/json" }
              if (targetKey) headers.authorization = `Bearer ${targetKey}`
              return fetch(`${targetBaseUrl}/models`, {
                method: "GET",
                headers,
                signal: init?.signal,
              })
            }

            // Parse JSON body for POST /messages or POST /chat/completions
            let bodyText = ""
            if (typeof init?.body === "string") {
              bodyText = init.body
            } else if (init?.body instanceof Uint8Array || Buffer.isBuffer(init?.body)) {
              bodyText = Buffer.from(init.body).toString("utf8")
            } else if (init?.body && typeof init.body.text === "function") {
              bodyText = await init.body.text()
            }

            let parsedBody = {}
            try {
              parsedBody = bodyText ? JSON.parse(bodyText) : {}
            } catch {
              return new Response(
                JSON.stringify({
                  type: "error",
                  error: { type: "invalid_request_error", message: "Invalid JSON request body" },
                }),
                { status: 400, headers: { "content-type": "application/json" } },
              )
            }

            const isOpenAiChat = pathname.includes("/chat/completions")
            const isStream = parsedBody.stream !== false
            const mmspPayload = isOpenAiChat
              ? openaiChatToMmspRequest(parsedBody, pluginOptions)
              : anthropicToMmspRequest(parsedBody, pluginOptions)

            const reqHeaders = {
              "content-type": "application/json",
              accept: "text/event-stream",
            }
            if (targetKey) {
              reqHeaders.authorization = `Bearer ${targetKey}`
            }

            const upstreamRes = await fetch(`${targetBaseUrl}/stream`, {
              method: "POST",
              headers: reqHeaders,
              body: JSON.stringify(mmspPayload),
              signal: init?.signal,
            })

            if (!upstreamRes.ok) {
              const errText = await upstreamRes.text().catch(() => "")
              let errMessage = errText || `MMSP upstream returned HTTP ${upstreamRes.status}`
              let errType = "api_error"
              try {
                const errJson = JSON.parse(errText)
                if (errJson?.error?.message) errMessage = errJson.error.message
                else if (typeof errJson?.message === "string") errMessage = errJson.message
                if (errJson?.error?.type) errType = errJson.error.type
              } catch {}

              if (isOpenAiChat) {
                return new Response(
                  JSON.stringify({
                    error: {
                      message: errMessage,
                      type: errType,
                      code: upstreamRes.status,
                    },
                  }),
                  {
                    status: upstreamRes.status,
                    headers: { "content-type": "application/json" },
                  },
                )
              }
              return new Response(
                JSON.stringify({
                  type: "error",
                  error: {
                    type: errType,
                    message: errMessage,
                  },
                }),
                {
                  status: upstreamRes.status,
                  headers: { "content-type": "application/json" },
                },
              )
            }

            if (!upstreamRes.body) {
              return new Response(
                JSON.stringify({
                  type: "error",
                  error: { type: "api_error", message: "Empty response stream from MMSP server" },
                }),
                { status: 502, headers: { "content-type": "application/json" } },
              )
            }

            const modelName = parsedBody.model || mmspPayload.model

            if (isStream) {
              const sseStream = isOpenAiChat
                ? createOpenAiSseStreamFromMmsp(upstreamRes.body, modelName)
                : createAnthropicSseStreamFromMmsp(upstreamRes.body, modelName)
              return new Response(sseStream, {
                status: 200,
                headers: {
                  "content-type": "text/event-stream; charset=utf-8",
                  "cache-control": "no-cache",
                },
              })
            }

            // Non-streaming caller: aggregate the MMSP SSE stream into a single JSON response
            try {
              const jsonResult = isOpenAiChat
                ? await collectOpenAiJsonFromMmsp(upstreamRes.body, modelName)
                : await collectAnthropicJsonFromMmsp(upstreamRes.body, modelName)
              return new Response(JSON.stringify(jsonResult), {
                status: 200,
                headers: { "content-type": "application/json; charset=utf-8" },
              })
            } catch (err) {
              const status = Number(err?.status) >= 400 ? Number(err.status) : 400
              return new Response(
                JSON.stringify({
                  type: "error",
                  error: {
                    type: err?.type || "api_error",
                    message: err?.message ?? String(err),
                  },
                }),
                { status, headers: { "content-type": "application/json" } },
              )
            }
          },
        }
      },
    },
  }
}

export default MmspProviderPlugin
