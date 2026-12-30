/**
 * ============================================================================
 * ISAA / MIRA & TIMEARENA — CENTRAL EVALUATION FORMULAS (SINGLE SOURCE OF TRUTH)
 * File: mira_ai_agent/src/utils/evaluation.ts
 * ============================================================================
 * All flows (CustomFlow, ObjActSeq, SeqParallelo) and all Excel reports import
 * their calculations directly from this file:
 *
 *  1. Average Progress Score (AS):     AS = SUM(P_i) / N
 *  2. Completion Speed (CS):           CS = SUM(P_i) / SUM(T_i)   (single task: P_i / T_i)
 *  3. Task Completion Rate (CR):       CR = (S / N) * 100 = (SUM(S_i) / N) * 100
 *  4. Average Completion Time (CT):    CT = SUM_{i in S}(T_i) / |S|  (N/A if |S| = 0)
 *  5. Individual Task Progress (P_i):  P_i = (Completed Actions/Subtasks / Total) * 100
 *                                      (Equal-weight task progress; not official TimeArena formula)
 *  6. Binary Completion Status (S_i):  1 if all mandatory goals satisfied, else 0
 *  7. Total Execution Time (TET):      TET = T_end - T_start
 *  8. Sequential TET:                  TET_seq = SUM(T(A_i))
 *  9. Parallel TET:                    TET_par = MAX(T(A_i))
 * 10. Sequential-Parallel TET:        TET = SUM(T(S_j)) + SUM(MAX_{i in P_k}(T(A_i)))
 * 11. Subtask Count Rule:             Subtasks = max(0, n - 1)
 * 12. Domain-wise Evaluation:         AS, CS, CR, CT computed independently per Task Domain
 * ============================================================================
 */

export const CALCULATION_VERSION = "2.3.0";
export const EVALUATION_LOG_KEY = "isaa_evaluation_log_v1";

/**
 * Canonical ISAA Protocol Instruction Types — used by select-only dropdowns
 * across CustomFlow, ObjActSeq, and SeqParallelo (no free-text typing).
 */
export const ISAA_INSTRUCTION_TYPES = [
	"Simple Instruction",
	"Instruction with Purpose",
	"Instruction with Reason",
	"Instruction in Sequence",
	"Exclusive Instruction",
	"Mandatory Instruction",
] as const;

export type IsaaInstructionType = (typeof ISAA_INSTRUCTION_TYPES)[number];

/**
 * Maps any LLM-returned instruction classification string to the closest
 * canonical ISAA_INSTRUCTION_TYPES dropdown option.
 */
export const normalizeInstructionType = (raw?: string | null): IsaaInstructionType => {
	const t = (raw || "").trim().toLowerCase();
	if (t.includes("purpose") || t.includes("goal")) return "Instruction with Purpose";
	if (t.includes("reason") || t.includes("because")) return "Instruction with Reason";
	if (t.includes("sequence") || t.includes("sequential")) return "Instruction in Sequence";
	if (t.includes("exclusive") || t.includes("alternative") || t.includes("choice"))
		return "Exclusive Instruction";
	if (t.includes("mandatory") || t.includes("required")) return "Mandatory Instruction";
	return "Simple Instruction";
};

export type TaskStatus = "SUCCESS" | "FAILED" | "IN_PROGRESS";
export type StepStatus = "SUCCESS" | "FAILED" | "IN_PROGRESS";
export type ExecutionMode = "SEQUENTIAL" | "PARALLEL";
export type FlowName = "CustomFlow" | "ObjActSeq" | "SeqParallelo";

export interface StepTiming {
	startTime: string | null;
	endTime: string | null;
	startMs: number | null;
	endMs: number | null;
	durationMs: number | null;
}

export interface StepEvent {
	requestId: string;
	taskId: string;
	stepId: number;
	description: string;
	mandatory: boolean;
	executionMode: ExecutionMode;
	parallelGroupId?: string | null;
	dependencyIds: number[];
	startTime: string | null;
	endTime: string | null;
	startMs: number | null;
	endMs: number | null;
	durationMs: number | null;
	status: StepStatus;
	classification?: string;
	consistency?: string;
	objectsInvolved?: string[];
	actionObject?: string;
	outputReference?: string;
	error?: string;
	retryCount?: number;
}

export interface TaskEvaluation {
	requestId: string;
	taskId: string;
	flowName: FlowName;
	model: string;
	taskCategory?: string; // Task Domain
	actionObject?: string; // Primary Action / Object summary
	taskName: string;
	goalDefinition: string;
	totalSteps: number; // TT (n)
	subtaskCount: number; // n - 1
	completedSteps: number; // actual completed steps (for MPS & binary status)
	mps: number; // 0-100 (Max Progress Score)
	taskStartTime: string | null; // UTC ISO 8601
	taskEndTime: string | null; // UTC ISO 8601
	taskStartMs: number | null;
	taskEndMs: number | null;
	teMs: number | null; // Task End - Task Start (ms internally)
	csPerSec: number | null; // MPS / TE(s)
	csPerMin: number | null; // MPS / TE(min)
	status: TaskStatus;
	successIndicator: 1 | 0 | null; // null while IN_PROGRESS
	goalVerificationStatus: "PASS" | "FAIL" | "PENDING";
	failureReason: string;
	steps: StepEvent[];
	calculationVersion: string;
	usedFallback?: boolean;
	reviewPhaseDurationMs?: number | null;
	finalizeDurationMs?: number | null;
	executionResult?: string;
}

export interface RequestSummary {
	totalTaskCount: number;
	terminalTaskCount: number;
	successfulTaskCount: number;
	failedTaskCount: number;
	inProgressTaskCount: number;
	averageProgressScore: number; // AS (0-100): SUM(P_i) / N
	completionSpeedPerSec: number | null; // CS (sec): SUM(P_i) / SUM(T_i)
	completionSpeedPerMin: number | null; // CS (min): SUM(P_i) / SUM(T_i)
	completionRate: number | null; // CR (0-100), terminal tasks only: (SUM(S_i) / N) * 100
	totalExecutionTimeMs: number | null; // Wall-clock max(end) - min(start)
	averageCompletionTimeMs: number | null; // CT, successful tasks only: SUM_{i in S}(T_i) / |S|
}

export interface DomainMetricsSummary {
	domain: string;
	summary: RequestSummary;
}

export interface SeqParallelAnalysisRecord {
	requestId: string;
	executionMode: "Sequential" | "Parallel";
	taskName: string;
	taskDomain: string;
	actionObject: string;
	totalTasks: number; // n
	totalSubtasks: number; // n - 1
	startTime: string | null;
	endTime: string | null;
	startMs: number | null;
	endMs: number | null;
	totalExecutionTimeMs: number | null; // internal ms, displayed in seconds
	speed: number | null; // numeric MPS / TE(s)
	maxProgressScore: number; // 0-100
	taskStatus: TaskStatus;
	executionResult: string;
	steps: Array<{
		step: number;
		instruction: string;
		classification: string;
		actionObject: string;
		dependsOn: string;
		consistency: string;
		status: StepStatus;
	}>;
}

export const createRequestId = (prefix: string): string => {
	const now = new Date();
	const stamp = now
		.toISOString()
		.replace(/[-:T.Z]/g, "")
		.slice(0, 14);
	const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
	return `${prefix}-${stamp}-${rand}`;
};

export const toIsoUtc = (ms: number | null | undefined): string | null => {
	if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
	return new Date(ms).toISOString();
};

export const round2 = (value: number): number => {
	return Math.round(value * 100) / 100;
};

/**
 * [FORMULA 11] Subtask Count Rule
 * Rule: If the total number of tasks/steps is n, the number of subtasks is always n - 1.
 * Formula: Subtasks = max(0, n - 1)
 */
export const calculateSubtaskCount = (totalCount: number): number => {
	if (!Number.isFinite(totalCount) || totalCount <= 0) return 0;
	return Math.max(0, Math.floor(totalCount) - 1);
};

/**
 * [FORMULA 5] Individual Task Progress Score (P_i / MPS) — n - 1 Rule
 * Formula: P_i = (min(completed, max(0, n - 1)) / n) * 100
 * Example: For n = 5 total steps (Subtasks = 4), max progress = (4 / 5) * 100 = 80.0%.
 *          For n = 6 total steps (Subtasks = 5), max progress = (5 / 6) * 100 = 83.33%.
 * Note: Binary Task Status (SUCCESS/FAILED) still checks that ALL mandatory steps pass.
 */
export const calculateMPS = (
	completedSteps: number,
	totalSteps: number
): number => {
	if (!Number.isFinite(totalSteps) || totalSteps <= 0) return 0;
	const maxSubtasks = calculateSubtaskCount(totalSteps);
	const safeCompleted = Math.min(Math.max(0, completedSteps), maxSubtasks);
	return round2((safeCompleted / totalSteps) * 100);
};

/**
 * [FORMULA 1] Average Progress Score (AS)
 * Formula: AS = SUM(P_i) / N
 * Where:
 *   P_i = progress percentage achieved in task i (0-100)
 *   N   = total number of evaluated tasks
 * Direction: Higher is better.
 */
export const calculateAS = (mpsValues: number[]): number => {
	if (!Array.isArray(mpsValues) || mpsValues.length === 0) return 0;
	const sum = mpsValues.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
	return round2(sum / mpsValues.length);
};

/**
 * [FORMULA 7] Total Execution Time (TET / TE)
 * Formula: TET = T_end - T_start
 * Stored internally in milliseconds (ms) for precision; formatted in seconds (s) in UI/Excel.
 */
export const calculateTE = (
	startMs: number | null | undefined,
	endMs: number | null | undefined
): number | null => {
	if (
		typeof startMs !== "number" ||
		typeof endMs !== "number" ||
		!Number.isFinite(startMs) ||
		!Number.isFinite(endMs)
	) {
		return null;
	}
	return Math.max(0, endMs - startMs);
};

/**
 * [FORMULA 8] Sequential Execution Time (TET_seq)
 * Formula: TET_seq = SUM_{i=1}^{n} T(A_i)
 * Used when actions execute one after another.
 */
export const calculateSequentialTET = (durationsMs: number[]): number => {
	return durationsMs.reduce(
		(acc, d) => acc + (Number.isFinite(d) && d > 0 ? d : 0),
		0
	);
};

/**
 * [FORMULA 9] Parallel Execution Time (TET_par)
 * Formula: TET_par = MAX_{1 <= i <= n} T(A_i)
 * Used when actions execute simultaneously in a parallel group.
 */
export const calculateParallelTET = (durationsMs: number[]): number => {
	const valid = durationsMs.filter((d) => Number.isFinite(d) && d > 0);
	return valid.length > 0 ? Math.max(...valid) : 0;
};

/**
 * [FORMULA 10] Combined Sequential-Parallel Execution Time (TET)
 * Formula: TET = SUM_{j=1}^{m} T(S_j) + SUM_{k=1}^{p} MAX_{i in P_k} T(A_i)
 * Where:
 *   S_j = sequential stage durations
 *   P_k = arrays of action durations executed simultaneously inside parallel group k
 */
export const calculateSeqParallelTET = (
	sequentialDurationsMs: number[],
	parallelGroupsMs: number[][]
): number => {
	const seqTotal = calculateSequentialTET(sequentialDurationsMs);
	const parTotal = parallelGroupsMs.reduce(
		(acc, group) => acc + calculateParallelTET(group),
		0
	);
	return seqTotal + parTotal;
};

/**
 * [FORMULA 2A] Single-Task Completion Speed (CS)
 * Formula: CS = P_i / T_i  (special case of SUM(P_i)/SUM(T_i) for N = 1 task)
 * Returns null if T_i <= 0 or missing (displayed as N/A, never Infinity).
 * Direction: Higher is better.
 */
export const calculateCS = (
	mps: number,
	teMs: number | null | undefined,
	unit: "sec" | "min" = "sec"
): number | null => {
	if (typeof teMs !== "number" || !Number.isFinite(teMs) || teMs <= 0) {
		return null;
	}
	const divisor = unit === "sec" ? 1000 : 60000;
	const teInUnit = teMs / divisor;
	if (teInUnit <= 0) return null;
	return round2(mps / teInUnit);
};

