import { GroqResponse, AIProvider } from "../types";
import { getGroqApiKeys } from "../config/groqKeys";
import { StepTiming, toIsoUtc, calculateTE } from "../utils/evaluation";

export interface InstructionGenerationResult {
	text: string;
	provider: AIProvider;
	model: string;
	taskStartMs: number;
	taskEndMs: number;
	taskStartTime: string | null;
	taskEndTime: string | null;
	stepTimings: Record<number, StepTiming>;
}

export type ObjActSeqProviderId =
	| "groq"
	| "openrouter"
	| "gemini"
	| "cloudflare"
	| "cohere";

const GROQ_MODEL = "openai/gpt-oss-120b";

// Verified against OpenRouter /api/v1/models:
// - nvidia/nemotron-3.5-lightning:free  (AVAILABLE — primary)
// - recursive/flint-v1.1:free           (AVAILABLE — first fallback)
// - qwen/qwen3-4b:free                  (NOT AVAILABLE — excluded)
// - deepseek/deepseek-r1-0528:free      (NOT AVAILABLE — excluded)
// - openrouter/free                     (REMOVED from primary selection)
const OPENROUTER_FALLBACK_MODELS = [
	"nvidia/nemotron-3.5-lightning:free",
	"recursive/flint-v1.1:free",
];

// Verified live against Google AI Studio /v1beta/models:
// - gemini-3-flash-preview  (AVAILABLE — primary, ~2.5s estimate / ~8.9s full ISAA)
// - gemini-3.5-flash-lite   (AVAILABLE — first fallback, ~5.5s)
// - gemini-3.1-flash-lite   (AVAILABLE — second fallback, ~7.2s)
// - gemini-2.5-flash / 2.5-flash-lite returned HTTP 404 on this project
const GEMINI_FALLBACK_MODELS = [
	"gemini-3-flash-preview",
	"gemini-3.5-flash-lite",
	"gemini-3.1-flash-lite",
];

/**
 * Validates that an LLM response contains structured steps plus non-empty
 * Actions and Objects coverage before accepting it.
 */
const validateResponseActionsAndObjects = (
	content: string,
	actions: string,
	objects: string
): { valid: boolean; reason: string } => {
	const text = content.trim();
	if (!text) {
		return { valid: false, reason: "Empty response content" };
	}

	const lower = text.toLowerCase();

	// Require at least one structured numbered step
	const hasNumberedStep = /(?:^|\n)\s*(?:step\s+)?\d+[.):]\s+\S+/i.test(text);
	if (!hasNumberedStep) {
		return { valid: false, reason: "Response missing numbered instruction steps" };
	}

	// Tokenize expected actions & objects (split on commas, newlines, slashes)
	const toTokens = (raw: string): string[] =>
		(raw || "")
			.split(/[,;\n/|]+/)
			.map((t) => t.trim().toLowerCase())
			.filter((t) => t.length >= 2 && t !== "none" && t !== "n/a");

	const expectedActions = toTokens(actions);
	const expectedObjects = toTokens(objects);

	// Check Actions coverage (match token or root prefix of 4+ chars, e.g. "gather" / "gathered")
	if (expectedActions.length > 0) {
		const actionMatched = expectedActions.some((act) => {
			const stem = act.length >= 5 ? act.slice(0, 4) : act;
			return lower.includes(act) || lower.includes(stem);
		});
		if (!actionMatched) {
			return {
				valid: false,
				reason: `Response does not reference required Actions (${expectedActions.join(", ")})`,
			};
		}
	}

	// Check Objects coverage (match token in response or non-empty Objects Involved column)
	if (expectedObjects.length > 0) {
		const objectMatched = expectedObjects.some((obj) => {
			const normalizedObj = obj.replace(/_/g, " ");
			const stem = normalizedObj.length >= 5 ? normalizedObj.slice(0, 4) : normalizedObj;
			return (
				lower.includes(obj) ||
				lower.includes(normalizedObj) ||
				lower.includes(stem)
			);
		});
		if (!objectMatched) {
			return {
				valid: false,
				reason: `Response does not reference required Objects (${expectedObjects.join(", ")})`,
			};
		}
	}

	// Ensure dependency table (if present) has non-empty Objects Involved cells
	const tableLines = text
		.split("\n")
		.map((l) => l.trim())
		.filter(
			(l) =>
				l.startsWith("|") &&
				!/^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(l) &&
				!/\|\s*step\s*\|/i.test(l)
		);
	if (tableLines.length > 0) {
		const hasObjectsCell = tableLines.some((row) => {
			const cols = row
				.split("|")
				.map((c) => c.trim())
				.filter(Boolean);
			return cols.length >= 3 && cols[2].length > 0 && cols[2] !== "—";
		});
		if (!hasObjectsCell) {
			return {
				valid: false,
				reason: "Dependency table is missing Objects Involved values",
			};
		}
	}

	return { valid: true, reason: "" };
};

// API Keys (loaded from root .env via vite.config.ts envDir: '..')
const GROQ_KEYS = getGroqApiKeys();

// OpenRouter API Key — Developers can generate their own key here:
// https://openrouter.ai/workspaces/default/keys
const getOpenRouterApiKey = (): string => {
	const key = import.meta.env.VITE_OPENROUTER_API_KEY;
	return typeof key === "string" ? key.trim() : "";
};

