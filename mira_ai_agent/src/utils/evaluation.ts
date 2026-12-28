export const CALCULATION_VERSION = "1.0.0";
export const EVALUATION_LOG_KEY = "isaa_evaluation_log_v1";

export type TaskStatus = "SUCCESS" | "FAILED" | "IN_PROGRESS";
export type StepStatus = "SUCCESS" | "FAILED" | "IN_PROGRESS";
export type ExecutionMode = "SEQUENTIAL" | "PARALLEL";
export type TimingSource = "stream" | "call" | "fallback";
export type FlowName = "CustomFlow" | "ObjActSeq";

export interface StepTiming {
	startTime: string | null;
	endTime: string | null;
	startMs: number | null;
	endMs: number | null;
	durationMs: number | null;
	timingSource: TimingSource;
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
	outputReference?: string;
	error?: string;
	retryCount?: number;
	timingSource: TimingSource;
}

export interface TaskEvaluation {
	requestId: string;
	taskId: string;
	flowName: FlowName;
	model: string;
	taskCategory?: string;
	taskName: string;
	goalDefinition: string;
	totalSteps: number; // TT
	completedSteps: number; // ST
	mps: number; // 0-100
	taskStartTime: string | null; // UTC ISO 8601
	taskEndTime: string | null; // UTC ISO 8601
	taskStartMs: number | null;
	taskEndMs: number | null;
	teMs: number | null; // Task End - Task Start (ms)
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
}

