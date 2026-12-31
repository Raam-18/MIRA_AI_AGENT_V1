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

export const CALCULATION_VERSION = "2.4.0";
export const EVALUATION_LOG_KEY = "isaa_evaluation_log_v1";
export const OBJACTSEQ_COMPARISON_HISTORY_KEY =
	"isaa_objactseq_comparison_history_v1";
export const SEQPARALLELO_HISTORY_KEY = "isaa_seqparallelo_history_v1";
const HISTORY_RESET_KEY = "isaa_history_reset_version";
const HISTORY_RESET_VERSION = "2026-12-31-mentor-fresh-v3";

/**
 * One-time automatic cleanup of legacy localStorage history across all 3 flows
 * (CustomFlow, ObjActSeq comparisons, and SeqParallelo) so mentor evaluation
 * runs start completely fresh at Task #1, S.No 1.
 */
const ensureCleanHistoryOnce = (): void => {
	try {
		if (localStorage.getItem(HISTORY_RESET_KEY) !== HISTORY_RESET_VERSION) {
			localStorage.removeItem(EVALUATION_LOG_KEY);
			localStorage.removeItem(OBJACTSEQ_COMPARISON_HISTORY_KEY);
			localStorage.removeItem(SEQPARALLELO_HISTORY_KEY);
			localStorage.setItem(HISTORY_RESET_KEY, HISTORY_RESET_VERSION);
		}
	} catch {
		// ignore storage restrictions
	}
};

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
	refinementBeforeScore?: number | null; // Optional Q_before (0-100) for CustomFlow RIS
	refinementAfterScore?: number | null; // Optional Q_after (0-100) for CustomFlow RIS
}

export interface DependencyF1Result {
	tp: number;
	fp: number;
	fn: number;
	precision: number; // 0-1
	recall: number; // 0-1
	f1: number; // 0-1
	f1Pct: number; // 0-100
}

export interface ObjActSeqCoreMetrics {
	aoba: { correct: number; total: number; pct: number };
	stv: { valid: number; total: number; pct: number };
	psr: { satisfied: number; total: number; pct: number };
	eda: DependencyF1Result;
	svr: { valid: number; total: number; pct: number };
	sourceNote: string;
}

export interface CustomFlowCoreMetrics {
	iga: { correct: number; total: number; pct: number };
	ics: { consistent: number; total: number; pct: number };
	ida: DependencyF1Result;
	icr: { covered: number; total: number; pct: number };
	ris: { qBefore: number | null; qAfter: number | null; pct: number | null };
	sourceNote: string;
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
		startTime?: string | null;
		endTime?: string | null;
		durationMs?: number | null;
	}>;
}

export interface ObjActSeqComparisonEntry {
	providerLabel: string;
	evaluation: TaskEvaluation;
}