// Google Gemini API Key — Developers can create or manage keys here:
// https://aistudio.google.com/api-keys
const getGeminiApiKey = (): string => {
	const key = import.meta.env.VITE_GEMINI_API_KEY;
	return typeof key === "string" ? key.trim() : "";
};

// Verified live against Cohere /v2/chat (CORS ACAO: * enabled):
// - command-a-03-2025   (AVAILABLE — primary, ~5.4s full ISAA, COMPLETE)
// - command-r-08-2024   (AVAILABLE — 1st fallback, ~12.8s full ISAA, COMPLETE)
// - command-r7b-12-2024 (AVAILABLE — 2nd fallback, ~13.7s full ISAA, COMPLETE)
// - command-r-plus-08-2024 timed out after 35s
const COHERE_FALLBACK_MODELS = [
	"command-a-03-2025",
	"command-r-08-2024",
	"command-r7b-12-2024",
];

// Cohere AI API Key — Developers can create or manage Trial/Production keys here:
// https://dashboard.cohere.com/api-keys
// Rate limits (Trial key: 1,000 calls/month, 20 req/min): https://docs.cohere.com/docs/rate-limits
const getCohereConfig = () => {
	const apiKey =
		typeof import.meta.env.VITE_COHERE_API_KEY === "string"
			? import.meta.env.VITE_COHERE_API_KEY.trim()
			: "";
	const preferredModel =
		typeof import.meta.env.VITE_COHERE_MODEL === "string" &&
		import.meta.env.VITE_COHERE_MODEL.trim()
			? import.meta.env.VITE_COHERE_MODEL.trim()
			: COHERE_FALLBACK_MODELS[0];
	return { apiKey, preferredModel };
};

// Cloudflare Workers AI (GLM-4.7-Flash)
// Manage API tokens: https://dash.cloudflare.com/profile/api-tokens
// Model docs: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
const DEFAULT_CLOUDFLARE_MODEL = "@cf/zai-org/glm-4.7-flash";
const getCloudflareConfig = () => {
	const accountId =
		typeof import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID === "string"
			? import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID.trim()
			: "";
	const apiToken =
		typeof import.meta.env.VITE_CLOUDFLARE_API_TOKEN === "string"
			? import.meta.env.VITE_CLOUDFLARE_API_TOKEN.trim()
			: "";
	const model =
		typeof import.meta.env.VITE_CLOUDFLARE_MODEL === "string" &&
		import.meta.env.VITE_CLOUDFLARE_MODEL.trim()
			? import.meta.env.VITE_CLOUDFLARE_MODEL.trim()
			: DEFAULT_CLOUDFLARE_MODEL;
	return { accountId, apiToken, model };
};

const createPrompt = (
	description: string,
	actions: string,
	objects: string
): string => {
	return `You are ISAA AI Agent for structured task sequencing and dependency analysis.
Based on the following task information, generate clean and concise step-by-step instructions following the ISAA Protocol.

Task Description: ${description}
Available Actions: ${actions}
Available Objects: ${objects}

**ISAA Protocol Rules:**
1. Each instruction must specify the action and object(s).
2. For each instruction, state the required and resulting object states.
3. Classify each instruction into one of the ISAA Instruction Types:
   - Simple Instruction: Single action on object(s). (e.g., Fetch Diagnostic Tool)
   - Instruction with Purpose: Action stating a goal or intention. (e.g., Initialize Power Supply if you want to test the circuit)
   - Instruction with Reason: Action stating why it is needed. (e.g., Add lubricant because friction is high)
   - Instruction in Sequence: Two sequential actions using 'then'. (e.g., Power off system then disconnect cable)
   - Exclusive Instruction: Choice between alternative objects or actions using 'or'. (e.g., Use Copper Wire or Fiber Cable)
   - Mandatory Instruction: Both actions must be performed using 'and'. (e.g., Wear safety gear and check power status)
4. Ensure logical consistency across state transitions between consecutive steps.

**CRITICAL OUTPUT FORMAT - STRICTLY FOLLOW THIS FORMAT:**

#### Task Category
[Concise 1-3 word category, e.g., Cooking, Laboratory, Software & IT, Maintenance, Office & Admin]

#### Stepwise Instructions with Classification

1. [Action description]
   Required state: [Object states before step]
   Resulting state: [Object states after step]
   Type: [Instruction Type]
   Dependencies: [Step numbers or "none"]
   Consistency: [Yes/No/N/A]

2. [Action description]
   Required state: [Object states before step]
   Resulting state: [Object states after step]
   Type: [Instruction Type]
   Dependencies: [Step numbers or "none"]
   Consistency: [Yes/No/N/A]

#### Dependency Table

| Step | Depends On | Objects Involved | Classification | Consistency Condition Satisfied? |
|------|------------|------------------|----------------|----------------------------------|
| 1 | None | [Objects] | Simple Instruction | N/A |
| 2 | 1 | [Objects] | Instruction in Sequence | Yes |

#### Final Sequenced Plan

1. [Step 1 description]
2. [Step 2 description]
3. [Step 3 description]

Generate 5 to 8 steps total. Strictly output your answer using the exact section headers and markdown formats shown above.`;
};