/**
 * [FORMULA 2B] Aggregate / Multi-Task Completion Speed (CS)
 * Formula: CS = SUM_{i=1}^{N}(P_i) / SUM_{i=1}^{N}(T_i)
 * Important: Uses total progress divided by TOTAL execution time (NOT average of individual speeds!).
 * Example: If sum(P_i) = 180 and sum(T_i) = 75 min, then CS = 180 / 75 = 2.40.
 * Returns null when total execution time <= 0 or no timed tasks exist.
 * Direction: Higher is better.
 */
export const calculateAggregateCS = (
	tasks: TaskEvaluation[],
	unit: "sec" | "min" = "sec"
): number | null => {
	if (!Array.isArray(tasks) || tasks.length === 0) return null;
	const timedTasks = tasks.filter(
		(t) =>
			typeof t.teMs === "number" &&
			Number.isFinite(t.teMs) &&
			t.teMs > 0
	);
	if (timedTasks.length === 0) return null;
	const totalProgress = timedTasks.reduce(
		(acc, t) => acc + (Number.isFinite(t.mps) ? t.mps : 0),
		0
	);
	const totalTimeMs = timedTasks.reduce((acc, t) => acc + (t.teMs || 0), 0);
	const divisor = unit === "sec" ? 1000 : 60000;
	const totalTimeInUnit = totalTimeMs / divisor;
	if (totalTimeInUnit <= 0) return null;
	return round2(totalProgress / totalTimeInUnit);
};

/**
 * [FORMULA 6] Binary Task Completion Indicator (S_i)
 * Formula:
 *   S_i = 1  if all mandatory goals / steps are satisfied
 *   S_i = 0  otherwise
 */
export const calculateBinaryCompletion = (
	allMandatoryGoalsSatisfied: boolean
): 1 | 0 => {
	return allMandatoryGoalsSatisfied ? 1 : 0;
};

/**
 * [FORMULA 3] Task Completion Rate (CR)
 * Formula: CR = (S / N) * 100 = (SUM_{i=1}^{N} S_i / N) * 100
 * Where:
 *   S = number of successfully completed tasks (S_i = 1)
 *   N = total number of terminal (evaluated) tasks (SUCCESS + FAILED)
 * Direction: Higher is better.
 */
export const calculateCR = (tasks: TaskEvaluation[]): number | null => {
	const terminal = tasks.filter(
		(t) => t.status === "SUCCESS" || t.status === "FAILED"
	);
	if (terminal.length === 0) return null;
	const succeeded = terminal.reduce(
		(acc, t) => acc + calculateBinaryCompletion(t.status === "SUCCESS"),
		0
	);
	return round2((succeeded / terminal.length) * 100);
};

/**
 * [FORMULA 4] Average Completion Time (CT)
 * Formula: CT = SUM_{i in S}(T_i) / |S|
 * Where:
 *   S   = set of successfully completed tasks only
 *   |S| = count of successfully completed tasks
 *   T_i = execution time of successful task i
 * Returns null (displayed as N/A) if no tasks succeeded.
 * Direction: Lower is better.
 */
export const calculateCT = (tasks: TaskEvaluation[]): number | null => {
	const successful = tasks.filter(
		(t) =>
			t.status === "SUCCESS" &&
			typeof t.teMs === "number" &&
			Number.isFinite(t.teMs)
	);
	if (successful.length === 0) return null;
	const totalMs = successful.reduce((acc, t) => acc + (t.teMs || 0), 0);
	return round2(totalMs / successful.length);
};

export const isConsistencyFlawed = (consistency?: string | null): boolean => {
	if (!consistency) return false;
	const normalized = consistency.trim().toLowerCase();
	return (
		normalized === "no" ||
		normalized === "fail" ||
		normalized === "failed" ||
		normalized.startsWith("no ") ||
		normalized.startsWith("no,") ||
		normalized.startsWith("no.")
	);
};

export const escapeHtml = (value: unknown): string => {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
};

export const parseStepNumber = (
	raw: unknown,
	fallback: number
): number => {
	if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
		return Math.floor(raw);
	}
	const match = String(raw ?? "").match(/\d+/);
	if (match) {
		const n = parseInt(match[0], 10);
		if (Number.isFinite(n) && n > 0) return n;
	}
	return fallback;
};

export const parseDependencyIds = (
	raw: number[] | string | null | undefined
): number[] => {
	if (Array.isArray(raw)) {
		return raw
			.map((n) => Number(n))
			.filter((n) => Number.isFinite(n) && n > 0);
	}
	if (typeof raw !== "string") return [];
	const lower = raw.trim().toLowerCase();
	if (!lower || lower === "none" || lower === "n/a" || lower === "—") {
		return [];
	}
	const matches = raw.match(/\d+/g);
	if (!matches) return [];
	return Array.from(
		new Set(matches.map((m) => parseInt(m, 10)).filter((n) => n > 0))
	);
};

export const hasDependencyOrderViolation = (
	stepId: number,
	dependencyIds: number[]
): boolean => {
	return dependencyIds.some((depId) => depId >= stepId);
};

/**
 * Formats an Action Object summary string from objects and/or actions arrays.
 */
export const formatActionObject = (
	actions?: string[] | string | null,
	objects?: string[] | string | null
): string => {
	const toArr = (v?: string[] | string | null): string[] => {
		if (!v) return [];
		if (Array.isArray(v)) {
			return v.map((x) => String(x).trim()).filter(Boolean);
		}
		return v
			.split(/,\s*|\n/)
			.map((x) => x.trim())
			.filter(Boolean);
	};
	const unique = (arr: string[]) => Array.from(new Set(arr));
	const actList = unique(toArr(actions));
	const objList = unique(toArr(objects));

	if (actList.length > 0 && objList.length > 0) {
		return `${actList.join(", ")} → ${objList.join(", ")}`;
	}
	if (objList.length > 0) return objList.join(", ");
	if (actList.length > 0) return actList.join(", ");
	return "—";
};

const ACTION_STOPWORDS = new Set([
	"the", "a", "an", "and", "or", "to", "of", "in", "on", "at", "for", "with",
	"from", "by", "into", "onto", "until", "then", "than", "as", "is", "are",
	"was", "were", "be", "been", "being", "it", "its", "this", "that", "these",
	"those", "your", "our", "their", "my", "all", "each", "every", "some", "any",
	"before", "after", "while", "when", "where", "if", "because", "so", "make",
	"do", "using", "use", "up", "out", "off", "over", "under", "again", "step",
	"item", "items", "none", "n/a", "na", "properly", "carefully", "together",
	"slowly", "quickly", "well", "ready", "clean", "dirty", "also", "both",
]);

const KNOWN_ACTION_VERBS = new Set([
	"add", "activate", "align", "apply", "approve", "arrange", "assemble", "bake",
	"blend", "boil", "brush", "build", "calibrate", "check", "chop", "clean",
	"close", "collect", "combine", "configure", "connect", "cook", "cool", "cover",
	"create", "cut", "deactivate", "deploy", "disconnect", "dispose", "dry", "empty",
	"execute", "fetch", "fill", "filter", "find", "fold", "fry", "gather", "get",
	"grind", "heat", "hold", "initialize", "insert", "inspect", "install", "label",
	"let", "load", "locate", "log", "lubricate", "measure", "mix", "monitor", "mop",
	"move", "open", "pack", "peel", "place", "plug", "position", "pour", "power",
	"preheat", "prepare", "press", "process", "pull", "push", "put", "read", "record",
	"remove", "repair", "replace", "rinse", "roll", "run", "sanitize", "saute",
	"sauté", "scan", "scrape", "scrub", "seal", "select", "serve", "set", "shake",
	"slice", "soak", "sort", "spray", "start", "steep", "stir", "stop", "store",
	"sweep", "switch", "test", "tidy", "tighten", "transfer", "trim", "turn",
	"unplug", "update", "vacuum", "verify", "wait", "warm", "wash", "wear", "weigh",
	"whisk", "wipe", "wrap", "write",
]);

const cleanNonEmptyValue = (v?: string | null): string => {
	const s = String(v ?? "").trim();
	if (!s || s === "—" || s === "-" || s.toLowerCase() === "none" || s.toLowerCase() === "n/a") {
		return "";
	}
	return s;
};

/**
 * Splits any combined "actions → objects" string into two SEPARATE, ALWAYS NON-EMPTY
 * `action` and `object` values for Excel exports.
 * Falls back to extracting verbs & target nouns from the instruction and/or task name
 * so Excel Action and Object columns are NEVER blank or "—".
 */
export const splitActionAndObject = (
	raw?: string | null,
	fallbackInstruction?: string | null,
	fallbackTaskName?: string | null,
	objectsList?: string[] | null
): { action: string; object: string } => {
	let action = "";
	let object = "";

	const rawStr = cleanNonEmptyValue(raw);
	if (rawStr) {
		const parts = rawStr.split(/\s*(?:→|->|&rarr;)\s*/);
		if (parts.length >= 2) {
			action = cleanNonEmptyValue(parts[0]);
			object = cleanNonEmptyValue(parts.slice(1).join(", "));
		} else {
			// Single list without arrow: classify tokens into actions vs objects
			const tokens = rawStr
				.split(/[,;\n]+/)
				.map((t) => t.trim())
				.filter((t) => cleanNonEmptyValue(t) !== "");
			const acts: string[] = [];
			const objs: string[] = [];
			tokens.forEach((tok) => {
				const lower = tok.toLowerCase();
				if (KNOWN_ACTION_VERBS.has(lower)) {
					acts.push(tok);
				} else {
					objs.push(tok);
				}
			});
			if (acts.length > 0) action = Array.from(new Set(acts)).join(", ");
			if (objs.length > 0) object = Array.from(new Set(objs)).join(", ");
		}
	}

	if (!object && Array.isArray(objectsList) && objectsList.length > 0) {
		const cleanedObjs = objectsList
			.map((o) => cleanNonEmptyValue(o))
			.filter(Boolean);
		if (cleanedObjs.length > 0) {
			object = Array.from(new Set(cleanedObjs)).join(", ");
		}
	}

	// Deterministic extraction from instruction text, then task name
	const candidateSources = [fallbackInstruction, fallbackTaskName]
		.map((s) => cleanNonEmptyValue(s))
		.filter(Boolean);

	for (const source of candidateSources) {
		if (action && object) break;

		const cleaned = source
			.replace(/^(?:step\s*\d+[:.)]?\s*)/i, "")
			.replace(/[.,;:!?()[\]{}"'`]/g, " ")
			.replace(/\s+/g, " ")
			.trim();
		const words = cleaned.split(" ").filter(Boolean);
		const lowerWords = words.map((w) => w.toLowerCase());

		if (!action) {
			const extractedActions: string[] = [];
			// First check known verbs in the sentence
			lowerWords.forEach((w) => {
				if (KNOWN_ACTION_VERBS.has(w)) {
					extractedActions.push(w);
				}
			});
			// If none matched, take the leading imperative verb (first non-stopword token)
			if (extractedActions.length === 0) {
				const firstVerb = lowerWords.find(
					(w) => w.length >= 2 && !/^\d+$/.test(w) && !ACTION_STOPWORDS.has(w)
				);
				if (firstVerb) extractedActions.push(firstVerb);
			}
			if (extractedActions.length > 0) {
				action = Array.from(new Set(extractedActions)).join(", ");
			}
		}

		if (!object) {
			const actionSet = new Set(
				action
					.split(/,\s*/)
					.map((a) => a.trim().toLowerCase())
					.filter(Boolean)
			);
			const extractedObjects = words
				.filter((w) => {
					const lw = w.toLowerCase();
					return (
						lw.length >= 2 &&
						!/^\d+$/.test(lw) &&
						!ACTION_STOPWORDS.has(lw) &&
						!KNOWN_ACTION_VERBS.has(lw) &&
						!actionSet.has(lw)
					);
				})
				.map((w) => w.toLowerCase());
			if (extractedObjects.length > 0) {
				object = Array.from(new Set(extractedObjects)).slice(0, 6).join(", ");
			}
		}
	}

	return {
		action: action || "execute",
		object: object || "task target",
	};
};

/**
 * Extracts a clean task name & separate domain from legacy or new TaskEvaluation records.
 */
export const getCleanTaskNameAndDomain = (
	record: TaskEvaluation
): { taskName: string; taskDomain: string } => {
	let name = String(record.taskName || "").trim();
	// Strip legacy "[CustomFlow | Domain]" prefixes if present in cached localStorage records
	const prefixMatch = name.match(/^\[([^\]|]+)(?:\|\s*([^\]]+))?\]\s*(.*)$/);
	let inferredDomain = "";
	if (prefixMatch) {
		inferredDomain = (prefixMatch[2] || "").trim();
		name = (prefixMatch[3] || name).trim();
	}
	const domain =
		(record.taskCategory || "").trim() ||
		inferredDomain ||
		inferTaskDomain(name);
	return {
		taskName: name || "Untitled Task",
		taskDomain: domain || "General",
	};
};

