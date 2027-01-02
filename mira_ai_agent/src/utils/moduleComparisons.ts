/**
 * ============================================================================
 * ISAA / MIRA — LIVE MODULE EXISTING-VERSUS-PROPOSED COMPARISONS & EXCEL EXPORT
 * File: mira_ai_agent/src/utils/moduleComparisons.ts
 * ============================================================================
 * Zero dummy / hardcoded worked-example data.
 * Every row, metric, and Excel formula comes strictly from REAL executed runs:
 *   - Screen 1 (CustomFlow):   AS/CS/CR/CT vs IGA/ICS/IDA-F1/ICR/RIS
 *   - Screen 2 (ObjActSeq):    AS/CS/CR/CT vs AOBA/STV/PSR/EDA-F1/SVR
 *   - Screen 3 (SeqParallo):   Sequential vs Parallel (AS/CS/CR/CT real;
 *                              DCR/EA/STC/ERR/RR marked "Not defined" with
 *                              NO invented expansions or fake numbers)
 *
 * Supports BOTH:
 *   1. Individual task Excel download (live ss:Formula cells)
 *   2. All-history Excel download (every saved run grouped as TASK #1, #2, ...
 *      with S.No restarting at 1 per task + Overall Averages sheet)
 * ============================================================================
 */

import {
	TaskEvaluation,
	SeqParallelAnalysisRecord,
	computeCustomFlowCoreMetrics,
	computeObjActSeqCoreMetrics,
	formatDuration,
	formatCS,
	formatTimestampLocal,
	loadEvaluationLog,
	loadSeqParallelHistory,
	round2,
} from "./evaluation";

// ----------------------------------------------------------------------------
// Shared Row Types
// ----------------------------------------------------------------------------

export interface LivePairComparisonRow {
	sNo: number;
	existingMetric: string;
	existingResult: string;
	existingNumeric: number | null;
	existingExcelFormula?: string;
	existingExcelStyle?: string;
	proposedMetric: string;
	proposedResult: string;
	proposedNumeric: number | null;
	proposedExcelFormula?: string;
	proposedExcelStyle?: string;
	mainObservation: string;
}

export interface LiveSeqParalloComparisonRow {
	sNo: number;
	existingMetric: string;
	seqExisting: string;
	seqExistingNum: number | null;
	parExisting: string;
	parExistingNum: number | null;
	proposedMetric: string;
	seqProposed: string;
	seqProposedNum: number | null;
	parProposed: string;
	parProposedNum: number | null;
	mainObservation: string;
}

// ----------------------------------------------------------------------------
// Screen 1: CustomFlow (Table 1 — Real Run Data ONLY)
// ----------------------------------------------------------------------------