/**
 * Tracks start/end timestamps of numbered steps inside the streamed ISAA markdown
 * "#### Stepwise Instructions with Classification" section.
 */
const createMarkdownStepTimer = (requestStartMs: number) => {
	let lineBuffer = "";
	let inStepwiseSection = false;
	let finishedStepwiseSection = false;
	let activeStep: number | null = null;
	let activeStartMs: number | null = null;
	let isFirstStep = true;
	const timings: Record<number, StepTiming> = {};

	const closeActiveStep = (endMs: number) => {
		if (activeStep !== null && activeStartMs !== null) {
			timings[activeStep] = {
				startMs: activeStartMs,
				endMs,
				startTime: toIsoUtc(activeStartMs),
				endTime: toIsoUtc(endMs),
				durationMs: calculateTE(activeStartMs, endMs),
			};
		}
		activeStep = null;
		activeStartMs = null;
	};

	const processLine = (rawLine: string, nowMs: number) => {
		const cleaned = rawLine
			.trim()
			.replace(/^\*+\s*/, "")
			.replace(/\*\*/g, "")
			.trim();
		const lower = cleaned.toLowerCase();

		if (cleaned.startsWith("####")) {
			if (
				lower.includes("stepwise instructions") ||
				(lower.includes("classification") && !lower.includes("dependency"))
			) {
				inStepwiseSection = true;
				finishedStepwiseSection = false;
			} else if (inStepwiseSection) {
				closeActiveStep(nowMs);
				inStepwiseSection = false;
				finishedStepwiseSection = true;
			}
			return;
		}

		if (inStepwiseSection && !finishedStepwiseSection) {
			const stepMatch = cleaned.match(/^(?:step\s+)?(\d+)[.):]\s+/i);
			if (stepMatch) {
				const stepNum = parseInt(stepMatch[1], 10);
				if (Number.isFinite(stepNum) && stepNum > 0) {
					closeActiveStep(nowMs);
					activeStep = stepNum;
					activeStartMs = isFirstStep ? requestStartMs : nowMs;
					isFirstStep = false;
				}
			}
		}
	};

	return {
		feed(delta: string, nowMs: number) {
			lineBuffer += delta;
			const parts = lineBuffer.split("\n");
			lineBuffer = parts.pop() ?? "";
			for (const line of parts) {
				processLine(line, nowMs);
			}
		},
		finalize(endMs: number) {
			if (lineBuffer.trim()) {
				processLine(lineBuffer, endMs);
				lineBuffer = "";
			}
			closeActiveStep(endMs);
			return timings;
		},
	};
};

const generateWithGroq = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	if (GROQ_KEYS.length === 0) {
		throw new Error(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in .env."
		);
	}
	let lastError: Error | null = null;

	for (const key of GROQ_KEYS) {
		const attemptStartMs = Date.now();
		try {
			const response = await fetch(
				"https://api.groq.com/openai/v1/chat/completions",
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${key}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						model: GROQ_MODEL,
						stream: true,
						messages: [
							{
								role: "system",
								content:
									"You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.",
							},
							{
								role: "user",
								content: createPrompt(description, actions, objects),
							},
						],
						max_tokens: 4096,
						temperature: 0.7,
					}),
				}
			);

			if (response.status === 429) {
				console.warn(
					`Groq 429 Rate Limit with key ending in ...${key.slice(-6)}. Trying fallback key...`
				);
				continue;
			}

			if (!response.ok) {
				throw new Error(
					`Groq API error: ${response.status} ${response.statusText}`
				);
			}

			// Handle SSE stream when body reader is available
			if (response.body) {
				const reader = response.body.getReader();
				const decoder = new TextDecoder("utf-8");
				const timer = createMarkdownStepTimer(attemptStartMs);
				let sseBuffer = "";
				let fullText = "";

				const processSseLine = (rawLine: string, nowMs: number) => {
					const line = rawLine.trim();
					if (!line.startsWith("data:")) return;
					const payload = line.slice(5).trim();
					if (!payload || payload === "[DONE]") return;
					try {
						const parsed = JSON.parse(payload);
						const delta = parsed?.choices?.[0]?.delta?.content || "";
						if (delta) {
							fullText += delta;
							timer.feed(delta, nowMs);
						}
					} catch {
						// Ignore partial/non-JSON keepalive lines
					}
				};

				while (true) {
					const { value, done } = await reader.read();
					if (done) break;
					sseBuffer += decoder.decode(value, { stream: true });
					const lines = sseBuffer.split("\n");
					sseBuffer = lines.pop() ?? "";

					const chunkNow = Date.now();
					for (const rawLine of lines) {
						processSseLine(rawLine, chunkNow);
					}
				}

				// Flush trailing UTF-8 bytes and any final SSE line without a newline
				sseBuffer += decoder.decode();
				if (sseBuffer.trim()) {
					processSseLine(sseBuffer, Date.now());
					sseBuffer = "";
				}

				const attemptEndMs = Date.now();
				const stepTimings = timer.finalize(attemptEndMs);
				const trimmed = fullText.trim();
				if (!trimmed) {
					throw new Error("No response from Groq API");
				}
				return {
					text: trimmed,
					provider: "groq",
					model: GROQ_MODEL,
					taskStartMs: attemptStartMs,
					taskEndMs: attemptEndMs,
					taskStartTime: toIsoUtc(attemptStartMs),
					taskEndTime: toIsoUtc(attemptEndMs),
					stepTimings,
				};
			}

			const data: GroqResponse = await response.json();
			const attemptEndMs = Date.now();

			if (!data.choices || data.choices.length === 0) {
				throw new Error("No response from Groq API");
			}

			return {
				text: data.choices[0].message.content.trim(),
				provider: "groq",
				model: GROQ_MODEL,
				taskStartMs: attemptStartMs,
				taskEndMs: attemptEndMs,
				taskStartTime: toIsoUtc(attemptStartMs),
				taskEndTime: toIsoUtc(attemptEndMs),
				stepTimings: {},
			};
		} catch (error) {
			lastError = error instanceof Error ? error : new Error(String(error));
		}
	}

	throw lastError || new Error("Failed to generate instructions with Groq");
};

