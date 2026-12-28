import {
	GroqResponse,
	GeminiResponse,
	MistralResponse,
	TogetherResponse,
	DeepSeekResponse,
	AIProvider,
} from "../types";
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

const GROQ_MODEL = "openai/gpt-oss-120b";

// API Keys
const GROQ_KEYS = getGroqApiKeys();

const API_KEYS = {
	groq: GROQ_KEYS[0] || "",
	gemini: "",
	mistral: "",
	together: "",
	deepseek: "",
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
				timingSource: "stream",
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
						max_tokens: 1500,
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

const generateWithGemini = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	if (!API_KEYS.gemini.trim()) {
		throw new Error("Gemini API key is not configured.");
	}
	const response = await fetch(
		`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${API_KEYS.gemini}`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				contents: [
					{
						parts: [
							{
								text: `You are a helpful assistant that creates clear, step-by-step instructions for tasks following the ISAA protocol. Always follow the exact formatting requirements provided by the user. Generate detailed, structured instructions with proper classification and dependency analysis.

${createPrompt(description, actions, objects)}`,
							},
						],
					},
				],
				generationConfig: {
					temperature: 0.7,
					maxOutputTokens: 1500,
				},
			}),
		}
	);

	if (!response.ok) {
		throw new Error(
			`Gemini API error: ${response.status} ${response.statusText}`
		);
	}

	const data: GeminiResponse = await response.json();

	if (
		!data.candidates ||
		data.candidates.length === 0 ||
		!data.candidates[0].content.parts[0]
	) {
		throw new Error("No response from Gemini API");
	}

	return data.candidates[0].content.parts[0].text.trim();
};

const generateWithMistral = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	if (!API_KEYS.mistral.trim()) {
		throw new Error("Mistral API key is not configured.");
	}
	const response = await fetch("https://api.mistral.ai/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${API_KEYS.mistral}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: "mistral-large-latest",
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
			max_tokens: 1500,
			temperature: 0.7,
		}),
	});

	if (!response.ok) {
		throw new Error(
			`Mistral API error: ${response.status} ${response.statusText}`
		);
	}

	const data: MistralResponse = await response.json();

	if (!data.choices || data.choices.length === 0) {
		throw new Error("No response from Mistral API");
	}

	return data.choices[0].message.content.trim();
};

const generateWithTogether = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	if (!API_KEYS.together.trim()) {
		throw new Error("Together AI API key is not configured.");
	}
	const response = await fetch("https://api.together.xyz/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${API_KEYS.together}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: "meta-llama/Llama-3-8b-chat-hf",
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
			max_tokens: 1500,
			temperature: 0.7,
		}),
	});

	if (!response.ok) {
		throw new Error(
			`Together AI error: ${response.status} ${response.statusText}`
		);
	}

	const data: TogetherResponse = await response.json();

	if (!data.choices || data.choices.length === 0) {
		throw new Error("No response from Together AI");
	}

	return data.choices[0].message.content.trim();
};

const generateWithDeepSeek = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	if (!API_KEYS.deepseek.trim()) {
		throw new Error("DeepSeek API key is not configured.");
	}
	const response = await fetch("https://api.deepseek.com/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${API_KEYS.deepseek}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: "deepseek-chat",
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
			max_tokens: 1500,
			temperature: 0.7,
		}),
	});

	if (!response.ok) {
		throw new Error(
			`DeepSeek API error: ${response.status} ${response.statusText}`
		);
	}

	const data: DeepSeekResponse = await response.json();

	if (!data.choices || data.choices.length === 0) {
		throw new Error("No response from DeepSeek API");
	}

	return data.choices[0].message.content.trim();
};

export const generateDurationEstimate = async (
	description: string,
	actions: string,
	objects: string
): Promise<string> => {
	const prompt = `Based on the following task information, provide an estimated duration for completing this task:

Description: ${description}
Actions: ${actions}
Objects: ${objects}

Please provide a realistic time estimate in a clear, concise format. Consider:
- Complexity of the task
- Number of steps involved
- Skill level required
- Tools or equipment needed

Respond with just the time estimate (e.g., "5-10 minutes", "2-3 hours", "30-45 minutes").`;

	if (GROQ_KEYS.length === 0) {
		throw new Error(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in .env."
		);
	}

	let lastError: Error | null = null;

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
						model: "openai/gpt-oss-120b",
						messages: [
							{
								role: "system",
								content:
									"You are a helpful assistant that provides accurate time estimates for tasks. Always respond with just the time estimate in a clear format.",
							},
							{
								role: "user",
								content: prompt,
							},
						],
						max_tokens: 100,
						temperature: 0.3,
					}),
				}
			);

			if (response.status === 429) {
				console.warn(
					`Groq 429 Rate Limit in duration estimate with key ending in ...${key.slice(-6)}. Trying fallback key...`
				);
				continue;
			}

			if (!response.ok) {
				throw new Error(
					`Groq API error: ${response.status} ${response.statusText}`
				);
			}

			const data: GroqResponse = await response.json();

			if (!data.choices || data.choices.length === 0) {
				throw new Error("No response from Groq API");
			}

			return data.choices[0].message.content.trim();
		} catch (error) {
			lastError = error instanceof Error ? error : new Error(String(error));
		}
	}

	console.error("Error generating duration estimate:", lastError);
	throw new Error(
		lastError instanceof Error
			? `Failed to generate duration estimate: ${lastError.message}`
			: "Failed to generate duration estimate"
	);
};

const PROVIDER_MODELS: Record<AIProvider, string> = {
	groq: GROQ_MODEL,
	gemini: "gemini-1.5-flash-latest",
	mistral: "mistral-large-latest",
	together: "meta-llama/Llama-3-8b-chat-hf",
	deepseek: "deepseek-chat",
};

export const generateInstructionsWithTiming = async (
	description: string,
	actions: string,
	objects: string,
	provider: AIProvider = "groq"
): Promise<InstructionGenerationResult> => {
	const startMs = Date.now();
	try {
		if (provider === "groq") {
			return await generateWithGroq(description, actions, objects);
		}
		let text = "";
		switch (provider) {
			case "gemini":
				text = await generateWithGemini(description, actions, objects);
				break;
			case "mistral":
				text = await generateWithMistral(description, actions, objects);
				break;
			case "together":
				text = await generateWithTogether(description, actions, objects);
				break;
			case "deepseek":
				text = await generateWithDeepSeek(description, actions, objects);
				break;
			default:
				throw new Error(`Unsupported AI provider: ${provider}`);
		}
		const endMs = Date.now();
		return {
			text,
			provider,
			model: PROVIDER_MODELS[provider],
			taskStartMs: startMs,
			taskEndMs: endMs,
			taskStartTime: toIsoUtc(startMs),
			taskEndTime: toIsoUtc(endMs),
			stepTimings: {},
		};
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

export const AI_PROVIDERS = [
	{
		id: "groq" as AIProvider,
		name: "Groq",
		description: "Fast inference with Llama 3",
	},
	{
		id: "gemini" as AIProvider,
		name: "Gemini 1.5",
		description: "Google's advanced AI model",
	},
	{
		id: "mistral" as AIProvider,
		name: "Mistral",
		description: "European AI with strong reasoning",
	},
	{
		id: "together" as AIProvider,
		name: "Together AI",
		description: "Open-source models at scale",
	},
	{
		id: "deepseek" as AIProvider,
		name: "DeepSeek",
		description: "Advanced reasoning capabilities",
	},
];