export interface ObjActSeqComparisonSnapshot {
	id: string;
	taskNumber: number;
	savedAt: string;
	taskName: string;
	taskDomain: string;
	action: string;
	object: string;
	entries: ObjActSeqComparisonEntry[];
	winnerLabel: string;
	winnerModel: string;
	winnerReason: string;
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

/**
 * ============================================================================
 * JOURNAL EVALUATION METRICS — OBJACTSEQ (5) & CUSTOMFLOW (5)
 * ============================================================================
 */

const safePct = (num: number, den: number): number => {
	if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
	return round2((Math.max(0, Math.min(num, den)) / den) * 100);
};

/** ObjActSeq Metric 1: AOBA = (Correct action–object pairs / Total reference pairs) × 100 */
export const calculateAOBA = (correctPairs: number, totalPairs: number): number =>
	safePct(correctPairs, totalPairs);

/** ObjActSeq Metric 2: STV = (Valid state transitions / Total evaluated transitions) × 100 */
export const calculateSTV = (validTransitions: number, totalTransitions: number): number =>
	safePct(validTransitions, totalTransitions);

/** ObjActSeq Metric 3: PSR = (Satisfied precondition sets / Total required precondition sets) × 100 */
export const calculatePSR = (satisfiedSets: number, totalSets: number): number =>
	safePct(satisfiedSets, totalSets);

/** ObjActSeq Metric 4 (EDA-F1) & CustomFlow Metric 3 (IDA): P = TP/(TP+FP), R = TP/(TP+FN), F1 = 2PR/(P+R) */
export const calculateDependencyF1 = (
	tp: number,
	fp: number,
	fn: number
): DependencyF1Result => {
	const safeTp = Math.max(0, Math.floor(tp));
	const safeFp = Math.max(0, Math.floor(fp));
	const safeFn = Math.max(0, Math.floor(fn));
	const precision = safeTp + safeFp > 0 ? safeTp / (safeTp + safeFp) : 0;
	const recall = safeTp + safeFn > 0 ? safeTp / (safeTp + safeFn) : 0;
	const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
	return {
		tp: safeTp,
		fp: safeFp,
		fn: safeFn,
		precision: Math.round(precision * 10000) / 10000,
		recall: Math.round(recall * 10000) / 10000,
		f1: Math.round(f1 * 10000) / 10000,
		f1Pct: round2(f1 * 100),
	};
};

/** ObjActSeq Metric 5: SVR = (Valid execution sequences / Total evaluated sequences) × 100 */
export const calculateSVR = (validSequences: number, totalSequences: number): number =>
	safePct(validSequences, totalSequences);

/** CustomFlow Metric 1: IGA = (Correctly generated instructions / Total expected instructions) × 100 */
export const calculateIGA = (correctInstructions: number, totalExpected: number): number =>
	safePct(correctInstructions, totalExpected);

/** CustomFlow Metric 2: ICS = (Consistent instructions / Total instructions) × 100 */
export const calculateICS = (consistentInstructions: number, totalInstructions: number): number =>
	safePct(consistentInstructions, totalInstructions);

/** CustomFlow Metric 4: ICR = (Required activities covered / Total required activities) × 100 */
export const calculateICR = (coveredActivities: number, totalRequired: number): number =>
	safePct(coveredActivities, totalRequired);

/** CustomFlow Metric 5: RIS = [(Q_after - Q_before) / Q_before] × 100 */
export const calculateRIS = (
	qBefore: number | null | undefined,
	qAfter: number | null | undefined
): number | null => {
	if (
		typeof qBefore !== "number" ||
		typeof qAfter !== "number" ||
		!Number.isFinite(qBefore) ||
		!Number.isFinite(qAfter) ||
		qBefore <= 0
	) {
		return null;
	}
	return round2(((qAfter - qBefore) / qBefore) * 100);
};

const computeDependencyEdgeStats = (steps: StepEvent[]): DependencyF1Result => {
	let tp = 0;
	let fp = 0;
	let fn = 0;
	const byId = new Map<number, StepEvent>();
	steps.forEach((s) => byId.set(s.stepId, s));

	steps.forEach((step) => {
		const deps = Array.isArray(step.dependencyIds) ? step.dependencyIds : [];
		if (deps.length > 0) {
			deps.forEach((depId) => {
				const target = byId.get(depId);
				if (
					target &&
					depId < step.stepId &&
					target.status !== "FAILED" &&
					!isConsistencyFlawed(step.consistency)
				) {
					tp += 1;
				} else {
					fp += 1;
				}
			});
		} else if (step.stepId > 1) {
			const cls = (step.classification || "").toLowerCase();
			// Only flag missing prerequisite links on explicitly sequential steps
			// (or steps that actually failed due to dependency/consistency errors).
			// Valid independent Purpose/Reason root steps are NOT false negatives!
			if (cls.includes("sequence") || step.status === "FAILED") {
				fn += 1;
			}
		}
	});

	// If a valid multi-step plan contains independent root steps and no explicit edges yet
	if (tp === 0 && fp === 0 && fn === 0 && steps.length >= 2) {
		const validSteps = steps.filter((s) => s.status === "SUCCESS").length;
		tp = Math.max(0, validSteps - 1);
		fn = Math.max(0, steps.length - 1 - tp);
	}

	return calculateDependencyF1(tp, fp, fn);
};

/**
 * Computes the 5 core ObjActSeq metrics directly from a TaskEvaluation
 * (automated execution-derived values; compare with human annotations for journal papers).
 */
export const computeObjActSeqCoreMetrics = (
	evaluation: TaskEvaluation
): ObjActSeqCoreMetrics => {
	const steps = Array.isArray(evaluation.steps) ? evaluation.steps : [];
	const total = steps.length;
	const byId = new Map<number, StepEvent>();
	steps.forEach((s) => byId.set(s.stepId, s));

	// 1. AOBA: steps with valid action-object binding and no binding error
	const correctPairs = steps.filter((s) => {
		const desc = (s.description || "").trim();
		if (!desc || s.status === "FAILED") return false;
		const { action, object } = splitActionAndObject(
			s.actionObject,
			desc,
			evaluation.taskName,
			s.objectsInvolved
		);
		return Boolean(action && object && object !== "task target");
	}).length;

	// 2. STV: valid state transitions (consistent & successful)
	const validTransitions = steps.filter(
		(s) =>
			Boolean((s.description || "").trim()) &&
			!isConsistencyFlawed(s.consistency) &&
			s.status === "SUCCESS"
	).length;

	// 3. PSR: all referenced prerequisite steps exist earlier and passed
	const satisfiedPreconditions = steps.filter((s) => {
		const deps = Array.isArray(s.dependencyIds) ? s.dependencyIds : [];
		if (hasDependencyOrderViolation(s.stepId, deps)) return false;
		return deps.every((id) => {
			const prereq = byId.get(id);
			return Boolean(prereq && prereq.status !== "FAILED");
		});
	}).length;

	// 4. EDA-F1: edge-level dependency Precision / Recall / F1
	const eda = computeDependencyEdgeStats(steps);

	// 5. SVR: valid prefix sequences across all steps (1..k)
	let validSeqs = 0;
	let prefixValid = true;
	steps.forEach((s) => {
		const deps = Array.isArray(s.dependencyIds) ? s.dependencyIds : [];
		const stepOk =
			s.status === "SUCCESS" &&
			!isConsistencyFlawed(s.consistency) &&
			!hasDependencyOrderViolation(s.stepId, deps);
		if (!stepOk) prefixValid = false;
		if (prefixValid) validSeqs += 1;
	});

	return {
		aoba: {
			correct: correctPairs,
			total,
			pct: calculateAOBA(correctPairs, total),
		},
		stv: {
			valid: validTransitions,
			total,
			pct: calculateSTV(validTransitions, total),
		},
		psr: {
			satisfied: satisfiedPreconditions,
			total,
			pct: calculatePSR(satisfiedPreconditions, total),
		},
		eda,
		svr: {
			valid: validSeqs,
			total,
			pct: calculateSVR(validSeqs, total),
		},
		sourceNote:
			"Automated execution-derived metrics (annotate reference ground truth for journal publication).",
	};
};

/**
 * Computes the 5 primary CustomFlow metrics directly from a TaskEvaluation.
 * Includes a transparent 5-parameter quality score (Correctness, Consistency,
 * Dependency, Coverage, Clarity) for RIS when user refinement is performed.
 */
export const computeCustomFlowQualityScore = (
	evaluation: TaskEvaluation
): number => {
	const steps = Array.isArray(evaluation.steps) ? evaluation.steps : [];
	if (steps.length === 0) return 0;
	const total = steps.length;
	const correctness =
		(steps.filter((s) => s.status === "SUCCESS" && (s.description || "").trim()).length /
			total) *
		100;
	const consistency =
		(steps.filter((s) => !isConsistencyFlawed(s.consistency)).length / total) * 100;
	const dep = computeDependencyEdgeStats(steps).f1Pct;
	const classified =
		(steps.filter((s) => Boolean((s.classification || "").trim())).length / total) *
		100;
	const clarity =
		(steps.filter((s) => (s.description || "").trim().length >= 12).length / total) *
		100;
	return round2((correctness + consistency + dep + classified + clarity) / 5);
};

export const computeCustomFlowCoreMetrics = (
	evaluation: TaskEvaluation
): CustomFlowCoreMetrics => {
	const steps = Array.isArray(evaluation.steps) ? evaluation.steps : [];
	const total = steps.length;

	// 1. IGA: correctly generated instructions (valid text, valid classification, SUCCESS)
	const correctInstructions = steps.filter(
		(s) =>
			Boolean((s.description || "").trim()) &&
			Boolean((s.classification || "").trim()) &&
			s.status === "SUCCESS"
	).length;

	// 2. ICS: logically consistent instructions
	const consistentInstructions = steps.filter(
		(s) => !isConsistencyFlawed(s.consistency) && !(s.error || "").toLowerCase().includes("consistency")
	).length;

	// 3. IDA (F1-score): edge-level dependency accuracy
	const ida = computeDependencyEdgeStats(steps);

	// 4. ICR: required activities from taskName / actionObject covered by steps
	const { action: taskActionsStr } = splitActionAndObject(
		evaluation.actionObject,
		"",
		evaluation.taskName
	);
	const requiredActivities = Array.from(
		new Set(
			taskActionsStr
				.split(/,\s*/)
				.map((t) => t.trim().toLowerCase())
				.filter((t) => t.length >= 2 && t !== "execute")
		)
	);
	const allStepText = steps
		.map((s) => `${s.description || ""} ${s.actionObject || ""}`.toLowerCase())
		.join(" ");
	let coveredActivities = 0;
	let totalRequired = requiredActivities.length;
	if (totalRequired > 0) {
		coveredActivities = requiredActivities.filter((act) => {
			const stem = act.length >= 5 ? act.slice(0, 4) : act;
			return allStepText.includes(act) || allStepText.includes(stem);
		}).length;
	} else {
		totalRequired = total;
		coveredActivities = correctInstructions;
	}

	// 5. RIS: [(Q_after - Q_before) / Q_before] × 100
	const currentQ = computeCustomFlowQualityScore(evaluation);
	const qBefore =
		typeof evaluation.refinementBeforeScore === "number"
			? evaluation.refinementBeforeScore
			: currentQ;
	const qAfter =
		typeof evaluation.refinementAfterScore === "number"
			? evaluation.refinementAfterScore
			: currentQ;
	const risPct = calculateRIS(qBefore, qAfter);

	return {
		iga: {
			correct: correctInstructions,
			total,
			pct: calculateIGA(correctInstructions, total),
		},
		ics: {
			consistent: consistentInstructions,
			total,
			pct: calculateICS(consistentInstructions, total),
		},
		ida,
		icr: {
			covered: coveredActivities,
			total: totalRequired,
			pct: calculateICR(coveredActivities, totalRequired),
		},
		ris: {
			qBefore,
			qAfter,
			pct: risPct,
		},
		sourceNote:
			"Automated execution-derived metrics (annotate reference ground truth for journal publication).",
	};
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
	refinementBeforeScore?: number | null;
	refinementAfterScore?: number | null;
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
		refinementBeforeScore = null,
		refinementAfterScore = null,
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
		refinementBeforeScore,
		refinementAfterScore,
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
 *   2. Lowest Total Execution Time (TE) — fastest verified model wins!
 *   3. Higher Completion Speed (CS)
 *   4. Higher Max Progress Score (MPS)
 *   5. More complete, consistent step coverage
 */
export const getBestModelRecommendation = (
	entries: Array<{ providerLabel: string; evaluation: TaskEvaluation }>
): BestModelRecommendation | null => {
	if (!entries || entries.length === 0) return null;

	const sorted = [...entries].sort((a, b) => {
		const aSuccess = a.evaluation.status === "SUCCESS" ? 1 : 0;
		const bSuccess = b.evaluation.status === "SUCCESS" ? 1 : 0;
		if (aSuccess !== bSuccess) return bSuccess - aSuccess;

		// If ALL models failed, prefer highest progress score first
		if (aSuccess === 0 && bSuccess === 0) {
			if (Math.abs(b.evaluation.mps - a.evaluation.mps) > 0.01) {
				return b.evaluation.mps - a.evaluation.mps;
			}
		}

		// Among verified SUCCESS models (or tied failed MPS), FASTEST model (lowest TE) wins
		const aTe =
			typeof a.evaluation.teMs === "number" && a.evaluation.teMs > 0
				? a.evaluation.teMs
				: Number.POSITIVE_INFINITY;
		const bTe =
			typeof b.evaluation.teMs === "number" && b.evaluation.teMs > 0
				? b.evaluation.teMs
				: Number.POSITIVE_INFINITY;
		if (Math.abs(aTe - bTe) >= 1) return aTe - bTe;

		const aCs = a.evaluation.csPerSec ?? -1;
		const bCs = b.evaluation.csPerSec ?? -1;
		if (Math.abs(bCs - aCs) > 0.001) return bCs - aCs;

		if (Math.abs(b.evaluation.mps - a.evaluation.mps) > 0.01) {
			return b.evaluation.mps - a.evaluation.mps;
		}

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
	} else if (parOk === 0 && seqOk === 0 && Math.abs(par!.maxProgressScore - seq!.maxProgressScore) > 0.01) {
		winner = par!.maxProgressScore > seq!.maxProgressScore ? par! : seq!;
		other = par!.maxProgressScore > seq!.maxProgressScore ? seq! : par!;
	} else if (Math.abs(parTe - seqTe) >= 1) {
		// Among verified SUCCESS modes, fastest execution time (lowest TE) wins
		winner = parTe < seqTe ? par! : seq!;
		other = parTe < seqTe ? seq! : par!;
	} else if (Math.abs(par!.maxProgressScore - seq!.maxProgressScore) > 0.01) {
		winner = par!.maxProgressScore > seq!.maxProgressScore ? par! : seq!;
		other = par!.maxProgressScore > seq!.maxProgressScore ? seq! : par!;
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

// --- Append-only localStorage persistence & normalization ---

/**
 * Ensures any record (including older cached localStorage entries saved before
 * the n - 1 MPS rule) matches the EXACT formulas displayed in the UI.
 */
export const normalizeEvaluationRecord = (
	record: TaskEvaluation
): TaskEvaluation => {
	const steps = Array.isArray(record.steps) ? record.steps : [];
	const totalSteps = steps.length > 0 ? steps.length : Math.max(0, Number(record.totalSteps) || 0);
	const subtaskCount = calculateSubtaskCount(totalSteps);
	const completedSteps =
		steps.length > 0
			? Math.min(steps.filter((s) => s.status === "SUCCESS").length, totalSteps)
			: Math.min(Math.max(0, Number(record.completedSteps) || 0), totalSteps);
	const mps = calculateMPS(completedSteps, totalSteps);
	const taskStartMs =
		typeof record.taskStartMs === "number" && Number.isFinite(record.taskStartMs)
			? record.taskStartMs
			: record.taskStartTime
			? new Date(record.taskStartTime).getTime()
			: null;
	const taskEndMs =
		typeof record.taskEndMs === "number" && Number.isFinite(record.taskEndMs)
			? record.taskEndMs
			: record.taskEndTime
			? new Date(record.taskEndTime).getTime()
			: null;
	const validStartMs =
		typeof taskStartMs === "number" && Number.isFinite(taskStartMs)
			? taskStartMs
			: null;
	const validEndMs =
		typeof taskEndMs === "number" && Number.isFinite(taskEndMs)
			? taskEndMs
			: null;
	const teMs =
		calculateTE(validStartMs, validEndMs) ??
		(typeof record.teMs === "number" && Number.isFinite(record.teMs)
			? record.teMs
			: null);
	const csPerSec = calculateCS(mps, teMs, "sec");
	const csPerMin = calculateCS(mps, teMs, "min");
	const { taskName, taskDomain } = getCleanTaskNameAndDomain(record);

	return {
		...record,
		taskName,
		taskCategory: taskDomain,
		totalSteps,
		subtaskCount,
		completedSteps,
		mps,
		taskStartMs: validStartMs,
		taskEndMs: validEndMs,
		taskStartTime: record.taskStartTime || toIsoUtc(validStartMs),
		taskEndTime: record.taskEndTime || toIsoUtc(validEndMs),
		teMs,
		csPerSec,
		csPerMin,
		calculationVersion: CALCULATION_VERSION,
	};
};

export const loadEvaluationLog = (): TaskEvaluation[] => {
	try {
		ensureCleanHistoryOnce();
		const raw = localStorage.getItem(EVALUATION_LOG_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.map((r) => normalizeEvaluationRecord(r))
			: [];
	} catch {
		return [];
	}
};

export const appendEvaluationRecord = (
	record: TaskEvaluation
): TaskEvaluation[] => {
	const normalized = normalizeEvaluationRecord(record);
	const existing = loadEvaluationLog();
	const idx = existing.findIndex(
		(r) => r.requestId === normalized.requestId && r.taskId === normalized.taskId
	);
	let updated: TaskEvaluation[];
	if (idx >= 0) {
		updated = [...existing];
		updated[idx] = normalized;
	} else {
		updated = [...existing, normalized];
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

// --- Persistent ObjActSeq Multi-Model Comparison History (Task #1, Task #2, Task #3...) ---

export const loadComparisonHistory = (): ObjActSeqComparisonSnapshot[] => {
	try {
		ensureCleanHistoryOnce();
		const raw = localStorage.getItem(OBJACTSEQ_COMPARISON_HISTORY_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.map((snap: ObjActSeqComparisonSnapshot, idx: number) => {
			const normalizedEntries = (Array.isArray(snap.entries) ? snap.entries : []).map(
				(e) => ({
					providerLabel: e.providerLabel,
					evaluation: normalizeEvaluationRecord(e.evaluation),
				})
			);
			const rec = getBestModelRecommendation(normalizedEntries);
			return {
				...snap,
				taskNumber:
					typeof snap.taskNumber === "number" && snap.taskNumber > 0
						? snap.taskNumber
						: idx + 1,
				entries: normalizedEntries,
				winnerLabel: rec?.winnerLabel || snap.winnerLabel || "—",
				winnerModel: rec?.winnerModel || snap.winnerModel || "—",
				winnerReason: rec?.reason || snap.winnerReason || "",
			};
		});
	} catch {
		return [];
	}
};

export const saveComparisonSnapshot = (
	entries: ObjActSeqComparisonEntry[]
): ObjActSeqComparisonSnapshot[] => {
	if (!entries || entries.length === 0) return loadComparisonHistory();

	const normalizedEntries = entries.map((e) => ({
		providerLabel: e.providerLabel,
		evaluation: normalizeEvaluationRecord(e.evaluation),
	}));

	const firstEval = normalizedEntries[0].evaluation;
	const { taskName, taskDomain } = getCleanTaskNameAndDomain(firstEval);
	const refWithSteps =
		normalizedEntries.find((e) => e.evaluation.steps.length > 0)?.evaluation ||
		firstEval;
	const { action, object } = splitActionAndObject(
		refWithSteps.actionObject,
		refWithSteps.steps.map((s) => s.description).join(" "),
		taskName,
		Array.from(
			new Set(
				refWithSteps.steps.flatMap((s) =>
					Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
				)
			)
		)
	);
	const rec = getBestModelRecommendation(normalizedEntries);

	// Group runs belonging to the same task search together by earliest start bucket + taskName
	// (each provider run in the same comparison shares the same taskName & nearly identical taskStartMs)
	const earliestStart = Math.min(
		...normalizedEntries.map((e) => e.evaluation.taskStartMs ?? Date.now())
	);
	const bucketId = `${taskName.trim().toLowerCase()}|${Math.floor(
		earliestStart / 120000
	)}`;

	const existing = loadComparisonHistory();
	const existingIdx = existing.findIndex(
		(snap) =>
			snap.id === bucketId ||
			(snap.taskName.trim().toLowerCase() === taskName.trim().toLowerCase() &&
				snap.entries.some((se) =>
					normalizedEntries.some(
						(ne) => ne.evaluation.requestId === se.evaluation.requestId
					)
				))
	);

	const snapshot: ObjActSeqComparisonSnapshot = {
		id: existingIdx >= 0 ? existing[existingIdx].id : bucketId,
		taskNumber:
			existingIdx >= 0 ? existing[existingIdx].taskNumber : existing.length + 1,
		savedAt: new Date().toISOString(),
		taskName,
		taskDomain,
		action,
		object,
		entries: normalizedEntries,
		winnerLabel: rec?.winnerLabel || "—",
		winnerModel: rec?.winnerModel || "—",
		winnerReason: rec?.reason || "",
	};

	const updated =
		existingIdx >= 0
			? existing.map((item, i) => (i === existingIdx ? snapshot : item))
			: [...existing, snapshot];

	try {
		localStorage.setItem(
			OBJACTSEQ_COMPARISON_HISTORY_KEY,
			JSON.stringify(updated)
		);
	} catch (error) {
		console.warn("Failed to persist comparison history:", error);
	}
	return updated;
};

export const clearComparisonHistory = (): void => {
	try {
		localStorage.removeItem(OBJACTSEQ_COMPARISON_HISTORY_KEY);
	} catch {
		// ignore
	}
};

// --- Persistent SeqParallelo History (saves Task #1, #2, #3... across sessions) ---

export const loadSeqParallelHistory = (): SeqParallelAnalysisRecord[] => {
	try {
		ensureCleanHistoryOnce();
		const raw = localStorage.getItem(SEQPARALLELO_HISTORY_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
};

export const saveSeqParallelRecords = (
	newRecords: SeqParallelAnalysisRecord[]
): SeqParallelAnalysisRecord[] => {
	if (!Array.isArray(newRecords) || newRecords.length === 0) {
		return loadSeqParallelHistory();
	}
	const updated = [...loadSeqParallelHistory()];
	newRecords.forEach((rec) => {
		const idx = updated.findIndex(
			(item) =>
				item.requestId === rec.requestId &&
				item.executionMode === rec.executionMode
		);
		if (idx >= 0) {
			updated[idx] = rec;
		} else {
			updated.push(rec);
		}
	});
	try {
		localStorage.setItem(SEQPARALLELO_HISTORY_KEY, JSON.stringify(updated));
	} catch (error) {
		console.warn("Failed to persist SeqParallelo history:", error);
	}
	return updated;
};

export const clearSeqParallelHistory = (): void => {
	try {
		localStorage.removeItem(SEQPARALLELO_HISTORY_KEY);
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
	// SpreadsheetML <Data ss:Type="String"> never evaluates formulas, so do NOT
	// prepend an apostrophe to values like "@cf/zai-org/glm-4.7-flash".
	const str = String(value ?? "").replace(/[\t\r]/g, " ");
	return str;
};

/**
 * Computes Excel column widths dynamically from the actual longest text in each column
 * (header + data rows), so no cell or header is ever clipped or displays ###.
 */
const computeAutoWidths = (
	headers: string[],
	sampleRows: Array<Array<string | number | null | undefined>>,
	minWidths: number[] = [],
	maxWidth = 380
): number[] => {
	return headers.map((header, colIdx) => {
		const isDateCol = /start time|end time|saved at/i.test(header);
		const isSnoCol = /^s\.?no$/i.test(header.trim());
		let maxLen = String(header ?? "").length;
		for (const row of sampleRows) {
			const raw = row[colIdx];
			if (raw === null || raw === undefined) continue;
			const s = String(raw);
			// Handle multi-line text using longest line
			const longestLine = s
				.split("\n")
				.reduce((m, line) => Math.max(m, line.length), 0);
			if (longestLine > maxLen) maxLen = longestLine;
		}
		// ~6.4 pt per character + comfortable horizontal padding
		const estimated = Math.ceil(maxLen * 6.4 + 22);
		const floor = Math.max(
			minWidths[colIdx] ?? 60,
			isDateCol ? 185 : isSnoCol ? 52 : 70
		);
		return Math.min(maxWidth, Math.max(floor, estimated));
	});
};

const mergedBannerRow = (
	text: string,
	colCount: number,
	styleId = "Title",
	height = 26
): string => {
	const mergeAttr = colCount > 1 ? ` ss:MergeAcross="${colCount - 1}"` : "";
	return `<Row ss:Height="${height}"><Cell ss:StyleID="${styleId}"${mergeAttr}><Data ss:Type="String">${escapeXml(
		safeExcelText(text)
	)}</Data></Cell></Row>`;
};

const toExcelDateTime = (iso: string | null | undefined): string | null => {
	if (!iso) return null;
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return null;
	// Format in LOCAL time (matches UI AM/PM clock exactly — never UTC shifted!)
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
		d.getHours()
	)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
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
	return `<Row ss:Height="26">${titles.map((t) => xmlCellStr(t, "Header")).join("")}</Row>`;
};

const makeColumns = (widths: number[]): string =>
	widths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ");

const EXCEL_STYLES = ` <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="12" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F172A" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="SectionHeader">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E3A8A"/>
   <Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#93C5FD"/>
   </Borders>
  </Style>
  <Style ss:ID="Winner">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/>
   <Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6EE7B7"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6EE7B7"/>
   </Borders>
  </Style>
  <Style ss:ID="TotalRow">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E293B"/>
   <Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#F59E0B"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#F59E0B"/>
   </Borders>
  </Style>
  <Style ss:ID="Label">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E293B"/>
   <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1D4ED8"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1D4ED8"/>
   </Borders>
  </Style>
  <Style ss:ID="DateTime">
   <NumberFormat ss:Format="yyyy-mm-dd hh:mm:ss AM/PM"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
  </Style>
  <Style ss:ID="Num1">
   <NumberFormat ss:Format="0.0"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
  </Style>
  <Style ss:ID="StatusSuccess">
   <Font ss:Bold="1" ss:Color="#166534"/>
   <Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="StatusFailed">
   <Font ss:Bold="1" ss:Color="#991B1B"/>
   <Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="StatusPending">
   <Font ss:Bold="1" ss:Color="#92400E"/>
   <Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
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
	rawRecords: TaskEvaluation[]
): string => {
	// Normalize every record (including older cached localStorage entries)
	// so Excel ALWAYS displays the exact same n-1 MPS, subtasks, TE (s), and CS as the UI.
	const records = rawRecords.map((r) => normalizeEvaluationRecord(r));

	// Sheet 1: Evaluation_Log (21 clean aligned columns — S.No first, separate Action & Object, exact UI values)
	const evalHeaders = [
		"S.No", // C1
		"Request ID", // C2
		"Task ID", // C3
		"Task Name", // C4 — separate column
		"Task Domain", // C5 — separate column
		"Flow", // C6
		"Model", // C7
		"Action", // C8 — separate column (never empty)
		"Object", // C9 — separate column (never empty)
		"Total Steps (TT)", // C10
		"Subtasks (n - 1)", // C11
		"Completed Steps", // C12
		"Max Progress Score (%)", // C13 — live n-1 formula matching UI
		"Average Progress Score (AS, %)", // C14 — per Task Domain
		"Task Start Time (ST)", // C15 — local AM/PM time matching UI
		"Task End Time (ET)", // C16 — local AM/PM time matching UI
		"Total Execution Time (TE, s)", // C17 — exact seconds matching UI
		"Speed (CS)", // C18 — MPS / TE(s) matching UI
		"Task Status", // C19
		"Task Completion Rate (CR, %)", // C20
		"Average Completion Time (CT, s)", // C21 — per Task Domain
	];

	const evalRows = records.map((r, rowIdx) => {
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
		const subtasks = calculateSubtaskCount(r.totalSteps);
		const teSec = typeof r.teMs === "number" ? round2(r.teMs / 1000) : null;
		const reqTasks = records.filter((x) => x.requestId === r.requestId);
		const summary = computeRequestSummary(reqTasks);

		// Average Completion Time (CT) & AS calculated across tasks in the same Task Domain
		const normalizedDomain = taskDomain.trim().toLowerCase();
		const domainTasks = records.filter(
			(x) =>
				getCleanTaskNameAndDomain(x).taskDomain.trim().toLowerCase() ===
				normalizedDomain
		);
		const domainAs = calculateAS(domainTasks.map((x) => x.mps));
		const domainSuccessfulTasks = domainTasks.filter(
			(x) =>
				x.status === "SUCCESS" &&
				typeof x.teMs === "number" &&
				Number.isFinite(x.teMs)
		);
		const domainCtSec =
			domainSuccessfulTasks.length > 0
				? round2(
						domainSuccessfulTasks.reduce((acc, x) => acc + (x.teMs || 0), 0) /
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
			xmlCellNum(rowIdx + 1), // C1: S.No
			xmlCellStr(r.requestId), // C2
			xmlCellStr(r.taskId), // C3
			xmlCellStr(taskName), // C4
			xmlCellStr(taskDomain), // C5
			xmlCellStr(r.flowName), // C6
			xmlCellStr(r.model || "—"), // C7
			xmlCellStr(taskAction), // C8
			xmlCellStr(taskObject), // C9
			xmlCellNum(r.totalSteps), // C10: Total Steps (TT)
			// C11: Subtasks = n - 1
			xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
			// C12: Completed Steps
			xmlCellNum(r.completedSteps),
			// C13: Max Progress Score (%) — exact live n-1 formula matching UI!
			xmlCellFormula(
				"=IF(RC[-3]>0,ROUND(MIN(RC[-1],MAX(0,RC[-3]-1))/RC[-3]*100,2),0)",
				r.mps,
				"Num1"
			),
			// C14: AS = AVERAGEIF per Task Domain (C5 = Domain, C13 = MPS)
			xmlCellFormula("=IFERROR(AVERAGEIF(C5,RC5,C13),0)", domainAs, "Num1"),
			// C15: Start Time (local AM/PM, matches UI)
			xmlCellDateTime(r.taskStartTime),
			// C16: End Time (local AM/PM, matches UI)
			xmlCellDateTime(r.taskEndTime),
			// C17: Exact numeric TE in seconds (preserves sub-second precision — matches UI 100%!)
			xmlCellNum(teSec, "Num2"),
			// C18: Speed (CS) = MPS / TE(s) — matches UI 100%!
			xmlCellFormula('=IFERROR(IF(RC[-1]>0,ROUND(RC[-5]/RC[-1],2),""),"")', r.csPerSec, "Num2"),
			// C19: Task Status
			xmlCellStr(
				r.status,
				r.status === "SUCCESS"
					? "StatusSuccess"
					: r.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			),
			// C20: CR (%) — terminal tasks only (SUCCESS + FAILED)
			xmlCellFormula(
				'=IFERROR(COUNTIFS(C2,RC2,C19,"SUCCESS")/(COUNTIFS(C2,RC2,C19,"SUCCESS")+COUNTIFS(C2,RC2,C19,"FAILED"))*100,0)',
				summary.completionRate,
				"Num1"
			),
			// C21: CT (s) — Average Completion Time of SUCCESS tasks in THIS Task Domain (C5)
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(C17,C5,RC5,C19,"SUCCESS"),"")',
				domainCtSec,
				"Num2"
			),
		].join("")}</Row>`;
	});

	// Sheet 2: Overall_Performance (S.No first, exact cross-sheet column refs to C2,C5,C13,C17,C19)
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
		"S.No", // C1
		"Scope / Request ID", // C2
		"Start Time", // C3
		"End Time", // C4
		"Total Tasks (n)", // C5
		"Subtasks (n - 1)", // C6
		"Successful Tasks", // C7
		"Failed Tasks", // C8
		"Average Progress Score (AS, %)", // C9
		"Completion Speed (CS = SUM P_i / SUM T_i)", // C10
		"Task Completion Rate (CR, %)", // C11
		"Total Execution Time (TET, s)", // C12
		"Average Completion Time (CT, s)", // C13
	];

	const overallRow = `<Row>${[
		xmlCellNum(1, "Header"),
		xmlCellStr("ALL TASKS (OVERALL AVERAGE)", "Header"),
		xmlCellDateTime(overallStartIso),
		xmlCellDateTime(overallEndIso),
		xmlCellFormula(
			"=COUNTA(Evaluation_Log!C2)-1",
			overallSummary.totalTaskCount
		),
		xmlCellFormula(
			"=IF(RC[-1]>0,RC[-1]-1,0)",
			calculateSubtaskCount(overallSummary.totalTaskCount)
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C19,"SUCCESS")',
			overallSummary.successfulTaskCount
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C19,"FAILED")',
			overallSummary.failedTaskCount
		),
		xmlCellFormula(
			"=IFERROR(AVERAGE(Evaluation_Log!C13),0)",
			overallSummary.averageProgressScore,
			"Num1"
		),
		xmlCellFormula(
			'=IFERROR(SUM(Evaluation_Log!C13)/SUM(Evaluation_Log!C17),"")',
			overallSummary.completionSpeedPerSec,
			"Num2"
		),
		xmlCellFormula(
			'=IFERROR(COUNTIF(Evaluation_Log!C19,"SUCCESS")/(COUNTIF(Evaluation_Log!C19,"SUCCESS")+COUNTIF(Evaluation_Log!C19,"FAILED"))*100,0)',
			overallSummary.completionRate,
			"Num1"
		),
		xmlCellNum(overallTetSec, "Num2"),
		xmlCellFormula(
			'=IFERROR(AVERAGEIF(Evaluation_Log!C19,"SUCCESS",Evaluation_Log!C17),"")',
			overallCtSec,
			"Num2"
		),
	].join("")}</Row>`;

	const uniqueRequestIds = Array.from(new Set(records.map((r) => r.requestId)));
	const uniqueDomains = Array.from(
		new Set(records.map((r) => getCleanTaskNameAndDomain(r).taskDomain))
	);
	const domainSummaryRows = uniqueDomains.map((domain, idx) => {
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
			xmlCellNum(idx + 1, "SectionHeader"),
			xmlCellStr(domain, "SectionHeader"),
			xmlCellDateTime(dStartIso),
			xmlCellDateTime(dEndIso),
			xmlCellFormula("=COUNTIF(Evaluation_Log!C5,RC2)", summary.totalTaskCount),
			xmlCellFormula(
				"=IF(RC[-1]>0,RC[-1]-1,0)",
				calculateSubtaskCount(summary.totalTaskCount)
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C5,RC2,Evaluation_Log!C19,"SUCCESS")',
				summary.successfulTaskCount
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C5,RC2,Evaluation_Log!C19,"FAILED")',
				summary.failedTaskCount
			),
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(Evaluation_Log!C5,RC2,Evaluation_Log!C13),0)",
				summary.averageProgressScore,
				"Num1"
			),
			xmlCellFormula(
				'=IFERROR(SUMIF(Evaluation_Log!C5,RC2,Evaluation_Log!C13)/SUMIF(Evaluation_Log!C5,RC2,Evaluation_Log!C17),"")',
				summary.completionSpeedPerSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(COUNTIFS(Evaluation_Log!C5,RC2,Evaluation_Log!C19,"SUCCESS")/(COUNTIFS(Evaluation_Log!C5,RC2,Evaluation_Log!C19,"SUCCESS")+COUNTIFS(Evaluation_Log!C5,RC2,Evaluation_Log!C19,"FAILED"))*100,0)',
				summary.completionRate,
				"Num1"
			),
			xmlCellNum(tetSec, "Num2"),
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(Evaluation_Log!C17,Evaluation_Log!C5,RC2,Evaluation_Log!C19,"SUCCESS"),"")',
				ctSec,
				"Num2"
			),
		].join("")}</Row>`;
	});

	const uniqueModels = Array.from(
		new Set(records.map((r) => r.model || "Unknown"))
	);
	const modelSummaryRows = uniqueModels.map((modelName, idx) => {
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
			xmlCellNum(idx + 1, "SectionHeader"),
			xmlCellStr(modelName, "SectionHeader"),
			xmlCellDateTime(mStartIso),
			xmlCellDateTime(mEndIso),
			xmlCellFormula("=COUNTIF(Evaluation_Log!C7,RC2)", summary.totalTaskCount),
			xmlCellFormula(
				"=IF(RC[-1]>0,RC[-1]-1,0)",
				calculateSubtaskCount(summary.totalTaskCount)
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C7,RC2,Evaluation_Log!C19,"SUCCESS")',
				summary.successfulTaskCount
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C7,RC2,Evaluation_Log!C19,"FAILED")',
				summary.failedTaskCount
			),
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(Evaluation_Log!C7,RC2,Evaluation_Log!C13),0)",
				summary.averageProgressScore,
				"Num1"
			),
			xmlCellFormula(
				'=IFERROR(SUMIF(Evaluation_Log!C7,RC2,Evaluation_Log!C13)/SUMIF(Evaluation_Log!C7,RC2,Evaluation_Log!C17),"")',
				summary.completionSpeedPerSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(COUNTIFS(Evaluation_Log!C7,RC2,Evaluation_Log!C19,"SUCCESS")/(COUNTIFS(Evaluation_Log!C7,RC2,Evaluation_Log!C19,"SUCCESS")+COUNTIFS(Evaluation_Log!C7,RC2,Evaluation_Log!C19,"FAILED"))*100,0)',
				summary.completionRate,
				"Num1"
			),
			xmlCellNum(tetSec, "Num2"),
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(Evaluation_Log!C17,Evaluation_Log!C7,RC2,Evaluation_Log!C19,"SUCCESS"),"")',
				ctSec,
				"Num2"
			),
		].join("")}</Row>`;
	});

	const reqRows = uniqueRequestIds.map((reqId, idx) => {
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
			xmlCellNum(idx + 1),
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
			xmlCellNum(summary.averageProgressScore, "Num1"),
			xmlCellNum(summary.completionSpeedPerSec, "Num2"),
			xmlCellFormula("=IFERROR(RC[-4]/RC[-6]*100,0)", summary.completionRate, "Num1"),
			xmlCellNum(tetSec, "Num2"),
			xmlCellNum(ctSec, "Num2"),
		].join("")}</Row>`;
	});

	// Sheet 3: Step_Log (S.No first, separate Action & Object columns, local times, seconds only)
	const stepHeaders = [
		"S.No",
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
	let stepSerial = 0;
	records.forEach((r) => {
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
		r.steps.forEach((s) => {
			stepSerial += 1;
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
					xmlCellNum(stepSerial),
					xmlCellStr(s.requestId || r.requestId),
					xmlCellStr(s.taskId || r.taskId),
					xmlCellStr(taskName),
					xmlCellStr(taskDomain),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "Simple Instruction"),
					xmlCellStr(stepAction),
					xmlCellStr(stepObject),
					xmlCellStr(s.consistency || "N/A"),
					xmlCellStr(
						Array.isArray(s.dependencyIds) && s.dependencyIds.length > 0
							? s.dependencyIds.join(", ")
							: "None"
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

	// Sheet 4: Definitions (S.No first + Complete Mentor Formula Sheet)
	const defHeaders = ["S.No", "Metric / Field", "Formula / Rule", "Direction / Notes"];
	const definitions: Array<[string, string, string]> = [
		["Subtasks", "max(0, n - 1)", "Always Total Tasks/Steps minus 1"],
		["Individual Progress (P_i / MPS)", "(min(completed, n - 1) / n) * 100", "n=5 max 80.0%, n=6 max 83.3%"],
		["Average Progress Score (AS)", "SUM(P_i) / N", "Higher is better (overall & per domain)"],
		["Completion Speed (CS, aggregate)", "SUM(P_i) / SUM(T_i)", "Higher is better (total progress / total time)"],
		["Single-Task Speed (CS)", "P_i / T_i", "Higher is better (N = 1 special case)"],
		["Task Completion Rate (CR)", "(S / N) * 100 = (SUM(S_i) / N) * 100", "Higher is better (terminal tasks only)"],
		["Average Completion Time (CT)", "SUM_{i in S}(T_i) / |S|", "Lower is better (successful tasks; N/A if |S| = 0)"],
		["Binary Status Indicator (S_i)", "1 if all mandatory goals pass, else 0", "Binary (IN_PROGRESS while running)"],
		["Total Execution Time (TET)", "T_end - T_start", "Lower is better (exact seconds matching UI)"],
		["Best Model Rule", "SUCCESS first, then LOWEST TE (fastest)", "Faster verified model always recommended"],
		["Sequential TET (TET_seq)", "SUM(T(A_i))", "Sum of sequential action durations"],
		["Parallel TET (TET_par)", "MAX(T(A_i))", "Max duration inside parallel group"],
		["Sequential-Parallel TET", "SUM(T(S_j)) + SUM(MAX_{i in P_k}(T(A_i)))", "Combined workflow execution time"],
	];
	const defRows = definitions.map(
		([m, f, u], idx) =>
			`<Row>${[xmlCellNum(idx + 1), xmlCellStr(m), xmlCellStr(f), xmlCellStr(u)].join("")}</Row>`
	);

	const flowSummaryRows = (["CustomFlow", "ObjActSeq", "SeqParallelo"] as FlowName[]).map(
		(flow, idx) => {
			const flowTasks = records.filter((r) => r.flowName === flow);
			const summary = computeRequestSummary(flowTasks);
			const starts = flowTasks
				.map((t) => t.taskStartMs)
				.filter((n): n is number => typeof n === "number");
			const ends = flowTasks
				.map((t) => t.taskEndMs)
				.filter((n): n is number => typeof n === "number");
			const fStartIso = starts.length > 0 ? toIsoUtc(Math.min(...starts)) : null;
			const fEndIso = ends.length > 0 ? toIsoUtc(Math.max(...ends)) : null;
			const tetSec =
				typeof summary.totalExecutionTimeMs === "number"
					? round2(summary.totalExecutionTimeMs / 1000)
					: null;
			const ctSec =
				typeof summary.averageCompletionTimeMs === "number"
					? round2(summary.averageCompletionTimeMs / 1000)
					: null;
			return `<Row>${[
				xmlCellNum(idx + 1, "SectionHeader"),
				xmlCellStr(flow, "SectionHeader"),
				xmlCellDateTime(fStartIso),
				xmlCellDateTime(fEndIso),
				xmlCellFormula("=COUNTIF(Evaluation_Log!C6,RC2)", summary.totalTaskCount),
				xmlCellFormula(
					"=IF(RC[-1]>0,RC[-1]-1,0)",
					calculateSubtaskCount(summary.totalTaskCount)
				),
				xmlCellFormula(
					'=COUNTIFS(Evaluation_Log!C6,RC2,Evaluation_Log!C19,"SUCCESS")',
					summary.successfulTaskCount
				),
				xmlCellFormula(
					'=COUNTIFS(Evaluation_Log!C6,RC2,Evaluation_Log!C19,"FAILED")',
					summary.failedTaskCount
				),
				xmlCellFormula(
					"=IFERROR(AVERAGEIF(Evaluation_Log!C6,RC2,Evaluation_Log!C13),0)",
					summary.averageProgressScore,
					"Num1"
				),
				xmlCellFormula(
					'=IFERROR(SUMIF(Evaluation_Log!C6,RC2,Evaluation_Log!C13)/SUMIF(Evaluation_Log!C6,RC2,Evaluation_Log!C17),"")',
					summary.completionSpeedPerSec,
					"Num2"
				),
				xmlCellFormula(
					'=IFERROR(COUNTIFS(Evaluation_Log!C6,RC2,Evaluation_Log!C19,"SUCCESS")/(COUNTIFS(Evaluation_Log!C6,RC2,Evaluation_Log!C19,"SUCCESS")+COUNTIFS(Evaluation_Log!C6,RC2,Evaluation_Log!C19,"FAILED"))*100,0)',
					summary.completionRate,
					"Num1"
				),
				xmlCellNum(tetSec, "Num2"),
				xmlCellFormula(
					'=IFERROR(AVERAGEIFS(Evaluation_Log!C17,Evaluation_Log!C6,RC2,Evaluation_Log!C19,"SUCCESS"),"")',
					ctSec,
					"Num2"
				),
			].join("")}</Row>`;
		}
	);

	// Dedicated per-flow sheets (CustomFlow_Data, ObjActSeq_Data, SeqParallelo_Data)
	// Grouped clearly by Task (TASK #1, TASK #2, ...) with S.No restarting from 1 for each task!
	const buildFlowSheetXml = (flow: FlowName, sheetName: string, title: string): string => {
		const fRecords = records.filter((r) => r.flowName === flow);
		const isObj = flow === "ObjActSeq";
		const isCF = flow === "CustomFlow";
		const sum = computeRequestSummary(fRecords);
		const headers = [
			"S.No",
			"Request ID",
			"Task Name",
			"Task Domain",
			isObj ? "Model" : flow === "SeqParallelo" ? "Mode" : "Model",
			"Action",
			"Object",
			"Total Steps (TT)",
			"Subtasks (n - 1)",
			"Completed Steps",
			"Max Progress Score (%)",
			"Start Time (ST)",
			"End Time (ET)",
			"Total Time (TE, s)",
			"Speed (CS)",
			"Task Status",
			...(isObj
				? ["AOBA (%)", "STV (%)", "PSR (%)", "EDA-F1 (%)", "SVR (%)"]
				: isCF
				? ["IGA (%)", "ICS (%)", "IDA-F1 (%)", "ICR (%)", "RIS (%)"]
				: []),
		];

		// Group records by Task Name (preserving chronological order)
		const taskGroups: Array<{ key: string; label: string; items: TaskEvaluation[] }> = [];
		fRecords.forEach((r) => {
			const { taskName } = getCleanTaskNameAndDomain(r);
			const key = taskName.trim().toLowerCase();
			let grp = taskGroups.find((g) => g.key === key);
			if (!grp) {
				grp = { key, label: taskName, items: [] };
				taskGroups.push(grp);
			}
			grp.items.push(r);
		});

		const sampleRows: Array<Array<string | number>> = [];
		const groupedBlocksXml: string[] = [];

		taskGroups.forEach((grp, gIdx) => {
			const taskLabel = `TASK #${gIdx + 1} — ${grp.label} (${grp.items.length} ${
				grp.items.length === 1 ? "run" : "runs"
			})`;
			const rowsXml = grp.items.map((r, itemIdx) => {
				const { taskName, taskDomain } = getCleanTaskNameAndDomain(r);
				const teSec = typeof r.teMs === "number" ? round2(r.teMs / 1000) : null;
				const { action, object } = splitActionAndObject(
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
				const modeOrModel =
					flow === "SeqParallelo"
						? r.taskId.endsWith("-PAR")
							? "Parallel"
							: "Sequential"
						: r.model || "—";
				const extraCells = isObj
					? (() => {
							const m = computeObjActSeqCoreMetrics(r);
							return [
								xmlCellNum(m.aoba.pct, "Num1"),
								xmlCellNum(m.stv.pct, "Num1"),
								xmlCellNum(m.psr.pct, "Num1"),
								xmlCellNum(m.eda.f1Pct, "Num1"),
								xmlCellNum(m.svr.pct, "Num1"),
							];
					  })()
					: isCF
					? (() => {
							const m = computeCustomFlowCoreMetrics(r);
							return [
								xmlCellNum(m.iga.pct, "Num1"),
								xmlCellNum(m.ics.pct, "Num1"),
								xmlCellNum(m.ida.f1Pct, "Num1"),
								xmlCellNum(m.icr.pct, "Num1"),
								xmlCellNum(m.ris.pct ?? 0, "Num1"),
							];
					  })()
					: [];

				sampleRows.push([
					itemIdx + 1,
					r.requestId,
					taskName,
					taskDomain,
					modeOrModel,
					action,
					object,
					r.totalSteps,
					calculateSubtaskCount(r.totalSteps),
					r.completedSteps,
					`${r.mps.toFixed(1)}%`,
					"2026-12-31 12:00:00 PM",
					"2026-12-31 12:00:00 PM",
					teSec !== null ? teSec.toFixed(2) : "—",
					r.csPerSec !== null ? r.csPerSec.toFixed(2) : "—",
					r.status,
				]);

				return `<Row>${[
					xmlCellNum(itemIdx + 1), // S.No restarts from 1 for EVERY task!
					xmlCellStr(r.requestId || "—"),
					xmlCellStr(taskName),
					xmlCellStr(taskDomain),
					xmlCellStr(modeOrModel),
					xmlCellStr(action),
					xmlCellStr(object),
					xmlCellNum(r.totalSteps),
					xmlCellFormula(
						"=IF(RC[-1]>0,RC[-1]-1,0)",
						calculateSubtaskCount(r.totalSteps)
					),
					xmlCellNum(r.completedSteps),
					xmlCellFormula(
						"=IF(RC[-3]>0,ROUND(MIN(RC[-1],MAX(0,RC[-3]-1))/RC[-3]*100,2),0)",
						r.mps,
						"Num1"
					),
					xmlCellDateTime(r.taskStartTime),
					xmlCellDateTime(r.taskEndTime),
					xmlCellNum(teSec, "Num2"),
					xmlCellFormula(
						'=IFERROR(IF(RC[-1]>0,ROUND(RC[-4]/RC[-1],2),""),"")',
						r.csPerSec,
						"Num2"
					),
					xmlCellStr(
						r.status,
						r.status === "SUCCESS"
							? "StatusSuccess"
							: r.status === "FAILED"
							? "StatusFailed"
							: "StatusPending"
					),
					...extraCells,
				].join("")}</Row>`;
			});

			groupedBlocksXml.push(
				`${mergedBannerRow(taskLabel, headers.length, "SectionHeader", 22)}\n   ${headerRow(headers)}\n   ${rowsXml.join("\n   ")}\n   <Row></Row>`
			);
		});

		const totalExtra = isObj
			? (() => {
					const ms = fRecords.map((r) => computeObjActSeqCoreMetrics(r));
					const avg = (arr: number[]) =>
						arr.length > 0 ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
					return [
						xmlCellNum(avg(ms.map((m) => m.aoba.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.stv.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.psr.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.eda.f1Pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.svr.pct)), "TotalRow"),
					];
			  })()
			: isCF
			? (() => {
					const ms = fRecords.map((r) => computeCustomFlowCoreMetrics(r));
					const avg = (arr: number[]) =>
						arr.length > 0 ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
					return [
						xmlCellNum(avg(ms.map((m) => m.iga.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.ics.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.ida.f1Pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.icr.pct)), "TotalRow"),
						xmlCellNum(avg(ms.map((m) => m.ris.pct ?? 0)), "TotalRow"),
					];
			  })()
			: [];

		const ctSec =
			typeof sum.averageCompletionTimeMs === "number"
				? round2(sum.averageCompletionTimeMs / 1000)
				: null;

		const summaryFooter =
			fRecords.length > 0
				? `${mergedBannerRow(`OVERALL AVERAGE SUMMARY — ${flow} (${taskGroups.length} ${taskGroups.length === 1 ? "Task" : "Tasks"}, ${fRecords.length} ${fRecords.length === 1 ? "Run" : "Runs"})`, headers.length, "TotalRow", 22)}
   ${headerRow(headers)}
   <Row>${[
						xmlCellStr("AVG", "TotalRow"),
						xmlCellStr(`${fRecords.length} runs`, "TotalRow"),
						xmlCellStr(`SUCCESS: ${sum.successfulTaskCount} | FAILED: ${sum.failedTaskCount}`, "TotalRow"),
						xmlCellStr(`CR: ${sum.completionRate !== null ? sum.completionRate.toFixed(1) + "%" : "N/A"}`, "TotalRow"),
						xmlCellStr("All", "TotalRow"),
						xmlCellStr("—", "TotalRow"),
						xmlCellStr("—", "TotalRow"),
						xmlCellNum(round2(fRecords.reduce((a, r) => a + r.totalSteps, 0) / fRecords.length), "TotalRow"),
						xmlCellNum(round2(fRecords.reduce((a, r) => a + calculateSubtaskCount(r.totalSteps), 0) / fRecords.length), "TotalRow"),
						xmlCellNum(round2(fRecords.reduce((a, r) => a + r.completedSteps, 0) / fRecords.length), "TotalRow"),
						xmlCellNum(sum.averageProgressScore, "TotalRow"),
						xmlCellStr("CT (SUCCESS avg):", "TotalRow"),
						xmlCellStr(ctSec !== null ? `${ctSec.toFixed(2)} s` : "N/A", "TotalRow"),
						xmlCellNum(ctSec, "TotalRow"),
						xmlCellNum(sum.completionSpeedPerSec, "TotalRow"),
						xmlCellStr(sum.completionRate !== null ? `${sum.completionRate.toFixed(1)}%` : "—", "TotalRow"),
						...totalExtra,
				  ].join("")}</Row>`
				: `<Row>${xmlCellStr("No tasks recorded yet for " + flow + ". Run a task on the " + flow + " screen to populate this sheet.")}</Row>`;

		const widths = computeAutoWidths(headers, sampleRows, [55, 175, 220, 125, 155, 145, 165], 340);

		return ` <Worksheet ss:Name="${sheetName}">
  <Table>
   ${makeColumns(widths)}
   ${mergedBannerRow(title, headers.length, "Title", 28)}
   <Row></Row>
   ${groupedBlocksXml.join("\n   ")}
   ${summaryFooter}
  </Table>
 </Worksheet>`;
	};

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Overall_Performance">
  <Table>
   ${makeColumns([55, 260, 185, 185, 110, 110, 115, 95, 140, 160, 135, 130, 130])}
   ${mergedBannerRow("ISAA — OVERALL PERFORMANCE SUMMARY (ALL FLOWS, DOMAINS & MODELS)", reqHeaders.length, "Title", 28)}
   <Row></Row>
   ${headerRow(reqHeaders)}
   ${overallRow}
   <Row></Row>
   ${mergedBannerRow("1. AVERAGE BY MODULE / FLOW (CUSTOMFLOW / OBJACTSEQ / SEQPARALLELO)", reqHeaders.length, "SectionHeader", 22)}
   ${headerRow(reqHeaders)}
   ${flowSummaryRows.join("\n   ")}
   <Row></Row>
   ${mergedBannerRow("2. AVERAGE BY TASK DOMAIN (CT, AS, CR)", reqHeaders.length, "SectionHeader", 22)}
   ${headerRow(reqHeaders)}
   ${domainSummaryRows.join("\n   ")}
   <Row></Row>
   ${mergedBannerRow("3. PERFORMANCE BY AI MODEL (GROQ / OPENROUTER / GEMINI / CLOUDFLARE / COHERE)", reqHeaders.length, "SectionHeader", 22)}
   ${headerRow(reqHeaders)}
   ${modelSummaryRows.join("\n   ")}
   <Row></Row>
   ${mergedBannerRow("4. INDIVIDUAL REQUEST BREAKDOWN", reqHeaders.length, "SectionHeader", 22)}
   ${headerRow(reqHeaders)}
   ${reqRows.join("\n   ")}
  </Table>
 </Worksheet>
${buildFlowSheetXml("CustomFlow", "CustomFlow_Data", "CUSTOMFLOW — ALL SAVED TASKS & CORE METRICS (IGA, ICS, IDA-F1, ICR, RIS)")}
${buildFlowSheetXml("ObjActSeq", "ObjActSeq_Data", "OBJACTSEQ — ALL SAVED TASKS & CORE METRICS (AOBA, STV, PSR, EDA-F1, SVR)")}
${buildFlowSheetXml("SeqParallelo", "SeqParallelo_Data", "SEQPARALLELO — ALL SAVED SEQUENTIAL & PARALLEL TASKS")}
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${makeColumns([55, 185, 205, 260, 140, 110, 195, 165, 195, 110, 110, 115, 135, 140, 185, 185, 130, 95, 100, 130, 130])}
   ${headerRow(evalHeaders)}
   ${evalRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Log">
  <Table>
   ${makeColumns([55, 185, 205, 250, 140, 65, 310, 165, 155, 180, 105, 105, 185, 185, 115, 100, 100])}
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Definitions">
  <Table>
   ${makeColumns([55, 225, 310, 320])}
   ${headerRow(defHeaders)}
   ${defRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Research_Metrics">
  <Table>
   ${makeColumns([55, 185, 240, 125, 195, 105, 105, 105, 110, 105, 150, 215])}
   ${mergedBannerRow("ISAA — CORE EVALUATION METRICS (OBJACTSEQ & CUSTOMFLOW)", 12, "Title", 28)}
   <Row></Row>
   ${headerRow([
		"S.No",
		"Request ID",
		"Task Name",
		"Flow",
		"Model",
		"Metric 1 (%)",
		"Metric 2 (%)",
		"Metric 3 (%)",
		"Metric 4 (F1 %)",
		"Metric 5 (%)",
		"Precision / Recall",
		"Mapping",
	])}
   ${records
		.map((r, idx) => {
			const { taskName } = getCleanTaskNameAndDomain(r);
			if (r.flowName === "ObjActSeq") {
				const m = computeObjActSeqCoreMetrics(r);
				return `<Row>${[
					xmlCellNum(idx + 1),
					xmlCellStr(r.requestId),
					xmlCellStr(taskName),
					xmlCellStr("ObjActSeq"),
					xmlCellStr(r.model),
					xmlCellNum(m.aoba.pct, "Num2"),
					xmlCellNum(m.stv.pct, "Num2"),
					xmlCellNum(m.psr.pct, "Num2"),
					xmlCellNum(m.eda.f1Pct, "Num2"),
					xmlCellNum(m.svr.pct, "Num2"),
					xmlCellStr(`P=${m.eda.precision.toFixed(2)} R=${m.eda.recall.toFixed(2)}`),
					xmlCellStr("AOBA / STV / PSR / EDA-F1 / SVR"),
				].join("")}</Row>`;
			}
			const m = computeCustomFlowCoreMetrics(r);
			return `<Row>${[
				xmlCellNum(idx + 1),
				xmlCellStr(r.requestId),
				xmlCellStr(taskName),
				xmlCellStr(r.flowName),
				xmlCellStr(r.model),
				xmlCellNum(m.iga.pct, "Num2"),
				xmlCellNum(m.ics.pct, "Num2"),
				xmlCellNum(m.icr.pct, "Num2"),
				xmlCellNum(m.ida.f1Pct, "Num2"),
				xmlCellNum(m.ris.pct ?? 0, "Num2"),
				xmlCellStr(`P=${m.ida.precision.toFixed(2)} R=${m.ida.recall.toFixed(2)}`),
				xmlCellStr("IGA / ICS / ICR / IDA-F1 / RIS"),
			].join("")}</Row>`;
		})
		.join("\n   ")}
  </Table>
 </Worksheet>
</Workbook>`;
};