export const inferTaskDomain = (taskText: string): string => {
	const lower = (taskText || "").toLowerCase();
	if (
		/\b(cook|bak|boil|fry|stir|cake|cookie|noodle|rice|coffee|tea|soup|salad|bread|recipe|ingredient|kitchen|oven|pot|pan)\b/.test(
			lower
		)
	) {
		return "Cooking";
	}
	if (
		/\b(lab|ups|switch|beaker|acid|copper|sulfate|circuit|sensor|voltage|chemical|microscope|specimen|calibrat|oscilloscope)\b/.test(
			lower
		)
	) {
		return "Laboratory";
	}
	if (
		/\b(react|code|deploy|git|server|api|app|software|database|npm|docker|python|node|website|bug|test)\b/.test(
			lower
		)
	) {
		return "Software & IT";
	}
	if (
		/\b(clean|wash|sanitize|sweep|mop|tidy|vacuum|maintenance|repair|replace|inspect|filter|lubricat)\b/.test(
			lower
		)
	) {
		return "Maintenance";
	}
	if (
		/\b(email|report|invoice|schedule|meeting|document|file|budget|approve|admin|office)\b/.test(
			lower
		)
	) {
		return "Office & Admin";
	}
	if (/\b(patient|medicine|nurse|doctor|health|clinic|bandage|steril)\b/.test(lower)) {
		return "Healthcare";
	}
	return "General";
};

export const buildTaskEvaluation = (params: {
	requestId: string;
	taskId: string;
	flowName: FlowName;
	model: string;
	taskCategory?: string;
	actionObject?: string;
	taskName: string;
	goalDefinition: string;
	steps: StepEvent[];
	taskStartMs: number | null;
	taskEndMs: number | null;
	inProgress?: boolean;
	taskError?: string;
	usedFallback?: boolean;
	reviewPhaseDurationMs?: number | null;
	finalizeDurationMs?: number | null;
	executionResult?: string;
}): TaskEvaluation => {
	const {
		requestId,
		taskId,
		flowName,
		model,
		taskCategory,
		actionObject,
		taskName,
		goalDefinition,
		steps,
		taskStartMs,
		taskEndMs,
		inProgress = false,
		taskError = "",
		usedFallback = false,
		reviewPhaseDurationMs = null,
		finalizeDurationMs = null,
		executionResult,
	} = params;

	const totalSteps = steps.length;
	const subtaskCount = calculateSubtaskCount(totalSteps);
	const completedSteps = Math.min(
		steps.filter((s) => s.status === "SUCCESS").length,
		totalSteps
	);
	const mps = calculateMPS(completedSteps, totalSteps);
	const teMs = calculateTE(taskStartMs, taskEndMs);
	const csPerSec = calculateCS(mps, teMs, "sec");
	const csPerMin = calculateCS(mps, teMs, "min");

	const mandatorySteps = steps.filter((s) => s.mandatory !== false);
	const failedMandatory = mandatorySteps.filter((s) => s.status !== "SUCCESS");

	// Resolve task-level Action Object cleanly if not explicitly supplied
	const derivedObjects = Array.from(
		new Set(
			steps.flatMap((s) =>
				Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
			)
		)
	);
	const resolvedActionObject =
		(actionObject || "").trim() ||
		(derivedObjects.length > 0 ? derivedObjects.join(", ") : "—");

	const resolvedDomain =
		(taskCategory || "").trim() || inferTaskDomain(taskName);

	let status: TaskStatus;
	let successIndicator: 1 | 0 | null;
	let goalVerificationStatus: "PASS" | "FAIL" | "PENDING";
	const reasons: string[] = [];

	if (inProgress) {
		status = "IN_PROGRESS";
		successIndicator = null;
		goalVerificationStatus = "PENDING";
	} else {
		if (taskError) reasons.push(taskError);
		if (usedFallback) reasons.push("Fallback sample output used due to LLM failure");
		if (totalSteps === 0) reasons.push("No executable steps were generated");
		if (failedMandatory.length > 0) {
			const detail = failedMandatory
				.map((s) =>
					s.error
						? `Step ${s.stepId}: ${s.error}`
						: `Step ${s.stepId} (${s.status})`
				)
				.join("; ");
			reasons.push(detail);
		}

		const allPassed =
			!taskError &&
			!usedFallback &&
			totalSteps > 0 &&
			failedMandatory.length === 0;

		successIndicator = calculateBinaryCompletion(allPassed);
		if (successIndicator === 1) {
			status = "SUCCESS";
			goalVerificationStatus = "PASS";
		} else {
			status = "FAILED";
			goalVerificationStatus = "FAIL";
		}
	}

	const defaultResult =
		status === "SUCCESS"
			? `All ${totalSteps} steps (${subtaskCount} subtasks) executed and verified successfully.`
			: status === "FAILED"
			? reasons.join(" | ") || "One or more mandatory steps failed verification."
			: `Execution in progress (${completedSteps} of ${totalSteps} steps completed).`;

	return {
		requestId,
		taskId,
		flowName,
		model,
		taskCategory: resolvedDomain,
		actionObject: resolvedActionObject,
		taskName,
		goalDefinition,
		totalSteps,
		subtaskCount,
		completedSteps,
		mps,
		taskStartTime: toIsoUtc(taskStartMs),
		taskEndTime: toIsoUtc(taskEndMs),
		taskStartMs,
		taskEndMs,
		teMs,
		csPerSec,
		csPerMin,
		status,
		successIndicator,
		goalVerificationStatus,
		failureReason: reasons.join(" | "),
		steps,
		calculationVersion: CALCULATION_VERSION,
		usedFallback,
		reviewPhaseDurationMs,
		finalizeDurationMs,
		executionResult: executionResult || defaultResult,
	};
};

/**
 * Computes overall summary metrics across a set of tasks using:
 *   - AS = SUM(P_i) / N
 *   - CS = SUM(P_i) / SUM(T_i)  (total progress / total time, in sec and min)
 *   - CR = (SUM(S_i) / N_terminal) * 100
 *   - CT = SUM_{i in S}(T_i) / |S|
 *   - TET = max(T_end) - min(T_start)
 */
export const computeRequestSummary = (
	tasks: TaskEvaluation[]
): RequestSummary => {
	const totalTaskCount = tasks.length;
	const successfulTaskCount = tasks.filter(
		(t) => t.status === "SUCCESS"
	).length;
	const failedTaskCount = tasks.filter((t) => t.status === "FAILED").length;
	const inProgressTaskCount = tasks.filter(
		(t) => t.status === "IN_PROGRESS"
	).length;
	const terminalTaskCount = successfulTaskCount + failedTaskCount;

	const averageProgressScore = calculateAS(tasks.map((t) => t.mps));
	const completionSpeedPerSec = calculateAggregateCS(tasks, "sec");
	const completionSpeedPerMin = calculateAggregateCS(tasks, "min");
	const completionRate = calculateCR(tasks);
	const averageCompletionTimeMs = calculateCT(tasks);

	const starts = tasks
		.map((t) => t.taskStartMs)
		.filter((ms): ms is number => typeof ms === "number" && Number.isFinite(ms));
	const ends = tasks
		.map((t) => t.taskEndMs)
		.filter((ms): ms is number => typeof ms === "number" && Number.isFinite(ms));

	const totalExecutionTimeMs =
		starts.length > 0 && ends.length > 0
			? Math.max(0, Math.max(...ends) - Math.min(...starts))
			: null;

	return {
		totalTaskCount,
		terminalTaskCount,
		successfulTaskCount,
		failedTaskCount,
		inProgressTaskCount,
		averageProgressScore,
		completionSpeedPerSec,
		completionSpeedPerMin,
		completionRate,
		totalExecutionTimeMs,
		averageCompletionTimeMs,
	};
};

export interface BestModelRecommendation {
	winnerLabel: string;
	winnerModel: string;
	winnerStatus: TaskStatus;
	reason: string;
	highlights: string[];
}

/**
 * Evaluates all compared AI models for the current task and suggests the best
 * model with a clear, metric-backed explanation.
 * Ranking criteria:
 *   1. Binary Task Status (SUCCESS beats FAILED)
 *   2. Higher Max Progress Score (MPS, using (n - 1) / n * 100)
 *   3. Higher Completion Speed (CS) / Faster Total Execution Time (TE)
 *   4. More complete, consistent step coverage
 */
export const getBestModelRecommendation = (
	entries: Array<{ providerLabel: string; evaluation: TaskEvaluation }>
): BestModelRecommendation | null => {
	if (!entries || entries.length === 0) return null;

	const sorted = [...entries].sort((a, b) => {
		const aSuccess = a.evaluation.status === "SUCCESS" ? 1 : 0;
		const bSuccess = b.evaluation.status === "SUCCESS" ? 1 : 0;
		if (aSuccess !== bSuccess) return bSuccess - aSuccess;

		if (Math.abs(b.evaluation.mps - a.evaluation.mps) > 0.01) {
			return b.evaluation.mps - a.evaluation.mps;
		}

		const aTe =
			typeof a.evaluation.teMs === "number" && a.evaluation.teMs > 0
				? a.evaluation.teMs
				: Number.POSITIVE_INFINITY;
		const bTe =
			typeof b.evaluation.teMs === "number" && b.evaluation.teMs > 0
				? b.evaluation.teMs
				: Number.POSITIVE_INFINITY;
		if (aTe !== bTe) return aTe - bTe;

		const aCs = a.evaluation.csPerSec ?? -1;
		const bCs = b.evaluation.csPerSec ?? -1;
		if (aCs !== bCs) return bCs - aCs;

		return b.evaluation.totalSteps - a.evaluation.totalSteps;
	});

	const winner = sorted[0];
	const runnerUp = sorted[1];
	const wEval = winner.evaluation;
	const highlights: string[] = [];
	const parts: string[] = [];

	if (wEval.status === "SUCCESS") {
		highlights.push("Task Verified (SUCCESS)");
		parts.push(
			`achieved SUCCESS (${wEval.completedSteps}/${wEval.totalSteps} steps verified, ${wEval.subtaskCount} subtasks, ${wEval.mps.toFixed(1)}% Max Progress Score)`
		);
	} else {
		highlights.push(`Highest Progress (${wEval.mps.toFixed(1)}%)`);
		parts.push(
			`had the best available result (${wEval.status}, ${wEval.mps.toFixed(1)}% Max Progress Score) — none of the models passed all checks`
		);
	}

	if (typeof wEval.teMs === "number" && wEval.teMs > 0) {
		highlights.push(`TE: ${formatDuration(wEval.teMs)}`);
		if (
			runnerUp &&
			typeof runnerUp.evaluation.teMs === "number" &&
			runnerUp.evaluation.teMs > wEval.teMs
		) {
			const diffSec = (runnerUp.evaluation.teMs - wEval.teMs) / 1000;
			parts.push(
				`finished in ${formatDuration(wEval.teMs)} (${diffSec.toFixed(2)} s faster than ${runnerUp.providerLabel})`
			);
		} else {
			parts.push(`finished in ${formatDuration(wEval.teMs)}`);
		}
	}

	if (typeof wEval.csPerSec === "number") {
		highlights.push(`CS: ${formatCS(wEval.csPerSec)}`);
		if (
			runnerUp &&
			typeof runnerUp.evaluation.csPerSec === "number" &&
			wEval.csPerSec > runnerUp.evaluation.csPerSec
		) {
			parts.push(
				`delivered higher Speed (CS: ${formatCS(wEval.csPerSec)} vs ${formatCS(runnerUp.evaluation.csPerSec)})`
			);
		}
	}

	if (
		runnerUp &&
		wEval.status === "SUCCESS" &&
		runnerUp.evaluation.status !== "SUCCESS"
	) {
		parts.push(
			`while ${runnerUp.providerLabel} failed verification`
		);
	}

	return {
		winnerLabel: winner.providerLabel,
		winnerModel: wEval.model,
		winnerStatus: wEval.status,
		reason: `${winner.providerLabel} (${wEval.model}) is recommended for this task because it ${parts.join(", ")}.`,
		highlights,
	};
};