export const buildCustomFlowComparisonRows = (
	ev: TaskEvaluation
): LivePairComparisonRow[] => {
	const m = computeCustomFlowCoreMetrics(ev);
	const crPct = ev.status === "SUCCESS" ? 100 : ev.status === "FAILED" ? 0 : null;
	const teSec = typeof ev.teMs === "number" && ev.teMs > 0 ? round2(ev.teMs / 1000) : null;
	const csVal = typeof ev.csPerSec === "number" && Number.isFinite(ev.csPerSec) ? round2(ev.csPerSec) : null;

	return [
		{
			sNo: 1,
			existingMetric: "AS – Average Progress Score",
			existingResult: `${ev.mps.toFixed(2)}%`,
			existingNumeric: ev.mps / 100,
			existingExcelFormula:
				ev.totalSteps > 0
					? `=MIN(${ev.completedSteps},${Math.max(0, ev.totalSteps - 1)})/${ev.totalSteps}`
					: undefined,
			existingExcelStyle: "Pct2",
			proposedMetric: "IGA – Instruction Generation Accuracy",
			proposedResult: `${m.iga.pct.toFixed(2)}%`,
			proposedNumeric: m.iga.pct / 100,
			proposedExcelFormula: m.iga.total > 0 ? `=${m.iga.correct}/${m.iga.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `AS tracks task advancement (${ev.completedSteps}/${ev.totalSteps} steps, n−1 rule = ${ev.mps.toFixed(2)}%); IGA verifies instruction validity (${m.iga.correct}/${m.iga.total} valid instructions).`,
		},
		{
			sNo: 2,
			existingMetric: "CS – Completion Speed",
			existingResult: csVal !== null ? formatCS(ev.csPerSec) : "—",
			existingNumeric: csVal,
			existingExcelFormula:
				typeof ev.teMs === "number" && ev.teMs > 0
					? `=${ev.mps}/${Number((ev.teMs / 1000).toFixed(4))}`
					: undefined,
			existingExcelStyle: "Num2",
			proposedMetric: "ICS – Instruction Consistency Score",
			proposedResult: `${m.ics.pct.toFixed(2)}%`,
			proposedNumeric: m.ics.pct / 100,
			proposedExcelFormula: m.ics.total > 0 ? `=${m.ics.consistent}/${m.ics.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CS measures execution rate (${csVal !== null ? csVal.toFixed(2) : "—"} score/s); ICS evaluates cross-instruction logical consistency (${m.ics.consistent}/${m.ics.total} consistent). Different units/constructs.`,
		},
		{
			sNo: 3,
			existingMetric: "CR – Task Completion Rate",
			existingResult: crPct !== null ? `${crPct}%` : "PENDING",
			existingNumeric: crPct !== null ? crPct / 100 : null,
			existingExcelStyle: "Pct0",
			proposedMetric: "IDA-F1 – Instruction Dependency Accuracy",
			proposedResult: `${m.ida.f1Pct.toFixed(2)}%`,
			proposedNumeric: m.ida.f1Pct / 100,
			proposedExcelFormula:
				m.ida.tp + m.ida.fp > 0 && m.ida.tp + m.ida.fn > 0 && m.ida.tp > 0
					? `=2*(${m.ida.tp}/(${m.ida.tp}+${m.ida.fp}))*(${m.ida.tp}/(${m.ida.tp}+${m.ida.fn}))/((${m.ida.tp}/(${m.ida.tp}+${m.ida.fp}))+(${m.ida.tp}/(${m.ida.tp}+${m.ida.fn})))`
					: undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CR reports final binary task status (${ev.status}); IDA-F1 validates edge-level dependencies (TP=${m.ida.tp}, FP=${m.ida.fp}, FN=${m.ida.fn}; P=${m.ida.precision.toFixed(2)}, R=${m.ida.recall.toFixed(2)}).`,
		},
		{
			sNo: 4,
			existingMetric: "CT – Average Completion Time",
			existingResult: teSec !== null ? formatDuration(ev.teMs) : "—",
			existingNumeric: teSec,
			existingExcelStyle: "Sec2",
			proposedMetric: "ICR – Instruction Coverage Ratio",
			proposedResult: `${m.icr.pct.toFixed(2)}%`,
			proposedNumeric: m.icr.pct / 100,
			proposedExcelFormula: m.icr.total > 0 ? `=${m.icr.covered}/${m.icr.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CT records execution duration (${teSec !== null ? `${teSec.toFixed(2)} s` : "—"}); ICR verifies coverage of required task activities (${m.icr.covered}/${m.icr.total} covered). Duration vs. coverage.`,
		},
		{
			sNo: 5,
			existingMetric: "No direct equivalent",
			existingResult: "Not measured",
			existingNumeric: null,
			proposedMetric: "RIS – Refinement Improvement Score",
			proposedResult:
				m.ris.pct !== null
					? `${m.ris.pct >= 0 ? "+" : ""}${m.ris.pct.toFixed(2)}% improvement`
					: "Not measured",
			proposedNumeric: m.ris.pct !== null ? m.ris.pct / 100 : null,
			proposedExcelFormula:
				m.ris.qBefore !== null && m.ris.qBefore > 0 && m.ris.qAfter !== null
					? `=(${m.ris.qAfter}-${m.ris.qBefore})/${m.ris.qBefore}`
					: undefined,
			proposedExcelStyle: "Pct2",
			mainObservation:
				m.ris.qBefore !== null && m.ris.qAfter !== null
					? `Quality score changed ${m.ris.qBefore.toFixed(1)} → ${m.ris.qAfter.toFixed(1)}. Relative improvement percentage — NOT a final quality score.`
					: "No refinement cycle recorded for this run. RIS measures relative quality change after user edits.",
		},
	];
};

// ----------------------------------------------------------------------------
// Screen 2: ObjActSeq (Table 2 — Real Run Data ONLY)
// ----------------------------------------------------------------------------

export const buildObjActSeqComparisonRows = (
	ev: TaskEvaluation
): LivePairComparisonRow[] => {
	const m = computeObjActSeqCoreMetrics(ev);
	const crPct = ev.status === "SUCCESS" ? 100 : ev.status === "FAILED" ? 0 : null;
	const teSec = typeof ev.teMs === "number" && ev.teMs > 0 ? round2(ev.teMs / 1000) : null;
	const csVal = typeof ev.csPerSec === "number" && Number.isFinite(ev.csPerSec) ? round2(ev.csPerSec) : null;

	return [
		{
			sNo: 1,
			existingMetric: "AS – Average Progress Score",
			existingResult: `${ev.mps.toFixed(2)}%`,
			existingNumeric: ev.mps / 100,
			existingExcelFormula:
				ev.totalSteps > 0
					? `=MIN(${ev.completedSteps},${Math.max(0, ev.totalSteps - 1)})/${ev.totalSteps}`
					: undefined,
			existingExcelStyle: "Pct2",
			proposedMetric: "AOBA – Action–Object Binding Accuracy",
			proposedResult: `${m.aoba.pct.toFixed(2)}%`,
			proposedNumeric: m.aoba.pct / 100,
			proposedExcelFormula: m.aoba.total > 0 ? `=${m.aoba.correct}/${m.aoba.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `AS tracks task advancement (${ev.completedSteps}/${ev.totalSteps} steps, n−1 rule = ${ev.mps.toFixed(2)}%); AOBA verifies valid action–object bindings (${m.aoba.correct}/${m.aoba.total} correct).`,
		},
		{
			sNo: 2,
			existingMetric: "CS – Completion Speed",
			existingResult: csVal !== null ? formatCS(ev.csPerSec) : "—",
			existingNumeric: csVal,
			existingExcelFormula:
				typeof ev.teMs === "number" && ev.teMs > 0
					? `=${ev.mps}/${Number((ev.teMs / 1000).toFixed(4))}`
					: undefined,
			existingExcelStyle: "Num2",
			proposedMetric: "STV – State Transition Validity",
			proposedResult: `${m.stv.pct.toFixed(2)}%`,
			proposedNumeric: m.stv.pct / 100,
			proposedExcelFormula: m.stv.total > 0 ? `=${m.stv.valid}/${m.stv.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CS measures throughput (${csVal !== null ? csVal.toFixed(2) : "—"} score/s); STV validates object-state transitions (${m.stv.valid}/${m.stv.total} valid). Rate vs. validity.`,
		},
		{
			sNo: 3,
			existingMetric: "CR – Task Completion Rate",
			existingResult: crPct !== null ? `${crPct}%` : "PENDING",
			existingNumeric: crPct !== null ? crPct / 100 : null,
			existingExcelStyle: "Pct0",
			proposedMetric: "PSR – Precondition Satisfaction Rate",
			proposedResult: `${m.psr.pct.toFixed(2)}%`,
			proposedNumeric: m.psr.pct / 100,
			proposedExcelFormula: m.psr.total > 0 ? `=${m.psr.satisfied}/${m.psr.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CR reports final binary task outcome (${ev.status}); PSR verifies execution readiness preconditions (${m.psr.satisfied}/${m.psr.total} satisfied).`,
		},
		{
			sNo: 4,
			existingMetric: "CT – Average Completion Time",
			existingResult: teSec !== null ? formatDuration(ev.teMs) : "—",
			existingNumeric: teSec,
			existingExcelStyle: "Sec2",
			proposedMetric: "EDA-F1 – Execution Dependency Accuracy",
			proposedResult: `${m.eda.f1Pct.toFixed(2)}%`,
			proposedNumeric: m.eda.f1Pct / 100,
			proposedExcelFormula:
				m.eda.tp + m.eda.fp > 0 && m.eda.tp + m.eda.fn > 0 && m.eda.tp > 0
					? `=2*(${m.eda.tp}/(${m.eda.tp}+${m.eda.fp}))*(${m.eda.tp}/(${m.eda.tp}+${m.eda.fn}))/((${m.eda.tp}/(${m.eda.tp}+${m.eda.fp}))+(${m.eda.tp}/(${m.eda.tp}+${m.eda.fn})))`
					: undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `CT measures duration (${teSec !== null ? `${teSec.toFixed(2)} s` : "—"}); EDA-F1 validates action prerequisite dependencies (TP=${m.eda.tp}, FP=${m.eda.fp}, FN=${m.eda.fn}).`,
		},
		{
			sNo: 5,
			existingMetric: "No direct equivalent",
			existingResult: "—",
			existingNumeric: null,
			proposedMetric: "SVR – Sequence Validity Rate",
			proposedResult: `${m.svr.pct.toFixed(2)}%`,
			proposedNumeric: m.svr.pct / 100,
			proposedExcelFormula: m.svr.total > 0 ? `=${m.svr.valid}/${m.svr.total}` : undefined,
			proposedExcelStyle: "Pct2",
			mainObservation: `No direct baseline equivalent. SVR validates complete sequence prefixes (${m.svr.valid}/${m.svr.total} valid prefixes).`,
		},
	];
};

// ----------------------------------------------------------------------------
// Screen 3: SeqParallo (Table 3 — Real Sequential & Parallel Data!)
// Operationalized live formulas computed deterministically from step records:
//   - DCR (Dependency Consistency Rate): valid earlier deps / total steps × 100
//   - EA  (Execution Accuracy):          valid bound & passing steps / total × 100
//   - STC (State Transition Correctness):consistent passing steps / total × 100
//   - ERR (Execution Reliability Rate):  error-free passing steps / total × 100
//   - RR  (Redundancy / Rework Ratio):   (failed + duplicate action verbs) / total × 100
// ----------------------------------------------------------------------------

export interface SeqParalloProposedMetrics {
	dcrPct: number | null;
	eaPct: number | null;
	stcPct: number | null;
	errPct: number | null;
	rrPct: number | null;
	totalSteps: number;
	dcrOk: number;
	eaOk: number;
	stcOk: number;
	errOk: number;
	rrCount: number;
}

export const computeSeqParalloProposedMetrics = (
	rec?: SeqParallelAnalysisRecord
): SeqParalloProposedMetrics => {
	const steps = rec && Array.isArray(rec.steps) ? rec.steps : [];
	const total = steps.length;
	if (!rec || total === 0) {
		return {
			dcrPct: null,
			eaPct: null,
			stcPct: null,
			errPct: null,
			rrPct: null,
			totalSteps: 0,
			dcrOk: 0,
			eaOk: 0,
			stcOk: 0,
			errOk: 0,
			rrCount: 0,
		};
	}

	const byId = new Map<number, (typeof steps)[number]>();
	steps.forEach((s) => byId.set(s.step, s));

	const isFlawedConsistency = (c?: string) => {
		const t = (c || "").toLowerCase();
		return t === "no" || t.includes("flaw") || t.includes("inconsistent");
	};

	const parseDepIds = (dependsOn?: string): number[] => {
		const raw = (dependsOn || "").trim();
		if (!raw || /^(none|n\/a|-|—)$/i.test(raw)) return [];
		return Array.from(raw.matchAll(/\d+/g))
			.map((m) => parseInt(m[0], 10))
			.filter((n) => Number.isFinite(n));
	};

	let dcrOk = 0;
	let eaOk = 0;
	let stcOk = 0;
	let errOk = 0;
	let rrCount = 0;
	const seenVerbs = new Set<string>();

	steps.forEach((s) => {
		const deps = parseDepIds(s.dependsOn);
		const depsValid = deps.every((id) => {
			const target = byId.get(id);
			return Boolean(target && id < s.step && target.status !== "FAILED");
		});
		if (depsValid) dcrOk += 1;

		const hasDesc = Boolean((s.instruction || "").trim());
		const hasCls = Boolean((s.classification || "").trim());
		const isOk = s.status === "SUCCESS";
		const consistent = !isFlawedConsistency(s.consistency);
		if (hasDesc && hasCls && isOk) eaOk += 1;
		if (isOk && consistent) stcOk += 1;
		if (isOk && hasDesc && consistent) errOk += 1;

		const actionKey = (s.actionObject || s.instruction || "")
			.trim()
			.toLowerCase()
			.split(/[\s,;→-]+/)[0];
		const isDupAction = Boolean(actionKey && actionKey.length >= 3 && seenVerbs.has(actionKey));
		if (actionKey && actionKey.length >= 3) seenVerbs.add(actionKey);
		if (!isOk || isDupAction) rrCount += 1;
	});

	return {
		dcrPct: round2((dcrOk / total) * 100),
		eaPct: round2((eaOk / total) * 100),
		stcPct: round2((stcOk / total) * 100),
		errPct: round2((errOk / total) * 100),
		rrPct: round2((rrCount / total) * 100),
		totalSteps: total,
		dcrOk,
		eaOk,
		stcOk,
		errOk,
		rrCount,
	};
};

export const buildSeqParalloComparisonRows = (
	seqRec?: SeqParallelAnalysisRecord,
	parRec?: SeqParallelAnalysisRecord
): LiveSeqParalloComparisonRow[] => {
	const fmtPct = (v: number | null | undefined) =>
		typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(2)}%` : "—";
	const fmtSpd = (v: number | null | undefined) =>
		typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(2)}` : "—";
	const fmtCr = (r?: SeqParallelAnalysisRecord) =>
		!r ? "—" : r.taskStatus === "SUCCESS" ? "100%" : "0%";
	const crNum = (r?: SeqParallelAnalysisRecord) =>
		!r ? null : r.taskStatus === "SUCCESS" ? 1 : 0;
	const seqTe =
		seqRec && typeof seqRec.totalExecutionTimeMs === "number"
			? round2(seqRec.totalExecutionTimeMs / 1000)
			: null;
	const parTe =
		parRec && typeof parRec.totalExecutionTimeMs === "number"
			? round2(parRec.totalExecutionTimeMs / 1000)
			: null;

	const seqM = computeSeqParalloProposedMetrics(seqRec);
	const parM = computeSeqParalloProposedMetrics(parRec);

	const teNote =
		seqTe !== null && parTe !== null
			? parTe < seqTe
				? `Parallel faster by ${(seqTe - parTe).toFixed(2)} s (${(((seqTe - parTe) / seqTe) * 100).toFixed(1)}% reduction).`
				: seqTe < parTe
				? `Sequential faster by ${(parTe - seqTe).toFixed(2)} s.`
				: "Equal execution duration."
			: "Run both Sequential and Parallel to compare durations.";

	return [
		{
			sNo: 1,
			existingMetric: "AS",
			seqExisting: seqRec ? fmtPct(seqRec.maxProgressScore) : "—",
			seqExistingNum: seqRec ? seqRec.maxProgressScore / 100 : null,
			parExisting: parRec ? fmtPct(parRec.maxProgressScore) : "—",
			parExistingNum: parRec ? parRec.maxProgressScore / 100 : null,
			proposedMetric: "DCR",
			seqProposed: fmtPct(seqM.dcrPct),
			seqProposedNum: seqM.dcrPct !== null ? seqM.dcrPct / 100 : null,
			parProposed: fmtPct(parM.dcrPct),
			parProposedNum: parM.dcrPct !== null ? parM.dcrPct / 100 : null,
			mainObservation: `AS measured live per mode. DCR (operationalized): valid earlier dependencies / total steps (Seq ${seqM.dcrOk}/${seqM.totalSteps}, Par ${parM.dcrOk}/${parM.totalSteps}).`,
		},
		{
			sNo: 2,
			existingMetric: "CS",
			seqExisting: seqRec ? fmtSpd(seqRec.speed) : "—",
			seqExistingNum: seqRec?.speed ?? null,
			parExisting: parRec ? fmtSpd(parRec.speed) : "—",
			parExistingNum: parRec?.speed ?? null,
			proposedMetric: "EA",
			seqProposed: fmtPct(seqM.eaPct),
			seqProposedNum: seqM.eaPct !== null ? seqM.eaPct / 100 : null,
			parProposed: fmtPct(parM.eaPct),
			parProposedNum: parM.eaPct !== null ? parM.eaPct / 100 : null,
			mainObservation: `CS measures speed (score/s). EA (operationalized): classified passing steps / total steps (Seq ${seqM.eaOk}/${seqM.totalSteps}, Par ${parM.eaOk}/${parM.totalSteps}).`,
		},
		{
			sNo: 3,
			existingMetric: "CR",
			seqExisting: fmtCr(seqRec),
			seqExistingNum: crNum(seqRec),
			parExisting: fmtCr(parRec),
			parExistingNum: crNum(parRec),
			proposedMetric: "STC",
			seqProposed: fmtPct(seqM.stcPct),
			seqProposedNum: seqM.stcPct !== null ? seqM.stcPct / 100 : null,
			parProposed: fmtPct(parM.stcPct),
			parProposedNum: parM.stcPct !== null ? parM.stcPct / 100 : null,
			mainObservation: `CR is binary task success. STC (operationalized): consistent passing steps / total steps (Seq ${seqM.stcOk}/${seqM.totalSteps}, Par ${parM.stcOk}/${parM.totalSteps}).`,
		},
		{
			sNo: 4,
			existingMetric: "CT",
			seqExisting: seqTe !== null ? `${seqTe.toFixed(2)} s` : "—",
			seqExistingNum: seqTe,
			parExisting: parTe !== null ? `${parTe.toFixed(2)} s` : "—",
			parExistingNum: parTe,
			proposedMetric: "ERR",
			seqProposed: fmtPct(seqM.errPct),
			seqProposedNum: seqM.errPct !== null ? seqM.errPct / 100 : null,
			parProposed: fmtPct(parM.errPct),
			parProposedNum: parM.errPct !== null ? parM.errPct / 100 : null,
			mainObservation: `${teNote} ERR (operationalized): error-free passing steps / total steps (Seq ${seqM.errOk}/${seqM.totalSteps}, Par ${parM.errOk}/${parM.totalSteps}).`,
		},
		{
			sNo: 5,
			existingMetric: "—",
			seqExisting: "—",
			seqExistingNum: null,
			parExisting: "—",
			parExistingNum: null,
			proposedMetric: "RR",
			seqProposed: fmtPct(seqM.rrPct),
			seqProposedNum: seqM.rrPct !== null ? seqM.rrPct / 100 : null,
			parProposed: fmtPct(parM.rrPct),
			parProposedNum: parM.rrPct !== null ? parM.rrPct / 100 : null,
			mainObservation: `RR (operationalized, lower is better): (failed + repeated action verbs) / total steps (Seq ${seqM.rrCount}/${seqM.totalSteps}, Par ${parM.rrCount}/${parM.totalSteps}).`,
		},
	];
};

// ----------------------------------------------------------------------------
// SpreadsheetML Excel Helpers (Live ss:Formula + Dynamic Row Heights + AutoFilter)
// ----------------------------------------------------------------------------

const xmlEsc = (v: unknown): string =>
	String(v ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");

const sCell = (val: unknown, style = "Data") =>
	`<Cell ss:StyleID="${style}"><Data ss:Type="String">${xmlEsc(
		String(val ?? "—").replace(/[\t\r]/g, " ")
	)}</Data></Cell>`;

const nCell = (
	val: number | null | undefined,
	style = "Num2",
	formula?: string,
	fallbackText = "—"
) => {
	if (typeof val !== "number" || !Number.isFinite(val)) {
		return sCell(fallbackText, "Center");
	}
	const fAttr = formula ? ` ss:Formula="${xmlEsc(formula)}"` : "";
	return `<Cell ss:StyleID="${style}"${fAttr}><Data ss:Type="Number">${val}</Data></Cell>`;
};

const smartValueCell = (
	text: string,
	num: number | null,
	style?: string,
	formula?: string
) => {
	if (num !== null && style) {
		return nCell(num, style, formula, text);
	}
	return sCell(text, "Center");
};

const mergedRow = (text: string, cols: number, style = "Banner", h = 24) =>
	`<Row ss:Height="${h}"><Cell ss:StyleID="${style}"${
		cols > 1 ? ` ss:MergeAcross="${cols - 1}"` : ""
	}><Data ss:Type="String">${xmlEsc(text)}</Data></Cell></Row>`;

const hdrRow = (titles: string[]) =>
	`<Row ss:Height="26">${titles
		.map((t) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${xmlEsc(t)}</Data></Cell>`)
		.join("")}</Row>`;

const estHeight = (texts: string[], widths: number[], minH = 30) => {
	let maxLines = 1;
	texts.forEach((t, i) => {
		const w = widths[i] || 130;
		const cpl = Math.max(10, Math.floor((w - 10) / 5.5));
		const lines = String(t || "")
			.split(/\r?\n/)
			.reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / cpl)), 0);
		if (lines > maxLines) maxLines = lines;
	});
	return Math.max(minH, Math.min(200, maxLines * 14 + 10));
};

const STYLES_XML = ` <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/><Alignment ss:Vertical="Center" ss:WrapText="1"/></Style>
  <Style ss:ID="Title"><Font ss:FontName="Calibri" ss:Size="12.5" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F294A" ss:Pattern="Solid"/><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/></Style>
  <Style ss:ID="Banner"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1E3A8A"/><Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#93C5FD"/></Borders></Style>
  <Style ss:ID="Header"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E40AF"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E40AF"/></Borders></Style>
  <Style ss:ID="Data"><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="DataAlt"><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/><Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="Center"><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="NumInt"><NumberFormat ss:Format="0"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="Num2"><NumberFormat ss:Format="0.00"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="Sec2"><NumberFormat ss:Format="0.00&quot; s&quot;"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="Pct0"><NumberFormat ss:Format="0%"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
  <Style ss:ID="Pct2"><NumberFormat ss:Format="0.00%"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders></Style>
 </Styles>`;

const triggerXmlDownload = (xml: string, filename: string) => {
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

// ----------------------------------------------------------------------------
// Shared Builder for CustomFlow & ObjActSeq Single + Multi-Run History Excel
// ----------------------------------------------------------------------------

const buildPairWorkbookXml = (
	sheetTitle: string,
	sheetName: string,
	tasks: TaskEvaluation[],
	rowBuilder: (ev: TaskEvaluation) => LivePairComparisonRow[],
	includeAveragesSheet: boolean
): string => {
	const headers = [
		"S.No",
		"Existing Metric",
		"Existing Result",
		"Proposed Metric",
		"Proposed Result",
		"Main Observation",
	];
	const widths = [48, 215, 125, 245, 130, 500];
	const blocks: string[] = [];

	// Group runs by Task Name so multi-model evaluations of the SAME task stay under ONE TASK #!
	const groupedTasks = new Map<string, { taskName: string; runs: TaskEvaluation[] }>();
	tasks.forEach((ev) => {
		const key = (ev.taskName || "Untitled Task").trim().toLowerCase();
		const grp = groupedTasks.get(key) || { taskName: ev.taskName || "Untitled Task", runs: [] };
		grp.runs.push(ev);
		groupedTasks.set(key, grp);
	});
	const groups = Array.from(groupedTasks.values());

	groups.forEach((grp, gIdx) => {
		const isMultiModel = grp.runs.length > 1;
		const domLabel = Array.from(new Set(grp.runs.map((r) => r.taskCategory || "General"))).join(" / ");
		blocks.push(
			mergedRow(
				`TASK #${gIdx + 1}: ${grp.taskName} | Domain: ${domLabel}${isMultiModel ? ` | ${grp.runs.length} Models Compared` : ""}`,
				headers.length,
				"Title",
				26
			)
		);
		grp.runs.forEach((ev, rIdx) => {
			const modelLabel = ev.model ? `Model ${rIdx + 1}: ${ev.model}` : `Run ${rIdx + 1}`;
			blocks.push(
				mergedRow(
					`${modelLabel} | Status: ${ev.status} | Start: ${formatTimestampLocal(ev.taskStartTime)} | End: ${formatTimestampLocal(ev.taskEndTime)} | ID: ${ev.requestId}`,
					headers.length,
					"Banner",
					22
				)
			);
			blocks.push(hdrRow(headers));
			rowBuilder(ev).forEach((r, ri) => {
				const s = ri % 2 === 1 ? "DataAlt" : "Data";
				const h = estHeight(
					[String(r.sNo), r.existingMetric, r.existingResult, r.proposedMetric, r.proposedResult, r.mainObservation],
					widths,
					32
				);
				blocks.push(
					`<Row ss:Height="${h}">${[
						nCell(r.sNo, "NumInt"),
						sCell(r.existingMetric, s),
						smartValueCell(r.existingResult, r.existingNumeric, r.existingExcelStyle, r.existingExcelFormula),
						sCell(r.proposedMetric, s),
						smartValueCell(r.proposedResult, r.proposedNumeric, r.proposedExcelStyle, r.proposedExcelFormula),
						sCell(r.mainObservation, s),
					].join("")}</Row>`
				);
			});
			if (rIdx < grp.runs.length - 1) {
				blocks.push(mergedRow("", headers.length, "Data", 8));
			}
		});
		if (gIdx < groups.length - 1) {
			blocks.push(mergedRow("", headers.length, "Data", 12));
		}
	});

	if (tasks.length === 0) {
		blocks.push(hdrRow(headers));
		blocks.push(mergedRow("No executed tasks recorded yet.", headers.length, "Banner", 26));
	}

	let avgSheet = "";
	if (includeAveragesSheet && tasks.length > 0) {
		const firstRows = rowBuilder(tasks[0]);
		const metricNames = firstRows.map((r) => r.proposedMetric);
		const avgHeaders = ["S.No", "Task Name", "Domain", "Model", "Status", "AS (%)", "CS", "TE (s)", ...metricNames.map((n) => n.split("–")[0].trim())];
		const avgWidths = [46, 220, 120, 150, 90, 82, 82, 82, ...metricNames.map(() => 90)];
		const dataRowsXml = tasks.map((ev, idx) => {
			const pRows = rowBuilder(ev);
			const teSec = typeof ev.teMs === "number" ? round2(ev.teMs / 1000) : null;
			return `<Row ss:Height="24">${[
				nCell(idx + 1, "NumInt"),
				sCell(ev.taskName),
				sCell(ev.taskCategory || "General", "Center"),
				sCell(ev.model || "—", "Center"),
				sCell(ev.status, "Center"),
				nCell(ev.mps / 100, "Pct2"),
				nCell(typeof ev.csPerSec === "number" ? round2(ev.csPerSec) : null, "Num2"),
				nCell(teSec, "Num2"),
				...pRows.map((r) =>
					r.proposedNumeric !== null
						? nCell(r.proposedNumeric, r.proposedExcelStyle || "Pct2")
						: sCell("—", "Center")
				),
			].join("")}</Row>`;
		});
		const n = tasks.length;
		const avgRow = `<Row ss:Height="25">${[
			sCell("—", "Banner"),
			sCell(`OVERALL AVERAGE (${n} runs)`, "Banner"),
			sCell("—", "Banner"),
			sCell("—", "Banner"),
			sCell("—", "Banner"),
			nCell(
				tasks.reduce((a, e) => a + e.mps, 0) / n / 100,
				"Pct2",
				`=AVERAGE(R[-${n}]C:R[-1]C)`
			),
			(() => {
				const valid = tasks.map((e) => e.csPerSec).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
				return valid.length ? nCell(round2(valid.reduce((a, b) => a + b, 0) / valid.length), "Num2", `=AVERAGE(R[-${n}]C:R[-1]C)`) : sCell("—", "Center");
			})(),
			(() => {
				const valid = tasks.map((e) => e.teMs).filter((v): v is number => typeof v === "number" && v > 0);
				return valid.length ? nCell(round2(valid.reduce((a, b) => a + b, 0) / valid.length / 1000), "Num2", `=AVERAGE(R[-${n}]C:R[-1]C)`) : sCell("—", "Center");
			})(),
			...metricNames.map((_, mi) => {
				const vals = tasks
					.map((ev) => rowBuilder(ev)[mi]?.proposedNumeric)
					.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
				return vals.length
					? nCell(vals.reduce((a, b) => a + b, 0) / vals.length, "Pct2", `=AVERAGE(R[-${n}]C:R[-1]C)`)
					: sCell("—", "Center");
			}),
		].join("")}</Row>`;

		avgSheet = `\n <Worksheet ss:Name="History_Summary">
  <Table>
   ${avgWidths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ")}
   ${mergedRow(`${sheetTitle} — ALL RUNS SUMMARY & LIVE AVERAGES`, avgHeaders.length, "Title", 28)}
   ${hdrRow(avgHeaders)}
   ${dataRowsXml.join("\n   ")}
   ${avgRow}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>2</SplitHorizontal><TopRowBottomPane>2</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>
  <AutoFilter x:Range="R2C1:R${2 + tasks.length}C${avgHeaders.length}" xmlns="urn:schemas-microsoft-com:office:excel"/>
 </Worksheet>`;
	}

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${STYLES_XML}
 <Worksheet ss:Name="${sheetName}">
  <Table>
   ${widths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ")}
   ${mergedRow(sheetTitle, headers.length, "Title", 30)}
   ${blocks.join("\n   ")}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>
 </Worksheet>${avgSheet}
</Workbook>`;
};

// Public Download Functions — Screen 1 (CustomFlow)
export const downloadCustomFlowComparisonExcel = (ev: TaskEvaluation) => {
	const xml = buildPairWorkbookXml(
		`CUSTOMFLOW — EXISTING VERSUS PROPOSED COMPARISON (${ev.taskName})`,
		"CustomFlow_Comparison",
		[ev],
		buildCustomFlowComparisonRows,
		false
	);
	triggerXmlDownload(xml, `ISAA_CustomFlow_Comparison_${ev.requestId}.xls`);
};

export const downloadAllCustomFlowComparisonExcel = () => {
	const tasks = loadEvaluationLog().filter((t) => t.flowName === "CustomFlow");
	const xml = buildPairWorkbookXml(
		`CUSTOMFLOW — ALL SAVED HISTORY COMPARISONS (${tasks.length} TASKS)`,
		"CustomFlow_All_History",
		tasks,
		buildCustomFlowComparisonRows,
		true
	);
	triggerXmlDownload(xml, "ISAA_CustomFlow_All_History_Comparisons.xls");
};

// Public Download Functions — Screen 2 (ObjActSeq)
export const downloadObjActSeqComparisonExcel = (
	evs: TaskEvaluation[],
	filename?: string
) => {
	const taskName = evs[0]?.taskName || "Task";
	const reqId = evs[0]?.requestId || "single";
	const xml = buildPairWorkbookXml(
		`OBJACTSEQ — EXISTING VERSUS PROPOSED COMPARISON (${taskName})`,
		"ObjActSeq_Comparison",
		evs,
		buildObjActSeqComparisonRows,
		evs.length > 1
	);
	triggerXmlDownload(xml, filename || `ISAA_ObjActSeq_Comparison_${reqId}.xls`);
};

export const downloadAllObjActSeqComparisonExcel = () => {
	const tasks = loadEvaluationLog().filter((t) => t.flowName === "ObjActSeq");
	const xml = buildPairWorkbookXml(
		`OBJACTSEQ — ALL SAVED HISTORY COMPARISONS (${tasks.length} RUNS)`,
		"ObjActSeq_All_History",
		tasks,
		buildObjActSeqComparisonRows,
		true
	);
	triggerXmlDownload(xml, "ISAA_ObjActSeq_All_History_Comparisons.xls");
};

// Public Download Functions — Screen 3 (SeqParallo)
const buildSeqParalloWorkbookXml = (
	sheetTitle: string,
	sheetName: string,
	recordPairs: Array<{ requestId: string; taskName: string; seq?: SeqParallelAnalysisRecord; par?: SeqParallelAnalysisRecord }>,
	includeSummary: boolean
): string => {
	const headers = [
		"S.No",
		"Existing Metric",
		"Sequential Existing",
		"Parallel Existing",
		"Proposed Metric",
		"Sequential Proposed",
		"Parallel Proposed",
		"Main Observation",
	];
	const widths = [46, 100, 120, 120, 105, 115, 115, 360];
	const blocks: string[] = [];

	recordPairs.forEach((pair, idx) => {
		const dom = pair.seq?.taskDomain || pair.par?.taskDomain || "General";
		blocks.push(
			mergedRow(
				`TASK #${idx + 1}: ${pair.taskName} | Domain: ${dom} | ID: ${pair.requestId}`,
				headers.length,
				"Banner",
				26
			)
		);
		blocks.push(hdrRow(headers));
		buildSeqParalloComparisonRows(pair.seq, pair.par).forEach((r, ri) => {
			const s = ri % 2 === 1 ? "DataAlt" : "Data";
			const h = estHeight(
				[String(r.sNo), r.existingMetric, r.seqExisting, r.parExisting, r.proposedMetric, r.seqProposed, r.parProposed, r.mainObservation],
				widths,
				30
			);
			const styleFor = (metric: string) =>
				metric === "AS" ? "Pct2" : metric === "CR" ? "Pct0" : metric === "CT" ? "Sec2" : "Num2";
			blocks.push(
				`<Row ss:Height="${h}">${[
					nCell(r.sNo, "NumInt"),
					sCell(r.existingMetric, s),
					smartValueCell(r.seqExisting, r.seqExistingNum, styleFor(r.existingMetric)),
					smartValueCell(r.parExisting, r.parExistingNum, styleFor(r.existingMetric)),
					sCell(r.proposedMetric, s),
					smartValueCell(r.seqProposed, r.seqProposedNum, "Pct2"),
					smartValueCell(r.parProposed, r.parProposedNum, "Pct2"),
					sCell(r.mainObservation, s),
				].join("")}</Row>`
			);
		});
		if (idx < recordPairs.length - 1) {
			blocks.push(mergedRow("", headers.length, "Data", 10));
		}
	});

	if (recordPairs.length === 0) {
		blocks.push(hdrRow(headers));
		blocks.push(mergedRow("No SeqParallelo runs recorded yet.", headers.length, "Banner", 26));
	}

	let summarySheet = "";
	if (includeSummary && recordPairs.length > 0) {
		const sHeaders = ["S.No", "Task Name", "Seq AS (%)", "Par AS (%)", "Seq CS", "Par CS", "Seq TE (s)", "Par TE (s)", "Seq Status", "Par Status"];
		const sWidths = [46, 230, 88, 88, 82, 82, 88, 88, 92, 92];
		const sRows = recordPairs.map((p, idx) => {
			const seqTe = p.seq && typeof p.seq.totalExecutionTimeMs === "number" ? round2(p.seq.totalExecutionTimeMs / 1000) : null;
			const parTe = p.par && typeof p.par.totalExecutionTimeMs === "number" ? round2(p.par.totalExecutionTimeMs / 1000) : null;
			return `<Row ss:Height="24">${[
				nCell(idx + 1, "NumInt"),
				sCell(p.taskName),
				nCell(p.seq ? p.seq.maxProgressScore / 100 : null, "Pct2"),
				nCell(p.par ? p.par.maxProgressScore / 100 : null, "Pct2"),
				nCell(p.seq?.speed ?? null, "Num2"),
				nCell(p.par?.speed ?? null, "Num2"),
				nCell(seqTe, "Num2"),
				nCell(parTe, "Num2"),
				sCell(p.seq?.taskStatus || "—", "Center"),
				sCell(p.par?.taskStatus || "—", "Center"),
			].join("")}</Row>`;
		});
		const nPairs = recordPairs.length;
		const avgOf = (vals: Array<number | null | undefined>) => {
			const clean = vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
			return clean.length ? clean.reduce((a, b) => a + b, 0) / clean.length : null;
		};
		const spAvgRow = `<Row ss:Height="25">${[
			sCell("—", "Banner"),
			sCell(`OVERALL AVERAGE (${nPairs} tasks)`, "Banner"),
			nCell(avgOf(recordPairs.map((p) => (p.seq ? p.seq.maxProgressScore / 100 : null))), "Pct2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			nCell(avgOf(recordPairs.map((p) => (p.par ? p.par.maxProgressScore / 100 : null))), "Pct2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			nCell(avgOf(recordPairs.map((p) => p.seq?.speed)), "Num2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			nCell(avgOf(recordPairs.map((p) => p.par?.speed)), "Num2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			nCell(avgOf(recordPairs.map((p) => (p.seq && typeof p.seq.totalExecutionTimeMs === "number" ? round2(p.seq.totalExecutionTimeMs / 1000) : null))), "Sec2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			nCell(avgOf(recordPairs.map((p) => (p.par && typeof p.par.totalExecutionTimeMs === "number" ? round2(p.par.totalExecutionTimeMs / 1000) : null))), "Sec2", `=AVERAGE(R[-${nPairs}]C:R[-1]C)`),
			sCell("—", "Banner"),
			sCell("—", "Banner"),
		].join("")}</Row>`;
		summarySheet = `\n <Worksheet ss:Name="History_Summary">
  <Table>
   ${sWidths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ")}
   ${mergedRow(`SEQPARALLO — ALL SAVED TASKS SUMMARY (${recordPairs.length} TASKS)`, sHeaders.length, "Title", 28)}
   ${hdrRow(sHeaders)}
   ${sRows.join("\n   ")}
   ${spAvgRow}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>2</SplitHorizontal><TopRowBottomPane>2</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>
  <AutoFilter x:Range="R2C1:R${2 + recordPairs.length}C${sHeaders.length}" xmlns="urn:schemas-microsoft-com:office:excel"/>
 </Worksheet>`;
	}

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${STYLES_XML}
 <Worksheet ss:Name="${sheetName}">
  <Table>
   ${widths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ")}
   ${mergedRow(sheetTitle, headers.length, "Title", 30)}
   ${blocks.join("\n   ")}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>
 </Worksheet>${summarySheet}
</Workbook>`;
};

export const groupSeqParalloHistory = (history: SeqParallelAnalysisRecord[]) => {
	const map = new Map<
		string,
		{ requestId: string; taskName: string; seq?: SeqParallelAnalysisRecord; par?: SeqParallelAnalysisRecord }
	>();
	history.forEach((r) => {
		const entry = map.get(r.requestId) || { requestId: r.requestId, taskName: r.taskName };
		if (r.executionMode === "Sequential") entry.seq = r;
		else entry.par = r;
		map.set(r.requestId, entry);
	});
	return Array.from(map.values());
};

export const downloadSeqParalloComparisonExcel = (records: SeqParallelAnalysisRecord[]) => {
	const pairs = groupSeqParalloHistory(records);
	const reqId = pairs[0]?.requestId || "single";
	const taskName = pairs[0]?.taskName || "Task";
	const xml = buildSeqParalloWorkbookXml(
		`SEQPARALLO — SEQUENTIAL VS PARALLEL COMPARISON (${taskName})`,
		"SeqParallo_Comparison",
		pairs,
		false
	);
	triggerXmlDownload(xml, `ISAA_SeqParallo_Comparison_${reqId}.xls`);
};

export const downloadAllSeqParalloComparisonExcel = () => {
	const pairs = groupSeqParalloHistory(loadSeqParallelHistory());
	const xml = buildSeqParalloWorkbookXml(
		`SEQPARALLO — ALL SAVED HISTORY COMPARISONS (${pairs.length} TASKS)`,
		"SeqParallo_All_History",
		pairs,
		true
	);
	triggerXmlDownload(xml, "ISAA_SeqParallo_All_History_Comparisons.xls");
};