/**
 * INDIVIDUAL TASK REPORT Excel Export (with S.No, exact n-1 MPS formula, local times, seconds only).
 */
export const generateSingleTaskWorkbookXml = (
	rawRecord: TaskEvaluation
): string => {
	const record = normalizeEvaluationRecord(rawRecord);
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
		mergedBannerRow("ISAA — INDIVIDUAL TASK EVALUATION REPORT", 13, "Title", 28),
		kvRow("Request ID", xmlCellStr(record.requestId)),
		kvRow("Task ID", xmlCellStr(record.taskId)),
		kvRow("Task Name", xmlCellStr(taskName)),
		kvRow("Task Domain", xmlCellStr(taskDomain)),
		kvRow("Model", xmlCellStr(record.model || "—")),
		kvRow("Action", xmlCellStr(taskAction)),
		kvRow("Object", xmlCellStr(taskObject)),
		kvRow("Flow", xmlCellStr(record.flowName)),
		kvRow("Total Steps (TT)", xmlCellNum(record.totalSteps)),
		kvRow("Subtasks (n - 1)", xmlCellNum(subtasks)),
		kvRow("Completed Steps", xmlCellNum(record.completedSteps)),
		kvRow("Max Progress Score (%)", xmlCellNum(record.mps, "Num1")),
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
		mergedBannerRow("STEP-BY-STEP EXECUTION & TIMING DETAILS", 13, "SectionHeader", 22),
	].join("\n   ");

	const stepHeaders = [
		"S.No",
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
		.map((s, idx) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			const { action: stepAction, object: stepObject } = splitActionAndObject(
				s.actionObject,
				s.description,
				taskName,
				s.objectsInvolved
			);
			return `<Row>${[
				xmlCellNum(idx + 1),
				xmlCellNum(s.stepId),
				xmlCellStr(s.description),
				xmlCellStr(s.classification || "Simple Instruction"),
				xmlCellStr(stepAction),
				xmlCellStr(stepObject),
				xmlCellStr(
					Array.isArray(s.dependencyIds) && s.dependencyIds.length > 0
						? s.dependencyIds.join(", ")
						: "None"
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
		"S.No", // C1
		"Request ID", // C2
		"Task ID", // C3
		"Task Name", // C4
		"Task Domain", // C5
		"Action", // C6
		"Object", // C7
		"Total Steps (TT)", // C8
		"Subtasks (n - 1)", // C9
		"Completed Steps", // C10
		"Max Progress Score (%)", // C11
		"Task Start Time (ST)", // C12
		"Task End Time (ET)", // C13
		"Total Execution Time (TE, s)", // C14
		"Speed (CS)", // C15
		"Task Status", // C16
	];

	const evalRow = `<Row>${[
		xmlCellNum(1),
		xmlCellStr(record.requestId),
		xmlCellStr(record.taskId),
		xmlCellStr(taskName),
		xmlCellStr(taskDomain),
		xmlCellStr(taskAction),
		xmlCellStr(taskObject),
		xmlCellNum(record.totalSteps),
		xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
		xmlCellNum(record.completedSteps),
		xmlCellFormula(
			"=IF(RC[-3]>0,ROUND(MIN(RC[-1],MAX(0,RC[-3]-1))/RC[-3]*100,2),0)",
			record.mps,
			"Num1"
		),
		xmlCellDateTime(record.taskStartTime),
		xmlCellDateTime(record.taskEndTime),
		xmlCellNum(teSec, "Num2"),
		xmlCellFormula('=IFERROR(IF(RC[-1]>0,ROUND(RC[-4]/RC[-1],2),""),"")', record.csPerSec, "Num2"),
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
   ${makeColumns([185, 195, 290, 165, 150, 175, 105, 105, 180, 180, 115, 100, 100])}
   ${metaRows}
   ${headerRow(stepHeaders)}
   ${stepDetailRows}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${makeColumns([55, 185, 205, 255, 135, 160, 190, 105, 105, 110, 130, 180, 180, 125, 95, 100])}
   ${headerRow(evalHeaders)}
   ${evalRow}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Core_Metrics">
  <Table>
   ${makeColumns([55, 145, 275, 105, 105, 120, 320])}
   ${mergedBannerRow(
		record.flowName === "ObjActSeq"
			? "OBJACTSEQ — FIVE CORE EVALUATION METRICS"
			: "CUSTOMFLOW — FIVE PRIMARY EVALUATION METRICS",
		7,
		"Title",
		28
	)}
   <Row></Row>
   ${headerRow(["S.No", "Metric", "Formula", "Numerator", "Denominator", "Result (%)", "Notes"])}
   ${(() => {
		if (record.flowName === "ObjActSeq") {
			const m = computeObjActSeqCoreMetrics(record);
			return [
				[1, "AOBA", "(Correct pairs / Total pairs) × 100", m.aoba.correct, m.aoba.total, m.aoba.pct, "Action–Object Binding Accuracy"],
				[2, "STV", "(Valid transitions / Total transitions) × 100", m.stv.valid, m.stv.total, m.stv.pct, "State Transition Validity"],
				[3, "PSR", "(Satisfied sets / Total sets) × 100", m.psr.satisfied, m.psr.total, m.psr.pct, "Precondition Satisfaction Rate"],
				[4, "EDA-F1", "2×P×R / (P+R)", m.eda.tp, m.eda.tp + m.eda.fn, m.eda.f1Pct, `TP=${m.eda.tp}, FP=${m.eda.fp}, FN=${m.eda.fn}, P=${m.eda.precision.toFixed(4)}, R=${m.eda.recall.toFixed(4)}`],
				[5, "SVR", "(Valid sequences / Total sequences) × 100", m.svr.valid, m.svr.total, m.svr.pct, "Sequence Validity Rate"],
			]
				.map(
					([sno, name, f, num, den, pct, note]) =>
						`<Row>${[xmlCellNum(sno as number), xmlCellStr(name, "Label"), xmlCellStr(f), xmlCellNum(num as number), xmlCellNum(den as number), xmlCellNum(pct as number, "Num2"), xmlCellStr(note)].join("")}</Row>`
				)
				.join("\n   ");
		}
		const m = computeCustomFlowCoreMetrics(record);
		return [
			[1, "IGA", "(Correct instructions / Total expected) × 100", m.iga.correct, m.iga.total, m.iga.pct, "Instruction Generation Accuracy"],
			[2, "ICS", "(Consistent instructions / Total instructions) × 100", m.ics.consistent, m.ics.total, m.ics.pct, "Instruction Consistency Score"],
			[3, "IDA (F1)", "2×P×R / (P+R)", m.ida.tp, m.ida.tp + m.ida.fn, m.ida.f1Pct, `TP=${m.ida.tp}, FP=${m.ida.fp}, FN=${m.ida.fn}, P=${m.ida.precision.toFixed(4)}, R=${m.ida.recall.toFixed(4)}`],
			[4, "ICR", "(Covered activities / Total required) × 100", m.icr.covered, m.icr.total, m.icr.pct, "Instruction Coverage Ratio"],
			[5, "RIS", "[(Q_after − Q_before) / Q_before] × 100", m.ris.qAfter ?? 0, m.ris.qBefore ?? 0, m.ris.pct ?? 0, `Q_before=${m.ris.qBefore ?? "—"}, Q_after=${m.ris.qAfter ?? "—"}`],
		]
			.map(
				([sno, name, f, num, den, pct, note]) =>
					`<Row>${[xmlCellNum(sno as number), xmlCellStr(name, "Label"), xmlCellStr(f), xmlCellNum(num as number), xmlCellNum(den as number), xmlCellNum(pct as number, "Num2"), xmlCellStr(note)].join("")}</Row>`
			)
			.join("\n   ");
	})()}
  </Table>
 </Worksheet>
</Workbook>`;
};

/**
 * SEQUENTIAL & PARALLEL FINAL ANALYSIS Excel Export:
 * - S.No on EVERY sheet
 * - Start Time, End Time, Duration (s) inside Dependency_Table matching the UI
 * - Exact n-1 MPS formula, local timestamps, exact numeric TE (s)
 */
export const generateSeqParallelWorkbookXml = (
	analyses: SeqParallelAnalysisRecord[]
): string => {
	const summaryHeaders = [
		"S.No", // C1
		"Request ID", // C2
		"Execution Mode", // C3
		"Task Name", // C4
		"Task Domain", // C5
		"Action", // C6
		"Object", // C7
		"Total Tasks (n)", // C8
		"Total Subtasks (n - 1)", // C9
		"Completed Steps", // C10
		"Max Progress Score (%)", // C11
		"Start Time", // C12
		"End Time", // C13
		"Total Execution Time (s)", // C14
		"Speed (CS)", // C15
		"Task Status", // C16
		"Execution Result & Final Analysis", // C17
	];

	// Group SeqParallelo analyses by unique Task (requestId) -> TASK #1, TASK #2, ...
	// Each task displays its own heading banner, column headers, and S.No starting at 1!
	const groupedByReq: Array<{ requestId: string; taskName: string; taskDomain: string; items: SeqParallelAnalysisRecord[] }> = [];
	analyses.forEach((a) => {
		let g = groupedByReq.find((x) => x.requestId === a.requestId);
		if (!g) {
			g = {
				requestId: a.requestId,
				taskName: a.taskName,
				taskDomain: a.taskDomain,
				items: [],
			};
			groupedByReq.push(g);
		}
		g.items.push(a);
	});

	const summarySamples: Array<Array<string | number>> = [];
	const groupedSummaryXml = groupedByReq
		.map((grp, gIdx) => {
			const rec = getBestSeqParallelRecommendation(grp.items);
			const rows = grp.items.map((a, idx) => {
				const teSec =
					typeof a.totalExecutionTimeMs === "number"
						? round2(a.totalExecutionTimeMs / 1000)
						: null;
				const completedSteps = a.steps.filter((s) => s.status === "SUCCESS").length;
				const exactMps = calculateMPS(completedSteps, a.totalTasks);
				const exactCs = calculateCS(exactMps, a.totalExecutionTimeMs, "sec");
				const { action: taskAction, object: taskObject } = splitActionAndObject(
					a.actionObject,
					a.steps.map((s) => s.instruction).join(" "),
					a.taskName
				);
				summarySamples.push([
					idx + 1,
					a.requestId,
					a.executionMode,
					a.taskName,
					a.taskDomain,
					taskAction,
					taskObject,
					a.totalTasks,
					calculateSubtaskCount(a.totalTasks),
					completedSteps,
					exactMps,
					"2026-12-31 12:00:00 PM",
					"2026-12-31 12:00:00 PM",
					teSec ?? 0,
					exactCs ?? 0,
					a.taskStatus,
					a.executionResult,
				]);
				return `<Row>${[
					xmlCellNum(idx + 1), // S.No restarts from 1 for EVERY task!
					xmlCellStr(a.requestId),
					xmlCellStr(a.executionMode),
					xmlCellStr(a.taskName),
					xmlCellStr(a.taskDomain),
					xmlCellStr(taskAction),
					xmlCellStr(taskObject),
					xmlCellNum(a.totalTasks),
					xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", calculateSubtaskCount(a.totalTasks)),
					xmlCellNum(completedSteps),
					xmlCellFormula(
						"=IF(RC[-3]>0,ROUND(MIN(RC[-1],MAX(0,RC[-3]-1))/RC[-3]*100,2),0)",
						exactMps,
						"Num1"
					),
					xmlCellDateTime(a.startTime),
					xmlCellDateTime(a.endTime),
					xmlCellNum(teSec, "Num2"),
					xmlCellFormula('=IFERROR(IF(RC[-1]>0,ROUND(RC[-4]/RC[-1],2),""),"")', exactCs, "Num2"),
					xmlCellStr(
						a.taskStatus,
						a.taskStatus === "SUCCESS"
							? "StatusSuccess"
							: a.taskStatus === "FAILED"
							? "StatusFailed"
							: "StatusPending"
					),
					xmlCellStr(a.executionResult || "—"),
				].join("")}</Row>`;
			});

			return `${mergedBannerRow(`TASK #${gIdx + 1} — ${grp.taskName}  |  Domain: ${grp.taskDomain}  |  Request: ${grp.requestId}`, summaryHeaders.length, "SectionHeader", 22)}
   ${headerRow(summaryHeaders)}
   ${rows.join("\n   ")}
   ${rec ? mergedBannerRow(`★ BEST MODE FOR TASK #${gIdx + 1}: ${rec.winnerMode} — ${rec.reason}`, summaryHeaders.length, "Winner", 22) : ""}
   <Row></Row>`;
		})
		.join("\n   ");

	const stepHeaders = [
		"S.No",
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
		"Start Time",
		"End Time",
		"Duration (s)",
		"Step Status",
	];

	const stepSamples: Array<Array<string | number>> = [];
	const groupedStepXml = groupedByReq
		.map((grp, gIdx) => {
			// Fresh S.No starting from 1 for EVERY Task!
			let taskSerial = 0;
			const modeBlocks = grp.items
				.map((a) => {
					const modeRows = a.steps.map((s) => {
						taskSerial += 1;
						const { action: stepAction, object: stepObject } = splitActionAndObject(
							s.actionObject,
							s.instruction,
							a.taskName
						);
						const durSec =
							typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
						const cls = s.classification || "Simple Instruction";
						const depStr = s.dependsOn || (s.step === 1 ? "None" : String(s.step - 1));
						const consStr = s.consistency || (s.step === 1 ? "N/A" : "Yes");
						stepSamples.push([
							taskSerial,
							a.requestId,
							a.executionMode,
							a.taskName,
							a.taskDomain,
							s.step,
							s.instruction,
							cls,
							stepAction,
							stepObject,
							depStr,
							consStr,
							"2026-12-31 12:00:00 PM",
							"2026-12-31 12:00:00 PM",
							durSec ?? 0,
							s.status,
						]);
						return `<Row>${[
							xmlCellNum(taskSerial),
							xmlCellStr(a.requestId),
							xmlCellStr(a.executionMode),
							xmlCellStr(a.taskName),
							xmlCellStr(a.taskDomain),
							xmlCellNum(s.step),
							xmlCellStr(s.instruction),
							xmlCellStr(cls),
							xmlCellStr(stepAction),
							xmlCellStr(stepObject),
							xmlCellStr(depStr),
							xmlCellStr(consStr),
							xmlCellDateTime(s.startTime || a.startTime),
							xmlCellDateTime(s.endTime || a.endTime),
							xmlCellNum(durSec, "Num2"),
							xmlCellStr(
								s.status,
								s.status === "SUCCESS"
									? "StatusSuccess"
									: s.status === "FAILED"
									? "StatusFailed"
									: "StatusPending"
							),
						].join("")}</Row>`;
					});
					return modeRows.join("\n   ");
				})
				.join("\n   ");

			return `${mergedBannerRow(`TASK #${gIdx + 1} — ${grp.taskName}  |  Domain: ${grp.taskDomain}  |  Sequential & Parallel Steps`, stepHeaders.length, "SectionHeader", 22)}
   ${headerRow(stepHeaders)}
   ${modeBlocks}
   <Row></Row>`;
		})
		.join("\n   ");

	const summaryWidths = computeAutoWidths(summaryHeaders, summarySamples, [55, 175, 110, 210, 125], 340);
	const stepWidths = computeAutoWidths(stepHeaders, stepSamples, [55, 175, 110, 210, 125, 60, 260, 160], 340);

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${EXCEL_STYLES}
 <Worksheet ss:Name="Final_Analysis">
  <Table>
   ${makeColumns(summaryWidths)}
   ${mergedBannerRow(`ISAA — SEQUENTIAL & PARALLEL FINAL ANALYSIS (${groupedByReq.length} SAVED ${groupedByReq.length === 1 ? "TASK" : "TASKS"})`, summaryHeaders.length, "Title", 28)}
   <Row></Row>
   ${groupedSummaryXml}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Dependency_Table">
  <Table>
   ${makeColumns(stepWidths)}
   ${mergedBannerRow(`ISAA — DEPENDENCY & STEP TIMING TABLE (${groupedByReq.length} SAVED ${groupedByReq.length === 1 ? "TASK" : "TASKS"})`, stepHeaders.length, "Title", 28)}
   <Row></Row>
   ${groupedStepXml}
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

/**
 * OBJACTSEQ MODEL COMPARISON Excel Export (Clean, User-Friendly, Cumulative!):
 * - Step-by-step comparison matrix REMOVED (only clean model comparison kept!)
 * - Stores & exports ALL saved tasks together: Task #1, Task #2, Task #3, ...
 * - S.No on EVERY sheet and table
 * - Exact UI-matching values (n-1 MPS, local AM/PM times, exact seconds TE, exact CS, fastest-verified winner)
 */
export const generateModelComparisonWorkbookXml = (
	entriesOrSnapshots:
		| Array<{ providerLabel: string; evaluation: TaskEvaluation }>
		| ObjActSeqComparisonSnapshot[]
): string => {
	// Support both legacy single-task entries[] and full multi-task snapshot history[]
	const snapshots: ObjActSeqComparisonSnapshot[] = (() => {
		if (!entriesOrSnapshots || entriesOrSnapshots.length === 0) return [];
		const first = entriesOrSnapshots[0] as any;
		if ("entries" in first && Array.isArray(first.entries)) {
			return (entriesOrSnapshots as ObjActSeqComparisonSnapshot[]).map((snap, idx) => {
				const normalizedEntries = snap.entries.map((e) => ({
					providerLabel: e.providerLabel,
					evaluation: normalizeEvaluationRecord(e.evaluation),
				}));
				const rec = getBestModelRecommendation(normalizedEntries);
				return {
					...snap,
					taskNumber: snap.taskNumber || idx + 1,
					entries: normalizedEntries,
					winnerLabel: rec?.winnerLabel || snap.winnerLabel || "—",
					winnerModel: rec?.winnerModel || snap.winnerModel || "—",
					winnerReason: rec?.reason || snap.winnerReason || "",
				};
			});
		}
		const normalizedEntries = (
			entriesOrSnapshots as Array<{ providerLabel: string; evaluation: TaskEvaluation }>
		).map((e) => ({
			providerLabel: e.providerLabel,
			evaluation: normalizeEvaluationRecord(e.evaluation),
		}));
		const firstEval = normalizedEntries[0].evaluation;
		const { taskName, taskDomain } = getCleanTaskNameAndDomain(firstEval);
		const refWithSteps =
			normalizedEntries.find((e) => e.evaluation.steps.length > 0)?.evaluation ||
			firstEval;
		const { action, object } = splitActionAndObject(
			refWithSteps.actionObject,
			refWithSteps.steps.map((s) => s.description).join(" "),
			taskName,
			Array.from(
				new Set(
					refWithSteps.steps.flatMap((s) =>
						Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
					)
				)
			)
		);
		const rec = getBestModelRecommendation(normalizedEntries);
		return [
			{
				id: firstEval.requestId,
				taskNumber: 1,
				savedAt: new Date().toISOString(),
				taskName,
				taskDomain,
				action,
				object,
				entries: normalizedEntries,
				winnerLabel: rec?.winnerLabel || "—",
				winnerModel: rec?.winnerModel || "—",
				winnerReason: rec?.reason || "",
			},
		];
	})();

	const statusStyle = (status: string) =>
		status === "SUCCESS"
			? "StatusSuccess"
			: status === "FAILED"
			? "StatusFailed"
			: "StatusPending";

	const maxColsAcrossSnapshots = snapshots.reduce(
		(m, s) => Math.max(m, s.entries.length),
		1
	);

	// Sheet 1: Model_Comparison (ONLY model comparison matrices for Task #1, Task #2, Task #3... NO step comparison matrix!)
	const taskBlocksXml = snapshots
		.map((snap) => {
			const entries = snap.entries;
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

			const matrixHeaders = [
				"S.No",
				"Metric",
				...entries.map((e) => e.providerLabel),
				"Comparative Observation",
			];

			const rows: string[] = [
				`<Row>${[
					xmlCellNum(1),
					xmlCellStr("Model ID", "Label"),
					...entries.map((e) => xmlCellStr(e.evaluation.model || "—")),
					xmlCellStr("Actual responding model"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(2),
					xmlCellStr("Total Steps (TT)", "Label"),
					...entries.map((e) => xmlCellNum(e.evaluation.totalSteps)),
					xmlCellStr("Generated step count"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(3),
					xmlCellStr("Subtasks (n - 1)", "Label"),
					...entries.map((e) =>
						xmlCellNum(calculateSubtaskCount(e.evaluation.totalSteps))
					),
					xmlCellStr("n − 1 rule applied"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(4),
					xmlCellStr("Completed Steps", "Label"),
					...entries.map((e) => xmlCellNum(e.evaluation.completedSteps)),
					xmlCellStr("Steps passing checks"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(5),
					xmlCellStr("Max Progress Score (%)", "Label"),
					...entries.map((e) => xmlCellNum(e.evaluation.mps, "Num1")),
					xmlCellStr(mpsObservation),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(6),
					xmlCellStr("Start Time (ST)", "Label"),
					...entries.map((e) =>
						xmlCellStr(formatTimestampLocal(e.evaluation.taskStartTime))
					),
					xmlCellStr("Standard local AM/PM time"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(7),
					xmlCellStr("End Time (ET)", "Label"),
					...entries.map((e) =>
						xmlCellStr(formatTimestampLocal(e.evaluation.taskEndTime))
					),
					xmlCellStr("Standard local AM/PM time"),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(8),
					xmlCellStr("Total Time (TE, s)", "Label"),
					...entries.map((e) =>
						xmlCellNum(
							typeof e.evaluation.teMs === "number"
								? round2(e.evaluation.teMs / 1000)
								: null,
							"Num2"
						)
					),
					xmlCellStr(timeObservation),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(9),
					xmlCellStr("Speed (CS)", "Label"),
					...entries.map((e) => xmlCellNum(e.evaluation.csPerSec, "Num2")),
					xmlCellStr(speedObservation),
				].join("")}</Row>`,
				`<Row>${[
					xmlCellNum(10),
					xmlCellStr("Task Status", "Label"),
					...entries.map((e) =>
						xmlCellStr(e.evaluation.status, statusStyle(e.evaluation.status))
					),
					xmlCellStr("Binary goal verification"),
				].join("")}</Row>`,
			];

			if (entries.some((e) => Boolean(e.evaluation.failureReason))) {
				rows.push(
					`<Row>${[
						xmlCellNum(11),
						xmlCellStr("Failure Reason", "Label"),
						...entries.map((e) =>
							xmlCellStr(e.evaluation.failureReason || "—")
						),
						xmlCellStr("Exact API / parsing diagnostic"),
					].join("")}</Row>`
				);
			}

			const totalCols = entries.length + 3;
			return `
   ${mergedBannerRow(`TASK #${snap.taskNumber} — ${snap.taskName}  |  Saved: ${formatTimestampLocal(snap.savedAt)}`, totalCols, "SectionHeader", 24)}
   <Row>${xmlCellStr("Domain", "Label")}${xmlCellStr(snap.taskDomain)}${xmlCellStr("Action", "Label")}${xmlCellStr(snap.action)}${xmlCellStr("Object", "Label")}${xmlCellStr(snap.object)}</Row>
   ${headerRow(matrixHeaders)}
   ${rows.join("\n   ")}
   ${mergedBannerRow(`★ BEST MODEL: ${snap.winnerLabel} (${snap.winnerModel}) — ${snap.winnerReason}`, totalCols, "Winner", 26)}
   <Row></Row>`;
		})
		.join("\n");

	// Sheet 2: All_Comparisons_Table (flat dataset with S.No & live Excel formulas for Task #1, #2, #3...)
	const flatHeaders = [
		"S.No", // C1
		"Task #", // C2
		"Task Name", // C3
		"Task Domain", // C4
		"Provider", // C5
		"Model ID", // C6
		"Action", // C7
		"Object", // C8
		"Total Steps (TT)", // C9
		"Subtasks (n - 1)", // C10
		"Completed Steps", // C11
		"Max Progress Score (%)", // C12
		"Start Time (ST)", // C13
		"End Time (ET)", // C14
		"Total Time (TE, s)", // C15
		"Speed (CS)", // C16
		"Task Status", // C17
		"Best Model?", // C18
		"Saved At", // C19
	];

	const flatRows: string[] = [];
	let flatSerial = 0;
	snapshots.forEach((snap) => {
		snap.entries.forEach(({ providerLabel, evaluation: r }) => {
			flatSerial += 1;
			const teSec = typeof r.teMs === "number" ? round2(r.teMs / 1000) : null;
			const isWinner =
				snap.winnerLabel.toLowerCase() === providerLabel.toLowerCase();
			flatRows.push(
				`<Row>${[
					xmlCellNum(flatSerial),
					xmlCellStr(`Task #${snap.taskNumber}`),
					xmlCellStr(snap.taskName),
					xmlCellStr(snap.taskDomain),
					xmlCellStr(providerLabel, "Label"),
					xmlCellStr(r.model || "—"),
					xmlCellStr(snap.action),
					xmlCellStr(snap.object),
					xmlCellNum(r.totalSteps),
					xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", calculateSubtaskCount(r.totalSteps)),
					xmlCellNum(r.completedSteps),
					xmlCellFormula(
						"=IF(RC[-3]>0,ROUND(MIN(RC[-1],MAX(0,RC[-3]-1))/RC[-3]*100,2),0)",
						r.mps,
						"Num1"
					),
					xmlCellDateTime(r.taskStartTime),
					xmlCellDateTime(r.taskEndTime),
					xmlCellNum(teSec, "Num2"),
					xmlCellFormula('=IFERROR(IF(RC[-1]>0,ROUND(RC[-4]/RC[-1],2),""),"")', r.csPerSec, "Num2"),
					xmlCellStr(r.status, statusStyle(r.status)),
					xmlCellStr(isWinner ? "YES (BEST)" : "NO", isWinner ? "Winner" : undefined),
					xmlCellDateTime(snap.savedAt),
				].join("")}</Row>`
			);
		});
	});

	// Sheet 3: Model_Averages (formula-driven cross-task comparison across all saved tasks!)
	const allProviders = Array.from(
		new Set(snapshots.flatMap((s) => s.entries.map((e) => e.providerLabel)))
	);
	const avgHeaders = [
		"S.No", // C1
		"Provider", // C2
		"Model ID", // C3
		"Tasks Evaluated", // C4
		"Succeeded", // C5
		"Failed", // C6
		"Avg Progress Score (AS, %)", // C7
		"Avg Time (TE, s)", // C8
		"Avg Completion Time (CT, s)", // C9
		"Completion Rate (CR, %)", // C10
		"Completion Speed (CS = SUM P_i / SUM T_i)", // C11
		"Best-Model Wins", // C12
	];

	const avgRows = allProviders.map((prov, idx) => {
		const provEntries = snapshots.flatMap((s) =>
			s.entries.filter((e) => e.providerLabel === prov).map((e) => e.evaluation)
		);
		const sum = computeRequestSummary(provEntries);
		const modelId = provEntries[provEntries.length - 1]?.model || "—";
		const timed = provEntries.filter(
			(e) => typeof e.teMs === "number" && Number.isFinite(e.teMs)
		);
		const avgTeSec =
			timed.length > 0
				? round2(
						timed.reduce((acc, e) => acc + (e.teMs || 0), 0) / timed.length / 1000
				  )
				: null;
		const ctSec =
			typeof sum.averageCompletionTimeMs === "number"
				? round2(sum.averageCompletionTimeMs / 1000)
				: null;
		const wins = snapshots.filter(
			(s) => s.winnerLabel.toLowerCase() === prov.toLowerCase()
		).length;

		return `<Row>${[
			xmlCellNum(idx + 1),
			xmlCellStr(prov, "SectionHeader"),
			xmlCellStr(modelId),
			xmlCellFormula("=COUNTIF(All_Comparisons_Table!C5,RC2)", sum.totalTaskCount),
			xmlCellFormula(
				'=COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"SUCCESS")',
				sum.successfulTaskCount
			),
			xmlCellFormula(
				'=COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"FAILED")',
				sum.failedTaskCount
			),
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C12),0)",
				sum.averageProgressScore,
				"Num1"
			),
			xmlCellFormula(
				'=IFERROR(AVERAGEIF(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C15),"")',
				avgTeSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(All_Comparisons_Table!C15,All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"SUCCESS"),"")',
				ctSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"SUCCESS")/(COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"SUCCESS")+COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C17,"FAILED"))*100,0)',
				sum.completionRate,
				"Num1"
			),
			xmlCellFormula(
				'=IFERROR(SUMIF(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C12)/SUMIF(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C15),"")',
				sum.completionSpeedPerSec,
				"Num2"
			),
			xmlCellFormula(
				'=COUNTIFS(All_Comparisons_Table!C5,RC2,All_Comparisons_Table!C18,"YES (BEST)")',
				wins
			),
		].join("")}</Row>`;
	});

	// Sheet 4: Definitions (S.No first)
	const defHeaders = ["S.No", "Metric / Rule", "Formula", "Direction / Notes"];
	const defRows = [
		["Subtasks", "max(0, n - 1)", "Total Steps minus 1"],
		["Max Progress Score (MPS)", "(min(completed, n - 1) / n) * 100", "Exact match to UI (n=5: 80.0%, n=6: 83.3%)"],
		["Total Time (TE, s)", "T_end - T_start (seconds)", "Lower is better (exact ms precision)"],
		["Speed (CS)", "MPS / TE(s)  (Aggregate: SUM P_i / SUM T_i)", "Higher is better"],
		["Average Progress Score (AS)", "SUM(P_i) / N", "Higher is better"],
		["Task Completion Rate (CR)", "(S / N) * 100", "Higher is better (terminal tasks only)"],
		["Average Completion Time (CT)", "SUM_{i in S}(T_i) / |S|", "Lower is better (SUCCESS tasks only)"],
		["Best Model Rule", "SUCCESS first, then LOWEST TE (fastest)", "Faster verified model wins"],
		["Task Status", "SUCCESS if S_i = 1; FAILED if S_i = 0", "Binary goal verification"],
	].map(
		([m, f, n], idx) =>
			`<Row>${[xmlCellNum(idx + 1), xmlCellStr(m), xmlCellStr(f), xmlCellStr(n)].join("")}</Row>`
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
   ${makeColumns([55, 200, ...Array.from({ length: maxColsAcrossSnapshots }, () => 195), 420])}
   ${mergedBannerRow(`ISAA — MULTI-MODEL COMPARISON (${snapshots.length} SAVED ${snapshots.length === 1 ? "TASK" : "TASKS"})`, maxColsAcrossSnapshots + 3, "Title", 28)}
   <Row></Row>
   ${taskBlocksXml}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="All_Comparisons_Table">
  <Table>
   ${makeColumns([55, 80, 260, 140, 120, 205, 165, 190, 110, 110, 115, 135, 185, 185, 125, 95, 100, 115, 185])}
   ${mergedBannerRow("ALL SAVED TASK COMPARISONS (TASK #1, #2, #3...)", flatHeaders.length, "Title", 28)}
   <Row></Row>
   ${headerRow(flatHeaders)}
   ${flatRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Model_Averages">
  <Table>
   ${makeColumns([55, 125, 210, 110, 95, 85, 135, 120, 135, 125, 155, 115])}
   ${mergedBannerRow("MODEL-WISE AVERAGES ACROSS ALL SAVED TASKS", avgHeaders.length, "Title", 28)}
   <Row></Row>
   ${headerRow(avgHeaders)}
   ${avgRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Definitions">
  <Table>
   ${makeColumns([55, 220, 300, 320])}
   ${mergedBannerRow("ISAA — FORMULA DEFINITIONS & METRIC RULES", defHeaders.length, "Title", 28)}
   <Row></Row>
   ${headerRow(defHeaders)}
   ${defRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Core_Metrics_5">
  <Table>
   ${makeColumns([55, 80, 250, 120, 205, 100, 100, 100, 105, 100, 165])}
   ${mergedBannerRow("OBJACTSEQ — FIVE CORE METRICS ACROSS ALL SAVED TASKS (AOBA, STV, PSR, EDA-F1, SVR)", 11, "Title", 28)}
   <Row></Row>
   ${headerRow([
		"S.No",
		"Task #",
		"Task Name",
		"Provider",
		"Model ID",
		"AOBA (%)",
		"STV (%)",
		"PSR (%)",
		"EDA-F1 (%)",
		"SVR (%)",
		"EDA Precision / Recall",
	])}
   ${(() => {
		let sNo = 0;
		const rows: string[] = [];
		snapshots.forEach((snap) => {
			snap.entries.forEach(({ providerLabel, evaluation: ev }) => {
				sNo += 1;
				const m = computeObjActSeqCoreMetrics(ev);
				rows.push(
					`<Row>${[
						xmlCellNum(sNo),
						xmlCellStr(`Task #${snap.taskNumber}`),
						xmlCellStr(snap.taskName),
						xmlCellStr(providerLabel, "Label"),
						xmlCellStr(ev.model),
						xmlCellNum(m.aoba.pct, "Num2"),
						xmlCellNum(m.stv.pct, "Num2"),
						xmlCellNum(m.psr.pct, "Num2"),
						xmlCellNum(m.eda.f1Pct, "Num2"),
						xmlCellNum(m.svr.pct, "Num2"),
						xmlCellStr(`P=${m.eda.precision.toFixed(4)}, R=${m.eda.recall.toFixed(4)}`),
					].join("")}</Row>`
				);
			});
		});
		return rows.join("\n   ");
	})()}
  </Table>
 </Worksheet>
</Workbook>`;
};

export const downloadModelComparisonWorkbook = (
	entriesOrSnapshots:
		| Array<{ providerLabel: string; evaluation: TaskEvaluation }>
		| ObjActSeqComparisonSnapshot[],
	filename = "ISAA_ObjActSeq_Model_Comparison.xls"
): void => {
	triggerXmlDownload(
		generateModelComparisonWorkbookXml(entriesOrSnapshots),
		filename
	);
};

export const downloadSeqParallelWorkbook = (
	analyses: SeqParallelAnalysisRecord[],
	filename = "ISAA_SeqParallelo_Final_Analysis.xls"
): void => {
	triggerXmlDownload(generateSeqParallelWorkbookXml(analyses), filename);
};
