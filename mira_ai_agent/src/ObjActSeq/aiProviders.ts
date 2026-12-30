/**
 * ============================================================================
 * ObjActSeq Multi-Provider AI Configuration — Developer Environment Guide
 * ============================================================================
 * Vite loads `.env` from the REPOSITORY ROOT (`envDir: '..'` in vite.config.ts).
 * On Vercel, add all variables below with the EXACT `VITE_` prefix under
 * Project Settings -> Environment Variables, then click Redeploy.
 *
 * All 5 providers support automatic Primary -> Secondary key failover and
 * reset the execution timer to 0 on retry so timings reflect only the
 * winning attempt.
 *
 * Required / Supported Variables (see `.env.example` for template):
 *  1. Groq (openai/gpt-oss-120b) — https://console.groq.com/keys
 *     - VITE_GROQ_API_KEY_PRIMARY         (Groq API key, `gsk_...`)
 *     - VITE_GROQ_API_KEY_SECONDARY       (Optional backup Groq API key)
 *
 *  2. Google Gemini (gemini-3-flash-preview) — https://aistudio.google.com/api-keys
 *     - VITE_GEMINI_API_KEY               (Google AI Studio API key)
 *     - VITE_GEMINI_API_KEY_SECONDARY     (Optional backup Gemini API key)
 *
 *  3. Cloudflare Workers AI (@cf/zai-org/glm-4.7-flash)
 *     Tokens: https://dash.cloudflare.com/profile/api-tokens
 *     Docs  : https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
 *     - VITE_CLOUDFLARE_ACCOUNT_ID        (32-char Cloudflare Account ID)
 *     - VITE_CLOUDFLARE_API_TOKEN         (Workers AI API token, `cfut_...`)
 *     - VITE_CLOUDFLARE_ACCOUNT_ID_SECONDARY (Optional backup Account ID)
 *     - VITE_CLOUDFLARE_API_TOKEN_SECONDARY  (Optional backup API token)
 *     - VITE_CLOUDFLARE_MODEL             (Default: @cf/zai-org/glm-4.7-flash)
 *     Note: Routed via `/api/cloudflare-ai` proxy (vite.config.ts / vercel.json).
 *
 *  4. Cohere (command-a-03-2025) — https://dashboard.cohere.com/api-keys
 *     Limits: https://docs.cohere.com/docs/rate-limits (Trial: 1k/mo, 20/min)
 *     - VITE_COHERE_API_KEY               (Cohere Trial/Production API key)
 *     - VITE_COHERE_API_KEY_SECONDARY     (Optional backup Cohere API key)
 *     - VITE_COHERE_MODEL                 (Default: command-a-03-2025)
 *
 *  5. OpenRouter (nvidia/nemotron-3.5-lightning:free)
 *     Portal: https://openrouter.ai/workspaces/default/keys
 *     - VITE_OPENROUTER_API_KEY           (OpenRouter key, `sk-or-v1-...`)
 *     - VITE_OPENROUTER_API_KEY_SECONDARY (Backup key from a 2nd account;
 *                                          free 50 req/day quota is per account)
 * ============================================================================
 */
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

// Helper: tries Primary key first, automatically falls back to Secondary key(s)
// before reporting FAILED. Works identically across all 5 providers.
const uniqueNonEmptyKeys = (candidates: Array<unknown>): string[] =>
	Array.from(
		new Set(
			candidates
				.map((k) => (typeof k === "string" ? k.trim() : ""))
				.filter(Boolean)
		)
	);

const runWithKeyFallback = async <T>(
	keys: string[],
	fn: (apiKey: string) => Promise<T>,
	providerName: string
): Promise<T> => {
	let lastErr: Error | null = null;
	for (let i = 0; i < keys.length; i++) {
		try {
			return await fn(keys[i]);
		} catch (err) {
			lastErr = err instanceof Error ? err : new Error(String(err));
			if (i < keys.length - 1) {
				console.warn(
					`${providerName} key #${i + 1} failed (${lastErr.message}). Trying backup key #${i + 2}...`
				);
			}
		}
	}
	throw lastErr || new Error(`All configured ${providerName} API keys failed.`);
};

// OpenRouter API Keys — Developers can generate their own key here:
// https://openrouter.ai/workspaces/default/keys
const getOpenRouterApiKeys = (): string[] =>
	uniqueNonEmptyKeys([
		import.meta.env.VITE_OPENROUTER_API_KEY,
		import.meta.env.VITE_OPENROUTER_API_KEY_SECONDARY,
	]);