export interface BestModeRecommendation {
	winnerMode: "Sequential" | "Parallel";
	reason: string;
	highlights: string[];
}

/**
 * Compares Sequential vs Parallel execution records for SeqParallelo and
 * suggests the best mode for the task with a clear metric-backed reason.
 */
export const getBestSeqParallelRecommendation = (
	records: SeqParallelAnalysisRecord[]
): BestModeRecommendation | null => {
	const seq = records.find((r) => r.executionMode === "Sequential");
	const par = records.find((r) => r.executionMode === "Parallel");
	if (!seq && !par) return null;
	if (seq && !par) {
		return {
			winnerMode: "Sequential",
			reason: `Sequential mode is selected (${seq.totalTasks} steps, ${seq.maxProgressScore.toFixed(1)}% Max Progress Score, ${formatDuration(seq.totalExecutionTimeMs)}). Run Parallel mode too for a head-to-head comparison.`,
			highlights: [seq.taskStatus, `TE: ${formatDuration(seq.totalExecutionTimeMs)}`],
		};
	}
	if (!seq && par) {
		return {
			winnerMode: "Parallel",
			reason: `Parallel mode is selected (${par.totalTasks} steps, ${par.maxProgressScore.toFixed(1)}% Max Progress Score, ${formatDuration(par.totalExecutionTimeMs)}). Run Sequential mode too for a head-to-head comparison.`,
			highlights: [par.taskStatus, `TE: ${formatDuration(par.totalExecutionTimeMs)}`],
		};
	}

	const seqOk = seq!.taskStatus === "SUCCESS" ? 1 : 0;
	const parOk = par!.taskStatus === "SUCCESS" ? 1 : 0;
	const seqTe = seq!.totalExecutionTimeMs ?? Number.POSITIVE_INFINITY;
	const parTe = par!.totalExecutionTimeMs ?? Number.POSITIVE_INFINITY;
	const parIndependent = par!.steps.filter((s) => {
		const d = (s.dependsOn || "").trim().toLowerCase();
		return !d || d === "none" || d === "—" || d === "-";
	}).length;

	let winner: SeqParallelAnalysisRecord;
	let other: SeqParallelAnalysisRecord;

	if (parOk !== seqOk) {
		winner = parOk > seqOk ? par! : seq!;
		other = parOk > seqOk ? seq! : par!;
	} else if (Math.abs(par!.maxProgressScore - seq!.maxProgressScore) > 0.01) {
		winner = par!.maxProgressScore > seq!.maxProgressScore ? par! : seq!;
		other = par!.maxProgressScore > seq!.maxProgressScore ? seq! : par!;
	} else if (parTe !== seqTe) {
		winner = parTe < seqTe ? par! : seq!;
		other = parTe < seqTe ? seq! : par!;
	} else {
		winner = parIndependent >= 2 ? par! : seq!;
		other = winner === par ? seq! : par!;
	}

	const highlights: string[] = [
		`${winner.taskStatus}`,
		`MPS: ${winner.maxProgressScore.toFixed(1)}%`,
		`TE: ${formatDuration(winner.totalExecutionTimeMs)}`,
		`CS: ${formatCS(winner.speed)}`,
	];

	const reasons: string[] = [];
	if (winner.taskStatus === "SUCCESS" && other.taskStatus !== "SUCCESS") {
		reasons.push(`it passed all mandatory verification checks while ${other.executionMode} failed`);
	} else {
		reasons.push(`it achieved ${winner.taskStatus} (${winner.maxProgressScore.toFixed(1)}% Max Progress Score, ${winner.totalSubtasks} subtasks)`);
	}

	if (
		typeof winner.totalExecutionTimeMs === "number" &&
		typeof other.totalExecutionTimeMs === "number" &&
		winner.totalExecutionTimeMs < other.totalExecutionTimeMs
	) {
		const diff = (other.totalExecutionTimeMs - winner.totalExecutionTimeMs) / 1000;
		reasons.push(
			`it completed ${diff.toFixed(2)} s faster (${formatDuration(winner.totalExecutionTimeMs)} vs ${formatDuration(other.totalExecutionTimeMs)})`
		);
	}

	if (
		typeof winner.speed === "number" &&
		typeof other.speed === "number" &&
		winner.speed > other.speed
	) {
		reasons.push(
			`it delivered higher Completion Speed (CS: ${formatCS(winner.speed)} vs ${formatCS(other.speed)})`
		);
	}

	if (winner.executionMode === "Parallel" && parIndependent >= 2) {
		reasons.push(
			`${parIndependent} independent steps can be executed concurrently to minimize idle time`
		);
	} else if (winner.executionMode === "Sequential") {
		reasons.push(
			`strict step-by-step ordering reduces dependency conflicts for this task`
		);
	}

	return {
		winnerMode: winner.executionMode,
		reason: `${winner.executionMode} Execution is recommended for this task because ${reasons.join(", ")}.`,
		highlights,
	};
};

/**
 * [FORMULA 12] Domain-wise Evaluation Summary
 * Groups tasks by Task Domain (e.g., Cooking, Household Activities, Laboratory Work)
 * and independently calculates AS, CS = SUM(P_i)/SUM(T_i), CR, and CT per domain.
 */
export const calculateDomainMetrics = (
	tasks: TaskEvaluation[]
): DomainMetricsSummary[] => {
	const uniqueDomains = Array.from(
		new Set(tasks.map((r) => getCleanTaskNameAndDomain(r).taskDomain))
	);
	return uniqueDomains.map((domain) => {
		const domainTasks = tasks.filter(
			(r) =>
				getCleanTaskNameAndDomain(r).taskDomain.trim().toLowerCase() ===
				domain.trim().toLowerCase()
		);
		return {
			domain,
			summary: computeRequestSummary(domainTasks),
		};
	});
};

/**
 * Standard 12-hour AM/PM time WITHOUT milliseconds (e.g., "01:26:15 PM").
 */
export const formatTimestampLocal = (
	value: string | number | null | undefined
): string => {
	if (value === null || value === undefined || value === "") return "—";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "—";
	const rawHours = date.getHours();
	const period = rawHours >= 12 ? "PM" : "AM";
	const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
	const hh = String(hours12).padStart(2, "0");
	const mm = String(date.getMinutes()).padStart(2, "0");
	const ss = String(date.getSeconds()).padStart(2, "0");
	return `${hh}:${mm}:${ss} ${period}`;
};

/**
 * Formats duration strictly in SECONDS ONLY ("s"). Never displays milliseconds ("ms").
 */
export const formatDuration = (ms: number | null | undefined): string => {
	if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
	if (ms < 0) return "0.00 s";
	return `${(ms / 1000).toFixed(2)} s`;
};

/**
 * Formats Speed (CS) strictly as a plain numeric value (no "%" or "/s").
 */
export const formatCS = (csValue: number | null | undefined): string => {
	if (typeof csValue !== "number" || !Number.isFinite(csValue)) return "N/A";
	return csValue.toFixed(2);
};

// --- Append-only localStorage persistence ---