/**
 * Generates instructions using OpenRouter API with SSE streaming for real per-step timings.
 * Endpoint: https://openrouter.ai/api/v1/chat/completions
 * Developers can create or manage API keys at:
 * https://openrouter.ai/workspaces/default/keys
 */
const generateWithOpenRouter = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const apiKey = getOpenRouterApiKey();
	if (!apiKey) {
		throw new Error(
			"No OpenRouter API key configured. Set VITE_OPENROUTER_API_KEY in .env (get a key at https://openrouter.ai/workspaces/default/keys)."
		);
	}

	const siteUrl =
		typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";

	const headers: Record<string, string> = {
		Authorization: `Bearer ${apiKey}`,
		"HTTP-Referer": siteUrl,
		"X-Title": "Instruction Sequencing AI Agent - ISAA",
		"Content-Type": "application/json",
	};

	const messages = [
		{
			role: "system",
			content:
				"You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.",
		},
		{
			role: "user",
			content: createPrompt(description, actions, objects),
		},
	];

	const baseBody = {
		messages,
		max_tokens: 2048,
		temperature: 0.5,
	};

	let lastErrorMsg = "";

	for (const candidateModel of OPENROUTER_FALLBACK_MODELS) {
		const modelStartMs = Date.now();
		let actualModel = candidateModel;

		const isNemotronLightning = candidateModel === "nvidia/nemotron-3.5-lightning:free";
		const timeoutMs = isNemotronLightning ? 30000 : 25000;
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		// Verified live: nvidia/nemotron-3.5-lightning:free returns full ISAA output in ~16s
		// when reasoning is disabled; without it, reasoning consumes tokens & stalls ~97s.
		// recursive/flint-v1.1:free mandates reasoning, so omit the flag for that endpoint.
		const requestPayload: Record<string, unknown> = {
			...baseBody,
			model: candidateModel,
			stream: false,
		};
		if (isNemotronLightning) {
			requestPayload.reasoning = { enabled: false };
		}

		try {
			const response = await fetch(
				"https://openrouter.ai/api/v1/chat/completions",
				{
					method: "POST",
					headers,
					signal: controller.signal,
					body: JSON.stringify(requestPayload),
				}
			);

			if (!response.ok) {
				clearTimeout(timeoutId);
				const errText = await response.text().catch(() => "");
				const isRetryable = response.status === 429 || response.status >= 500;
				lastErrorMsg = `OpenRouter (${candidateModel}): HTTP ${response.status} ${response.statusText}${
					errText ? ` — ${errText.slice(0, 120)}` : ""
				}`;
				console.warn(
					lastErrorMsg,
					isRetryable ? "Switching to fallback model..." : "Trying next model..."
				);
				continue;
			}

			// Safely parse JSON (switch to next model on invalid JSON)
			const rawResponseText = await response.text();
			clearTimeout(timeoutId);

			let data: any = null;
			try {
				data = JSON.parse(rawResponseText);
			} catch {
				lastErrorMsg = `OpenRouter (${candidateModel}) returned invalid JSON`;
				console.warn(lastErrorMsg, "Switching to fallback model...");
				continue;
			}

			if (data?.model && typeof data.model === "string") {
				actualModel = data.model;
			}
			if (data?.error?.message) {
				lastErrorMsg = `OpenRouter (${actualModel}): ${data.error.message}`;
				console.warn(lastErrorMsg, "Switching to fallback model...");
				continue;
			}

			const content =
				typeof data?.choices?.[0]?.message?.content === "string"
					? data.choices[0].message.content.trim()
					: "";

			if (!content) {
				lastErrorMsg = `OpenRouter (${actualModel}) returned empty content`;
				console.warn(lastErrorMsg, "Switching to fallback model...");
				continue;
			}

			// Validate Actions and Objects before accepting the response
			const validation = validateResponseActionsAndObjects(
				content,
				actions,
				objects
			);
			if (!validation.valid) {
				lastErrorMsg = `OpenRouter (${actualModel}) validation failed: ${validation.reason}`;
				console.warn(lastErrorMsg, "Switching to fallback model...");
				continue;
			}

			const modelEndMs = Date.now();
			return {
				text: content,
				provider: "openrouter",
				model: actualModel,
				taskStartMs: modelStartMs,
				taskEndMs: modelEndMs,
				taskStartTime: toIsoUtc(modelStartMs),
				taskEndTime: toIsoUtc(modelEndMs),
				stepTimings: {},
			};
		} catch (err) {
			clearTimeout(timeoutId);
			const isTimeout = err instanceof DOMException && err.name === "AbortError";
			lastErrorMsg = isTimeout
				? `OpenRouter (${candidateModel}) timed out after ${timeoutMs / 1000}s`
				: `OpenRouter (${candidateModel}): ${
						err instanceof Error ? err.message : String(err)
				  }`;
			console.warn(lastErrorMsg, "Trying next free model...");
		}
	}

	throw new Error(
		lastErrorMsg ||
			"All OpenRouter free models were unavailable or rate-limited (free tier allows 50 requests/day). Please try again shortly."
	);
};

