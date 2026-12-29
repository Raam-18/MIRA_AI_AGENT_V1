export const CALCULATION_VERSION = "2.0.0";
export const EVALUATION_LOG_KEY = "isaa_evaluation_log_v1";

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
	averageProgressScore: number; // AS (0-100)
	completionRate: number | null; // CR (0-100), terminal tasks only
	totalExecutionTimeMs: number | null; // Wall-clock max(end) - min(start)
	averageCompletionTimeMs: number | null; // CT, successful tasks only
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
 * Rule: If total tasks/steps is n, subtask count is always n - 1 (clamped >= 0).
 */
export const calculateSubtaskCount = (totalCount: number): number => {
	if (!Number.isFinite(totalCount) || totalCount <= 0) return 0;
	return Math.max(0, Math.floor(totalCount) - 1);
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
 * Total Execution Time: TE = EndTime - StartTime (ms internally).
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

export const calculateCR = (tasks: TaskEvaluation[]): number | null => {
	const terminal = tasks.filter(
		(t) => t.status === "SUCCESS" || t.status === "FAILED"
	);
	if (terminal.length === 0) return null;
	const succeeded = terminal.filter((t) => t.status === "SUCCESS").length;
	return round2((succeeded / terminal.length) * 100);
};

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

const EXCEL_STYLES = ` <Styles>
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
   <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="DateTime">
   <NumberFormat ss:Format="yyyy-mm-dd hh:mm:ss AM/PM"/>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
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
	// Sheet 1: Evaluation_Log (16 clean aligned columns — last 3 unnecessary columns removed)
	const evalHeaders = [
		"Request ID", // A (1)
		"Task ID", // B (2)
		"Task Name", // C (3) — separate column
		"Task Domain", // D (4) — separate column
		"Flow", // E (5)
		"Action Object", // F (6)
		"Total Steps (TT)", // G (7)
		"Subtasks (n - 1)", // H (8)
		"Max Progress Score (%)", // I (9)
		"Average Progress Score (AS, %)", // J (10)
		"Task Start Time (ST)", // K (11)
		"Task End Time (ET)", // L (12)
		"Total Execution Time (TE, s)", // M (13) — seconds only
		"Speed (CS)", // N (14) — numeric value only
		"Task Status", // O (15)
		"Task Completion Rate (CR, %)", // P (16)
		"Average Completion Time (CT, s)", // Q (17)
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

		const derivedActionObj =
			(r.actionObject || "").trim() ||
			Array.from(
				new Set(
					r.steps.flatMap((s) =>
						Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
					)
				)
			).join(", ") ||
			"—";

		return `<Row>${[
			xmlCellStr(r.requestId),
			xmlCellStr(r.taskId),
			xmlCellStr(taskName),
			xmlCellStr(taskDomain),
			xmlCellStr(r.flowName),
			xmlCellStr(derivedActionObj),
			xmlCellNum(r.totalSteps),
			// H: Subtasks = n - 1
			xmlCellFormula("=IF(RC[-1]>0,RC[-1]-1,0)", subtasks),
			// I: Max Progress Score (numeric 0-100)
			xmlCellNum(r.mps, "Num2"),
			// J: AS = AVERAGEIF per Task Domain
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(C4,RC4,C9),0)",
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
			// K: Start Time (AM/PM, no ms)
			xmlCellDateTime(r.taskStartTime),
			// L: End Time (AM/PM, no ms)
			xmlCellDateTime(r.taskEndTime),
			// M: TE in seconds = (ET - ST) * 86400
			xmlCellFormula(
				'=IF(OR(RC[-2]="",RC[-1]=""),"",(RC[-1]-RC[-2])*86400)',
				teSec,
				"Num2"
			),
			// N: Speed (CS) = MPS / TE(s) — numeric only
			xmlCellFormula('=IFERROR(RC[-5]/RC[-1],"")', r.csPerSec, "Num2"),
			// O: Task Status
			xmlCellStr(
				r.status,
				r.status === "SUCCESS"
					? "StatusSuccess"
					: r.status === "FAILED"
					? "StatusFailed"
					: "StatusPending"
			),
			// P: CR (%)
			xmlCellFormula(
				'=IFERROR(COUNTIFS(C1,RC1,C15,"SUCCESS")/COUNTIF(C1,RC1)*100,0)',
				summary.completionRate,
				"Num2"
			),
			// Q: CT (s) — Average Completion Time of SUCCESS tasks in THIS Task Domain (Column D / C4)
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(C13,C4,RC4,C15,"SUCCESS"),"")',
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
			'=COUNTIF(Evaluation_Log!C15,"SUCCESS")',
			overallSummary.successfulTaskCount
		),
		xmlCellFormula(
			'=COUNTIF(Evaluation_Log!C15,"FAILED")',
			overallSummary.failedTaskCount
		),
		xmlCellFormula(
			"=IFERROR(AVERAGE(Evaluation_Log!C9),0)",
			overallSummary.averageProgressScore,
			"Num2"
		),
		xmlCellFormula(
			'=IFERROR(COUNTIF(Evaluation_Log!C15,"SUCCESS")/COUNTIF(Evaluation_Log!C15,"<>IN_PROGRESS")*100,0)',
			overallSummary.completionRate,
			"Num2"
		),
		xmlCellFormula(
			'=IF(OR(RC[-8]="",RC[-7]=""),"",(RC[-7]-RC[-8])*86400)',
			overallTetSec,
			"Num2"
		),
		xmlCellFormula(
			'=IFERROR(AVERAGEIF(Evaluation_Log!C15,"SUCCESS",Evaluation_Log!C13),"")',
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
				'=COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C15,"SUCCESS")',
				summary.successfulTaskCount
			),
			xmlCellFormula(
				'=COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C15,"FAILED")',
				summary.failedTaskCount
			),
			xmlCellFormula(
				"=IFERROR(AVERAGEIF(Evaluation_Log!C4,RC1,Evaluation_Log!C9),0)",
				summary.averageProgressScore,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C15,"SUCCESS")/COUNTIFS(Evaluation_Log!C4,RC1,Evaluation_Log!C15,"<>IN_PROGRESS")*100,0)',
				summary.completionRate,
				"Num2"
			),
			xmlCellFormula(
				'=IF(OR(RC[-8]="",RC[-7]=""),"",(RC[-7]-RC[-8])*86400)',
				tetSec,
				"Num2"
			),
			xmlCellFormula(
				'=IFERROR(AVERAGEIFS(Evaluation_Log!C13,Evaluation_Log!C4,RC1,Evaluation_Log!C15,"SUCCESS"),"")',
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
			xmlCellFormula("=IFERROR(RC[-3]/RC[-5]*100,0)", summary.completionRate, "Num2"),
			xmlCellFormula(
				'=IF(OR(RC[-8]="",RC[-7]=""),"",(RC[-7]-RC[-8])*86400)',
				tetSec,
				"Num2"
			),
			xmlCellNum(ctSec, "Num2"),
		].join("")}</Row>`;
	});

	// Sheet 3: Step_Log (seconds only, NO ms, NO Timing Source, NO last 3 unnecessary columns)
	const stepHeaders = [
		"Request ID",
		"Task ID",
		"Task Name",
		"Task Domain",
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action Object",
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
			const stepActionObj =
				(s.actionObject || "").trim() ||
				(Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
					? s.objectsInvolved.join(", ")
					: r.actionObject || "—");
			stepRows.push(
				`<Row>${[
					xmlCellStr(s.requestId),
					xmlCellStr(s.taskId),
					xmlCellStr(taskName),
					xmlCellStr(taskDomain),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "—"),
					xmlCellStr(stepActionObj),
					xmlCellStr(s.consistency || "—"),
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

	// Sheet 4: Definitions
	const defHeaders = ["Metric / Field", "Formula / Rule", "Unit / Notes"];
	const definitions: Array<[string, string, string]> = [
		["Subtasks", "n - 1", "Always Total Tasks/Steps minus 1"],
		["Max Progress Score (MPS)", "(Completed Steps / Total Steps) * 100", "Percentage (0-100)"],
		["Average Progress Score (AS)", "SUM(MPS_i) / NT", "Mean progress across tasks"],
		["Total Execution Time (TE)", "Task End Time - Task Start Time", "Seconds (s)"],
		["Speed (CS)", "Max Progress Score / TE (s)", "Numeric speed value"],
		["Task Status", "SUCCESS if all steps pass; else FAILED", "IN_PROGRESS while running"],
		["Task Completion Rate (CR)", "(Successful Tasks / Total Terminal Tasks) * 100", "Binary success percentage"],
		["Average Completion Time (CT)", "AVERAGEIFS(TE, Task Domain, Domain, Status, \"SUCCESS\")", "Average per Task Domain (s)"],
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
   ${headerRow(evalHeaders)}
   ${evalRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Overall_Performance">
  <Table>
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
	const actionObj =
		(record.actionObject || "").trim() ||
		Array.from(
			new Set(
				record.steps.flatMap((s) =>
					Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
				)
			)
		).join(", ") ||
		"—";

	const kvRow = (label: string, valueCell: string) =>
		`<Row>${xmlCellStr(label, "Label")}${valueCell}</Row>`;

	const metaRows = [
		`<Row>${xmlCellStr("ISAA — INDIVIDUAL TASK EVALUATION REPORT", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}${xmlCellStr("", "Title")}</Row>`,
		kvRow("Request ID", xmlCellStr(record.requestId)),
		kvRow("Task ID", xmlCellStr(record.taskId)),
		kvRow("Task Name", xmlCellStr(taskName)),
		kvRow("Task Domain", xmlCellStr(taskDomain)),
		kvRow("Action Object", xmlCellStr(actionObj)),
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

	// NO Execution Mode, NO Timing Source, NO Step Duration (ms), NO last 3 unnecessary columns
	const stepHeaders = [
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action Object",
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
			const stepActionObj =
				(s.actionObject || "").trim() ||
				(Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
					? s.objectsInvolved.join(", ")
					: actionObj);
			return `<Row>${[
				xmlCellNum(s.stepId),
				xmlCellStr(s.description),
				xmlCellStr(s.classification || "—"),
				xmlCellStr(stepActionObj),
				xmlCellStr(
					s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
				),
				xmlCellStr(s.consistency || "—"),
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
		"Action Object",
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
		xmlCellStr(actionObj),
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
		"Action Object",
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
		return `<Row>${[
			xmlCellStr(a.requestId),
			xmlCellStr(a.executionMode),
			xmlCellStr(a.taskName),
			xmlCellStr(a.taskDomain),
			xmlCellStr(a.actionObject || "—"),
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
		"Action Object",
		"Depends On",
		"Consistency",
		"Step Status",
	];

	const stepRows: string[] = [];
	analyses.forEach((a) => {
		a.steps.forEach((s) => {
			stepRows.push(
				`<Row>${[
					xmlCellStr(a.requestId),
					xmlCellStr(a.executionMode),
					xmlCellStr(a.taskName),
					xmlCellStr(a.taskDomain),
					xmlCellNum(s.step),
					xmlCellStr(s.instruction),
					xmlCellStr(s.classification || "—"),
					xmlCellStr(s.actionObject || a.actionObject || "—"),
					xmlCellStr(s.dependsOn || "—"),
					xmlCellStr(s.consistency || "—"),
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
   ${headerRow(summaryHeaders)}
   ${summaryRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Breakdown">
  <Table>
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
	const baseActionObject = firstEval
		? (firstEval.actionObject || "").trim() ||
		  Array.from(
				new Set(
					firstEval.steps.flatMap((s) =>
						Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
					)
				)
		  ).join(", ") ||
		  "—"
		: "—";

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

	// Sheet 2: Step_Columns — wide side-by-side comparison with separate columns per model
	const wideStepHeaders = [
		"Step #",
		...entries.flatMap((e) => [
			`${e.providerLabel} Instruction`,
			`${e.providerLabel} Classification`,
			`${e.providerLabel} Action Object`,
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
						];
					}
					const durSec =
						typeof s.durationMs === "number"
							? round2(s.durationMs / 1000)
							: null;
					const stepActionObj =
						(s.actionObject || "").trim() ||
						(Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
							? s.objectsInvolved.join(", ")
							: e.evaluation.actionObject || "—");
					return [
						xmlCellStr(s.description),
						xmlCellStr(s.classification || "—"),
						xmlCellStr(stepActionObj),
						xmlCellStr(s.consistency || "—"),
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
				xmlCellStr("Subtasks: " + calculateSubtaskCount(e.evaluation.totalSteps), "Label"),
				xmlCellStr(`${e.evaluation.mps.toFixed(1)}%`, "Label"),
				teSec !== null ? xmlCellNum(teSec, "Num2") : xmlCellStr("—", "Label"),
				xmlCellStr(e.evaluation.status, statusStyle(e.evaluation.status)),
			];
		}),
	].join("")}</Row>`;

	// Sheet 3: All_Steps_Detail — normalized row-per-step log (for PivotTables/charts)
	const stepHeaders = [
		"Provider",
		"Model",
		"Step #",
		"Instruction",
		"Classification / Type",
		"Action Object",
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
		r.steps.forEach((s) => {
			const durSec =
				typeof s.durationMs === "number" ? round2(s.durationMs / 1000) : null;
			const stepActionObj =
				(s.actionObject || "").trim() ||
				(Array.isArray(s.objectsInvolved) && s.objectsInvolved.length > 0
					? s.objectsInvolved.join(", ")
					: r.actionObject || "—");
			stepRows.push(
				`<Row>${[
					xmlCellStr(providerLabel),
					xmlCellStr(r.model),
					xmlCellNum(s.stepId),
					xmlCellStr(s.description),
					xmlCellStr(s.classification || "—"),
					xmlCellStr(stepActionObj),
					xmlCellStr(
						s.dependencyIds.length > 0 ? s.dependencyIds.join(", ") : "None"
					),
					xmlCellStr(s.consistency || "—"),
					xmlCellDateTime(s.startTime),
					xmlCellDateTime(s.endTime),
					xmlCellNum(durSec, "Num2"),
					xmlCellStr(s.status, statusStyle(s.status)),
					xmlCellStr(r.status, statusStyle(r.status)),
				].join("")}</Row>`
			);
		});
	});

	// Sheet 4: Per_Model_Summary — formula-driven tabular summary
	const summaryHeaders = [
		"Provider",
		"Model",
		"Request ID",
		"Task Name",
		"Task Domain",
		"Action Object",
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
		const actionObj =
			(r.actionObject || "").trim() ||
			Array.from(
				new Set(
					r.steps.flatMap((s) =>
						Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
					)
				)
			).join(", ") ||
			"—";

		return `<Row>${[
			xmlCellStr(providerLabel, "Label"),
			xmlCellStr(r.model),
			xmlCellStr(r.requestId),
			xmlCellStr(taskName),
			xmlCellStr(taskDomain),
			xmlCellStr(actionObj),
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

	const defHeaders = ["Metric / Rule", "Formula", "Unit / Notes"];
	const defRows = [
		["Subtasks", "n - 1", "Total Steps minus 1"],
		["Max Progress Score", "(Completed Steps / Total Steps) * 100", "Percentage (0-100)"],
		["Total Execution Time (TE)", "End Time - Start Time", "Seconds (s)"],
		["Speed (CS)", "Max Progress Score / TE (s)", "Numeric speed value"],
		["Task Status", "SUCCESS if all steps pass; else FAILED", "Binary status rule"],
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
   <Row>${xmlCellStr("ISAA — MULTI-MODEL PERFORMANCE COMPARISON", "Title")}${entries
		.map(() => xmlCellStr("", "Title"))
		.join("")}${xmlCellStr("", "Title")}</Row>
   <Row>${xmlCellStr("Task Name", "Label")}${xmlCellStr(baseTaskName)}</Row>
   <Row>${xmlCellStr("Task Domain", "Label")}${xmlCellStr(baseTaskDomain)}</Row>
   <Row>${xmlCellStr("Action Object", "Label")}${xmlCellStr(baseActionObject)}</Row>
   <Row>${xmlCellStr("Models Compared", "Label")}${xmlCellStr(
		entries.map((e) => `${e.providerLabel} (${e.evaluation.model})`).join(" vs ")
	)}</Row>
   <Row></Row>
   <Row>${xmlCellStr("PERFORMANCE COMPARISON MATRIX", "SectionHeader")}</Row>
   ${headerRow(matrixHeaders)}
   ${matrixRows.join("\n   ")}
   <Row></Row>
   <Row>${xmlCellStr("STEP-BY-STEP SIDE-BY-SIDE COMPARISON", "SectionHeader")}</Row>
   ${headerRow(sideBySideCompactHeaders)}
   ${sideBySideCompactRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Step_Columns">
  <Table>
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
   ${headerRow(stepHeaders)}
   ${stepRows.join("\n   ")}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Per_Model_Summary">
  <Table>
   ${headerRow(summaryHeaders)}
   ${summaryRows.join("\n   ")}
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