export const loadEvaluationLog = (): TaskEvaluation[] => {
	try {
		const raw = localStorage.getItem(EVALUATION_LOG_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
};

export const appendEvaluationRecord = (
	record: TaskEvaluation
): TaskEvaluation[] => {
	const existing = loadEvaluationLog();
	const idx = existing.findIndex(
		(r) => r.requestId === record.requestId && r.taskId === record.taskId
	);
	let updated: TaskEvaluation[];
	if (idx >= 0) {
		updated = [...existing];
		updated[idx] = record;
	} else {
		updated = [...existing, record];
	}
	try {
		localStorage.setItem(EVALUATION_LOG_KEY, JSON.stringify(updated));
	} catch (error) {
		console.warn("Failed to persist evaluation log to localStorage:", error);
	}
	return updated;
};

export const clearEvaluationLog = (): void => {
	try {
		localStorage.removeItem(EVALUATION_LOG_KEY);
	} catch {
		// ignore
	}
};

// --- Excel Workbook Helpers (SpreadsheetML XML with live formulas) ---

const escapeXml = (value: unknown): string => {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
};

const safeExcelText = (value: unknown): string => {
	const str = String(value ?? "");
	if (/^[=+\-@\t\r]/.test(str)) {
		return `'${str}`;
	}
	return str;
};

const toExcelDateTime = (iso: string | null | undefined): string | null => {
	if (!iso) return null;
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return null;
	// Remove milliseconds for clean seconds-only Excel display
	return d.toISOString().replace(/\.\d{3}Z$/, "");
};

const xmlCellStr = (val: unknown, styleId?: string): string => {
	const style = styleId ? ` ss:StyleID="${styleId}"` : "";
	return `<Cell${style}><Data ss:Type="String">${escapeXml(
		safeExcelText(val)
	)}</Data></Cell>`;
};

const xmlCellNum = (val: number | null | undefined, styleId?: string): string => {
	const style = styleId ? ` ss:StyleID="${styleId}"` : "";
	if (typeof val !== "number" || !Number.isFinite(val)) {
		return `<Cell${style}><Data ss:Type="String"></Data></Cell>`;
	}
	return `<Cell${style}><Data ss:Type="Number">${val}</Data></Cell>`;
};

const xmlCellDateTime = (
	iso: string | null | undefined,
	styleId = "DateTime"
): string => {
	const formatted = toExcelDateTime(iso);
	if (!formatted) {
		return `<Cell><Data ss:Type="String"></Data></Cell>`;
	}
	return `<Cell ss:StyleID="${styleId}"><Data ss:Type="DateTime">${formatted}</Data></Cell>`;
};

const xmlCellFormula = (
	formulaR1C1: string,
	cachedValue: number | string | null,
	styleId?: string
): string => {
	const style = styleId ? ` ss:StyleID="${styleId}"` : "";
	const type =
		typeof cachedValue === "number" && Number.isFinite(cachedValue)
			? "Number"
			: "String";
	const val =
		type === "Number" ? String(cachedValue) : escapeXml(cachedValue ?? "");
	return `<Cell${style} ss:Formula="${escapeXml(
		formulaR1C1
	)}"><Data ss:Type="${type}">${val}</Data></Cell>`;
};

const headerRow = (titles: string[]): string => {
	return `<Row>${titles.map((t) => xmlCellStr(t, "Header")).join("")}</Row>`;
};

const makeColumns = (widths: number[]): string =>
	widths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ");

const EXCEL_STYLES = ` <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F172A" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="SectionHeader">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#1E3A8A"/>
   <Interior ss:Color="#E0E7FF" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Winner">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/>
   <Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Label">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E293B"/>
   <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="DateTime">
   <NumberFormat ss:Format="yyyy-mm-dd hh:mm:ss AM/PM"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="StatusSuccess">
   <Font ss:Bold="1" ss:Color="#166534"/>
   <Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="StatusFailed">
   <Font ss:Bold="1" ss:Color="#991B1B"/>
   <Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="StatusPending">
   <Font ss:Bold="1" ss:Color="#92400E"/>
   <Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/>
  </Style>
 </Styles>`;

const triggerXmlDownload = (xml: string, filename: string): void => {
	const blob = new Blob([xml], {
		type: "application/vnd.ms-excel;charset=utf-8;",
	});
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
};

/**
 * ALL TASKS DATASET Excel Export (cleanly aligned, separate Task Name & Task Domain columns,
 * subtasks = n - 1, seconds-only durations, no Timing Source, no last 3 unnecessary columns).
 */
export const generateEvaluationWorkbookXml = (
	records: TaskEvaluation[]
): string => {
	// Sheet 1: Evaluation_Log (18 clean aligned columns — separate Action & Object columns)
	const evalHeaders = [
		"Request ID", // C1 (A)
		"Task ID", // C2 (B)
		"Task Name", // C3 (C) — separate column
		"Task Domain", // C4 (D) — separate column
		"Flow", // C5 (E)
		"Action", // C6 (F) — separate column (never empty)
		"Object", // C7 (G) — separate column (never empty)
		"Total Steps (TT)", // C8 (H)
		"Subtasks (n - 1)", // C9 (I)
		"Max Progress Score (%)", // C10 (J)
		"Average Progress Score (AS, %)", // C11 (K)
		"Task Start Time (ST)", // C12 (L)
		"Task End Time (ET)", // C13 (M)
		"Total Execution Time (TE, s)", // C14 (N) — seconds only
		"Speed (CS)", // C15 (O) — numeric value only
		"Task Status", // C16 (P)
		"Task Completion Rate (CR, %)", // C17 (Q)
		"Average Completion Time (CT, s)", // C18 (R)
	];

	const evalRows = records.map((r) => {
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
		const subtasks = calculateSubtaskCount(r.totalSteps);
		const teSec = typeof r.teMs === "number" ? round2(r.teMs / 1000) : null;
		const reqTasks = records.filter((x) => x.requestId === r.requestId);
		const summary = computeRequestSummary(reqTasks);

		// Average Completion Time (CT) calculated across ALL SUCCESS tasks in the same Task Domain
		const normalizedDomain = taskDomain.trim().toLowerCase();
		const domainSuccessfulTasks = records.filter(
			(x) =>
				getCleanTaskNameAndDomain(x).taskDomain.trim().toLowerCase() ===
					normalizedDomain &&
				x.status === "SUCCESS" &&
				typeof x.teMs === "number" &&
				Number.isFinite(x.teMs)
		);
		const domainCtSec =
			domainSuccessfulTasks.length > 0
				? round2(
						domainSuccessfulTasks.reduce(
							(acc, x) => acc + (x.teMs || 0),
							0
						) /
							domainSuccessfulTasks.length /
							1000
				  )
				: null;

		const { action: taskAction, object: taskObject } = splitActionAndObject(
			r.actionObject,
			r.steps.map((s) => s.description).join(" "),
			taskName,
			Array.from(
				new Set(
					r.steps.flatMap((s) =>
						Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
					)
				)
			)
		);

		return `<Row>${[
			xmlCellStr(r.requestId),
			xmlCellStr(r.taskId),
			xmlCellStr(taskName),
			xmlCellStr(taskDomain),
			xmlCellStr(r.flowName),
			xmlCellStr(taskAction),
			xmlCellStr(taskObject),
			xmlCellNum(r.totalSteps),
			// C9: Subtasks = n - 1
			xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
			// C10: Max Progress Score (numeric 0-100)
			xmlCellNum(r.mps, "Num2"),
			// C11: AS = AVERAGEIF per Task Domain
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(C4,RC4,C10),0)",
				round2(
					records
						.filter(
							(x) =>
								getCleanTaskNameAndDomain(x).taskDomain
									.trim()
									.toLowerCase() === normalizedDomain
						)
						.reduce((acc, x, _, arr) => acc + x.mps / arr.length, 0)
				),
				"Num2"
			),
			// C12: Start Time (AM/PM, no ms)
			xmlCellDateTime(r.taskStartTime),
			// C13: End Time (AM/PM, no ms)
			xmlCellDateTime(r.taskEndTime),
			// C14: TE in seconds = (ET - ST) * 86400
			xmlCellFormula(
				'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*86400)',
				teSec,
				"Num2"
			),
			// C15: Speed (CS) = MPS / TE(s) — numeric only
			xmlCellFormula('=IFERROR(RC[-5]/RC[-1],"")', r.csPerSec, "Num2"),
			// C16: Task Status
			xmlCellStr(
				r.status,
				r.status === "SUCCESS"
					? "StatusSuccess"
					: r.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			),
			// C17: CR (%)
			xmlCellFormula(
				'=IFERROR(COUNTIFS(C1,RC1,C16,"SUCCESS")/(COUNTIFS(C1,RC1,C16,"SUCCESS")+COUNTIFS(C1,RC1,C16,"FAILED"))*100,0)',
				summary.completionRate,
				"Num2"
			),
			// C18: CT (s) — Average Completion Time of SUCCESS tasks in THIS Task Domain (C4)
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(C14,C4,RC4,C16,"SUCCESS"),"")',
				domainCtSec,
				"Num2"
			),
		].join("")}</Row>`;
	});

	// Sheet 2: Overall_Performance (seconds only, cross-sheet formulas aligned to new columns)
	const overallSummary = computeRequestSummary(records);
	const allStarts = records
		.map((t) => t.taskStartMs)
		.filter((n): n is number => typeof n === "number");
	const allEnds = records
		.map((t) => t.taskEndMs)
		.filter((n): n is number => typeof n === "number");
	const overallStartIso =
		allStarts.length > 0 ? toIsoUtc(Math.min(...allStarts)) : null;
	const overallEndIso =
		allEnds.length > 0 ? toIsoUtc(Math.max(...allEnds)) : null;
	const overallTetSec =
		typeof overallSummary.totalExecutionTimeMs === "number"
			? round2(overallSummary.totalExecutionTimeMs / 1000)
			: null;
	const overallCtSec =
		typeof overallSummary.averageCompletionTimeMs === "number"
			? round2(overallSummary.averageCompletionTimeMs / 1000)
			: null;

	const reqHeaders = [
		"Scope / Request ID",
		"Start Time",
		"End Time",
		"Total Tasks (n)",
		"Subtasks (n - 1)",
		"Successful Tasks",
		"Failed Tasks",
		"Average Progress Score (AS, %)",
		"Completion Speed (CS = SUM P_i / SUM T_i)",
		"Task Completion Rate (CR, %)",
		"Total Execution Time (TET, s)",
		"Average Completion Time (CT, s)",
	];

	const overallRow = `<Row>${[
		xmlCellStr("ALL TASKS (OVERALL AVERAGE)", "Header"),
		xmlCellDateTime(overallStartIso),
		xmlCellDateTime(overallEndIso),
		xmlCellFormula(
			"=COUNTA(Evaluation_Log!C1)-1",
			overallSummary.totalTaskCount
		),
		xmlCellFormula(
			"=IF(RC[-1]>0,RC[-1]-1,0)",
			calculateSubtaskCount(overallSummary.totalTaskCount)
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C16,"SUCCESS")',
			overallSummary.successfulTaskCount
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C16,"FAILED")',
			overallSummary.failedTaskCount
		),
		xmlCellFormula(
			"=IFERROR(AVERAGE(Evaluation_Log!C10),0)",
			overallSummary.averageProgressScore,
			"Num2"
		),
		// Fixed: Aggregate CS = SUM(P_i) / SUM(T_i) across all evaluated tasks
		xmlCellFormula(
			'=IFERROR(SUM(Evaluation_Log!C10)/SUM(Evaluation_Log!C14),"")',
			overallSummary.completionSpeedPerSec,
			"Num2"
		),
		// Fixed: CR counts ONLY terminal tasks (SUCCESS + FAILED), never blank Excel rows
		xmlCellFormula(
			'=IFERROR(COUNTIF(Evaluation_Log!C16,"SUCCESS")/(COUNTIF(Evaluation_Log!C16,"SUCCESS")+COUNTIF(Evaluation_Log!C16,"FAILED"))*100,0)',
			overallSummary.completionRate,
			"Num2"
		),
		xmlCellFormula(
			'=IF(OR(RC[-9]="",RC[-8]=""),"",(RC[-8]-RC[-9])*86400)',
			overallTetSec,
			"Num2"
		),
		xmlCellFormula(
			'=IFERROR(AVERAGEIF(Evaluation_Log!C16,"SUCCESS",Evaluation_Log!C14),"")',
			overallCtSec,
			"Num2"
		),
	].join("")}</Row>`;

	const uniqueRequestIds = Array.from(new Set(records.map((r) => r.requestId)));
	const uniqueDomains = Array.from(
		new Set(records.map((r) => getCleanTaskNameAndDomain(r).taskDomain))
	);
	const domainSummaryRows = uniqueDomains.map((domain) => {
		const domainTasks = records.filter(
			(r) =>
				getCleanTaskNameAndDomain(r).taskDomain.trim().toLowerCase() ===
				domain.trim().toLowerCase()
		);
		const summary = computeRequestSummary(domainTasks);
		const starts = domainTasks
			.map((t) => t.taskStartMs)
			.filter((n): n is number => typeof n === "number");
		const ends = domainTasks
			.map((t) => t.taskEndMs)
			.filter((n): n is number => typeof n === "number");
		const dStartIso = starts.length > 0 ? toIsoUtc(Math.min(...starts)) : null;
		const dEndIso = ends.length > 0 ? toIsoUtc(Math.max(...ends)) : null;
		const tetSec =
			typeof summary.totalExecutionTimeMs === "number"
				? round2(summary.totalExecutionTimeMs / 1000)
				: null;
		const ctSec =
			typeof summary.averageCompletionTimeMs === "number"
				? round2(summary.averageCompletionTimeMs / 1000)
				: null;

		return `<Row>${[
			xmlCellStr(domain, "SectionHeader"),
			xmlCellDateTime(dStartIso),
			xmlCellDateTime(dEndIso),
			xmlCellFormula("=COUNTIF(Evaluation_Log!C4,RC1)", summary.totalTaskCount),
			xmlCellFormula(
				"=IF(RC[-1]>0,RC[-1]-1,0)",
				calculateSubtaskCount(summary.totalTaskCount)
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C16,"SUCCESS")',
				summary.successfulTaskCount
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C16,"FAILED")',
				summary.failedTaskCount
			),
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(Evaluation_Log!C4,RC1,Evaluation_Log!C10),0)",
				summary.averageProgressScore,
				"Num2"
			),
			// Domain-wise Aggregate CS = SUM(P_i in domain) / SUM(T_i in domain)
			xmlCellFormula(
				'=IFERROR(SUMIF(Evaluation_Log!C4,RC1,Evaluation_Log!C10)/SUMIF(Evaluation_Log!C4,RC1,Evaluation_Log!C14),"")',
				summary.completionSpeedPerSec,
				"Num2"
			),
			// Fixed: Domain-wise CR divides by (SUCCESS + FAILED) only, never blank rows
			xmlCellFormula(
				'=IFERROR(COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C16,"SUCCESS")/(COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C16,"SUCCESS")+COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C16,"FAILED"))*100,0)',
				summary.completionRate,
				"Num2"
			),
			xmlCellFormula(
				'=IF(OR(RC[-9]="",RC[-8]=""),"",(RC[-8]-RC[-9])*86400)',
				tetSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(Evaluation_Log!C14,Evaluation_Log!C4,RC1,Evaluation_Log!C16,"SUCCESS"),"")',
				ctSec,
				"Num2"
			),
		].join("")}</Row>`;
	});

	const uniqueModels = Array.from(
		new Set(records.map((r) => r.model || "Unknown"))
	);
	const modelSummaryRows = uniqueModels.map((modelName) => {
		const modelTasks = records.filter((r) => (r.model || "Unknown") === modelName);
		const summary = computeRequestSummary(modelTasks);
		const starts = modelTasks
			.map((t) => t.taskStartMs)
			.filter((n): n is number => typeof n === "number");
		const ends = modelTasks
			.map((t) => t.taskEndMs)
			.filter((n): n is number => typeof n === "number");
		const mStartIso = starts.length > 0 ? toIsoUtc(Math.min(...starts)) : null;
		const mEndIso = ends.length > 0 ? toIsoUtc(Math.max(...ends)) : null;
		const tetSec =
			typeof summary.totalExecutionTimeMs === "number"
				? round2(summary.totalExecutionTimeMs / 1000)
				: null;
		const ctSec =
			typeof summary.averageCompletionTimeMs === "number"
				? round2(summary.averageCompletionTimeMs / 1000)
				: null;

		return `<Row>${[
			xmlCellStr(modelName, "SectionHeader"),
			xmlCellDateTime(mStartIso),
			xmlCellDateTime(mEndIso),
			xmlCellNum(summary.totalTaskCount),
			xmlCellNum(calculateSubtaskCount(summary.totalTaskCount)),
			xmlCellNum(summary.successfulTaskCount),
			xmlCellNum(summary.failedTaskCount),
			xmlCellNum(summary.averageProgressScore, "Num2"),
			xmlCellNum(summary.completionSpeedPerSec, "Num2"),
			xmlCellNum(summary.completionRate, "Num2"),
			xmlCellNum(tetSec, "Num2"),
			xmlCellNum(ctSec, "Num2"),
		].join("")}</Row>`;
	});

	const reqRows = uniqueRequestIds.map((reqId) => {
		const reqTasks = records.filter((r) => r.requestId === reqId);
		const summary = computeRequestSummary(reqTasks);
		const starts = reqTasks
			.map((t) => t.taskStartMs)
			.filter((n): n is number => typeof n === "number");
		const ends = reqTasks
			.map((t) => t.taskEndMs)
			.filter((n): n is number => typeof n === "number");
		const reqStartIso = starts.length > 0 ? toIsoUtc(Math.min(...starts)) : null;
		const reqEndIso = ends.length > 0 ? toIsoUtc(Math.max(...ends)) : null;
		const tetSec =
			typeof summary.totalExecutionTimeMs === "number"
				? round2(summary.totalExecutionTimeMs / 1000)
				: null;
		const ctSec =
			typeof summary.averageCompletionTimeMs === "number"
				? round2(summary.averageCompletionTimeMs / 1000)
				: null;

		return `<Row>${[
			xmlCellStr(reqId),
			xmlCellDateTime(reqStartIso),
			xmlCellDateTime(reqEndIso),
			xmlCellNum(summary.totalTaskCount),
			xmlCellFormula(
				"=IF(RC[-1]>0,RC[-1]-1,0)",
				calculateSubtaskCount(summary.totalTaskCount)
			),
			xmlCellNum(summary.successfulTaskCount),
			xmlCellNum(summary.failedTaskCount),
			xmlCellNum(summary.averageProgressScore, "Num2"),
			xmlCellNum(summary.completionSpeedPerSec, "Num2"),
			xmlCellFormula("=IFERROR(RC[-4]/RC[-6]*100,0)", summary.completionRate, "Num2"),
			xmlCellFormula(
				'=IF(OR(RC[-9]="",RC[-8]=""),"",(RC[-8]-RC[-9])*86400)',
				tetSec,
				"Num2"
			),
			xmlCellNum(ctSec, "Num2"),
		].join("")}</Row>`;
	});

	// Sheet 3: Step_Log (separate Action & Object columns, never empty)
	const stepHeaders = [
		"Request ID",
		"Task ID",
		"Task Name",
		"Task Domain",
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action",
		"Object",
		"Consistency",
		"Dependency IDs",
		"Step Start Time",
		"Step End Time",
		"Step Duration (s)",
		"Step Status",
		"Task Status",
	];

	const stepRows: string[] = [];
	records.forEach((r) => {
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
		r.steps.forEach((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			const { action: stepAction, object: stepObject } = splitActionAndObject(
				s.actionObject,
				s.description,
				taskName,
				s.objectsInvolved
			);
			stepRows.push(
				`<Row>${[
					xmlCellStr(s.requestId),
					xmlCellStr(s.taskId),
					xmlCellStr(taskName),
					xmlCellStr(taskDomain),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "Simple Instruction"),
					xmlCellStr(stepAction),
					xmlCellStr(stepObject),
					xmlCellStr(s.consistency || "N/A"),
					xmlCellStr(
						s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
					),
					xmlCellDateTime(s.startTime),
					xmlCellDateTime(s.endTime),
					xmlCellNum(durSec, "Num2"),
					xmlCellStr(
						s.status,
						s.status === "SUCCESS"
							? "StatusSuccess"
							: s.status === "FAILED"
							? "StatusFailed"
							: "StatusPending"
					),
					xmlCellStr(
						r.status,
						r.status === "SUCCESS"
							? "StatusSuccess"
							: r.status === "FAILED"
							? "StatusFailed"
							: "StatusPending"
					),
				].join("")}</Row>`
			);
		});
	});

	// Sheet 4: Definitions (Complete Mentor Formula Sheet)
	const defHeaders = ["Metric / Field", "Formula / Rule", "Direction / Notes"];
	const definitions: Array<[string, string, string]> = [
		["Subtasks", "max(0, n - 1)", "Always Total Tasks/Steps minus 1"],
		["Individual Progress (P_i / MPS)", "(min(completed, n - 1) / n) * 100", "n=5 max 80.0%, n=6 max 83.33%"],
		["Average Progress Score (AS)", "SUM(P_i) / N", "Higher is better (overall & per domain)"],
		["Completion Speed (CS, aggregate)", "SUM(P_i) / SUM(T_i)", "Higher is better (total progress / total time)"],
		["Single-Task Speed (CS)", "P_i / T_i", "Higher is better (N = 1 special case)"],
		["Task Completion Rate (CR)", "(S / N) * 100 = (SUM(S_i) / N) * 100", "Higher is better (terminal tasks only)"],
		["Average Completion Time (CT)", "SUM_{i in S}(T_i) / |S|", "Lower is better (successful tasks; N/A if |S| = 0)"],
		["Binary Status Indicator (S_i)", "1 if all mandatory goals pass, else 0", "Binary (IN_PROGRESS while running)"],
		["Total Execution Time (TET)", "T_end - T_start", "Lower is better (seconds in UI/Excel)"],
		["Sequential TET (TET_seq)", "SUM(T(A_i))", "Sum of sequential action durations"],
		["Parallel TET (TET_par)", "MAX(T(A_i))", "Max duration inside parallel group"],
		["Sequential-Parallel TET", "SUM(T(S_j)) + SUM(MAX_{i in P_k}(T(A_i)))", "Combined workflow execution time"],
	];
	const defRows = definitions.map(
		([m, f, u]) =>
			`<Row>${[xmlCellStr(m), xmlCellStr(f), xmlCellStr(u)].join("")}</Row>`
	);

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${makeColumns([175, 195, 250, 125, 105, 155, 185, 95, 100, 120, 125, 145, 145, 115, 90, 95, 115, 115])}
   ${headerRow(evalHeaders)}
   ${evalRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Overall_Performance">
  <Table>
   ${makeColumns([235, 145, 145, 95, 100, 105, 95, 130, 135, 125, 120, 120])}
   ${headerRow(reqHeaders)}
   ${overallRow}
   <Row></Row>
   <Row>${xmlCellStr("AVERAGE BY TASK DOMAIN (CT, AS, CR)", "SectionHeader")}</Row>
   ${domainSummaryRows.join("\n   ")}
   <Row></Row>
   <Row>${xmlCellStr("PERFORMANCE BY AI MODEL (GROQ / OPENROUTER / GEMINI / CLOUDFLARE / COHERE)", "SectionHeader")}</Row>
   ${modelSummaryRows.join("\n   ")}
   <Row></Row>
   <Row>${xmlCellStr("INDIVIDUAL REQUEST BREAKDOWN", "SectionHeader")}</Row>
   ${reqRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Log">
  <Table>
   ${makeColumns([175, 195, 240, 125, 60, 290, 155, 145, 170, 95, 95, 145, 145, 105, 95, 95])}
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Definitions">
  <Table>
   ${makeColumns([210, 260, 290])}
   ${headerRow(defHeaders)}
   ${defRows.join("\n   ")}
  </Table>
 </Worksheet>
</Workbook>`;
};

/**
 * INDIVIDUAL TASK REPORT Excel Export:
 * - Includes Action Object, Task Name, Task Domain, Subtasks (n - 1), seconds only (no ms).
 * - Excludes Execution Mode, Timing Source, and the last 3 unnecessary columns.
 */
export const generateSingleTaskWorkbookXml = (
	record: TaskEvaluation
): string => {
	const { taskName, taskDomain } = getCleanTaskNameAndDomain(record);
	const subtasks = calculateSubtaskCount(record.totalSteps);
	const teSec = typeof record.teMs === "number" ? round2(record.teMs / 1000) : null;
	const { action: taskAction, object: taskObject } = splitActionAndObject(
		record.actionObject,
		record.steps.map((s) => s.description).join(" "),
		taskName,
		Array.from(
			new Set(
				record.steps.flatMap((s) =>
					Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
				)
			)
		)
	);

	const kvRow = (label: string, valueCell: string) =>
		`<Row>${xmlCellStr(label, "Label")}${valueCell}</Row>`;

	const metaRows = [
		`<Row>${xmlCellStr("ISAA — INDIVIDUAL TASK EVALUATION REPORT", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}</Row>`,
		kvRow("Request ID", xmlCellStr(record.requestId)),
		kvRow("Task ID", xmlCellStr(record.taskId)),
		kvRow("Task Name", xmlCellStr(taskName)),
		kvRow("Task Domain", xmlCellStr(taskDomain)),
		kvRow("Action", xmlCellStr(taskAction)),
		kvRow("Object", xmlCellStr(taskObject)),
		kvRow("Flow", xmlCellStr(record.flowName)),
		kvRow("Total Steps (TT)", xmlCellNum(record.totalSteps)),
		kvRow("Subtasks (n - 1)", xmlCellNum(subtasks)),
		kvRow("Max Progress Score (%)", xmlCellNum(record.mps, "Num2")),
		kvRow("Task Start Time (ST)", xmlCellDateTime(record.taskStartTime)),
		kvRow("Task End Time (ET)", xmlCellDateTime(record.taskEndTime)),
		kvRow("Total Execution Time (TE, s)", xmlCellNum(teSec, "Num2")),
		kvRow("Speed (CS)", xmlCellNum(record.csPerSec, "Num2")),
		kvRow(
			"Task Status",
			xmlCellStr(
				record.status,
				record.status === "SUCCESS"
					? "StatusSuccess"
					: record.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			)
		),
		`<Row></Row>`,
		`<Row>${xmlCellStr("STEP-BY-STEP EXECUTION & TIMING DETAILS", "SectionHeader")}</Row>`,
	].join("\n   ");

	// Separate Action & Object columns — NO Execution Mode, NO Timing Source, NO ms
	const stepHeaders = [
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action",
		"Object",
		"Depends On",
		"Consistency",
		"Step Start Time",
		"Step End Time",
		"Step Duration (s)",
		"Step Status",
		"Task Status",
	];

	const stepDetailRows = record.steps
		.map((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			const { action: stepAction, object: stepObject } = splitActionAndObject(
				s.actionObject,
				s.description,
				taskName,
				s.objectsInvolved
			);
			return `<Row>${[
				xmlCellNum(s.stepId),
				xmlCellStr(s.description),
				xmlCellStr(s.classification || "Simple Instruction"),
				xmlCellStr(stepAction),
				xmlCellStr(stepObject),
				xmlCellStr(
					s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
				),
				xmlCellStr(s.consistency || "N/A"),
				xmlCellDateTime(s.startTime),
				xmlCellDateTime(s.endTime),
				xmlCellNum(durSec, "Num2"),
				xmlCellStr(
					s.status,
					s.status === "SUCCESS"
						? "StatusSuccess"
						: s.status === "FAILED"
						? "StatusFailed"
						: "StatusPending"
				),
				xmlCellStr(
					record.status,
					record.status === "SUCCESS"
						? "StatusSuccess"
						: record.status === "FAILED"
						? "StatusFailed"
						: "StatusPending"
				),
			].join("")}</Row>`;
		})
		.join("\n   ");

	const evalHeaders = [
		"Request ID",
		"Task ID",
		"Task Name",
		"Task Domain",
		"Action",
		"Object",
		"Total Steps (TT)",
		"Subtasks (n - 1)",
		"Max Progress Score (%)",
		"Task Start Time (ST)",
		"Task End Time (ET)",
		"Total Execution Time (TE, s)",
		"Speed (CS)",
		"Task Status",
	];

	const evalRow = `<Row>${[
		xmlCellStr(record.requestId),
		xmlCellStr(record.taskId),
		xmlCellStr(taskName),
		xmlCellStr(taskDomain),
		xmlCellStr(taskAction),
		xmlCellStr(taskObject),
		xmlCellNum(record.totalSteps),
		xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
		xmlCellNum(record.mps, "Num2"),
		xmlCellDateTime(record.taskStartTime),
		xmlCellDateTime(record.taskEndTime),
		xmlCellFormula(
			'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*86400)',
			teSec,
			"Num2"
		),
		xmlCellFormula('=IFERROR(RC[-4]/RC[-1],"")', record.csPerSec, "Num2"),
		xmlCellStr(
			record.status,
			record.status === "SUCCESS"
				? "StatusSuccess"
				: record.status === "FAILED"
				? "StatusFailed"
				: "StatusPending"
		),
	].join("")}</Row>`;

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Task_Report">
  <Table>
   ${makeColumns([165, 280, 155, 145, 165, 95, 95, 145, 145, 105, 95, 95])}
   ${metaRows}
   ${headerRow(stepHeaders)}
   ${stepDetailRows}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${makeColumns([175, 195, 250, 125, 155, 185, 95, 100, 120, 145, 145, 115, 90, 95])}
   ${headerRow(evalHeaders)}
   ${evalRow}
  </Table>
 </Worksheet>
</Workbook>`;
};

/**
 * SEQUENTIAL & PARALLEL FINAL ANALYSIS Excel Export:
 * Contains actual execution records for Sequential and/or Parallel modes with all required fields.
 */
export const generateSeqParallelWorkbookXml = (
	analyses: SeqParallelAnalysisRecord[]
): string => {
	const summaryHeaders = [
		"Request ID",
		"Execution Mode",
		"Task Name",
		"Task Domain",
		"Action",
		"Object",
		"Total Tasks (n)",
		"Total Subtasks (n - 1)",
		"Start Time",
		"End Time",
		"Total Execution Time (s)",
		"Speed (CS)",
		"Max Progress Score (%)",
		"Task Status",
		"Execution Result & Final Analysis",
	];

	const summaryRows = analyses.map((a) => {
		const teSec =
			typeof a.totalExecutionTimeMs === "number"
				? round2(a.totalExecutionTimeMs / 1000)
				: null;
		const { action: taskAction, object: taskObject } = splitActionAndObject(
			a.actionObject,
			a.steps.map((s) => s.instruction).join(" "),
			a.taskName
		);
		return `<Row>${[
			xmlCellStr(a.requestId),
			xmlCellStr(a.executionMode),
			xmlCellStr(a.taskName),
			xmlCellStr(a.taskDomain),
			xmlCellStr(taskAction),
			xmlCellStr(taskObject),
			xmlCellNum(a.totalTasks),
			xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", a.totalSubtasks),
			xmlCellDateTime(a.startTime),
			xmlCellDateTime(a.endTime),
			xmlCellFormula(
				'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*86400)',
				teSec,
				"Num2"
			),
			xmlCellFormula('=IFERROR(RC[1]/RC[-1],"")', a.speed, "Num2"),
			xmlCellNum(a.maxProgressScore, "Num2"),
			xmlCellStr(
				a.taskStatus,
				a.taskStatus === "SUCCESS"
					? "StatusSuccess"
					: a.taskStatus === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			),
			xmlCellStr(a.executionResult),
		].join("")}</Row>`;
	});

	const stepHeaders = [
		"Request ID",
		"Execution Mode",
		"Task Name",
		"Task Domain",
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action",
		"Object",
		"Depends On",
		"Consistency",
		"Step Status",
	];

	const stepRows: string[] = [];
	analyses.forEach((a) => {
		a.steps.forEach((s) => {
			const { action: stepAction, object: stepObject } = splitActionAndObject(
				s.actionObject,
				s.instruction,
				a.taskName
			);
			stepRows.push(
				`<Row>${[
					xmlCellStr(a.requestId),
					xmlCellStr(a.executionMode),
					xmlCellStr(a.taskName),
					xmlCellStr(a.taskDomain),
					xmlCellNum(s.step),
					xmlCellStr(s.instruction),
					xmlCellStr(s.classification || "Simple Instruction"),
					xmlCellStr(stepAction),
					xmlCellStr(stepObject),
					xmlCellStr(s.dependsOn || (s.step === 1 ? "None" : String(s.step - 1))),
					xmlCellStr(s.consistency || (s.step === 1 ? "N/A" : "Yes")),
					xmlCellStr(
						s.status,
						s.status === "SUCCESS"
							? "StatusSuccess"
							: s.status === "FAILED"
							? "StatusFailed"
							: "StatusPending"
					),
				].join("")}</Row>`
			);
		});
	});

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Final_Analysis">
  <Table>
   ${makeColumns([160, 100, 260, 130, 170, 190, 95, 110, 150, 150, 120, 90, 120, 100, 320])}
   <Row>${xmlCellStr("ISAA — SEQUENTIAL & PARALLEL FINAL ANALYSIS", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}</Row>
   ${
			(() => {
				const rec = getBestSeqParallelRecommendation(analyses);
				if (!rec) return "";
				return `<Row>${xmlCellStr("RECOMMENDED BEST MODE", "Winner")}${xmlCellStr(rec.winnerMode, "Winner")}${xmlCellStr(rec.reason, "Winner")}</Row><Row></Row>`;
			})()
		}
   ${headerRow(summaryHeaders)}
   ${summaryRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Dependency_Table">
  <Table>
   ${makeColumns([160, 100, 240, 130, 60, 300, 155, 150, 170, 95, 95, 95])}
   <Row>${xmlCellStr("ISAA — DEPENDENCY TABLE (SEQUENTIAL & PARALLEL)", "Title")}</Row>
   <Row></Row>
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
</Workbook>`;
};

export const downloadSingleTaskWorkbook = (record: TaskEvaluation): void => {
	triggerXmlDownload(
		generateSingleTaskWorkbookXml(record),
		`ISAA_Task_${record.requestId}.xls`
	);
};

export const downloadEvaluationWorkbook = (
	records: TaskEvaluation[],
	filename = "ISAA_All_Tasks_Dataset.xls"
): void => {
	triggerXmlDownload(generateEvaluationWorkbookXml(records), filename);
};

export const generateModelComparisonWorkbookXml = (
	entries: Array<{ providerLabel: string; evaluation: TaskEvaluation }>
): string => {
	const firstEval = entries[0]?.evaluation;
	const { taskName: baseTaskName, taskDomain: baseTaskDomain } = firstEval
		? getCleanTaskNameAndDomain(firstEval)
		: { taskName: "—", taskDomain: "—" };
	// Pick a non-empty Action / Object reference across ALL compared entries (never "—")
	const refEvalWithSteps =
		entries.find((e) => e.evaluation.steps.length > 0)?.evaluation || firstEval;
	const { action: baseAction, object: baseObject } = refEvalWithSteps
		? splitActionAndObject(
				refEvalWithSteps.actionObject,
				refEvalWithSteps.steps.map((s) => s.description).join(" "),
				baseTaskName,
				Array.from(
					new Set(
						refEvalWithSteps.steps.flatMap((s) =>
							Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
						)
					)
				)
		  )
		: { action: "execute", object: "task target" };

	// Compute dynamic comparative observations across all compared models
	const timedEntries = entries.filter(
		(e) => typeof e.evaluation.teMs === "number" && e.evaluation.teMs! > 0
	);
	let timeObservation = "Run 2+ models to compare";
	if (timedEntries.length >= 2) {
		const sorted = [...timedEntries].sort(
			(a, b) => (a.evaluation.teMs || 0) - (b.evaluation.teMs || 0)
		);
		const fastest = sorted[0];
		const second = sorted[1];
		const diffSec =
			((second.evaluation.teMs || 0) - (fastest.evaluation.teMs || 0)) / 1000;
		timeObservation =
			diffSec < 0.01
				? `Tied at ${formatDuration(fastest.evaluation.teMs)}`
				: `${fastest.providerLabel} fastest (${formatDuration(
						fastest.evaluation.teMs
				  )}, ${diffSec.toFixed(2)} s ahead)`;
	}

	const speedEntries = entries.filter(
		(e) =>
			typeof e.evaluation.csPerSec === "number" &&
			Number.isFinite(e.evaluation.csPerSec)
	);
	let speedObservation = "Run 2+ models to compare";
	if (speedEntries.length >= 2) {
		const sorted = [...speedEntries].sort(
			(a, b) => (b.evaluation.csPerSec || 0) - (a.evaluation.csPerSec || 0)
		);
		const top = sorted[0];
		const second = sorted[1];
		const diff = (top.evaluation.csPerSec || 0) - (second.evaluation.csPerSec || 0);
		speedObservation =
			diff < 0.01
				? "Equal speed"
				: `${top.providerLabel} highest (+${diff.toFixed(2)})`;
	}

	let mpsObservation = "Run 2+ models to compare";
	if (entries.length >= 2) {
		const sorted = [...entries].sort(
			(a, b) => b.evaluation.mps - a.evaluation.mps
		);
		const top = sorted[0];
		const low = sorted[sorted.length - 1];
		const diff = top.evaluation.mps - low.evaluation.mps;
		mpsObservation =
			diff < 0.01
				? "Equivalent progress"
				: `${top.providerLabel} higher (+${diff.toFixed(1)}%)`;
	}

	const statusStyle = (status: string) =>
		status === "SUCCESS"
			? "StatusSuccess"
			: status === "FAILED"
			? "StatusFailed"
			: "StatusPending";

	// Sheet 1: Exact Side-by-Side Metric Matrix (Metric | Model1 | Model2 | ... | Comparative Observation)
	const matrixHeaders = [
		"Metric",
		...entries.map((e) => e.providerLabel),
		"Comparative Observation",
	];

	const matrixRows: string[] = [
		`<Row>${[
			xmlCellStr("Model ID", "Label"),
			...entries.map((e) => xmlCellStr(e.evaluation.model || "—")),
			xmlCellStr("Actual responding model"),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Total Steps (TT)", "Label"),
			...entries.map((e) => xmlCellNum(e.evaluation.totalSteps)),
			xmlCellStr("Generated step count"),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Subtasks (n - 1)", "Label"),
			...entries.map((e) =>
				xmlCellNum(calculateSubtaskCount(e.evaluation.totalSteps))
			),
			xmlCellStr("n − 1 rule applied"),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Max Progress Score", "Label"),
			...entries.map((e) => xmlCellStr(`${e.evaluation.mps.toFixed(1)}%`)),
			xmlCellStr(mpsObservation),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Start Time (ST)", "Label"),
			...entries.map((e) =>
				xmlCellStr(formatTimestampLocal(e.evaluation.taskStartTime))
			),
			xmlCellStr("Standard AM/PM time"),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("End Time (ET)", "Label"),
			...entries.map((e) =>
				xmlCellStr(formatTimestampLocal(e.evaluation.taskEndTime))
			),
			xmlCellStr("Standard AM/PM time"),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Total Time (TE)", "Label"),
			...entries.map((e) => xmlCellStr(formatDuration(e.evaluation.teMs))),
			xmlCellStr(timeObservation),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Speed (CS)", "Label"),
			...entries.map((e) => xmlCellStr(formatCS(e.evaluation.csPerSec))),
			xmlCellStr(speedObservation),
		].join("")}</Row>`,
		`<Row>${[
			xmlCellStr("Task Status", "Label"),
			...entries.map((e) =>
				xmlCellStr(e.evaluation.status, statusStyle(e.evaluation.status))
			),
			xmlCellStr("Binary goal verification"),
		].join("")}</Row>`,
	];

	if (entries.some((e) => Boolean(e.evaluation.failureReason))) {
		matrixRows.push(
			`<Row>${[
				xmlCellStr("Failure Reason", "Label"),
				...entries.map((e) =>
					xmlCellStr(e.evaluation.failureReason || "—")
				),
				xmlCellStr("Exact API / parsing diagnostic"),
			].join("")}</Row>`
		);
	}

	// Compact side-by-side steps block directly below the matrix on Sheet 1
	const maxSteps = entries.reduce(
		(max, e) => Math.max(max, e.evaluation.steps.length),
		0
	);

	const sideBySideCompactHeaders = [
		"Step #",
		...entries.flatMap((e) => [
			`${e.providerLabel} Step`,
			`${e.providerLabel} Type`,
			`${e.providerLabel} Status`,
		]),
	];
	const sideBySideCompactRows: string[] = [];
	for (let i = 0; i < maxSteps; i++) {
		const stepNum = i + 1;
		sideBySideCompactRows.push(
			`<Row>${[
				xmlCellNum(stepNum, "Label"),
				...entries.flatMap((e) => {
					const s =
						e.evaluation.steps.find((st) => st.stepId === stepNum) ||
						e.evaluation.steps[i];
					if (!s) {
						return [xmlCellStr("—"), xmlCellStr("—"), xmlCellStr("—")];
					}
					return [
						xmlCellStr(s.description),
						xmlCellStr(s.classification || "—"),
						xmlCellStr(s.status, statusStyle(s.status)),
					];
				}),
			].join("")}</Row>`
		);
	}

	// Sheet 2: Step_Columns — wide side-by-side comparison with separate Action & Object columns per model
	const wideStepHeaders = [
		"Step #",
		...entries.flatMap((e) => [
			`${e.providerLabel} Instruction`,
			`${e.providerLabel} Classification`,
			`${e.providerLabel} Action`,
			`${e.providerLabel} Object`,
			`${e.providerLabel} Consistency`,
			`${e.providerLabel} Duration (s)`,
			`${e.providerLabel} Status`,
		]),
	];
	const wideStepRows: string[] = [];
	for (let i = 0; i < maxSteps; i++) {
		const stepNum = i + 1;
		wideStepRows.push(
			`<Row>${[
				xmlCellNum(stepNum, "Label"),
				...entries.flatMap((e) => {
					const s =
						e.evaluation.steps.find((st) => st.stepId === stepNum) ||
						e.evaluation.steps[i];
					if (!s) {
						return [
							xmlCellStr("—"),
							xmlCellStr("—"),
							xmlCellStr("—"),
							xmlCellStr("—"),
							xmlCellStr("—"),
							xmlCellStr("—"),
							xmlCellStr("—"),
						];
					}
					const durSec =
						typeof s.durationMs === "number"
							? round2(s.durationMs / 1000)
							: null;
					const { action: stepAction, object: stepObject } = splitActionAndObject(
						s.actionObject,
						s.description,
						baseTaskName,
						s.objectsInvolved
					);
					return [
						xmlCellStr(s.description),
						xmlCellStr(s.classification || "Simple Instruction"),
						xmlCellStr(stepAction),
						xmlCellStr(stepObject),
						xmlCellStr(s.consistency || "N/A"),
						durSec !== null ? xmlCellNum(durSec, "Num2") : xmlCellStr("—"),
						xmlCellStr(s.status, statusStyle(s.status)),
					];
				}),
			].join("")}</Row>`
		);
	}
	const wideSummaryRow = `<Row>${[
		xmlCellStr("TOTAL / PASSED", "SectionHeader"),
		...entries.flatMap((e) => {
			const passed = e.evaluation.steps.filter(
				(s) => s.status === "SUCCESS"
			).length;
			const teSec =
				typeof e.evaluation.teMs === "number"
					? round2(e.evaluation.teMs / 1000)
					: null;
			return [
				xmlCellStr(`${e.evaluation.totalSteps} steps (${passed} passed)`, "Label"),
				xmlCellStr(e.evaluation.model, "Label"),
				xmlCellStr(baseAction, "Label"),
				xmlCellStr(baseObject, "Label"),
				xmlCellStr(`${e.evaluation.mps.toFixed(1)}%`, "Label"),
				teSec !== null ? xmlCellNum(teSec, "Num2") : xmlCellStr("—", "Label"),
				xmlCellStr(e.evaluation.status, statusStyle(e.evaluation.status)),
			];
		}),
	].join("")}</Row>`;

	// Sheet 3: All_Steps_Detail — normalized row-per-step log (separate Action & Object columns)
	const stepHeaders = [
		"Provider",
		"Model",
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action",
		"Object",
		"Depends On",
		"Consistency",
		"Step Start Time",
		"Step End Time",
		"Step Duration (s)",
		"Step Status",
		"Task Status",
	];

	const stepRows: string[] = [];
	entries.forEach(({ providerLabel, evaluation: r }) => {
		const { taskName: rTaskName } = getCleanTaskNameAndDomain(r);
		r.steps.forEach((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			const { action: stepAction, object: stepObject } = splitActionAndObject(
				s.actionObject,
				s.description,
				rTaskName,
				s.objectsInvolved
			);
			stepRows.push(
				`<Row>${[
					xmlCellStr(providerLabel),
					xmlCellStr(r.model),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "Simple Instruction"),
					xmlCellStr(stepAction),
					xmlCellStr(stepObject),
					xmlCellStr(
						s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
					),
					xmlCellStr(s.consistency || "N/A"),
					xmlCellDateTime(s.startTime),
					xmlCellDateTime(s.endTime),
					xmlCellNum(durSec, "Num2"),
					xmlCellStr(s.status, statusStyle(s.status)),
					xmlCellStr(r.status, statusStyle(r.status)),
				].join("")}</Row>`
			);
		});
	});

	// Sheet 4: Per_Model_Summary — formula-driven tabular summary (separate Action & Object columns)
	const summaryHeaders = [
		"Provider",
		"Model",
		"Request ID",
		"Task Name",
		"Task Domain",
		"Action",
		"Object",
		"Total Steps (TT)",
		"Subtasks (n - 1)",
		"Max Progress Score (%)",
		"Start Time",
		"End Time",
		"Total Execution Time (s)",
		"Speed (CS)",
		"Task Status",
	];

	const summaryRows = entries.map(({ providerLabel, evaluation: r }) => {
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
		const subtasks = calculateSubtaskCount(r.totalSteps);
		const teSec = typeof r.teMs === "number" ? round2(r.teMs / 1000) : null;
		const { action: modelAction, object: modelObject } = splitActionAndObject(
			r.actionObject && r.actionObject !== "—"
				? r.actionObject
				: refEvalWithSteps?.actionObject,
			r.steps.length > 0
				? r.steps.map((s) => s.description).join(" ")
				: refEvalWithSteps?.steps.map((s) => s.description).join(" "),
			taskName,
			Array.from(
				new Set(
					(r.steps.length > 0 ? r.steps : refEvalWithSteps?.steps || []).flatMap(
						(s) => (Array.isArray(s.objectsInvolved) ? s.objectsInvolved : [])
					)
				)
			)
		);

		return `<Row>${[
			xmlCellStr(providerLabel, "Label"),
			xmlCellStr(r.model),
			xmlCellStr(r.requestId),
			xmlCellStr(taskName),
			xmlCellStr(taskDomain),
			xmlCellStr(modelAction),
			xmlCellStr(modelObject),
			xmlCellNum(r.totalSteps),
			xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
			xmlCellNum(r.mps, "Num2"),
			xmlCellDateTime(r.taskStartTime),
			xmlCellDateTime(r.taskEndTime),
			xmlCellFormula(
				'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*86400)',
				teSec,
				"Num2"
			),
			xmlCellFormula('=IFERROR(RC[-4]/RC[-1],"")', r.csPerSec, "Num2"),
			xmlCellStr(r.status, statusStyle(r.status)),
		].join("")}</Row>`;
	});

	const defHeaders = ["Metric / Rule", "Formula", "Direction / Notes"];
	const bestModel = getBestModelRecommendation(entries);

	const defRows = [
		["Subtasks", "max(0, n - 1)", "Total Steps minus 1"],
		["Individual Progress (P_i / MPS)", "(min(completed, n - 1) / n) * 100", "n=5 max 80.0%, n=6 max 83.33%"],
		["Average Progress Score (AS)", "SUM(P_i) / N", "Higher is better"],
		["Completion Speed (CS, aggregate)", "SUM(P_i) / SUM(T_i)", "Higher is better (single task: P_i / T_i)"],
		["Total Execution Time (TET)", "T_end - T_start", "Lower is better (seconds)"],
		["Task Completion Rate (CR)", "(S / N) * 100", "Higher is better (binary S_i in {0, 1})"],
		["Average Completion Time (CT)", "SUM_{i in S}(T_i) / |S|", "Lower is better (N/A if |S| = 0)"],
		["Sequential / Parallel TET", "SUM(T(A_i)) / MAX(T(A_i))", "Combined: SUM(seq) + SUM(MAX(par_k))"],
		["Task Status", "SUCCESS if S_i = 1; FAILED if S_i = 0", "Binary goal verification"],
	].map(
		([m, f, n]) =>
			`<Row>${[xmlCellStr(m), xmlCellStr(f), xmlCellStr(n)].join("")}</Row>`
	);

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Model_Comparison">
  <Table>
   ${makeColumns([185, ...entries.map(() => 185), 320])}
   <Row>${xmlCellStr("ISAA — MULTI-MODEL PERFORMANCE COMPARISON", "Title")}${entries
		.map(() => xmlCellStr("", "Title"))
		.join("")}${xmlCellStr("", "Title")}</Row>
   <Row>${xmlCellStr("Task Name", "Label")}${xmlCellStr(baseTaskName)}</Row>
   <Row>${xmlCellStr("Task Domain", "Label")}${xmlCellStr(baseTaskDomain)}</Row>
   <Row>${xmlCellStr("Action", "Label")}${xmlCellStr(baseAction)}</Row>
   <Row>${xmlCellStr("Object", "Label")}${xmlCellStr(baseObject)}</Row>
   <Row>${xmlCellStr("Models Compared", "Label")}${xmlCellStr(
		entries.map((e) => `${e.providerLabel} (${e.evaluation.model})`).join(" vs ")
	)}</Row>
   <Row></Row>
   <Row>${xmlCellStr("PERFORMANCE COMPARISON MATRIX", "SectionHeader")}</Row>
   ${headerRow(matrixHeaders)}
   ${matrixRows.join("\n   ")}
   ${
			bestModel
				? `<Row></Row><Row>${xmlCellStr("BEST MODEL RECOMMENDATION", "Winner")}${xmlCellStr(`${bestModel.winnerLabel} (${bestModel.winnerModel})`, "Winner")}${xmlCellStr(bestModel.reason, "Winner")}</Row>`
				: ""
		}
   <Row></Row>
   <Row>${xmlCellStr("STEP-BY-STEP SIDE-BY-SIDE COMPARISON", "SectionHeader")}</Row>
   ${headerRow(sideBySideCompactHeaders)}
   ${sideBySideCompactRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Columns">
  <Table>
   ${makeColumns([65, ...entries.flatMap(() => [240, 150, 140, 160, 90, 95, 95])])}
   <Row>${xmlCellStr("ALL STEPS SIDE-BY-SIDE (SEPARATE COLUMNS PER MODEL)", "Title")}</Row>
   <Row></Row>
   ${headerRow(wideStepHeaders)}
   ${wideStepRows.join("\n   ")}
   <Row></Row>
   ${wideSummaryRow}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="All_Steps_Detail">
  <Table>
   ${makeColumns([110, 185, 65, 290, 155, 145, 165, 95, 95, 145, 145, 105, 95, 95])}
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Per_Model_Summary">
  <Table>
   ${makeColumns([110, 185, 175, 250, 130, 160, 185, 100, 105, 125, 145, 145, 120, 95, 95])}
   ${headerRow(summaryHeaders)}
   ${summaryRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Definitions">
  <Table>
   ${makeColumns([210, 260, 280])}
   ${headerRow(defHeaders)}
   ${defRows.join("\n   ")}
  </Table>
 </Worksheet>
</Workbook>`;
};

export const downloadModelComparisonWorkbook = (
	entries: Array<{ providerLabel: string; evaluation: TaskEvaluation }>,
	filename = "ISAA_ObjActSeq_Model_Comparison.xls"
): void => {
	triggerXmlDownload(generateModelComparisonWorkbookXml(entries), filename);
};

export const downloadSeqParallelWorkbook = (
	analyses: SeqParallelAnalysisRecord[],
	filename = "ISAA_SeqParallelo_Final_Analysis.xls"
): void => {
	triggerXmlDownload(generateSeqParallelWorkbookXml(analyses), filename);
};