const getOpenRouterApiKey = (): string => getOpenRouterApiKeys()[0] || "";

// Google Gemini API Keys — Developers can create or manage keys here:
// https://aistudio.google.com/api-keys
const getGeminiApiKeys = (): string[] =>
	uniqueNonEmptyKeys([
		import.meta.env.VITE_GEMINI_API_KEY,
		import.meta.env.VITE_GEMINI_API_KEY_SECONDARY,
	]);
const getGeminiApiKey = (): string => getGeminiApiKeys()[0] || "";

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

// Cohere AI API Keys — Developers can create or manage Trial/Production keys here:
// https://dashboard.cohere.com/api-keys
// Rate limits (Trial key: 1,000 calls/month, 20 req/min): https://docs.cohere.com/docs/rate-limits
const getCohereApiKeys = (): string[] =>
	uniqueNonEmptyKeys([
		import.meta.env.VITE_COHERE_API_KEY,
		import.meta.env.VITE_COHERE_API_KEY_SECONDARY,
	]);
const getCohereConfig = () => {
	const apiKey = getCohereApiKeys()[0] || "";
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
const getCloudflareConfigs = () => {
	const model =
		typeof import.meta.env.VITE_CLOUDFLARE_MODEL === "string" &&
		import.meta.env.VITE_CLOUDFLARE_MODEL.trim()
			? import.meta.env.VITE_CLOUDFLARE_MODEL.trim()
			: DEFAULT_CLOUDFLARE_MODEL;
	const pairs: Array<{ accountId: string; apiToken: string; model: string }> = [];
	const primaryAcct =
		typeof import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID === "string"
			? import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID.trim()
			: "";
	const primaryToken =
		typeof import.meta.env.VITE_CLOUDFLARE_API_TOKEN === "string"
			? import.meta.env.VITE_CLOUDFLARE_API_TOKEN.trim()
			: "";
	if (primaryAcct && primaryToken) {
		pairs.push({ accountId: primaryAcct, apiToken: primaryToken, model });
	}
	const secAcct =
		typeof import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID_SECONDARY === "string" &&
		import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID_SECONDARY.trim()
			? import.meta.env.VITE_CLOUDFLARE_ACCOUNT_ID_SECONDARY.trim()
			: primaryAcct;
	const secToken =
		typeof import.meta.env.VITE_CLOUDFLARE_API_TOKEN_SECONDARY === "string"
			? import.meta.env.VITE_CLOUDFLARE_API_TOKEN_SECONDARY.trim()
			: "";
	if (secAcct && secToken && (secAcct !== primaryAcct || secToken !== primaryToken)) {
		pairs.push({ accountId: secAcct, apiToken: secToken, model });
	}
	return pairs;
};
const getCloudflareConfig = () => {
	const first = getCloudflareConfigs()[0];
	return first || { accountId: "", apiToken: "", model: DEFAULT_CLOUDFLARE_MODEL };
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
const generateWithOpenRouterSingleKey = async (
	apiKey: string,
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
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

const generateWithOpenRouter = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const keys = getOpenRouterApiKeys();
	if (keys.length === 0) {
		throw new Error(
			"No OpenRouter API key configured. Set VITE_OPENROUTER_API_KEY in .env (get a key at https://openrouter.ai/workspaces/default/keys)."
		);
	}
	return runWithKeyFallback(
		keys,
		(key) => generateWithOpenRouterSingleKey(key, description, actions, objects),
		"OpenRouter"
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
const generateWithGeminiSingleKey = async (
	apiKey: string,
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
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

const generateWithGemini = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const keys = getGeminiApiKeys();
	if (keys.length === 0) {
		throw new Error(
			"No Gemini API key configured. Set VITE_GEMINI_API_KEY in .env (get a key at https://aistudio.google.com/api-keys)."
		);
	}
	return runWithKeyFallback(
		keys,
		(key) => generateWithGeminiSingleKey(key, description, actions, objects),
		"Gemini"
	);
};

/**
 * Generates instructions using Cloudflare Workers AI (@cf/zai-org/glm-4.7-flash)
 * via the OpenAI-compatible /ai/v1/chat/completions endpoint.
 * Routed through Vite dev proxy (/api/cloudflare-ai) to prevent CORS 405 errors.
 * Manage API tokens: https://dash.cloudflare.com/profile/api-tokens
 * Model docs: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
 */
const generateWithCloudflareSingleConfig = async (
	config: { accountId: string; apiToken: string; model: string },
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const { accountId, apiToken, model } = config;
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

const generateWithCloudflare = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const configs = getCloudflareConfigs();
	if (configs.length === 0) {
		throw new Error(
			"Cloudflare Workers AI credentials missing. Set VITE_CLOUDFLARE_ACCOUNT_ID and VITE_CLOUDFLARE_API_TOKEN in .env (https://dash.cloudflare.com/profile/api-tokens)."
		);
	}
	let lastErr: Error | null = null;
	for (let i = 0; i < configs.length; i++) {
		try {
			return await generateWithCloudflareSingleConfig(
				configs[i],
				description,
				actions,
				objects
			);
		} catch (err) {
			lastErr = err instanceof Error ? err : new Error(String(err));
			if (i < configs.length - 1) {
				console.warn(
					`Cloudflare config #${i + 1} failed (${lastErr.message}). Trying backup token #${i + 2}...`
				);
			}
		}
	}
	throw lastErr || new Error("All Cloudflare credentials failed.");
};

/**
 * Generates instructions using Cohere Chat API v2 (https://api.cohere.com/v2/chat).
 * Developers can create or manage API keys at:
 * https://dashboard.cohere.com/api-keys
 * Rate limits: https://docs.cohere.com/docs/rate-limits
 */
const generateWithCohereSingleKey = async (
	apiKey: string,
	preferredModel: string,
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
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

const generateWithCohere = async (
	description: string,
	actions: string,
	objects: string
): Promise<InstructionGenerationResult> => {
	const keys = getCohereApiKeys();
	if (keys.length === 0) {
		throw new Error(
			"No Cohere API key configured. Set VITE_COHERE_API_KEY in .env (create a key at https://dashboard.cohere.com/api-keys)."
		);
	}
	const { preferredModel } = getCohereConfig();
	return runWithKeyFallback(
		keys,
		(key) =>
			generateWithCohereSingleKey(
				key,
				preferredModel,
				description,
				actions,
				objects
			),
		"Cohere"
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
								...(candidateModel === "gemini-3-flash-preview"
									? { thinkingConfig: { thinkingLevel: "minimal" } }
									: {}),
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

	// 3. Fallback to Cloudflare Workers AI (GLM-4.7-Flash)
	const cf = getCloudflareConfig();
	if (cf.accountId && cf.apiToken) {
		try {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 15000);
			const response = await fetch(
				`/api/cloudflare-ai/accounts/${encodeURIComponent(
					cf.accountId
				)}/ai/v1/chat/completions`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${cf.apiToken}`,
						"Content-Type": "application/json",
					},
					signal: controller.signal,
					body: JSON.stringify({
						model: cf.model,
						stream: false,
						max_tokens: 120,
						temperature: 0.2,
						chat_template_kwargs: { enable_thinking: false },
						messages: [
							{
								role: "system",
								content:
									"Provide ONLY a concise realistic human time estimate (e.g., '10-15 minutes').",
							},
							{ role: "user", content: prompt },
						],
					}),
				}
			);
			clearTimeout(timeoutId);
			if (response.ok) {
				const data = await response.json();
				const text =
					typeof data?.choices?.[0]?.message?.content === "string"
						? data.choices[0].message.content
								.replace(/\u2011/g, "-")
								.replace(/\u202f/g, " ")
								.trim()
						: "";
				if (text) {
					return {
						estimate: text,
						providerLabel: "Cloudflare",
						model: data?.model || cf.model,
					};
				}
			}
			errors.push(`Cloudflare HTTP ${response.status}`);
		} catch (error) {
			errors.push(
				`Cloudflare: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	// 4. Fallback to Cohere (command-a-03-2025)
	const cohere = getCohereConfig();
	if (cohere.apiKey) {
		try {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 15000);
			const response = await fetch("https://api.cohere.com/v2/chat", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${cohere.apiKey}`,
					"Content-Type": "application/json",
				},
				signal: controller.signal,
				body: JSON.stringify({
					model: cohere.preferredModel,
					max_tokens: 80,
					temperature: 0.2,
					messages: [
						{
							role: "system",
							content:
								"Provide ONLY a concise realistic human time estimate (e.g., '10-15 minutes').",
						},
						{ role: "user", content: prompt },
					],
				}),
			});
			clearTimeout(timeoutId);
			if (response.ok) {
				const data = await response.json();
				const parts = data?.message?.content;
				const text = Array.isArray(parts)
					? parts
							.filter((p: any) => p && typeof p.text === "string" && p.type === "text")
							.map((p: any) => p.text)
							.join("")
							.replace(/\u2011/g, "-")
							.replace(/\u202f/g, " ")
							.trim()
					: "";
				if (text) {
					return {
						estimate: text,
						providerLabel: "Cohere",
						model: cohere.preferredModel,
					};
				}
			}
			errors.push(`Cohere HTTP ${response.status}`);
		} catch (error) {
			errors.push(
				`Cohere: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	// 5. Fallback to OpenRouter primary model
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

const normalizeDurationText = (raw: string): string =>
	raw
		.replace(/\u2011/g, "-")
		.replace(/\u202f/g, " ")
		.replace(/^\*+|\*+$/g, "")
		.replace(/\.$/, "")
		.trim();

/**
 * Estimates realistic human completion time using a SPECIFIC provider/model
 * (e.g., "2-3 hours", "10-15 minutes"). Does NOT return LLM response time.
 */
export const generateDurationEstimateForProvider = async (
	provider: ObjActSeqProviderId,
	description: string,
	actions: string,
	objects: string
): Promise<DurationEstimateResult> => {
	const prompt = `Based on the following task information, provide a realistic human estimated duration for completing this task in real life:

Description: ${description}
Actions: ${actions}
Objects: ${objects}

Respond with ONLY a short time estimate (e.g., "5-10 minutes", "30-45 minutes", "1-2 hours"). No explanation.`;

	const systemMsg =
		"Provide ONLY a concise realistic human time estimate (e.g., '10-15 minutes').";

	if (provider === "groq") {
		if (GROQ_KEYS.length === 0) throw new Error("No Groq API key configured");
		let lastErr = "Groq failed";
		for (const key of GROQ_KEYS) {
			try {
				const controller = new AbortController();
				const tid = setTimeout(() => controller.abort(), 18000);
				const res = await fetch(
					"https://api.groq.com/openai/v1/chat/completions",
					{
						method: "POST",
						headers: {
							Authorization: `Bearer ${key}`,
							"Content-Type": "application/json",
						},
						signal: controller.signal,
						body: JSON.stringify({
							model: GROQ_MODEL,
							messages: [
								{ role: "system", content: systemMsg },
								{ role: "user", content: prompt },
							],
							max_tokens: 512,
							reasoning_effort: "low",
							temperature: 0.2,
						}),
					}
				);
				clearTimeout(tid);
				if (res.status === 429) {
					lastErr = "HTTP 429 rate limit";
					continue;
				}
				if (!res.ok) {
					lastErr = `HTTP ${res.status}`;
					continue;
				}
				const data = await res.json();
				const text = normalizeDurationText(
					data?.choices?.[0]?.message?.content || ""
				);
				if (text) return { estimate: text, providerLabel: "Groq", model: GROQ_MODEL };
				lastErr = "Empty response";
			} catch (e) {
				lastErr = e instanceof Error ? e.message : String(e);
			}
		}
		throw new Error(lastErr);
	}

	if (provider === "gemini") {
		const geminiKeys = getGeminiApiKeys();
		if (geminiKeys.length === 0) throw new Error("No Gemini API key configured");
		let lastErr = "Gemini failed";
		for (const geminiKey of geminiKeys) {
			for (const candidateModel of GEMINI_FALLBACK_MODELS.slice(0, 2)) {
				try {
					const controller = new AbortController();
					const tid = setTimeout(() => controller.abort(), 18000);
					const res = await fetch(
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
									...(candidateModel === "gemini-3-flash-preview"
										? { thinkingConfig: { thinkingLevel: "minimal" } }
										: {}),
								},
							}),
						}
					);
					clearTimeout(tid);
					if (!res.ok) {
						lastErr = `HTTP ${res.status}`;
						continue;
					}
					const data = await res.json();
					const text = normalizeDurationText(extractGeminiText(data));
					if (text)
						return { estimate: text, providerLabel: "Gemini", model: candidateModel };
					lastErr = "Empty response";
				} catch (e) {
					lastErr = e instanceof Error ? e.message : String(e);
				}
			}
		}
		throw new Error(lastErr);
	}

	if (provider === "cloudflare") {
		const cfConfigs = getCloudflareConfigs();
		if (cfConfigs.length === 0)
			throw new Error("Cloudflare credentials missing");
		let lastErr = "Cloudflare failed";
		for (const cf of cfConfigs) {
			const controller = new AbortController();
			const tid = setTimeout(() => controller.abort(), 18000);
			try {
				const res = await fetch(
					`/api/cloudflare-ai/accounts/${encodeURIComponent(
						cf.accountId
					)}/ai/v1/chat/completions`,
					{
						method: "POST",
						headers: {
							Authorization: `Bearer ${cf.apiToken}`,
							"Content-Type": "application/json",
						},
						signal: controller.signal,
						body: JSON.stringify({
							model: cf.model,
							stream: false,
							max_tokens: 120,
							temperature: 0.2,
							chat_template_kwargs: { enable_thinking: false },
							messages: [
								{ role: "system", content: systemMsg },
								{ role: "user", content: prompt },
							],
						}),
					}
				);
				clearTimeout(tid);
				if (!res.ok) {
					lastErr = `HTTP ${res.status}`;
					continue;
				}
				const data = await res.json();
				const text = normalizeDurationText(
					typeof data?.choices?.[0]?.message?.content === "string"
						? data.choices[0].message.content
						: ""
				);
				if (!text) {
					lastErr = "Empty response";
					continue;
				}
				return {
					estimate: text,
					providerLabel: "Cloudflare",
					model: data?.model || cf.model,
				};
			} catch (e) {
				clearTimeout(tid);
				lastErr = e instanceof Error ? e.message : String(e);
			}
		}
		throw new Error(lastErr);
	}

	if (provider === "cohere") {
		const cohereKeys = getCohereApiKeys();
		if (cohereKeys.length === 0) throw new Error("No Cohere API key configured");
		const { preferredModel } = getCohereConfig();
		let lastErr = "Cohere failed";
		for (const apiKey of cohereKeys) {
			for (const candidateModel of [preferredModel, "command-r-08-2024"]) {
				try {
					const controller = new AbortController();
					const tid = setTimeout(() => controller.abort(), 18000);
					const res = await fetch("https://api.cohere.com/v2/chat", {
						method: "POST",
						headers: {
							Authorization: `Bearer ${apiKey}`,
							"Content-Type": "application/json",
						},
						signal: controller.signal,
						body: JSON.stringify({
							model: candidateModel,
							max_tokens: 80,
							temperature: 0.2,
							messages: [
								{ role: "system", content: systemMsg },
								{ role: "user", content: prompt },
							],
						}),
					});
					clearTimeout(tid);
					if (!res.ok) {
						lastErr = `HTTP ${res.status}`;
						continue;
					}
					const data = await res.json();
					const parts = data?.message?.content;
					const text = normalizeDurationText(
						Array.isArray(parts)
							? parts
									.filter((p: any) => p && typeof p.text === "string" && p.type === "text")
									.map((p: any) => p.text)
									.join("")
							: ""
					);
					if (text)
						return { estimate: text, providerLabel: "Cohere", model: candidateModel };
					lastErr = "Empty response";
				} catch (e) {
					lastErr = e instanceof Error ? e.message : String(e);
				}
			}
		}
		throw new Error(lastErr);
	}

	// OpenRouter
	const orKeys = getOpenRouterApiKeys();
	if (orKeys.length === 0) throw new Error("No OpenRouter API key configured");
	const siteUrl =
		typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
	let lastErr = "OpenRouter failed";
	for (const orKey of orKeys) {
		for (const candidateModel of OPENROUTER_FALLBACK_MODELS) {
			try {
				const controller = new AbortController();
				const tid = setTimeout(() => controller.abort(), 18000);
				const payload: Record<string, unknown> = {
					model: candidateModel,
					stream: false,
					messages: [
						{ role: "system", content: systemMsg },
						{ role: "user", content: prompt },
					],
					max_tokens: 120,
					temperature: 0.2,
				};
				if (candidateModel === "nvidia/nemotron-3.5-lightning:free") {
					payload.reasoning = { enabled: false };
				}
				const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${orKey}`,
						"HTTP-Referer": siteUrl,
						"X-Title": "Instruction Sequencing AI Agent - ISAA",
						"Content-Type": "application/json",
					},
					signal: controller.signal,
					body: JSON.stringify(payload),
				});
				clearTimeout(tid);
				if (!res.ok) {
					lastErr = res.status === 429 ? "HTTP 429 (quota limit)" : `HTTP ${res.status}`;
					continue;
				}
				const data = await res.json();
				const text = normalizeDurationText(
					typeof data?.choices?.[0]?.message?.content === "string"
						? data.choices[0].message.content
						: ""
				);
				if (text) {
					return {
						estimate: text,
						providerLabel: "OpenRouter",
						model: data?.model || candidateModel,
					};
				}
				lastErr = "Empty response";
			} catch (e) {
				lastErr = e instanceof Error ? e.message : String(e);
			}
		}
	}
	throw new Error(lastErr);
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
