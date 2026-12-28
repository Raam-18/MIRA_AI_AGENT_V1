import Groq from "groq-sdk";
import { buildPrompt } from "./prompt_builder";
import { getGroqApiKeys } from "../config/groqKeys";
import { toIsoUtc, calculateTE } from "../utils/evaluation";

const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_KEYS = getGroqApiKeys();

const groqClients = GROQ_KEYS.map(
	(apiKey) => new Groq({ apiKey, dangerouslyAllowBrowser: true })
);

const safeParseJson = (rawText, preferArray = false) => {
	const cleaned = String(rawText || "")
		.replace(/```(?:json)?/gi, "")
		.trim();
	if (!cleaned) {
		throw new Error("LLM returned an empty response.");
	}
	try {
		return JSON.parse(cleaned);
	} catch {
		// Try balanced extraction matching expected outer token
		const openChar = preferArray ? "[" : "{";
		const closeChar = preferArray ? "]" : "}";
		const startIdx = cleaned.indexOf(openChar);
		if (startIdx >= 0) {
			let depth = 0;
			let inString = false;
			let escaped = false;
			for (let i = startIdx; i < cleaned.length; i++) {
				const ch = cleaned[i];
				if (inString) {
					if (escaped) escaped = false;
					else if (ch === "\\") escaped = true;
					else if (ch === '"') inString = false;
					continue;
				}
				if (ch === '"') {
					inString = true;
					continue;
				}
				if (ch === openChar) depth++;
				else if (ch === closeChar) {
					depth--;
					if (depth === 0) {
						return JSON.parse(cleaned.slice(startIdx, i + 1));
					}
				}
			}
		}
		// Fallback regex attempt
		const fallbackPattern = preferArray
			? /\[[\s\S]*\]/
			: /\{[\s\S]*\}|\[[\s\S]*\]/;
		const match = cleaned.match(fallbackPattern);
		if (match) {
			return JSON.parse(match[0]);
		}
		throw new Error("Could not parse valid JSON from LLM response.");
	}
};

const callGroqWithFallback = async (params) => {
	if (groqClients.length === 0) {
		throw new Error(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in .env."
		);
	}
	let lastError = null;
	for (const client of groqClients) {
		try {
			const chatCompletion = await client.chat.completions.create(params);
			if (!chatCompletion?.choices?.[0]?.message?.content?.trim()) {
				throw new Error("Groq returned an empty response.");
			}
			return chatCompletion;
		} catch (error) {
			console.warn(
				"Groq request failed with current key, trying fallback key...",
				error
			);
			lastError = error;
		}
	}
	throw lastError;
};

/**
 * Streams a Groq chat completion and invokes onChunk(deltaText, nowMs) as tokens arrive.
 * Returns the full concatenated response text plus request start/end timestamps.
 */
const callGroqStreamWithFallback = async (params, onChunk) => {
	if (groqClients.length === 0) {
		throw new Error(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in .env."
		);
	}
	let lastError = null;
	for (const client of groqClients) {
		const attemptStartMs = Date.now();
		try {
			const stream = await client.chat.completions.create({
				...params,
				stream: true,
			});
			let fullText = "";
			let receivedChunk = false;
			for await (const chunk of stream) {
				const delta = chunk?.choices?.[0]?.delta?.content || "";
				if (delta) {
					receivedChunk = true;
					fullText += delta;
					if (onChunk) onChunk(delta, Date.now(), attemptStartMs);
				}
			}
			const attemptEndMs = Date.now();
			if (!fullText.trim()) {
				throw new Error("Groq stream returned an empty response.");
			}
			return {
				text: fullText,
				startMs: attemptStartMs,
				endMs: attemptEndMs,
				usedStream: receivedChunk,
			};
		} catch (error) {
			console.warn(
				"Groq streaming failed with current key, trying fallback key...",
				error
			);
			lastError = error;
		}
	}
	throw lastError;
};

/**
 * Tracks start and end timestamps of instruction objects inside a streamed JSON response.
 * Supports both:
 *   - Wrapped object format: { "taskCategory": "...", "instructions": [ { ... }, { ... } ] }
 *   - Legacy array format:   [ { ... }, { ... } ]
 * Anchors Step 1's start time to the LLM request start time so initial thinking/TTFT is included.
 */
const createJsonStepTimer = (requestStartMs) => {
	let inString = false;
	let escaped = false;
	let braceDepth = 0;
	let bracketDepth = 0;
	let rootType = null; // "object" | "array"
	let currentStartMs = null;
	let isFirstStep = true;
	const timings = [];

	return {
		feed(delta, nowMs) {
			for (let i = 0; i < delta.length; i++) {
				const ch = delta[i];
				if (inString) {
					if (escaped) {
						escaped = false;
					} else if (ch === "\\") {
						escaped = true;
					} else if (ch === '"') {
						inString = false;
					}
					continue;
				}
				if (ch === '"') {
					inString = true;
					continue;
				}
				if (rootType === null) {
					if (ch === "{") {
						rootType = "object";
						braceDepth = 1;
					} else if (ch === "[") {
						rootType = "array";
						bracketDepth = 1;
					}
					continue;
				}

				const targetBraceDepth = rootType === "object" ? 1 : 0;
				const inInstructionsArray = bracketDepth >= 1;

				if (ch === "[") {
					bracketDepth++;
				} else if (ch === "]" && bracketDepth > 0) {
					bracketDepth--;
				} else if (ch === "{") {
					if (inInstructionsArray && braceDepth === targetBraceDepth) {
						currentStartMs = isFirstStep ? requestStartMs : nowMs;
						isFirstStep = false;
					}
					braceDepth++;
				} else if (ch === "}" && braceDepth > 0) {
					braceDepth--;
					if (
						inInstructionsArray &&
						braceDepth === targetBraceDepth &&
						currentStartMs !== null
					) {
						timings.push({
							startMs: currentStartMs,
							endMs: nowMs,
							startTime: toIsoUtc(currentStartMs),
							endTime: toIsoUtc(nowMs),
							durationMs: calculateTE(currentStartMs, nowMs),
							timingSource: "stream",
						});
						currentStartMs = null;
					}
				}
			}
		},
		getTimings() {
			return timings;
		},
	};
};

export const generateInstructions = async (taskDescription) => {
	const overallStartMs = Date.now();
	try {
		const built_prompt = buildPrompt(taskDescription);
		let timer = null;
		let streamStartMs = overallStartMs;

		const streamResult = await callGroqStreamWithFallback(
			{
				messages: [
					{
						role: "system",
						content:
							'You are ISAA AI Agent. You strictly output valid JSON containing "taskCategory" and "instructions" (an array of objects with "instruction" and "type") following the ISAA Protocol. Never output explanatory text or markdown code fences.',
					},
					{
						role: "user",
						content: built_prompt,
					},
				],
				model: GROQ_MODEL,
				temperature: 0.5,
			},
			(delta, nowMs, attemptStartMs) => {
				if (!timer || streamStartMs !== attemptStartMs) {
					streamStartMs = attemptStartMs;
					timer = createJsonStepTimer(attemptStartMs);
				}
				timer.feed(delta, nowMs);
			}
		);

		const overallEndMs = streamResult.endMs;
		const parsed = safeParseJson(streamResult.text || "", false);

		let rawInstructions = [];
		let taskCategory = "";

		if (Array.isArray(parsed)) {
			rawInstructions = parsed;
		} else if (parsed && typeof parsed === "object") {
			if (typeof parsed.taskCategory === "string") {
				taskCategory = parsed.taskCategory.trim();
			} else if (typeof parsed.category === "string") {
				taskCategory = parsed.category.trim();
			} else if (typeof parsed.taskType === "string") {
				taskCategory = parsed.taskType.trim();
			}
			if (Array.isArray(parsed.instructions)) {
				rawInstructions = parsed.instructions;
			}
		}

		if (!Array.isArray(rawInstructions) || rawInstructions.length === 0) {
			throw new Error("LLM returned an empty or invalid instructions array.");
		}

		const streamedTimings = timer ? timer.getTimings() : [];
		const instructions = rawInstructions.map((item, idx) => {
			const hasInstruction =
				typeof item?.instruction === "string" &&
				item.instruction.trim().length > 0;
			const hasType =
				typeof item?.type === "string" && item.type.trim().length > 0;

			const timing = streamedTimings[idx] || {
				startMs: streamResult.startMs,
				endMs: overallEndMs,
				startTime: toIsoUtc(streamResult.startMs),
				endTime: toIsoUtc(overallEndMs),
				durationMs: calculateTE(streamResult.startMs, overallEndMs),
				timingSource: "call",
			};

			const stepErrors = [];
			if (!hasInstruction) stepErrors.push("Missing instruction text");
			if (!hasType) stepErrors.push("Missing instruction type");

			return {
				instruction: hasInstruction ? item.instruction.trim() : "",
				type: hasType ? item.type.trim() : "",
				...timing,
				status: stepErrors.length === 0 ? "SUCCESS" : "FAILED",
				error: stepErrors.join("; "),
			};
		});

		return {
			instructions,
			taskCategory: taskCategory || "General Task",
			taskStartMs: streamResult.startMs,
			taskEndMs: overallEndMs,
			taskStartTime: toIsoUtc(streamResult.startMs),
			taskEndTime: toIsoUtc(overallEndMs),
			model: GROQ_MODEL,
			usedFallback: false,
			error: null,
		};
	} catch (error) {
		const overallEndMs = Date.now();
		console.error("Error generating instructions:", error);
		const errorMessage =
			error instanceof Error
				? error.message
				: "Failed to generate instructions from Groq LLM";

		// Return explicit failure metadata alongside empty result instead of silent fake success
		return {
			instructions: [],
			taskCategory: "",
			taskStartMs: overallStartMs,
			taskEndMs: overallEndMs,
			taskStartTime: toIsoUtc(overallStartMs),
			taskEndTime: toIsoUtc(overallEndMs),
			model: GROQ_MODEL,
			usedFallback: false,
			error: errorMessage,
		};
	}
};

export const generateDependencyTable = async (instructionsJson) => {
	const depStartMs = Date.now();
	const dependencyPrompt = `
You are given a list of step-by-step instructions in JSON format. Each item has:
- instruction: a textual description
- type: one of “Simple Instruction”, “Instruction in Sequence”, etc.

Your task is to produce a dependency table in JSON array form where each row has:
- step: the 1‑based index of the instruction
- dependsOn: an array of step numbers that this step depends on (empty array if none)
- objectsInvolved: an array of the key objects or ingredients mentioned
- classification: same as the “type” field
- consistency: “Yes” if this step logically follows its dependencies, otherwise “No”

Return the result as JSON in this exact format
{ "table": [
  {
    "step": 1,
    "dependsOn": [],
    "objectsInvolved": ["rice"],
    "classification": "Simple Instruction",
    "consistency": "—"
  },
  {
    "step": 4,
    "dependsOn": [1],
    "objectsInvolved": ["rice", "pot"],
    "classification": "Instruction in Sequence",
    "consistency": "Yes"
  }
]
}
Here is the input instructions JSON:
${JSON.stringify(instructionsJson, null, 2)}
Just give me the json nothing other than that no text or anything
`;

	try {
		const chatCompletion = await callGroqWithFallback({
			messages: [
				{
					role: "system",
					content:
						"You are ISAA AI Agent. You strictly output valid JSON with no conversational text or markdown code fences.",
				},
				{ role: "user", content: dependencyPrompt },
			],
			model: GROQ_MODEL,
			temperature: 0.3,
		});

		const parsed = safeParseJson(
			chatCompletion.choices[0]?.message?.content || "",
			false
		);
		let rows = [];
		if (Array.isArray(parsed)) {
			rows = parsed;
		} else if (parsed && Array.isArray(parsed.table)) {
			rows = parsed.table;
		} else if (parsed && typeof parsed === "object" && "step" in parsed) {
			rows = [parsed];
		} else if (parsed && typeof parsed === "object") {
			rows = Object.values(parsed).filter(
				(item) => item && typeof item === "object"
			);
		}

		return {
			rows,
			startMs: depStartMs,
			endMs: Date.now(),
			usedFallback: false,
			error: null,
		};
	} catch (error) {
		console.error("Error generating dependency table:", error);
		const message =
			error instanceof Error ? error.message : "Dependency generation failed";
		return {
			rows: instructionsJson.map((inst, idx) => ({
				step: idx + 1,
				dependsOn: idx === 0 ? [] : [idx],
				objectsInvolved: [],
				classification: inst?.type || "",
				consistency: "No",
				error: `Dependency analysis failed: ${message}`,
			})),
			startMs: depStartMs,
			endMs: Date.now(),
			usedFallback: true,
			error: message,
		};
	}
};

export const finalizeInstructions = async (instructions) => {
	const finalizeStartMs = Date.now();
	try {
		const cleanInstructionsForPrompt = instructions.map((inst) => ({
			instruction: inst.instruction,
			type: inst.type,
		}));

		const prompt = `
Please analyze these instructions and provide:
1. Final instruction set with verified types
2. Performance metrics
3. List of actions and objects

Instructions: ${JSON.stringify(cleanInstructionsForPrompt, null, 2)}

Return the result as JSON in this exact format:
{
  "instructions": [
    {
      "instruction": "instruction text",
      "type": "instruction type"
    }
  ],
  "metrics": {
    "averageProgressScore": "1.5 score",
    "completionSpeed": "3 score/min", 
    "taskCompletionRate": "50%",
    "averageCompletionTime": "1 min"
  },
  "actions": ["action1", "action2"],
  "objects": ["object1", "object2"]
}

Only return valid JSON, no additional text.
`;

		const chatCompletion = await callGroqWithFallback({
			messages: [
				{
					role: "system",
					content:
						"You are ISAA AI Agent. You strictly output valid JSON with no conversational text or markdown code fences.",
				},
				{
					role: "user",
					content: prompt,
				},
			],
			model: GROQ_MODEL,
			temperature: 0.3,
		});

		const parsedResponse = safeParseJson(
			chatCompletion.choices[0]?.message?.content || "",
			false
		);

		// Preserve original per-step timing & status metadata on finalized instructions
		const mergedInstructions = (
			Array.isArray(parsedResponse.instructions)
				? parsedResponse.instructions
				: instructions
		).map((inst, idx) => {
			const original = instructions[idx] || {};
			return {
				...original,
				instruction: inst?.instruction ?? original.instruction ?? "",
				type: inst?.type ?? original.type ?? "",
			};
		});

		const depResult = await generateDependencyTable(
			mergedInstructions.map((i) => ({ instruction: i.instruction, type: i.type }))
		);

		parsedResponse.instructions = mergedInstructions;
		parsedResponse.dependencies = depResult.rows;
		parsedResponse.finalizeStartMs = finalizeStartMs;
		parsedResponse.finalizeEndMs = Date.now();
		parsedResponse.finalizeDurationMs = calculateTE(
			finalizeStartMs,
			parsedResponse.finalizeEndMs
		);
		parsedResponse.usedFallback = depResult.usedFallback;
		parsedResponse.error = depResult.error;
		return parsedResponse;
	} catch (error) {
		console.error("Error finalizing instructions:", error);
		const message =
			error instanceof Error ? error.message : "Failed to finalize instructions";
		const depResult = await generateDependencyTable(
			instructions.map((i) => ({ instruction: i.instruction, type: i.type }))
		);
		const finalizeEndMs = Date.now();
		return {
			instructions: instructions,
			metrics: {
				averageProgressScore: "N/A",
				completionSpeed: "N/A",
				taskCompletionRate: "0%",
				averageCompletionTime: "N/A",
			},
			actions: [],
			objects: [],
			dependencies: depResult.rows,
			finalizeStartMs,
			finalizeEndMs,
			finalizeDurationMs: calculateTE(finalizeStartMs, finalizeEndMs),
			usedFallback: true,
			error: message,
		};
	}
};