export interface RequestSummary {
	totalTaskCount: number;
	terminalTaskCount: number;
	successfulTaskCount: number;
	failedTaskCount: number;
	inProgressTaskCount: number;
	averageProgressScore: number; // AS (0-100)
	completionRate: number | null; // CR (0-100), terminal tasks only
	totalExecutionTimeMs: number | null; // Wall-clock max(end) - min(start)
	averageCompletionTimeMs: number | null; // CT, successful tasks only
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
 * Maximum Progress Score: MPS = (ST / TT) * 100, clamped to [0, 100].
 */
export const calculateMPS = (
	completedSteps: number,
	totalSteps: number
): number => {
	if (!Number.isFinite(totalSteps) || totalSteps <= 0) return 0;
	const safeCompleted = Math.min(Math.max(0, completedSteps), totalSteps);
	return round2((safeCompleted / totalSteps) * 100);
};

/**
 * Average Progress Score: AS = sum(MPS_i) / NT.
 */
export const calculateAS = (mpsValues: number[]): number => {
	if (!Array.isArray(mpsValues) || mpsValues.length === 0) return 0;
	const sum = mpsValues.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
	return round2(sum / mpsValues.length);
};

/**
 * Total Execution Time: TE = EndTime - StartTime (ms).
 * Corrected from legacy sheet formula (ST - ET) so durations are non-negative.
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

export const calculateSequentialTET = (durationsMs: number[]): number => {
	return durationsMs.reduce(
		(acc, d) => acc + (Number.isFinite(d) && d > 0 ? d : 0),
		0
	);
};

export const calculateParallelTET = (durationsMs: number[]): number => {
	const valid = durationsMs.filter((d) => Number.isFinite(d) && d > 0);
	return valid.length > 0 ? Math.max(...valid) : 0;
};

/**
 * Completion Speed: CS = MPS / TE.
 * Returns null if TE <= 0 or missing (displayed as N/A, never Infinity).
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
 * Task Completion Rate: CR = (N_s / N_t) * 100 across terminal tasks only.
 */
export const calculateCR = (tasks: TaskEvaluation[]): number | null => {
	const terminal = tasks.filter(
		(t) => t.status === "SUCCESS" || t.status === "FAILED"
	);
	if (terminal.length === 0) return null;
	const succeeded = terminal.filter((t) => t.status === "SUCCESS").length;
	return round2((succeeded / terminal.length) * 100);
};

/**
 * Average Completion Time of Successful Tasks: CT = sum(TE_i for SUCCESS) / N_s.
 * Returns null (N/A) when N_s === 0.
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

export const buildTaskEvaluation = (params: {
	requestId: string;
	taskId: string;
	flowName: FlowName;
	model: string;
	taskCategory?: string;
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
}): TaskEvaluation => {
	const {
		requestId,
		taskId,
		flowName,
		model,
		taskCategory,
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
	} = params;

	const totalSteps = steps.length;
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

	let status: TaskStatus;
	let successIndicator: 1 | 0 | null;
	let goalVerificationStatus: "PASS" | "FAIL" | "PENDING";
	const reasons: string[] = [];

	if (inProgress) {
		status = "IN_PROGRESS";
		successIndicator = null;
		goalVerificationStatus = "PENDING";
	} else {
		if (taskError) {
			reasons.push(taskError);
		}
		if (usedFallback) {
			reasons.push("Fallback sample output used due to LLM failure");
		}
		if (totalSteps === 0) {
			reasons.push("No executable steps were generated");
		}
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

		if (allPassed) {
			status = "SUCCESS";
			successIndicator = 1;
			goalVerificationStatus = "PASS";
		} else {
			status = "FAILED";
			successIndicator = 0;
			goalVerificationStatus = "FAIL";
		}
	}

	return {
		requestId,
		taskId,
		flowName,
		model,
		taskCategory: taskCategory?.trim() || undefined,
		taskName,
		goalDefinition,
		totalSteps,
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
	};
};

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
		completionRate,
		totalExecutionTimeMs,
		averageCompletionTimeMs,
	};
};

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
	const ms = String(date.getMilliseconds()).padStart(3, "0");
	return `${hh}:${mm}:${ss}.${ms} ${period}`;
};

export const formatDuration = (ms: number | null | undefined): string => {
	if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
	if (ms < 0) return "0 ms";
	if (ms < 1000) return `${Math.round(ms)} ms`;
	if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`;
	return `${(ms / 60000).toFixed(2)} min`;
};

export const formatCS = (
	csPerSec: number | null | undefined,
	unit: "sec" | "min" = "sec"
): string => {
	if (typeof csPerSec !== "number" || !Number.isFinite(csPerSec)) return "N/A";
	return `${csPerSec.toFixed(2)} %/${unit === "sec" ? "s" : "min"}`;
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

// --- Excel Workbook Export (4-sheet SpreadsheetML XML with formulas) ---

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
	// SpreadsheetML DateTime requires YYYY-MM-DDTHH:MM:SS.SSS without trailing Z
	return d.toISOString().replace(/Z$/, "");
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

export const generateEvaluationWorkbookXml = (
	records: TaskEvaluation[]
): string => {
	// Sheet 1: Evaluation_Log (matches Section 5.1 exact 17-column layout)
	const evalHeaders = [
		"Request ID",
		"Task ID",
		"Task Name / Goal",
		"Total Steps (TT)",
		"Completed Steps (ST)",
		"Maximum Progress Score (MPS, %)",
		"Average Progress Score (AS, %)",
		"Task Start Time (ST)",
		"Task End Time (ET)",
		"Total Execution Time (TE, min)",
		"Completion Speed (CS, %/min)",
		"Task Status",
		"Task Completion Rate (CR, %)",
		"Average Completion Time (CT, min)",
		"Mandatory Goal Verification",
		"Failure Reason / Error",
		"Calculation Version",
	];

	const evalRows = records.map((r) => {
		const teMin =
			typeof r.teMs === "number" ? round2(r.teMs / 60000) : null;
		const reqTasks = records.filter((x) => x.requestId === r.requestId);
		const summary = computeRequestSummary(reqTasks);
		const ctMin =
			typeof summary.averageCompletionTimeMs === "number"
				? round2(summary.averageCompletionTimeMs / 60000)
				: null;

		return `<Row>${[
			xmlCellStr(r.requestId),
			xmlCellStr(r.taskId),
			xmlCellStr(
				`[${r.flowName}${r.taskCategory ? ` | ${r.taskCategory}` : ""}] ${
					r.taskName
				}`
			),
			xmlCellNum(r.totalSteps),
			xmlCellNum(r.completedSteps),
			// F: MPS = IFERROR(E/D*100,0)
			xmlCellFormula("=IFERROR(RC[-1]/RC[-2]*100,0)", r.mps, "Num2"),
			// G: AS = IFERROR(AVERAGEIF(A:A,A,F:F),0)
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(C1,RC1,C6),0)",
				summary.averageProgressScore,
				"Num2"
			),
			xmlCellDateTime(r.taskStartTime),
			xmlCellDateTime(r.taskEndTime),
			// J: TE (min) = IF(OR(H="",I=""),"",(I-H)*1440)
			xmlCellFormula(
				'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*1440)',
				teMin,
				"Num4"
			),
			// K: CS (%/min) = IFERROR(F/J,"")
			xmlCellFormula('=IFERROR(RC[-5]/RC[-1],"")', r.csPerMin, "Num2"),
			xmlCellStr(
				r.status,
				r.status === "SUCCESS"
					? "StatusSuccess"
					: r.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			),
			// M: CR = IFERROR(COUNTIFS(A:A,A,L:L,"SUCCESS")/COUNTIF(A:A,A)*100,0)
			xmlCellFormula(
				'=IFERROR(COUNTIFS(C1,RC1,C12,"SUCCESS")/COUNTIF(C1,RC1)*100,0)',
				summary.completionRate,
				"Num2"
			),
			// N: CT = IFERROR(AVERAGEIFS(J:J,A:A,A,L:L,"SUCCESS"),"")
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(C10,C1,RC1,C12,"SUCCESS"),"")',
				ctMin,
				"Num4"
			),
			xmlCellStr(r.goalVerificationStatus),
			xmlCellStr(r.failureReason),
			xmlCellStr(r.calculationVersion),
		].join("")}</Row>`;
	});

	// Sheet 2: Overall_Performance (All-task overall averages + per-request summary)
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
	const overallTetMin =
		typeof overallSummary.totalExecutionTimeMs === "number"
			? round2(overallSummary.totalExecutionTimeMs / 60000)
			: null;
	const overallCtMin =
		typeof overallSummary.averageCompletionTimeMs === "number"
			? round2(overallSummary.averageCompletionTimeMs / 60000)
			: null;

	const overallRow = `<Row>${[
		xmlCellStr("ALL TASKS (OVERALL AVERAGE)", "Header"),
		xmlCellDateTime(overallStartIso),
		xmlCellDateTime(overallEndIso),
		xmlCellFormula(
			"=COUNTA(Evaluation_Log!C1)-1",
			overallSummary.totalTaskCount
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C12,"SUCCESS")',
			overallSummary.successfulTaskCount
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C12,"FAILED")',
			overallSummary.failedTaskCount
		),
		xmlCellFormula(
			"=IFERROR(AVERAGE(Evaluation_Log!C6),0)",
			overallSummary.averageProgressScore,
			"Num2"
		),
		xmlCellFormula(
			'=IFERROR(COUNTIF(Evaluation_Log!C12,"SUCCESS")/COUNTIF(Evaluation_Log!C12,"<>IN_PROGRESS")*100,0)',
			overallSummary.completionRate,
			"Num2"
		),
		xmlCellFormula(
			'=IF(OR(RC[-7]="",RC[-6]=""),"",(RC[-6]-RC[-7])*1440)',
			overallTetMin,
			"Num4"
		),
		xmlCellFormula(
			'=IFERROR(AVERAGEIF(Evaluation_Log!C12,"SUCCESS",Evaluation_Log!C10),"")',
			overallCtMin,
			"Num4"
		),
	].join("")}</Row>`;

	const reqHeaders = [
		"Scope / Request ID",
		"Start Time",
		"End Time",
		"Total Tasks (NT)",
		"Successful Tasks",
		"Failed Tasks",
		"Average Progress Score (AS, %)",
		"Task Completion Rate (CR, %)",
		"Total Execution Time (TET, min)",
		"Average Completion Time (CT, min)",
	];

	const uniqueRequestIds = Array.from(new Set(records.map((r) => r.requestId)));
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
		const tetMin =
			typeof summary.totalExecutionTimeMs === "number"
				? round2(summary.totalExecutionTimeMs / 60000)
				: null;
		const ctMin =
			typeof summary.averageCompletionTimeMs === "number"
				? round2(summary.averageCompletionTimeMs / 60000)
				: null;

		return `<Row>${[
			xmlCellStr(reqId),
			xmlCellDateTime(reqStartIso),
			xmlCellDateTime(reqEndIso),
			xmlCellNum(summary.totalTaskCount),
			xmlCellNum(summary.successfulTaskCount),
			xmlCellNum(summary.failedTaskCount),
			xmlCellNum(summary.averageProgressScore, "Num2"),
			xmlCellFormula("=IFERROR(RC[-3]/RC[-4]*100,0)", summary.completionRate, "Num2"),
			xmlCellFormula(
				'=IF(OR(RC[-7]="",RC[-6]=""),"",(RC[-6]-RC[-7])*1440)',
				tetMin,
				"Num4"
			),
			xmlCellNum(ctMin, "Num4"),
		].join("")}</Row>`;
	});

	// Sheet 3: Step_Log
	const stepHeaders = [
		"Request ID",
		"Task ID",
		"Step ID",
		"Step Description / Instruction",
		"Classification / Type",
		"Objects Involved",
		"Consistency",
		"Execution Group / Stage",
		"Execution Mode",
		"Dependency IDs",
		"Step Start Time (AM/PM)",
		"Step End Time (AM/PM)",
		"Step Duration (ms)",
		"Step Duration (sec)",
		"Step Status",
		"Task Status",
		"Output / Evidence Reference",
		"Error / Retry Details",
		"Mandatory?",
	];

	const stepRows: string[] = [];
	records.forEach((r) => {
		r.steps.forEach((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			stepRows.push(
				`<Row>${[
					xmlCellStr(s.requestId),
					xmlCellStr(s.taskId),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "—"),
					xmlCellStr(
						Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
							? s.objectsInvolved.join(", ")
							: "—"
					),
					xmlCellStr(s.consistency || "—"),
					xmlCellStr(s.parallelGroupId || "Stage 1"),
					xmlCellStr(s.executionMode),
					xmlCellStr(
						s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
					),
					xmlCellDateTime(s.startTime),
					xmlCellDateTime(s.endTime),
					xmlCellNum(s.durationMs, "Num2"),
					xmlCellNum(durSec, "Num4"),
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
					xmlCellStr(
						s.outputReference ||
							`${r.flowName}${r.taskCategory ? ` | ${r.taskCategory}` : ""} | ${
								s.timingSource
							}`
					),
					xmlCellStr(s.error || ""),
					xmlCellStr(s.mandatory ? "YES" : "NO"),
				].join("")}</Row>`
			);
		});
	});

	// Sheet 4: Definitions
	const defHeaders = ["Metric / Field", "Formula / Rule", "Unit / Notes"];
	const definitions: Array<[string, string, string]> = [
		["MPS", "(ST / TT) * 100", "Percentage (0-100), clamped"],
		["AS", "SUM(MPS_i) / NT", "Mean progress percentage across tasks"],
		["TE", "Task End - Task Start", "Wall-clock duration (End minus Start)"],
		["TET (Sequential)", "SUM(action durations)", "Non-overlapping actions"],
		["TET (Parallel)", "MAX(action durations)", "Actions started together"],
		["CS", "MPS / TE", "Percentage points per second or minute; N/A when TE=0"],
		["Task Status", "SUCCESS if ALL mandatory steps pass; else FAILED", "IN_PROGRESS while running"],
		["CR", "(Successful Tasks / Total Terminal Tasks) * 100", "Binary task success percentage"],
		["CT", "SUM(TE of SUCCESS tasks) / Successful Tasks", "Mean elapsed time of successful tasks only; N/A if 0"],
		["Calculation Version", CALCULATION_VERSION, "ISAA Evaluation Specification"],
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
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="DateTime">
   <NumberFormat ss:Format="yyyy-mm-dd hh:mm:ss.000 AM/PM"/>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
  </Style>
  <Style ss:ID="Num4">
   <NumberFormat ss:Format="0.0000"/>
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
 </Styles>
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${headerRow(evalHeaders)}
   ${evalRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Overall_Performance">
  <Table>
   ${headerRow(reqHeaders)}
   ${overallRow}
   ${reqRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Log">
  <Table>
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Definitions">
  <Table>
   ${headerRow(defHeaders)}
   ${defRows.join("\n   ")}
  </Table>
 </Worksheet>
</Workbook>`;
};

export const generateSingleTaskWorkbookXml = (
	record: TaskEvaluation
): string => {
	const teSec = typeof record.teMs === "number" ? round2(record.teMs / 1000) : null;
	const teMin = typeof record.teMs === "number" ? round2(record.teMs / 60000) : null;

	const kvRow = (label: string, valueCell: string) =>
		`<Row>${xmlCellStr(label, "Label")}${valueCell}</Row>`;

	const metaRows = [
		`<Row>${xmlCellStr("ISAA — PARTICULAR TASK EVALUATION REPORT", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}</Row>`,
		kvRow("Request ID", xmlCellStr(record.requestId)),
		kvRow("Task ID", xmlCellStr(record.taskId)),
		kvRow("Flow Name", xmlCellStr(record.flowName)),
		kvRow("Task Category", xmlCellStr(record.taskCategory || "General Task")),
		kvRow("Task / Prompt Description", xmlCellStr(record.taskName)),
		kvRow("Goal Definition", xmlCellStr(record.goalDefinition)),
		kvRow("LLM Model", xmlCellStr(record.model)),
		kvRow(
			"Task Status (Binary Rule)",
			xmlCellStr(
				record.status,
				record.status === "SUCCESS"
					? "StatusSuccess"
					: record.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			)
		),
		kvRow("Total Steps (TT)", xmlCellNum(record.totalSteps)),
		kvRow("Completed Steps (ST)", xmlCellNum(record.completedSteps)),
		kvRow("Maximum Progress Score (MPS, %)", xmlCellNum(record.mps, "Num2")),
		kvRow("Task Start Time (ST)", xmlCellDateTime(record.taskStartTime)),
		kvRow("Task End Time (ET)", xmlCellDateTime(record.taskEndTime)),
		kvRow("Total Execution Time (TE, ms)", xmlCellNum(record.teMs, "Num2")),
		kvRow("Total Execution Time (TE, sec)", xmlCellNum(teSec, "Num2")),
		kvRow("Total Execution Time (TE, min)", xmlCellNum(teMin, "Num4")),
		kvRow("Completion Speed (CS, %/sec)", xmlCellNum(record.csPerSec, "Num2")),
		kvRow("Completion Speed (CS, %/min)", xmlCellNum(record.csPerMin, "Num2")),
		kvRow("Goal Verification", xmlCellStr(record.goalVerificationStatus)),
		kvRow("Failure Reason / Error", xmlCellStr(record.failureReason || "None")),
		kvRow("Calculation Version", xmlCellStr(record.calculationVersion)),
		`<Row></Row>`,
		`<Row>${xmlCellStr("COMPLETE STEP-BY-STEP EXECUTION & TIMING DETAILS", "SectionHeader")}</Row>`,
	].join("\n   ");

	const stepHeaders = [
		"Step #",
		"Instruction / Step Description",
		"Classification / Type",
		"Depends On",
		"Objects Involved",
		"Execution Mode",
		"Consistency",
		"Mandatory?",
		"Step Start Time (AM/PM)",
		"Step End Time (AM/PM)",
		"Step Duration (ms)",
		"Step Duration (sec)",
		"Timing Source",
		"Step Status",
		"Task Status",
		"Error / Completion Notes",
	];

	const stepDetailRows = record.steps
		.map((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			return `<Row>${[
				xmlCellNum(s.stepId),
				xmlCellStr(s.description),
				xmlCellStr(s.classification || "—"),
				xmlCellStr(
					s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
				),
				xmlCellStr(
					Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
						? s.objectsInvolved.join(", ")
						: "—"
				),
				xmlCellStr(s.executionMode),
				xmlCellStr(s.consistency || "—"),
				xmlCellStr(s.mandatory ? "YES" : "NO"),
				xmlCellDateTime(s.startTime),
				xmlCellDateTime(s.endTime),
				xmlCellNum(s.durationMs, "Num2"),
				xmlCellNum(durSec, "Num4"),
				xmlCellStr(s.timingSource),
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
				xmlCellStr(
					s.error ||
						(s.status === "SUCCESS"
							? "Completed successfully"
							: "In progress")
				),
			].join("")}</Row>`;
		})
		.join("\n   ");

	// Also include standard Evaluation_Log formula row & Definitions
	const evalHeaders = [
		"Request ID",
		"Task ID",
		"Task Name / Goal",
		"Total Steps (TT)",
		"Completed Steps (ST)",
		"Maximum Progress Score (MPS, %)",
		"Task Start Time (ST)",
		"Task End Time (ET)",
		"Total Execution Time (TE, min)",
		"Completion Speed (CS, %/min)",
		"Task Status",
		"Mandatory Goal Verification",
		"Failure Reason / Error",
		"Calculation Version",
	];
	const evalRow = `<Row>${[
		xmlCellStr(record.requestId),
		xmlCellStr(record.taskId),
		xmlCellStr(
			`[${record.flowName}${
				record.taskCategory ? ` | ${record.taskCategory}` : ""
			}] ${record.taskName}`
		),
		xmlCellNum(record.totalSteps),
		xmlCellNum(record.completedSteps),
		xmlCellFormula("=IFERROR(RC[-1]/RC[-2]*100,0)", record.mps, "Num2"),
		xmlCellDateTime(record.taskStartTime),
		xmlCellDateTime(record.taskEndTime),
		xmlCellFormula(
			'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*1440)',
			teMin,
			"Num4"
		),
		xmlCellFormula('=IFERROR(RC[-4]/RC[-1],"")', record.csPerMin, "Num2"),
		xmlCellStr(
			record.status,
			record.status === "SUCCESS"
				? "StatusSuccess"
				: record.status === "FAILED"
				? "StatusFailed"
				: "StatusPending"
		),
		xmlCellStr(record.goalVerificationStatus),
		xmlCellStr(record.failureReason || ""),
		xmlCellStr(record.calculationVersion),
	].join("")}</Row>`;

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10"/>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F172A" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="SectionHeader">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#1E3A8A"/>
   <Interior ss:Color="#E0E7FF" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="Label">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E293B"/>
   <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E1B4B" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="DateTime">
   <NumberFormat ss:Format="yyyy-mm-dd hh:mm:ss.000 AM/PM"/>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
  </Style>
  <Style ss:ID="Num4">
   <NumberFormat ss:Format="0.0000"/>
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
 </Styles>
 <Worksheet ss:Name="Task_Report">
  <Table>
   ${metaRows}
   ${headerRow(stepHeaders)}
   ${stepDetailRows}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Evaluation_Log">
  <Table>
   ${headerRow(evalHeaders)}
   ${evalRow}
  </Table>
 </Worksheet>
</Workbook>`;
};

export const downloadSingleTaskWorkbook = (record: TaskEvaluation): void => {
	const xml = generateSingleTaskWorkbookXml(record);
	const blob = new Blob([xml], {
		type: "application/vnd.ms-excel;charset=utf-8;",
	});
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = `ISAA_Task_${record.requestId}.xls`;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
};

export const downloadEvaluationWorkbook = (
	records: TaskEvaluation[],
	filename = "ISAA_Overall_Performance.xls"
): void => {
	const xml = generateEvaluationWorkbookXml(records);
	const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
};