/**
 * Extracts non-thought text content from a Gemini generateContent JSON payload.
 */
const extractGeminiText = (data: any): string => {
	const parts = data?.candidates?.[0]?.content?.parts;
	if (!Array.isArray(parts)) return "";
	return parts
		.filter((p: any) => p && typeof p.text === "string" && !p.thought)
		.map((p: any) => p.text)
		.join("")
		.trim();
};

/**
 * Generates instructions using Google Gemini API with automatic model fallback.
 * Developers can create or manage API keys at:
 * https://aistudio.google.com/api-keys
 */
const generateWithGemini = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const apiKey = getGeminiApiKey();
	if (!apiKey) {
		throw new Error(
			"No Gemini API key configured. Set VITE_GEMINI_API_KEY in .env (get a key at https://aistudio.google.com/api-keys)."
		);
	}

	const systemInstruction =
		"You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.";
	const userPrompt = createPrompt(description, actions, objects);
	let lastErrorMsg = "";

	for (const candidateModel of GEMINI_FALLBACK_MODELS) {
		const modelStartMs = Date.now();
		const timeoutMs = 35000;
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		// Verified live: gemini-3-flash-preview uses internal thinking tokens and
		// truncates at maxOutputTokens=2048 unless thinkingLevel="minimal" is set.
		// With thinkingLevel="minimal" and 4096 max tokens it completes in ~4.3s (STOP).
		// flash-lite models reject thinkingConfig, so omit it for fallback endpoints.
		const generationConfig: Record<string, unknown> = {
			maxOutputTokens: 4096,
			temperature: 0.5,
		};
		if (candidateModel === "gemini-3-flash-preview") {
			generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
		}

		try {
			const response = await fetch(
				`https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(
					apiKey
				)}`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					signal: controller.signal,
					body: JSON.stringify({
						systemInstruction: {
							parts: [{ text: systemInstruction }],
						},
						contents: [
							{
								role: "user",
								parts: [{ text: userPrompt }],
							},
						],
						generationConfig,
					}),
				}
			);

			if (!response.ok) {
				clearTimeout(timeoutId);
				const errText = await response.text().catch(() => "");
				lastErrorMsg = `Gemini (${candidateModel}): HTTP ${response.status} ${response.statusText}${
					errText ? ` — ${errText.slice(0, 120)}` : ""
				}`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const rawText = await response.text();
			clearTimeout(timeoutId);

			let data: any = null;
			try {
				data = JSON.parse(rawText);
			} catch {
				lastErrorMsg = `Gemini (${candidateModel}) returned invalid JSON`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			if (data?.error?.message) {
				lastErrorMsg = `Gemini (${candidateModel}): ${data.error.message}`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const finishReason = data?.candidates?.[0]?.finishReason;
			if (finishReason === "MAX_TOKENS") {
				lastErrorMsg = `Gemini (${candidateModel}) truncated output (MAX_TOKENS)`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const content = extractGeminiText(data);
			if (!content) {
				lastErrorMsg = `Gemini (${candidateModel}) returned empty content`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const lowerContent = content.toLowerCase();
			if (
				!lowerContent.includes("dependency table") ||
				!lowerContent.includes("resulting state") ||
				!lowerContent.includes("type:")
			) {
				lastErrorMsg = `Gemini (${candidateModel}) returned incomplete ISAA sections`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const validation = validateResponseActionsAndObjects(
				content,
				actions,
				objects
			);
			if (!validation.valid) {
				lastErrorMsg = `Gemini (${candidateModel}) validation failed: ${validation.reason}`;
				console.warn(lastErrorMsg, "Switching to fallback Gemini model...");
				continue;
			}

			const modelEndMs = Date.now();
			return {
				text: content,
				provider: "gemini",
				model: candidateModel,
				taskStartMs: modelStartMs,
				taskEndMs: modelEndMs,
				taskStartTime: toIsoUtc(modelStartMs),
				taskEndTime: toIsoUtc(modelEndMs),
				stepTimings: {},
			};
		} catch (err) {
			clearTimeout(timeoutId);
			const isTimeout = err instanceof DOMException && err.name === "AbortError";
			lastErrorMsg = isTimeout
				? `Gemini (${candidateModel}) timed out after ${timeoutMs / 1000}s`
				: `Gemini (${candidateModel}): ${
						err instanceof Error ? err.message : String(err)
				  }`;
			console.warn(lastErrorMsg, "Trying next Gemini model...");
		}
	}

	throw new Error(
		lastErrorMsg ||
			"All Gemini models were unavailable or rate-limited. Please try again shortly."
	);
};

/**
 * Generates instructions using Cloudflare Workers AI (@cf/zai-org/glm-4.7-flash)
 * via the OpenAI-compatible /ai/v1/chat/completions endpoint.
 * Routed through Vite dev proxy (/api/cloudflare-ai) to prevent CORS 405 errors.
 * Manage API tokens: https://dash.cloudflare.com/profile/api-tokens
 * Model docs: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
 */
const generateWithCloudflare = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const { accountId, apiToken, model } = getCloudflareConfig();
	if (!accountId || !apiToken) {
		throw new Error(
			"Cloudflare Workers AI credentials missing. Set VITE_CLOUDFLARE_ACCOUNT_ID and VITE_CLOUDFLARE_API_TOKEN in .env (https://dash.cloudflare.com/profile/api-tokens)."
		);
	}

	const modelStartMs = Date.now();
	const timeoutMs = 40000;
	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(
			`/api/cloudflare-ai/accounts/${encodeURIComponent(
				accountId
			)}/ai/v1/chat/completions`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${apiToken}`,
					"Content-Type": "application/json",
				},
				signal: controller.signal,
				body: JSON.stringify({
					model,
					stream: false,
					max_tokens: 3000,
					temperature: 0.5,
					// Verified live: disabling thinking on GLM-4.7-Flash drops latency
					// from ~40s (empty output, finish=length) to ~5.7s (full ISAA output).
					chat_template_kwargs: { enable_thinking: false },
					messages: [
						{
							role: "system",
							content:
								"You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.",
						},
						{
							role: "user",
							content: createPrompt(description, actions, objects),
						},
					],
				}),
			}
		);

		if (!response.ok) {
			clearTimeout(timeoutId);
			const errText = await response.text().catch(() => "");
			throw new Error(
				`Cloudflare (${model}): HTTP ${response.status} ${response.statusText}${
					errText ? ` — ${errText.slice(0, 160)}` : ""
				}`
			);
		}

		const rawText = await response.text();
		clearTimeout(timeoutId);

		let data: any = null;
		try {
			data = JSON.parse(rawText);
		} catch {
			throw new Error(`Cloudflare (${model}) returned invalid JSON`);
		}

		if (data?.error?.message) {
			throw new Error(`Cloudflare (${model}): ${data.error.message}`);
		}
		if (data?.success === false && Array.isArray(data?.errors) && data.errors[0]?.message) {
			throw new Error(`Cloudflare (${model}): ${data.errors[0].message}`);
		}

		const choice = data?.choices?.[0];
		if (choice?.finish_reason === "length") {
			throw new Error(`Cloudflare (${model}) truncated output (length limit)`);
		}

		const content =
			typeof choice?.message?.content === "string"
				? choice.message.content.trim()
				: "";

		if (!content) {
			throw new Error(`Cloudflare (${model}) returned empty content`);
		}

		const validation = validateResponseActionsAndObjects(
			content,
			actions,
			objects
		);
		if (!validation.valid) {
			throw new Error(
				`Cloudflare (${model}) validation failed: ${validation.reason}`
			);
		}

		const modelEndMs = Date.now();
		return {
			text: content,
			provider: "cloudflare" as AIProvider,
			model: typeof data?.model === "string" && data.model ? data.model : model,
			taskStartMs: modelStartMs,
			taskEndMs: modelEndMs,
			taskStartTime: toIsoUtc(modelStartMs),
			taskEndTime: toIsoUtc(modelEndMs),
			stepTimings: {},
		};
	} catch (err) {
		clearTimeout(timeoutId);
		const isTimeout = err instanceof DOMException && err.name === "AbortError";
		if (isTimeout) {
			throw new Error(
				`Cloudflare (${model}) timed out after ${timeoutMs / 1000}s`
			);
		}
		throw err instanceof Error ? err : new Error(String(err));
	}
};

/**
 * Generates instructions using Cohere Chat API v2 (https://api.cohere.com/v2/chat).
 * Developers can create or manage API keys at:
 * https://dashboard.cohere.com/api-keys
 * Rate limits: https://docs.cohere.com/docs/rate-limits
 */
const generateWithCohere = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const { apiKey, preferredModel } = getCohereConfig();
	if (!apiKey) {
		throw new Error(
			"No Cohere API key configured. Set VITE_COHERE_API_KEY in .env (create a key at https://dashboard.cohere.com/api-keys)."
		);
	}

	const models = Array.from(
		new Set([preferredModel, ...COHERE_FALLBACK_MODELS])
	);
	let lastErrorMsg = "";

	for (const candidateModel of models) {
		const modelStartMs = Date.now();
		const timeoutMs = 35000;
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const response = await fetch("https://api.cohere.com/v2/chat", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${apiKey}`,
					"Content-Type": "application/json",
				},
				signal: controller.signal,
				body: JSON.stringify({
					model: candidateModel,
					max_tokens: 2048,
					temperature: 0.5,
					messages: [
						{
							role: "system",
							content:
								"You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.",
						},
						{
							role: "user",
							content: createPrompt(description, actions, objects),
						},
					],
				}),
			});

			if (!response.ok) {
				clearTimeout(timeoutId);
				const errText = await response.text().catch(() => "");
				lastErrorMsg = `Cohere (${candidateModel}): HTTP ${response.status} ${response.statusText}${
					errText ? ` — ${errText.slice(0, 140)}` : ""
				}`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			const rawText = await response.text();
			clearTimeout(timeoutId);

			let data: any = null;
			try {
				data = JSON.parse(rawText);
			} catch {
				lastErrorMsg = `Cohere (${candidateModel}) returned invalid JSON`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			if (data?.finish_reason === "MAX_TOKENS") {
				lastErrorMsg = `Cohere (${candidateModel}) truncated output (MAX_TOKENS)`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			const parts = data?.message?.content;
			const content = Array.isArray(parts)
				? parts
						.filter((p: any) => p && typeof p.text === "string" && p.type === "text")
						.map((p: any) => p.text)
						.join("")
						.trim()
				: "";

			if (!content) {
				lastErrorMsg = `Cohere (${candidateModel}) returned empty content`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			const lowerContent = content.toLowerCase();
			if (
				!lowerContent.includes("dependency table") ||
				!lowerContent.includes("resulting state") ||
				!lowerContent.includes("type:")
			) {
				lastErrorMsg = `Cohere (${candidateModel}) returned incomplete ISAA sections`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			const validation = validateResponseActionsAndObjects(
				content,
				actions,
				objects
			);
			if (!validation.valid) {
				lastErrorMsg = `Cohere (${candidateModel}) validation failed: ${validation.reason}`;
				console.warn(lastErrorMsg, "Trying next Cohere model...");
				continue;
			}

			const modelEndMs = Date.now();
			return {
				text: content,
				provider: "cohere",
				model: candidateModel,
				taskStartMs: modelStartMs,
				taskEndMs: modelEndMs,
				taskStartTime: toIsoUtc(modelStartMs),
				taskEndTime: toIsoUtc(modelEndMs),
				stepTimings: {},
			};
		} catch (err) {
			clearTimeout(timeoutId);
			const isTimeout = err instanceof DOMException && err.name === "AbortError";
			lastErrorMsg = isTimeout
				? `Cohere (${candidateModel}) timed out after ${timeoutMs / 1000}s`
				: `Cohere (${candidateModel}): ${
						err instanceof Error ? err.message : String(err)
				  }`;
			console.warn(lastErrorMsg, "Trying next Cohere model...");
		}
	}

	throw new Error(
		lastErrorMsg ||
			"All Cohere models were unavailable or rate-limited. Please try again shortly."
	);
};

export interface DurationEstimateResult {
	estimate: string;
	providerLabel: string;
	model: string;
}

/**
 * Estimates realistic human completion time for the task (e.g., "10-15 minutes"),
 * with automatic fallback across Groq → Gemini → OpenRouter so it always populates.
 */
export const generateDurationEstimateWithMeta = async (
	description: string,
	actions: string,
	objects: string
): Promise<DurationEstimateResult> => {
	const prompt = `Based on the following task information, provide a realistic human estimated duration for completing this task in real life:

Description: ${description}
Actions: ${actions}
Objects: ${objects}

Respond with ONLY a short time estimate (e.g., "5-10 minutes", "30-45 minutes", "1-2 hours"). No explanation.`;

	const errors: string[] = [];

	// 1. Try Groq (with sufficient max_tokens so reasoning models don't return empty text)
	for (const key of GROQ_KEYS) {
		try {
			const response = await fetch(
				"https://api.groq.com/openai/v1/chat/completions",
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${key}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						model: GROQ_MODEL,
						messages: [
							{
								role: "system",
								content:
									"Provide ONLY a concise realistic human time estimate (e.g., '10-15 minutes').",
							},
							{ role: "user", content: prompt },
						],
						max_tokens: 512,
						reasoning_effort: "low",
						temperature: 0.2,
					}),
				}
			);

			if (response.status === 429) {
				errors.push("Groq 429 rate limit");
				continue;
			}
			if (!response.ok) {
				errors.push(`Groq HTTP ${response.status}`);
				continue;
			}

			const data: GroqResponse = await response.json();
			const text = (data?.choices?.[0]?.message?.content || "")
				.replace(/\u2011/g, "-")
				.replace(/\u202f/g, " ")
				.replace(/^\*+|\*+$/g, "")
				.trim();
			if (text) {
				return { estimate: text, providerLabel: "Groq", model: GROQ_MODEL };
			}
			errors.push("Groq returned empty estimate");
		} catch (error) {
			errors.push(
				`Groq: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	// 2. Fallback to Gemini
	const geminiKey = getGeminiApiKey();
	if (geminiKey) {
		for (const candidateModel of GEMINI_FALLBACK_MODELS.slice(0, 2)) {
			try {
				const controller = new AbortController();
				const timeoutId = setTimeout(() => controller.abort(), 15000);
				const response = await fetch(
					`https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(
						geminiKey
					)}`,
					{
						method: "POST",
						headers: { "Content-Type": "application/json" },
						signal: controller.signal,
						body: JSON.stringify({
							contents: [{ role: "user", parts: [{ text: prompt }] }],
							generationConfig: {
								maxOutputTokens: 200,
								temperature: 0.2,
							},
						}),
					}
				);
				clearTimeout(timeoutId);
				if (!response.ok) {
					errors.push(`Gemini (${candidateModel}) HTTP ${response.status}`);
					continue;
				}
				const data = await response.json();
				const text = extractGeminiText(data)
					.replace(/\u2011/g, "-")
					.replace(/\u202f/g, " ")
					.trim();
				if (text) {
					return {
						estimate: text,
						providerLabel: "Gemini",
						model: candidateModel,
					};
				}
				errors.push(`Gemini (${candidateModel}) returned empty estimate`);
			} catch (error) {
				errors.push(
					`Gemini (${candidateModel}): ${
						error instanceof Error ? error.message : String(error)
					}`
				);
			}
		}
	}

	// 3. Fallback to OpenRouter primary model
	const orKey = getOpenRouterApiKey();
	if (orKey) {
		const siteUrl =
			typeof window !== "undefined"
				? window.location.origin
				: "http://localhost:5173";
		try {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 20000);
			const model = OPENROUTER_FALLBACK_MODELS[0];
			const response = await fetch(
				"https://openrouter.ai/api/v1/chat/completions",
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${orKey}`,
						"HTTP-Referer": siteUrl,
						"X-Title": "Instruction Sequencing AI Agent - ISAA",
						"Content-Type": "application/json",
					},
					signal: controller.signal,
					body: JSON.stringify({
						model,
						stream: false,
						reasoning: { enabled: false },
						messages: [
							{
								role: "system",
								content:
									"Provide ONLY a concise realistic human time estimate (e.g., '10-15 minutes').",
							},
							{ role: "user", content: prompt },
						],
						max_tokens: 120,
						temperature: 0.2,
					}),
				}
			);
			clearTimeout(timeoutId);
			if (response.ok) {
				const data = await response.json();
				const text =
					typeof data?.choices?.[0]?.message?.content === "string"
						? data.choices[0].message.content.trim()
						: "";
				if (text) {
					return {
						estimate: text,
						providerLabel: "OpenRouter",
						model: data?.model || model,
					};
				}
			}
			errors.push(`OpenRouter HTTP ${response.status}`);
		} catch (error) {
			errors.push(
				`OpenRouter: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	throw new Error(
		errors.length > 0
			? `Failed to estimate duration (${errors.join("; ")})`
			: "No AI API keys configured for duration estimation."
	);
};

export const generateDurationEstimate = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	const result = await generateDurationEstimateWithMeta(
		description,
		actions,
		objects
	);
	return result.estimate;
};

export const generateInstructionsWithTiming = async (
	description: string,
	actions: string,
	objects: string,
	provider: AIProvider = "groq"
): Promise<InstructionGenerationResult> => {
	try {
		switch (provider) {
			case "groq":
				return await generateWithGroq(description, actions, objects);
			case "openrouter":
				return await generateWithOpenRouter(description, actions, objects);
			case "gemini":
				return await generateWithGemini(description, actions, objects);
			case "cloudflare":
				return await generateWithCloudflare(description, actions, objects);
			case "cohere":
				return await generateWithCohere(description, actions, objects);
			default:
				throw new Error(
					`Unsupported AI provider for ObjActSeq: ${provider}. Choose Groq, OpenRouter, Gemini, Cloudflare, or Cohere.`
				);
		}
	} catch (error) {
		console.error(`Error generating instructions with ${provider}:`, error);
		throw new Error(
			error instanceof Error
				? `Failed to generate instructions using ${provider}: ${error.message}`
				: `Failed to generate instructions using ${provider}`
		);
	}
};

export const generateInstructions = async (
	description: string,
	actions: string,
	objects: string,
	provider: AIProvider = "groq"
): Promise<string> => {
	const result = await generateInstructionsWithTiming(
		description,
		actions,
		objects,
		provider
	);
	return result.text;
};

// ObjActSeq supports Groq, OpenRouter, Google Gemini, Cloudflare Workers AI, and Cohere.
// OpenRouter API Keys: https://openrouter.ai/workspaces/default/keys
// Google Gemini API Keys: https://aistudio.google.com/api-keys
// Cloudflare API Tokens: https://dash.cloudflare.com/profile/api-tokens
// GLM-4.7-Flash Docs: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
// Cohere API Keys: https://dashboard.cohere.com/api-keys
// Cohere Rate Limits: https://docs.cohere.com/docs/rate-limits
export const AI_PROVIDERS = [
	{
		id: "groq" as ObjActSeqProviderId,
		name: "Groq",
		description: "openai/gpt-oss-120b • Fast inference",
	},
	{
		id: "gemini" as ObjActSeqProviderId,
		name: "Gemini",
		description: "gemini-3-flash-preview • Flash-Lite fallbacks",
	},
	{
		id: "cloudflare" as ObjActSeqProviderId,
		name: "Cloudflare",
		description: "@cf/zai-org/glm-4.7-flash • Workers AI",
	},
	{
		id: "cohere" as ObjActSeqProviderId,
		name: "Cohere",
		description: "command-a-03-2025 • Command R & R7B fallbacks",
	},
	{
		id: "openrouter" as ObjActSeqProviderId,
		name: "OpenRouter",
		description: "nvidia/nemotron-3.5-lightning:free • Flint v1.1 fallback",
	},
];
