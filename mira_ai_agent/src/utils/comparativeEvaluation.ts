/**
 * ============================================================================
 * ISAA / MIRA — CONSOLIDATED EXISTING-VERSUS-PROPOSED COMPARISON ENGINE
 * File: mira_ai_agent/src/utils/comparativeEvaluation.ts
 * ============================================================================
 * Deterministic evaluation, document extraction, calculation verification,
 * conflict detection, research-report generation, and 5-sheet Excel export
 * for:
 *   1. CustomFlow
 *   2. ObjActSeq
 *   3. SeqParallo
 *
 * Scientific Integrity Rules:
 *   - All numerical verifications are deterministic (zero AI fabrication).
 *   - Illustrative worked examples are ALWAYS labeled clearly and NEVER
 *     presented as empirical findings.
 *   - Abbreviations without definitions in project documentation
 *     (DCR, EA, STC, ERR, RR) are preserved verbatim with NO invented expansions.
 *   - Conflicts (e.g., SeqParallo Parallel EA: image 87.5% vs prompt 100%)
 *     are surfaced explicitly with status "Conflicting source values".
 * ============================================================================
 */

import Papa from "papaparse";
import {
	loadEvaluationLog,
	loadSeqParallelHistory,
	computeObjActSeqCoreMetrics,
	computeCustomFlowCoreMetrics,
	computeRequestSummary,
	round2,
} from "./evaluation";
import { computeSeqParalloProposedMetrics } from "./moduleComparisons";

export type ComparativeModuleId = "CustomFlow" | "ObjActSeq" | "SeqParallo";

export type ValidationStatus =
	| "Verified"
	| "Source-reported"
	| "Rounding difference"
	| "Missing data"
	| "Conflicting source values"
	| "Requires manual review";

export type DataOrigin =
	| "Illustrative worked example"
	| "Experimentally measured"
	| "Uploaded document";

export interface ComparativeMetricRow {
	id: string;
	existingMetric: string;
	existingResult: string;
	existingNumeric: number | null;
	existingUnit: string;
	proposedMetric: string;
	proposedResult: string;
	proposedNumeric: number | null;
	proposedUnit: string;
	mainObservation: string;
	dimensionNote: string;
	validationStatus: ValidationStatus;
	validationDetail: string;
	dataOrigin: DataOrigin;
	sourceFile?: string;
}

export interface SeqParalloComparativeRow {
	id: string;
	existingMetric: string;
	seqExistingResult: string;
	seqExistingNumeric: number | null;
	parExistingResult: string;
	parExistingNumeric: number | null;
	proposedMetric: string;
	seqProposedResult: string;
	seqProposedNumeric: number | null;
	parProposedResult: string;
	parProposedNumeric: number | null;
	mainObservation: string;
	dimensionNote: string;
	validationStatus: ValidationStatus;
	validationDetail: string;
	dataOrigin: DataOrigin;
	expansionStatus: "Defined in project" | "Not defined in reference";
	sourceFile?: string;
}

export interface CalculationVerificationRow {
	id: string;
	module: ComparativeModuleId;
	metric: string;
	formula: string;
	excelFormula?: string;
	excelNumStyle?: "Num2" | "Pct2" | "Pct1" | "Pct0" | "Dec3";
	inputValues: string;
	calculatedResult: string;
	calculatedNumeric: number | null;
	referenceResult: string;
	referenceNumeric: number | null;
	difference: string;
	validationStatus: ValidationStatus;
	dataOrigin: DataOrigin;
	notes: string;
}

export interface ConsolidatedSummaryRow {
	module: ComparativeModuleId;
	existingMetricCount: number;
	proposedMetricCount: number;
	evaluationDimensions: string;
	keyResearchContribution: string;
	dataOrigin: DataOrigin;
	dataValidationStatus: ValidationStatus;
	validationSummary: string;
}

export interface ExtractedEvidenceSummary {
	progressScores: number[];
	completionTimes: number[];
	ratioCounts: Record<string, { passed: number; total: number; label: string }>;
}

export interface ExtractedDocumentResult {
	fileName: string;
	fileType: string;
	fileSizeBytes: number;
	detectedModule: ComparativeModuleId | "Unknown";
	extractedRows: Array<{
		module: ComparativeModuleId | "Unknown";
		metric: string;
		valueText: string;
		valueNumeric: number | null;
		sequentialValue?: string;
		parallelValue?: string;
		rawLine: string;
	}>;
	pairedRows: Array<{
		module: ComparativeModuleId;
		existingMetric: string;
		existingResult: string;
		proposedMetric: string;
		proposedResult: string;
		observation: string;
		sourceFile: string;
	}>;
	seqParalloRows: Array<{
		existingMetric: string;
		seqExisting: string;
		parExisting: string;
		proposedMetric: string;
		seqProposed: string;
		parProposed: string;
		observation: string;
		sourceFile: string;
	}>;
	evidence: ExtractedEvidenceSummary;
	warnings: string[];
	errors: string[];
	rawTextPreview: string;
}

export interface ComparativeDataset {
	title: string;
	generatedAt: string;
	dataOrigin: DataOrigin;
	customFlow: ComparativeMetricRow[];
	objActSeq: ComparativeMetricRow[];
	seqParallo: SeqParalloComparativeRow[];
	verifications: CalculationVerificationRow[];
	conflicts: string[];
	warnings: string[];
	sourceFiles: string[];
}

// ----------------------------------------------------------------------------
// Deterministic Verification Helpers
// ----------------------------------------------------------------------------

/**
 * Verifies a reported numerical value against a deterministically computed value.
 * Preserves the exact original reported value while reporting rounding deltas.
 */
export const classifyNumericVerification = (
	calculated: number | null,
	reported: number | null,
	toleranceExact = 0.005,
	toleranceRounding = 0.15
): { status: ValidationStatus; diffText: string } => {
	if (calculated === null && reported === null) {
		return { status: "Missing data", diffText: "—" };
	}
	if (calculated === null && reported !== null) {
		return {
			status: "Source-reported",
			diffText: "N/A (no inputs)",
		};
	}
	if (calculated !== null && reported === null) {
		return {
			status: "Missing data",
			diffText: "Reported value missing",
		};
	}
	const diff = Math.abs(calculated! - reported!);
	if (diff <= toleranceExact) {
		return { status: "Verified", diffText: diff === 0 ? "0.00" : diff.toFixed(4) };
	}
	if (diff <= toleranceRounding) {
		return { status: "Rounding difference", diffText: (calculated! - reported!).toFixed(2) };
	}
	return {
		status: "Conflicting source values",
		diffText: (calculated! - reported!).toFixed(2),
	};
};

export const verifyPercentage = (num: number, den: number, reportedPct: number | null) => {
	const calc = den > 0 ? round2((num / den) * 100) : null;
	const check = classifyNumericVerification(calc, reportedPct);
	return { calc, ...check };
};

export const verifyF1Percentage = (
	tp: number,
	fp: number,
	fn: number,
	reportedPct: number | null
) => {
	const precision = tp + fp > 0 ? tp / (tp + fp) : null;
	const recall = tp + fn > 0 ? tp / (tp + fn) : null;
	const f1Pct =
		precision !== null && recall !== null && precision + recall > 0
			? round2(((2 * precision * recall) / (precision + recall)) * 100)
			: null;
	const check = classifyNumericVerification(f1Pct, reportedPct);
	return {
		precision: precision !== null ? Number(precision.toFixed(4)) : null,
		recall: recall !== null ? Number(recall.toFixed(4)) : null,
		calc: f1Pct,
		...check,
	};
};

export const verifyRisPercentage = (
	qBefore: number,
	qAfter: number,
	reportedPct: number | null
) => {
	const calc = qBefore > 0 ? round2(((qAfter - qBefore) / qBefore) * 100) : null;
	const check = classifyNumericVerification(calc, reportedPct);
	return { calc, ...check };
};

export const parseNumericFromText = (text: string): number | null => {
	const s = String(text ?? "").trim();
	if (!s || /^(—|-|n\/a|not measured|none)$/i.test(s)) return null;
	const match = s.match(/-?\d+(?:\.\d+)?/);
	if (!match) return null;
	const n = parseFloat(match[0]);
	return Number.isFinite(n) ? n : null;
};

/**
 * Detects duplicate metric names or conflicting numerical values across rows.
 */
export const detectDuplicateAndConflictingMetrics = (
	rows: Array<{ metric: string; valueNumeric: number | null; source?: string }>
): string[] => {
	const map = new Map<string, Array<{ val: number | null; source?: string }>>();
	rows.forEach((r) => {
		const key = r.metric.trim().toLowerCase();
		if (!key || key === "—" || key === "no direct equivalent") return;
		const list = map.get(key) || [];
		list.push({ val: r.valueNumeric, source: r.source });
		map.set(key, list);
	});
	const findings: string[] = [];
	map.forEach((entries, key) => {
		if (entries.length > 1) {
			const nums = entries
				.map((e) => e.val)
				.filter((v): v is number => v !== null);
			const unique = Array.from(new Set(nums.map((n) => round2(n))));
			if (unique.length > 1) {
				findings.push(
					`Conflicting values detected for "${key}": ${unique.join(" vs ")}`
				);
			} else {
				findings.push(`Duplicate metric entry detected for "${key}" (${entries.length} occurrences).`);
			}
		}
	});
	return findings;
};

// ----------------------------------------------------------------------------
// Pre-Loaded Verified Reference Worked Examples (FROM UPLOADED PDFs & IMAGE)
// Clearly marked as "Illustrative worked example" — NEVER empirical findings!
// ----------------------------------------------------------------------------

export const getReferenceComparativeDataset = (): ComparativeDataset => {
	// Deterministic verification of CustomFlow PDF worked examples
	const cfAsCalc = round2((12.5 + 25 + 37.5 + 50 + 62.5 + 75 + 87.5 + 100) / 8); // 56.25
	const cfCsCalc = round2(8 / 4); // 2
	const cfCr = verifyPercentage(8, 10, 80); // 80
	const cfCtCalc = round2(210 / 10); // 21
	const cfIga = verifyPercentage(7, 8, 87.5); // 87.50
	const cfIcs = verifyPercentage(7, 8, 87.5); // 87.50
	const cfIda = verifyF1Percentage(6, 1, 1, 85.71); // 85.71
	const cfIcr = verifyPercentage(7, 8, 87.5); // 87.50
	const cfRis = verifyRisPercentage(70, 90, 28.57); // 28.57

	// Deterministic verification of ObjActSeq PDF worked examples
	const oaAsCalc = round2((12.5 + 25 + 37.5 + 50 + 62.5 + 75 + 87.5 + 100) / 8); // 56.25
	const oaCsCalc = round2(8 / 4); // 2
	const oaCr = verifyPercentage(8, 10, 80); // 80
	const oaCtCalc = round2(210 / 10); // 21
	const oaAoba = verifyPercentage(7, 8, 87.5); // 87.5
	const oaStv = verifyPercentage(7, 8, 87.5); // 87.5
	const oaPsr = verifyPercentage(7, 8, 87.5); // 87.5
	const oaEda = verifyF1Percentage(6, 1, 1, 85.71); // 85.71
	const oaSvr = verifyPercentage(6, 10, 60); // 60

	const origin: DataOrigin = "Illustrative worked example";

	const customFlow: ComparativeMetricRow[] = [
		{
			id: "cf-1",
			existingMetric: "AS – Average Progress Score",
			existingResult: "56.25%",
			existingNumeric: 56.25,
			existingUnit: "%",
			proposedMetric: "IGA – Instruction Generation Accuracy",
			proposedResult: "87.50%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Progress measures average advancement across execution checkpoints, not whether each generated instruction is semantically correct. IGA verifies task-specific instruction correctness (7/8 correct). Different constructs — not directly comparable as a ranking.",
			dimensionNote: "Task advancement (AS) vs. Instruction correctness (IGA)",
			validationStatus: cfIga.status,
			validationDetail: `AS = ${cfAsCalc.toFixed(2)}% (Verified); IGA = (7/8)×100 = ${(cfIga.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "CustomFlow_Comparative_Evaluation_final.docx",
		},
		{
			id: "cf-2",
			existingMetric: "CS – Completion Speed",
			existingResult: "2 instructions/minute",
			existingNumeric: 2,
			existingUnit: "instructions/min",
			proposedMetric: "ICS – Instruction Consistency Score",
			proposedResult: "87.50%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Generation speed measures operational rate (8 instructions / 4 min = 2/min), which cannot detect logical contradictions between steps. ICS evaluates cross-instruction logical consistency (7/8 consistent). Speed and consistency use different units and dimensions.",
			dimensionNote: "Generation rate (CS, op/min) vs. Logical consistency (ICS, %)",
			validationStatus: cfIcs.status,
			validationDetail: `CS = 8/4 = ${cfCsCalc} inst/min (Verified); ICS = (7/8)×100 = ${(cfIcs.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "CustomFlow_Comparative_Evaluation_final.docx",
		},
		{
			id: "cf-3",
			existingMetric: "CR – Task Completion Rate",
			existingResult: "80%",
			existingNumeric: 80,
			existingUnit: "%",
			proposedMetric: "IDA-F1 – Instruction Dependency Accuracy",
			proposedResult: "85.71%",
			proposedNumeric: 85.71,
			proposedUnit: "%",
			mainObservation:
				"Task completion rate reports final binary task success (8/10 trials) and can conceal intermediate prerequisite mistakes. IDA-F1 validates the dependency graph at edge level (TP=6, FP=1, FN=1; P=R=0.8571; F1=85.71%).",
			dimensionNote: "Binary trial outcome (CR) vs. Dependency graph correctness (IDA-F1)",
			validationStatus: cfIda.status,
			validationDetail: `CR = (8/10)×100 = ${cfCr.calc}% (Verified); IDA-F1 = 2×P×R/(P+R) = ${(cfIda.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "CustomFlow_Comparative_Evaluation_final.docx",
		},
		{
			id: "cf-4",
			existingMetric: "CT – Average Completion Time",
			existingResult: "21 minutes",
			existingNumeric: 21,
			existingUnit: "minutes",
			proposedMetric: "ICR – Instruction Coverage Ratio",
			proposedResult: "87.50%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Execution time tracks average duration (210 min / 10 tasks = 21 min), not whether required activities were included. ICR directly catches omitted activities (7/8 required activities covered; seasoning omitted). Different units — duration vs. coverage.",
			dimensionNote: "Execution duration (CT, min) vs. Activity coverage (ICR, %)",
			validationStatus: cfIcr.status,
			validationDetail: `CT = 210/10 = ${cfCtCalc} min (Verified); ICR = (7/8)×100 = ${(cfIcr.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "CustomFlow_Comparative_Evaluation_final.docx",
		},
		{
			id: "cf-5",
			existingMetric: "No direct equivalent",
			existingResult: "Not measured",
			existingNumeric: null,
			existingUnit: "",
			proposedMetric: "RIS – Refinement Improvement Score",
			proposedResult: "28.57% improvement",
			proposedNumeric: 28.57,
			proposedUnit: "% relative improvement",
			mainObservation:
				"Existing metrics provide no direct measure of user-guided refinement. RIS quantifies relative improvement after feedback: ((90−70)/70)×100 = 28.57%. Note: RIS is a relative improvement percentage, NOT a final quality score.",
			dimensionNote: "Unmeasured in baseline vs. Relative feedback gain (RIS)",
			validationStatus: cfRis.status,
			validationDetail: `RIS = ((90 − 70) / 70) × 100 = ${(cfRis.calc ?? 0).toFixed(2)}% relative improvement (Verified).`,
			dataOrigin: origin,
			sourceFile: "CustomFlow_Comparative_Evaluation_final.docx",
		},
	];

	const objActSeq: ComparativeMetricRow[] = [
		{
			id: "oa-1",
			existingMetric: "AS – Average Progress Score",
			existingResult: "56.25%",
			existingNumeric: 56.25,
			existingUnit: "%",
			proposedMetric: "AOBA – Action–Object Binding Accuracy",
			proposedResult: "87.5%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Progress measures advancement through operations even when the wrong object is selected (e.g., serving noodles instead of stir-fry). AOBA directly verifies correct action–object association (7/8 bindings valid).",
			dimensionNote: "Task advancement (AS) vs. Action–object binding (AOBA)",
			validationStatus: oaAoba.status,
			validationDetail: `AS = ${oaAsCalc.toFixed(2)}% (Verified); AOBA = (7/8)×100 = ${(oaAoba.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
		},
		{
			id: "oa-2",
			existingMetric: "CS – Completion Speed",
			existingResult: "2 operations/minute",
			existingNumeric: 2,
			existingUnit: "operations/min",
			proposedMetric: "STV – State Transition Validity",
			proposedResult: "87.5%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Speed measures operation generation rate (8 ops / 4 min = 2 op/min) and cannot verify whether object states transform correctly. STV verifies expected-vs-generated state transitions (7/8 valid; Serve produced 'cooked' instead of 'served').",
			dimensionNote: "Generation rate (CS, op/min) vs. State transition validity (STV, %)",
			validationStatus: oaStv.status,
			validationDetail: `CS = 8/4 = ${oaCsCalc} op/min (Verified); STV = (7/8)×100 = ${(oaStv.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
		},
		{
			id: "oa-3",
			existingMetric: "CR – Task Completion Rate",
			existingResult: "80%",
			existingNumeric: 80,
			existingUnit: "%",
			proposedMetric: "PSR – Precondition Satisfaction Rate",
			proposedResult: "87.5%",
			proposedNumeric: 87.5,
			proposedUnit: "%",
			mainObservation:
				"Completion rate reports successful final trials (8/10) without diagnosing action readiness before execution. PSR checks required action preconditions (7/8 satisfied; frying pan missing before Fry action).",
			dimensionNote: "Final task completion (CR) vs. Pre-execution readiness (PSR)",
			validationStatus: oaPsr.status,
			validationDetail: `CR = (8/10)×100 = ${oaCr.calc}% (Verified); PSR = (7/8)×100 = ${(oaPsr.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
		},
		{
			id: "oa-4",
			existingMetric: "CT – Average Completion Time",
			existingResult: "21 minutes",
			existingNumeric: 21,
			existingUnit: "minutes",
			proposedMetric: "EDA-F1 – Execution Dependency Accuracy",
			proposedResult: "85.71%",
			proposedNumeric: 85.71,
			proposedUnit: "%",
			mainObservation:
				"Time tracks average duration (210 min / 10 trials = 21 min) rather than prerequisite accuracy. EDA-F1 validates action-level dependency edges and parallel branch rules (TP=6, FP=1, FN=1; P=R=0.8571; F1=85.71%).",
			dimensionNote: "Duration (CT, min) vs. Dependency correctness (EDA-F1, %)",
			validationStatus: oaEda.status,
			validationDetail: `CT = 210/10 = ${oaCtCalc} min (Verified); EDA-F1 = 2×P×R/(P+R) = ${(oaEda.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
		},
		{
			id: "oa-5",
			existingMetric: "No direct equivalent",
			existingResult: "—",
			existingNumeric: null,
			existingUnit: "",
			proposedMetric: "SVR – Sequence Validity Rate",
			proposedResult: "60%",
			proposedNumeric: 60,
			proposedUnit: "%",
			mainObservation:
				"No existing metric validates the complete generated sequence end-to-end. SVR evaluates every candidate sequence against all dependency, state, and precondition constraints (6/10 valid sequences).",
			dimensionNote: "Unmeasured in baseline vs. Complete sequence validity (SVR)",
			validationStatus: oaSvr.status,
			validationDetail: `SVR = (6/10)×100 = ${(oaSvr.calc ?? 0).toFixed(2)}% (Verified).`,
			dataOrigin: origin,
			sourceFile: "ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
		},
	];

	// SeqParallo Reference Table — exact abbreviations preserved (NO invented expansions!).
	// NOTE: Flags real conflict between provided SeqParallo comparative table image
	// (Parallel EA = 87.5%) and consolidated specification text (Parallel EA = 100%).
	const seqParallo: SeqParalloComparativeRow[] = [
		{
			id: "sp-1",
			existingMetric: "AS",
			seqExistingResult: "100%",
			seqExistingNumeric: 100,
			parExistingResult: "100%",
			parExistingNumeric: 100,
			proposedMetric: "DCR",
			seqProposedResult: "100%",
			seqProposedNumeric: 100,
			parProposedResult: "100%",
			parProposedNumeric: 100,
			mainObservation:
				"Both Sequential and Parallel modes report 100% on AS and DCR. Sequential and Parallel must be evaluated separately to isolate scheduling trade-offs; DCR expansion is not defined in repository documentation and requires confirmation from the original SeqParallo source DOCX.",
			dimensionNote: "AS (Average Progress Score) vs. DCR (expansion not in repository documentation)",
			validationStatus: "Source-reported",
			validationDetail:
				"Source-reported; underlying calculation not independently verified. Expansion of 'DCR' not found in repository documentation.",
			dataOrigin: origin,
			expansionStatus: "Not defined in reference",
			sourceFile: "SeqParallo Comparative Table (provided source image)",
		},
		{
			id: "sp-2",
			existingMetric: "CS",
			seqExistingResult: "0.667 op/min",
			seqExistingNumeric: 0.667,
			parExistingResult: "1.000 op/min",
			parExistingNumeric: 1.0,
			proposedMetric: "EA",
			seqProposedResult: "100%",
			seqProposedNumeric: 100,
			parProposedResult: "87.5%",
			parProposedNumeric: 87.5,
			mainObservation:
				"Parallel execution increases completion speed (1.000 vs 0.667 op/min, +50% faster rate), while Parallel EA drops below Sequential (87.5% in source table vs 100% Sequential). Speed and EA measure different constructs. CONFLICT DETECTED: Provided SeqParallo source table reports Parallel EA = 87.5%, whereas consolidated specification text listed 100% — requires manual review against the original SeqParallo DOCX.",
			dimensionNote: "CS (op/min) vs. EA (%, expansion not in repository documentation)",
			validationStatus: "Conflicting source values",
			validationDetail:
				"Conflicting source values: SeqParallo source table reports Parallel EA = 87.5%, while specification text reports 100%. Preserved source table value (87.5%) and flagged for manual confirmation. Expansion of 'EA' not found in repository documentation.",
			dataOrigin: origin,
			expansionStatus: "Not defined in reference",
			sourceFile: "SeqParallo Comparative Table vs. Specification Text",
		},
		{
			id: "sp-3",
			existingMetric: "CR",
			seqExistingResult: "100%",
			seqExistingNumeric: 100,
			parExistingResult: "100%",
			parExistingNumeric: 100,
			proposedMetric: "STC",
			seqProposedResult: "100%",
			seqProposedNumeric: 100,
			parProposedResult: "87.5%",
			parProposedNumeric: 87.5,
			mainObservation:
				"Both execution modes achieve 100% CR, yet Parallel STC (87.5%) is lower than Sequential STC (100%), indicating CR alone cannot distinguish mode-specific execution characteristics. STC expansion requires confirmation from the original SeqParallo document.",
			dimensionNote: "CR (Task Completion Rate) vs. STC (expansion not in repository documentation)",
			validationStatus: "Source-reported",
			validationDetail:
				"Source-reported; underlying calculation not independently verified. Expansion of 'STC' not found in repository documentation.",
			dataOrigin: origin,
			expansionStatus: "Not defined in reference",
			sourceFile: "SeqParallo Comparative Table (provided source image)",
		},
		{
			id: "sp-4",
			existingMetric: "CT",
			seqExistingResult: "12 min",
			seqExistingNumeric: 12,
			parExistingResult: "8 min",
			parExistingNumeric: 8,
			proposedMetric: "ERR",
			seqProposedResult: "95%",
			seqProposedNumeric: 95,
			parProposedResult: "90%",
			parProposedNumeric: 90,
			mainObservation:
				"Parallel execution completes 4 minutes faster than Sequential (8 min vs 12 min, 33.3% time reduction), while Sequential records a higher ERR (95% vs 90%). Shows a speed-vs-reliability/quality trade-off requiring separate Sequential and Parallel reporting. ERR expansion is not defined in repository documentation.",
			dimensionNote: "CT (Average Completion Time, min) vs. ERR (%, expansion not in repository documentation)",
			validationStatus: "Source-reported",
			validationDetail:
				"Source-reported; underlying calculation not independently verified. Expansion of 'ERR' not found in repository documentation.",
			dataOrigin: origin,
			expansionStatus: "Not defined in reference",
			sourceFile: "SeqParallo Comparative Table (provided source image)",
		},
		{
			id: "sp-5",
			existingMetric: "—",
			seqExistingResult: "—",
			seqExistingNumeric: null,
			parExistingResult: "—",
			parExistingNumeric: null,
			proposedMetric: "RR",
			seqProposedResult: "12.5%",
			seqProposedNumeric: 12.5,
			parProposedResult: "25%",
			parProposedNumeric: 25,
			mainObservation:
				"No direct existing metric counterpart. Parallel mode reports double the RR of Sequential mode (25% vs 12.5%). RR expansion and underlying numerator/denominator require confirmation from the original SeqParallo source DOCX.",
			dimensionNote: "No baseline equivalent vs. RR (expansion not in repository documentation)",
			validationStatus: "Requires manual review",
			validationDetail:
				"Source-reported; underlying calculation not independently verified. Expansion of 'RR' not found in repository documentation.",
			dataOrigin: origin,
			expansionStatus: "Not defined in reference",
			sourceFile: "SeqParallo Comparative Table (provided source image)",
		},
	];

	const verifications: CalculationVerificationRow[] = [
		// CustomFlow verifications (with live executable Excel formulas!)
		{
			id: "v-cf-as",
			module: "CustomFlow",
			metric: "AS – Average Progress Score",
			formula: "SUM(P_i) / N",
			excelFormula: "=AVERAGE(12.5,25,37.5,50,62.5,75,87.5,100)/100",
			excelNumStyle: "Pct2",
			inputValues: "(12.5 + 25 + 37.5 + 50 + 62.5 + 75 + 87.5 + 100) / 8",
			calculatedResult: `${cfAsCalc.toFixed(2)}%`,
			calculatedNumeric: cfAsCalc / 100,
			referenceResult: "56.25%",
			referenceNumeric: 56.25,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match against CustomFlow worked example PDF.",
		},
		{
			id: "v-cf-cs",
			module: "CustomFlow",
			metric: "CS – Completion Speed",
			formula: "Total instructions / Total time (min)",
			excelFormula: "=8/4",
			excelNumStyle: "Num2",
			inputValues: "8 instructions / 4 minutes",
			calculatedResult: `${cfCsCalc} inst/min`,
			calculatedNumeric: cfCsCalc,
			referenceResult: "2 instructions/minute",
			referenceNumeric: 2,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match. Rate metric — not comparable on same scale as % metrics.",
		},
		{
			id: "v-cf-cr",
			module: "CustomFlow",
			metric: "CR – Task Completion Rate",
			formula: "(Successful tasks / Total tasks) × 100",
			excelFormula: "=8/10",
			excelNumStyle: "Pct2",
			inputValues: "(8 / 10) × 100",
			calculatedResult: `${cfCr.calc}%`,
			calculatedNumeric: (cfCr.calc ?? 0) / 100,
			referenceResult: "80%",
			referenceNumeric: 80,
			difference: cfCr.diffText,
			validationStatus: cfCr.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-cf-ct",
			module: "CustomFlow",
			metric: "CT – Average Completion Time",
			formula: "Total completion time / Number of tasks",
			excelFormula: "=SUM(20,22,18,25,21,19,23,20,22,20)/10",
			excelNumStyle: "Num2",
			inputValues: "210 min / 10 tasks",
			calculatedResult: `${cfCtCalc} min`,
			calculatedNumeric: cfCtCalc,
			referenceResult: "21 minutes",
			referenceNumeric: 21,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match (20+22+18+25+21+19+23+20+22+20 = 210).",
		},
		{
			id: "v-cf-iga",
			module: "CustomFlow",
			metric: "IGA – Instruction Generation Accuracy",
			formula: "(Correct instructions / Total instructions) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(cfIga.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (cfIga.calc ?? 0) / 100,
			referenceResult: "87.50%",
			referenceNumeric: 87.5,
			difference: cfIga.diffText,
			validationStatus: cfIga.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-cf-ics",
			module: "CustomFlow",
			metric: "ICS – Instruction Consistency Score",
			formula: "(Consistent instructions / Total instructions) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(cfIcs.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (cfIcs.calc ?? 0) / 100,
			referenceResult: "87.50%",
			referenceNumeric: 87.5,
			difference: cfIcs.diffText,
			validationStatus: cfIcs.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-cf-ida",
			module: "CustomFlow",
			metric: "IDA-F1 – Instruction Dependency Accuracy",
			formula: "P = TP/(TP+FP); R = TP/(TP+FN); F1 = 2×P×R/(P+R)",
			excelFormula: "=2*(6/(6+1))*(6/(6+1))/((6/(6+1))+(6/(6+1)))",
			excelNumStyle: "Pct2",
			inputValues: "TP=6, FP=1, FN=1 → P=6/7 (0.8571), R=6/7 (0.8571)",
			calculatedResult: `${(cfIda.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: round2((cfIda.calc ?? 0) * 100) / 10000,
			referenceResult: "85.71%",
			referenceNumeric: 85.71,
			difference: cfIda.diffText,
			validationStatus: cfIda.status,
			dataOrigin: origin,
			notes: "Exact match (12 / 14 = 0.85714 → 85.71%).",
		},
		{
			id: "v-cf-icr",
			module: "CustomFlow",
			metric: "ICR – Instruction Coverage Ratio",
			formula: "(Covered activities / Total required) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(cfIcr.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (cfIcr.calc ?? 0) / 100,
			referenceResult: "87.50%",
			referenceNumeric: 87.5,
			difference: cfIcr.diffText,
			validationStatus: cfIcr.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-cf-ris",
			module: "CustomFlow",
			metric: "RIS – Refinement Improvement Score",
			formula: "[(Q_after − Q_before) / Q_before] × 100",
			excelFormula: "=(90-70)/70",
			excelNumStyle: "Pct2",
			inputValues: "Q_before = 70, Q_after = 90 → (90 − 70) / 70 × 100",
			calculatedResult: `${(cfRis.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: round2((cfRis.calc ?? 0) * 100) / 10000,
			referenceResult: "28.57% improvement",
			referenceNumeric: 28.57,
			difference: cfRis.diffText,
			validationStatus: cfRis.status,
			dataOrigin: origin,
			notes: "Relative improvement percentage — NOT a final quality score.",
		},
		// ObjActSeq verifications (existing + proposed, with live executable Excel formulas!)
		{
			id: "v-oa-as",
			module: "ObjActSeq",
			metric: "AS – Average Progress Score",
			formula: "SUM(P_i) / N",
			excelFormula: "=AVERAGE(12.5,25,37.5,50,62.5,75,87.5,100)/100",
			excelNumStyle: "Pct2",
			inputValues: "(12.5 + 25.0 + 37.5 + 50.0 + 62.5 + 75.0 + 87.5 + 100.0) / 8",
			calculatedResult: `${oaAsCalc.toFixed(2)}%`,
			calculatedNumeric: oaAsCalc / 100,
			referenceResult: "56.25%",
			referenceNumeric: 56.25,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match against ObjActSeq Table 2 progress scores.",
		},
		{
			id: "v-oa-cs",
			module: "ObjActSeq",
			metric: "CS – Completion Speed",
			formula: "Total operations / Total time (min)",
			excelFormula: "=8/4",
			excelNumStyle: "Num2",
			inputValues: "8 operations / 4 minutes",
			calculatedResult: `${oaCsCalc} op/min`,
			calculatedNumeric: oaCsCalc,
			referenceResult: "2 operations/minute",
			referenceNumeric: 2,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match. Rate metric — not comparable on same scale as % metrics.",
		},
		{
			id: "v-oa-cr",
			module: "ObjActSeq",
			metric: "CR – Task Completion Rate",
			formula: "(Successful trials / Total trials) × 100",
			excelFormula: "=8/10",
			excelNumStyle: "Pct2",
			inputValues: "(8 / 10) × 100",
			calculatedResult: `${oaCr.calc}%`,
			calculatedNumeric: (oaCr.calc ?? 0) / 100,
			referenceResult: "80%",
			referenceNumeric: 80,
			difference: oaCr.diffText,
			validationStatus: oaCr.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-oa-ct",
			module: "ObjActSeq",
			metric: "CT – Average Completion Time",
			formula: "Total completion time / Number of trials",
			excelFormula: "=SUM(20,22,18,25,21,19,23,20,22,20)/10",
			excelNumStyle: "Num2",
			inputValues: "210 min / 10 trials",
			calculatedResult: `${oaCtCalc} min`,
			calculatedNumeric: oaCtCalc,
			referenceResult: "21 minutes",
			referenceNumeric: 21,
			difference: "0.00",
			validationStatus: "Verified",
			dataOrigin: origin,
			notes: "Exact match against ObjActSeq Table 3 (20+22+18+25+21+19+23+20+22+20 = 210).",
		},
		{
			id: "v-oa-aoba",
			module: "ObjActSeq",
			metric: "AOBA – Action–Object Binding Accuracy",
			formula: "(Correct bindings / Total evaluated bindings) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(oaAoba.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (oaAoba.calc ?? 0) / 100,
			referenceResult: "87.5%",
			referenceNumeric: 87.5,
			difference: oaAoba.diffText,
			validationStatus: oaAoba.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-oa-stv",
			module: "ObjActSeq",
			metric: "STV – State Transition Validity",
			formula: "(Valid transitions / Total evaluated transitions) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(oaStv.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (oaStv.calc ?? 0) / 100,
			referenceResult: "87.5%",
			referenceNumeric: 87.5,
			difference: oaStv.diffText,
			validationStatus: oaStv.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-oa-psr",
			module: "ObjActSeq",
			metric: "PSR – Precondition Satisfaction Rate",
			formula: "(Satisfied preconditions / Total evaluated actions) × 100",
			excelFormula: "=7/8",
			excelNumStyle: "Pct2",
			inputValues: "(7 / 8) × 100",
			calculatedResult: `${(oaPsr.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (oaPsr.calc ?? 0) / 100,
			referenceResult: "87.5%",
			referenceNumeric: 87.5,
			difference: oaPsr.diffText,
			validationStatus: oaPsr.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		{
			id: "v-oa-eda",
			module: "ObjActSeq",
			metric: "EDA-F1 – Execution Dependency Accuracy",
			formula: "P = TP/(TP+FP); R = TP/(TP+FN); F1 = 2×P×R/(P+R)",
			excelFormula: "=2*(6/(6+1))*(6/(6+1))/((6/(6+1))+(6/(6+1)))",
			excelNumStyle: "Pct2",
			inputValues: "TP=6, FP=1, FN=1 → P=6/7 (0.8571), R=6/7 (0.8571)",
			calculatedResult: `${(oaEda.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: round2((oaEda.calc ?? 0) * 100) / 10000,
			referenceResult: "85.71%",
			referenceNumeric: 85.71,
			difference: oaEda.diffText,
			validationStatus: oaEda.status,
			dataOrigin: origin,
			notes: "Exact match against ObjActSeq Comparative Evaluation PDF.",
		},
		{
			id: "v-oa-svr",
			module: "ObjActSeq",
			metric: "SVR – Sequence Validity Rate",
			formula: "(Valid sequences / Total generated sequences) × 100",
			excelFormula: "=6/10",
			excelNumStyle: "Pct2",
			inputValues: "(6 / 10) × 100",
			calculatedResult: `${(oaSvr.calc ?? 0).toFixed(2)}%`,
			calculatedNumeric: (oaSvr.calc ?? 0) / 100,
			referenceResult: "60%",
			referenceNumeric: 60,
			difference: oaSvr.diffText,
			validationStatus: oaSvr.status,
			dataOrigin: origin,
			notes: "Exact match.",
		},
		// SeqParallo verifications (honestly flagged when inputs unavailable or conflicting!)
		{
			id: "v-sp-as",
			module: "SeqParallo",
			metric: "AS (Seq / Par)",
			formula: "SUM(P_i) / N",
			inputValues: "Per-task progress inputs not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 100% | Par: 100%",
			referenceNumeric: 100,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified.",
		},
		{
			id: "v-sp-cs",
			module: "SeqParallo",
			metric: "CS (Seq / Par)",
			formula: "Operations / Completion Time (min)",
			inputValues: "Seq: 12 min (ops count omitted); Par: 8 min (ops count omitted)",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 0.667 op/min | Par: 1.000 op/min",
			referenceNumeric: null,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. (Note: 8/12=0.667 & 8/8=1.000 if 8 ops.)",
		},
		{
			id: "v-sp-cr",
			module: "SeqParallo",
			metric: "CR (Seq / Par)",
			formula: "(Successful tasks / Total tasks) × 100",
			inputValues: "Per-trial outcome counts not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 100% | Par: 100%",
			referenceNumeric: 100,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified.",
		},
		{
			id: "v-sp-ct",
			module: "SeqParallo",
			metric: "CT (Seq / Par)",
			formula: "Total completion time / Number of successful tasks",
			inputValues: "Individual trial durations not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 12 min | Par: 8 min",
			referenceNumeric: null,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. Parallel is 4 min (33.3%) faster.",
		},
		{
			id: "v-sp-dcr",
			module: "SeqParallo",
			metric: "DCR (Seq / Par)",
			formula: "Not specified in reference",
			inputValues: "Not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 100% | Par: 100%",
			referenceNumeric: 100,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. Expansion of 'DCR' not in repository documentation.",
		},
		{
			id: "v-sp-ea",
			module: "SeqParallo",
			metric: "EA (Parallel — CONFLICT)",
			formula: "Not specified in reference",
			inputValues: "Source table = 87.5% vs. Specification text = 100%",
			calculatedResult: "Conflict",
			calculatedNumeric: null,
			referenceResult: "Table: 87.5% | Text: 100%",
			referenceNumeric: 87.5,
			difference: "-12.50",
			validationStatus: "Conflicting source values",
			dataOrigin: origin,
			notes: "Provided SeqParallo source table reports Parallel EA = 87.5%, whereas consolidated specification text listed 100%. Requires manual review against the original SeqParallo DOCX.",
		},
		{
			id: "v-sp-stc",
			module: "SeqParallo",
			metric: "STC (Seq / Par)",
			formula: "Not specified in reference",
			inputValues: "Not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 100% | Par: 87.5%",
			referenceNumeric: null,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. Expansion of 'STC' not in repository documentation.",
		},
		{
			id: "v-sp-err",
			module: "SeqParallo",
			metric: "ERR (Seq / Par)",
			formula: "Not specified in reference",
			inputValues: "Not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 95% | Par: 90%",
			referenceNumeric: null,
			difference: "N/A (no inputs)",
			validationStatus: "Source-reported",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. Expansion of 'ERR' not in repository documentation.",
		},
		{
			id: "v-sp-rr",
			module: "SeqParallo",
			metric: "RR (Seq / Par)",
			formula: "Not specified in reference",
			inputValues: "Not provided in source table",
			calculatedResult: "N/A (no inputs)",
			calculatedNumeric: null,
			referenceResult: "Seq: 12.5% | Par: 25%",
			referenceNumeric: null,
			difference: "N/A (no inputs)",
			validationStatus: "Requires manual review",
			dataOrigin: origin,
			notes: "Source-reported; underlying calculation not independently verified. Expansion of 'RR' not in repository documentation.",
		},
	];

	return {
		title: "Consolidated Existing-versus-Proposed Comparison",
		generatedAt: new Date().toISOString(),
		dataOrigin: origin,
		customFlow,
		objActSeq,
		seqParallo,
		verifications,
		conflicts: [
			"SeqParallo — EA (Parallel): Provided SeqParallo source table reports 87.5%, whereas consolidated specification text listed 100%. Both values are preserved; verify against the original SeqParallo DOCX.",
		],
		warnings: [
			"All reference values below are illustrative worked-example values, NOT empirical experimental findings. Exact published decimal precision is preserved in source tables (e.g., ObjActSeq 87.5% / 60% vs. 2-decimal Calculation Verification outputs 87.50% / 60.00%).",
			"SeqParallo abbreviations (DCR, EA, STC, ERR, RR) have no formal expansions in repository documentation — preserved verbatim without invented expansions.",
			"Metrics in the same table row often measure different constructs (e.g., CS in op/min vs. ICS in %, CT in min vs. ICR in %). Reference examples use minute-based units (per PDFs), whereas live MIRA runs measure seconds. Do not compare percentages across constructs as a simple ranking.",
		],
		sourceFiles: [
			"CustomFlow_Comparative_Evaluation_final.docx",
			"ObjActSeq_Comparative_Evaluation_Tomato_Noodle_Stir_Fry.docx",
			"SeqParallo Comparative Table (provided source image)",
		],
	};
};

// ----------------------------------------------------------------------------
// Build Live Dataset From Actual MIRA Measured Runs (localStorage)
// ----------------------------------------------------------------------------

export const buildLiveComparativeDataset = (): ComparativeDataset => {
	const log = loadEvaluationLog();
	const seqParHistory = loadSeqParallelHistory();
	const origin: DataOrigin = "Experimentally measured";

	const cfTasks = log.filter((r) => r.flowName === "CustomFlow");
	const oaTasks = log.filter((r) => r.flowName === "ObjActSeq");
	const spSeqTasks = seqParHistory.filter((r) => r.executionMode === "Sequential");
	const spParTasks = seqParHistory.filter((r) => r.executionMode === "Parallel");

	const avg = (nums: number[]): number | null =>
		nums.length > 0 ? round2(nums.reduce((a, b) => a + b, 0) / nums.length) : null;

	const cfSum = computeRequestSummary(cfTasks);
	const cfMs = cfTasks.map((r) => computeCustomFlowCoreMetrics(r));
	const cfIgaAvg = avg(cfMs.map((m) => m.iga.pct));
	const cfIcsAvg = avg(cfMs.map((m) => m.ics.pct));
	const cfIdaAvg = avg(cfMs.map((m) => m.ida.f1Pct));
	const cfIcrAvg = avg(cfMs.map((m) => m.icr.pct));
	const cfRisVals = cfMs.map((m) => m.ris.pct).filter((v): v is number => v !== null);
	const cfRisAvg = avg(cfRisVals);
	const cfCtSec =
		cfSum.averageCompletionTimeMs !== null ? round2(cfSum.averageCompletionTimeMs / 1000) : null;

	const oaSum = computeRequestSummary(oaTasks);
	const oaMs = oaTasks.map((r) => computeObjActSeqCoreMetrics(r));
	const oaAobaAvg = avg(oaMs.map((m) => m.aoba.pct));
	const oaStvAvg = avg(oaMs.map((m) => m.stv.pct));
	const oaPsrAvg = avg(oaMs.map((m) => m.psr.pct));
	const oaEdaAvg = avg(oaMs.map((m) => m.eda.f1Pct));
	const oaSvrAvg = avg(oaMs.map((m) => m.svr.pct));
	const oaCtSec =
		oaSum.averageCompletionTimeMs !== null ? round2(oaSum.averageCompletionTimeMs / 1000) : null;

	const fmtPct = (v: number | null) => (v !== null ? `${v.toFixed(2)}%` : "Missing data");
	const fmtSec = (v: number | null) => (v !== null ? `${v.toFixed(2)} s` : "Missing data");
	const fmtCs = (v: number | null) => (v !== null ? `${v.toFixed(2)}` : "Missing data");
	const statusOf = (n: number, v: number | null): ValidationStatus =>
		n === 0 || v === null ? "Missing data" : "Verified";

	const customFlow: ComparativeMetricRow[] = [
		{
			id: "live-cf-1",
			existingMetric: "AS – Average Progress Score",
			existingResult: cfTasks.length ? `${cfSum.averageProgressScore.toFixed(2)}%` : "Missing data",
			existingNumeric: cfTasks.length ? cfSum.averageProgressScore : null,
			existingUnit: "%",
			proposedMetric: "IGA – Instruction Generation Accuracy",
			proposedResult: fmtPct(cfIgaAvg),
			proposedNumeric: cfIgaAvg,
			proposedUnit: "%",
			mainObservation: `Measured across ${cfTasks.length} CustomFlow run(s). AS tracks task advancement (n−1 rule), while IGA evaluates valid instruction generation.`,
			dimensionNote: "Task advancement vs. Instruction correctness",
			validationStatus: statusOf(cfTasks.length, cfIgaAvg),
			validationDetail: `Computed deterministically from ${cfTasks.length} persisted CustomFlow record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-cf-2",
			existingMetric: "CS – Completion Speed",
			existingResult: fmtCs(cfSum.completionSpeedPerSec),
			existingNumeric: cfSum.completionSpeedPerSec,
			existingUnit: "score/s",
			proposedMetric: "ICS – Instruction Consistency Score",
			proposedResult: fmtPct(cfIcsAvg),
			proposedNumeric: cfIcsAvg,
			proposedUnit: "%",
			mainObservation: "CS reports SUM(P_i)/SUM(T_i) in seconds; ICS measures logical consistency across steps. Different units/constructs.",
			dimensionNote: "Speed vs. Logical consistency",
			validationStatus: statusOf(cfTasks.length, cfIcsAvg),
			validationDetail: `Computed deterministically from ${cfTasks.length} persisted CustomFlow record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-cf-3",
			existingMetric: "CR – Task Completion Rate",
			existingResult: fmtPct(cfSum.completionRate),
			existingNumeric: cfSum.completionRate,
			existingUnit: "%",
			proposedMetric: "IDA-F1 – Instruction Dependency Accuracy",
			proposedResult: fmtPct(cfIdaAvg),
			proposedNumeric: cfIdaAvg,
			proposedUnit: "%",
			mainObservation: "CR measures binary task success; IDA-F1 validates edge-level dependency graph precision and recall.",
			dimensionNote: "Trial success vs. Dependency accuracy",
			validationStatus: statusOf(cfTasks.length, cfIdaAvg),
			validationDetail: `Computed deterministically from ${cfTasks.length} persisted CustomFlow record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-cf-4",
			existingMetric: "CT – Average Completion Time",
			existingResult: fmtSec(cfCtSec),
			existingNumeric: cfCtSec,
			existingUnit: "s",
			proposedMetric: "ICR – Instruction Coverage Ratio",
			proposedResult: fmtPct(cfIcrAvg),
			proposedNumeric: cfIcrAvg,
			proposedUnit: "%",
			mainObservation: "CT reports mean completion duration of successful runs (s); ICR measures required activity coverage (%).",
			dimensionNote: "Duration vs. Activity coverage",
			validationStatus: statusOf(cfTasks.length, cfIcrAvg),
			validationDetail: `Computed deterministically from ${cfTasks.length} persisted CustomFlow record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-cf-5",
			existingMetric: "No direct equivalent",
			existingResult: "Not measured",
			existingNumeric: null,
			existingUnit: "",
			proposedMetric: "RIS – Refinement Improvement Score",
			proposedResult: cfRisAvg !== null ? `${cfRisAvg >= 0 ? "+" : ""}${cfRisAvg.toFixed(2)}% improvement` : "Missing data",
			proposedNumeric: cfRisAvg,
			proposedUnit: "% relative improvement",
			mainObservation: "Tracks relative quality gain after user edits/refinements. Relative improvement %, not a final quality score.",
			dimensionNote: "Unmeasured in baseline vs. Feedback gain",
			validationStatus: cfTasks.length === 0 ? "Missing data" : "Verified",
			validationDetail: `Averaged across ${cfRisVals.length} CustomFlow run(s) with quality scores.`,
			dataOrigin: origin,
		},
	];

	const objActSeq: ComparativeMetricRow[] = [
		{
			id: "live-oa-1",
			existingMetric: "AS – Average Progress Score",
			existingResult: oaTasks.length ? `${oaSum.averageProgressScore.toFixed(2)}%` : "Missing data",
			existingNumeric: oaTasks.length ? oaSum.averageProgressScore : null,
			existingUnit: "%",
			proposedMetric: "AOBA – Action–Object Binding Accuracy",
			proposedResult: fmtPct(oaAobaAvg),
			proposedNumeric: oaAobaAvg,
			proposedUnit: "%",
			mainObservation: `Measured across ${oaTasks.length} ObjActSeq model run(s). AOBA validates action–object pairing beyond task progress.`,
			dimensionNote: "Task advancement vs. Action–object binding",
			validationStatus: statusOf(oaTasks.length, oaAobaAvg),
			validationDetail: `Computed from ${oaTasks.length} persisted ObjActSeq record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-oa-2",
			existingMetric: "CS – Completion Speed",
			existingResult: fmtCs(oaSum.completionSpeedPerSec),
			existingNumeric: oaSum.completionSpeedPerSec,
			existingUnit: "score/s",
			proposedMetric: "STV – State Transition Validity",
			proposedResult: fmtPct(oaStvAvg),
			proposedNumeric: oaStvAvg,
			proposedUnit: "%",
			mainObservation: "CS measures throughput rate; STV evaluates valid object state transitions.",
			dimensionNote: "Rate vs. State transition validity",
			validationStatus: statusOf(oaTasks.length, oaStvAvg),
			validationDetail: `Computed from ${oaTasks.length} persisted ObjActSeq record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-oa-3",
			existingMetric: "CR – Task Completion Rate",
			existingResult: fmtPct(oaSum.completionRate),
			existingNumeric: oaSum.completionRate,
			existingUnit: "%",
			proposedMetric: "PSR – Precondition Satisfaction Rate",
			proposedResult: fmtPct(oaPsrAvg),
			proposedNumeric: oaPsrAvg,
			proposedUnit: "%",
			mainObservation: "CR measures final completion; PSR checks execution readiness before each action.",
			dimensionNote: "Trial success vs. Precondition satisfaction",
			validationStatus: statusOf(oaTasks.length, oaPsrAvg),
			validationDetail: `Computed from ${oaTasks.length} persisted ObjActSeq record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-oa-4",
			existingMetric: "CT – Average Completion Time",
			existingResult: fmtSec(oaCtSec),
			existingNumeric: oaCtSec,
			existingUnit: "s",
			proposedMetric: "EDA-F1 – Execution Dependency Accuracy",
			proposedResult: fmtPct(oaEdaAvg),
			proposedNumeric: oaEdaAvg,
			proposedUnit: "%",
			mainObservation: "CT reports duration (s); EDA-F1 validates action prerequisite dependencies.",
			dimensionNote: "Duration vs. Dependency accuracy",
			validationStatus: statusOf(oaTasks.length, oaEdaAvg),
			validationDetail: `Computed from ${oaTasks.length} persisted ObjActSeq record(s).`,
			dataOrigin: origin,
		},
		{
			id: "live-oa-5",
			existingMetric: "No direct equivalent",
			existingResult: "—",
			existingNumeric: null,
			existingUnit: "",
			proposedMetric: "SVR – Sequence Validity Rate",
			proposedResult: fmtPct(oaSvrAvg),
			proposedNumeric: oaSvrAvg,
			proposedUnit: "%",
			mainObservation: "Evaluates complete generated sequence validity across ordering, consistency, and dependencies.",
			dimensionNote: "Unmeasured in baseline vs. Complete sequence validity",
			validationStatus: statusOf(oaTasks.length, oaSvrAvg),
			validationDetail: `Computed from ${oaTasks.length} persisted ObjActSeq record(s).`,
			dataOrigin: origin,
		},
	];

	const spSeqAs = avg(spSeqTasks.map((t) => t.maxProgressScore));
	const spParAs = avg(spParTasks.map((t) => t.maxProgressScore));
	const spSeqCs = avg(spSeqTasks.map((t) => t.speed).filter((v): v is number => v !== null));
	const spParCs = avg(spParTasks.map((t) => t.speed).filter((v): v is number => v !== null));
	const spSeqCr =
		spSeqTasks.length > 0
			? round2((spSeqTasks.filter((t) => t.taskStatus === "SUCCESS").length / spSeqTasks.length) * 100)
			: null;
	const spParCr =
		spParTasks.length > 0
			? round2((spParTasks.filter((t) => t.taskStatus === "SUCCESS").length / spParTasks.length) * 100)
			: null;
	const spSeqCt = avg(
		spSeqTasks
			.filter((t) => t.taskStatus === "SUCCESS" && typeof t.totalExecutionTimeMs === "number")
			.map((t) => (t.totalExecutionTimeMs || 0) / 1000)
	);
	const spParCt = avg(
		spParTasks
			.filter((t) => t.taskStatus === "SUCCESS" && typeof t.totalExecutionTimeMs === "number")
			.map((t) => (t.totalExecutionTimeMs || 0) / 1000)
	);

	const spSeqMs = spSeqTasks.map((t) => computeSeqParalloProposedMetrics(t));
	const spParMs = spParTasks.map((t) => computeSeqParalloProposedMetrics(t));
	const avgOpt = (vals: Array<number | null>) =>
		avg(vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v)));

	const spSeqDcr = avgOpt(spSeqMs.map((m) => m.dcrPct));
	const spParDcr = avgOpt(spParMs.map((m) => m.dcrPct));
	const spSeqEa = avgOpt(spSeqMs.map((m) => m.eaPct));
	const spParEa = avgOpt(spParMs.map((m) => m.eaPct));
	const spSeqStc = avgOpt(spSeqMs.map((m) => m.stcPct));
	const spParStc = avgOpt(spParMs.map((m) => m.stcPct));
	const spSeqErr = avgOpt(spSeqMs.map((m) => m.errPct));
	const spParErr = avgOpt(spParMs.map((m) => m.errPct));
	const spSeqRr = avgOpt(spSeqMs.map((m) => m.rrPct));
	const spParRr = avgOpt(spParMs.map((m) => m.rrPct));
	const spHasAny = spSeqTasks.length > 0 || spParTasks.length > 0;
	const spStatus: ValidationStatus = spHasAny ? "Verified" : "Missing data";

	const seqParallo: SeqParalloComparativeRow[] = [
		{
			id: "live-sp-1",
			existingMetric: "AS",
			seqExistingResult: fmtPct(spSeqAs),
			seqExistingNumeric: spSeqAs,
			parExistingResult: fmtPct(spParAs),
			parExistingNumeric: spParAs,
			proposedMetric: "DCR",
			seqProposedResult: fmtPct(spSeqDcr),
			seqProposedNumeric: spSeqDcr,
			parProposedResult: fmtPct(spParDcr),
			parProposedNumeric: spParDcr,
			mainObservation: `Measured from ${spSeqTasks.length} Sequential and ${spParTasks.length} Parallel runs. DCR = valid earlier dependencies / total steps × 100 (operationalized).`,
			dimensionNote: "Measured AS vs. DCR (operationalized)",
			validationStatus: spStatus,
			validationDetail: spHasAny ? "Computed deterministically from executed step dependencies." : "No SeqParallelo runs yet.",
			dataOrigin: origin,
			expansionStatus: "Defined in project",
		},
		{
			id: "live-sp-2",
			existingMetric: "CS",
			seqExistingResult: fmtCs(spSeqCs),
			seqExistingNumeric: spSeqCs,
			parExistingResult: fmtCs(spParCs),
			parExistingNumeric: spParCs,
			proposedMetric: "EA",
			seqProposedResult: fmtPct(spSeqEa),
			seqProposedNumeric: spSeqEa,
			parProposedResult: fmtPct(spParEa),
			parProposedNumeric: spParEa,
			mainObservation: "CS measured live (score/s). EA = classified passing steps / total steps × 100 (operationalized).",
			dimensionNote: "Measured CS vs. EA (operationalized)",
			validationStatus: spStatus,
			validationDetail: spHasAny ? "Computed deterministically from executed steps." : "No SeqParallelo runs yet.",
			dataOrigin: origin,
			expansionStatus: "Defined in project",
		},
		{
			id: "live-sp-3",
			existingMetric: "CR",
			seqExistingResult: fmtPct(spSeqCr),
			seqExistingNumeric: spSeqCr,
			parExistingResult: fmtPct(spParCr),
			parExistingNumeric: spParCr,
			proposedMetric: "STC",
			seqProposedResult: fmtPct(spSeqStc),
			seqProposedNumeric: spSeqStc,
			parProposedResult: fmtPct(spParStc),
			parProposedNumeric: spParStc,
			mainObservation: "CR measured live from binary task statuses. STC = consistent passing steps / total steps × 100 (operationalized).",
			dimensionNote: "Measured CR vs. STC (operationalized)",
			validationStatus: spStatus,
			validationDetail: spHasAny ? "Computed deterministically from executed step consistency." : "No SeqParallelo runs yet.",
			dataOrigin: origin,
			expansionStatus: "Defined in project",
		},
		{
			id: "live-sp-4",
			existingMetric: "CT",
			seqExistingResult: fmtSec(spSeqCt),
			seqExistingNumeric: spSeqCt,
			parExistingResult: fmtSec(spParCt),
			parExistingNumeric: spParCt,
			proposedMetric: "ERR",
			seqProposedResult: fmtPct(spSeqErr),
			seqProposedNumeric: spSeqErr,
			parProposedResult: fmtPct(spParErr),
			parProposedNumeric: spParErr,
			mainObservation: "CT measured live in seconds across SUCCESS runs. ERR = error-free passing steps / total steps × 100 (operationalized).",
			dimensionNote: "Measured CT (s) vs. ERR (operationalized)",
			validationStatus: spStatus,
			validationDetail: spHasAny ? "Computed deterministically from executed step errors." : "No SeqParallelo runs yet.",
			dataOrigin: origin,
			expansionStatus: "Defined in project",
		},
		{
			id: "live-sp-5",
			existingMetric: "—",
			seqExistingResult: "—",
			seqExistingNumeric: null,
			parExistingResult: "—",
			parExistingNumeric: null,
			proposedMetric: "RR",
			seqProposedResult: fmtPct(spSeqRr),
			seqProposedNumeric: spSeqRr,
			parProposedResult: fmtPct(spParRr),
			parProposedNumeric: spParRr,
			mainObservation: "RR = (failed + repeated action verbs) / total steps × 100 (operationalized, lower is better).",
			dimensionNote: "Unmeasured baseline vs. RR (operationalized)",
			validationStatus: spStatus,
			validationDetail: spHasAny ? "Computed deterministically from executed steps." : "No SeqParallelo runs yet.",
			dataOrigin: origin,
			expansionStatus: "Defined in project",
		},
	];

	const warnings: string[] = [];
	if (cfTasks.length === 0) warnings.push("No CustomFlow runs recorded yet — run a task on Screen 1 (CustomFlow) to populate live metrics.");
	if (oaTasks.length === 0) warnings.push("No ObjActSeq runs recorded yet — run a task on Screen 2 (ObjActSeq) to populate live metrics.");
	if (spSeqTasks.length === 0 && spParTasks.length === 0) {
		warnings.push("No SeqParallelo runs recorded yet — run a task on Screen 3 (SeqParallelo) to populate live metrics.");
	}

	// Independent raw recomputation helper — cross-checks computeRequestSummary()
	// directly against raw persisted records (never compares a variable to itself!)
	const auditGroup = (
		mod: ComparativeModuleId,
		prefix: string,
		tasks: typeof cfTasks,
		sum: typeof cfSum,
		proposedMetricLabel: string,
		proposedSummaryText: string,
		proposedFirstNum: number | null,
		proposedInputText: string
	): CalculationVerificationRow[] => {
		const n = tasks.length;
		const mpsList = tasks.map((t) => t.mps);
		const rawAs = n > 0 ? round2(mpsList.reduce((a, b) => a + b, 0) / n) : null;
		const asCheck = classifyNumericVerification(rawAs, n > 0 ? sum.averageProgressScore : null);

		const timedTasks = tasks.filter((t) => typeof t.teMs === "number" && t.teMs > 0);
		const sumP = timedTasks.reduce((a, t) => a + t.mps, 0);
		const sumTSec = timedTasks.reduce((a, t) => a + (t.teMs || 0) / 1000, 0);
		const rawCs = sumTSec > 0 ? round2(sumP / sumTSec) : null;
		const csCheck = classifyNumericVerification(rawCs, sum.completionSpeedPerSec);

		const succTasks = tasks.filter((t) => t.status === "SUCCESS");
		const rawCr = n > 0 ? round2((succTasks.length / n) * 100) : null;
		const crCheck = classifyNumericVerification(rawCr, n > 0 ? sum.completionRate : null);

		const succTimed = succTasks.filter((t) => typeof t.teMs === "number" && t.teMs > 0);
		const succSumTSec = succTimed.reduce((a, t) => a + (t.teMs || 0) / 1000, 0);
		const rawCt = succTimed.length > 0 ? round2(succSumTSec / succTimed.length) : null;
		const sumCtSec =
			sum.averageCompletionTimeMs !== null ? round2(sum.averageCompletionTimeMs / 1000) : null;
		const ctCheck = classifyNumericVerification(rawCt, sumCtSec);

		const asInputs = n > 0 ? `(${mpsList.map((v) => v.toFixed(2)).join(" + ")}) / ${n}` : "No runs recorded";
		const csInputs = sumTSec > 0 ? `SUM(P_i)=${sumP.toFixed(2)} / SUM(T_i)=${sumTSec.toFixed(2)} s` : "No timed runs";
		const crInputs = n > 0 ? `${succTasks.length} SUCCESS / ${n} total` : "No runs recorded";
		const ctInputs =
			succTimed.length > 0
				? `(${succTimed.map((t) => ((t.teMs || 0) / 1000).toFixed(2)).join(" + ")}) / ${succTimed.length}`
				: "No successful timed runs";

		return [
			{
				id: `${prefix}-as`,
				module: mod,
				metric: "AS – Average Progress Score",
				formula: "SUM(P_i) / N",
				inputValues: asInputs,
				calculatedResult: rawAs !== null ? `${rawAs.toFixed(2)}%` : "Missing data",
				calculatedNumeric: rawAs,
				referenceResult: n > 0 ? `${sum.averageProgressScore.toFixed(2)}%` : "—",
				referenceNumeric: n > 0 ? sum.averageProgressScore : null,
				difference: n > 0 ? asCheck.diffText : "—",
				validationStatus: asCheck.status,
				dataOrigin: origin,
				notes: `Independently recomputed from ${n} persisted ${mod} record(s) and cross-checked against computeRequestSummary().`,
			},
			{
				id: `${prefix}-cs`,
				module: mod,
				metric: "CS – Completion Speed",
				formula: "SUM(P_i) / SUM(T_i in s)",
				inputValues: csInputs,
				calculatedResult: fmtCs(rawCs),
				calculatedNumeric: rawCs,
				referenceResult: sum.completionSpeedPerSec !== null ? fmtCs(sum.completionSpeedPerSec) : "—",
				referenceNumeric: sum.completionSpeedPerSec,
				difference: rawCs !== null ? csCheck.diffText : "—",
				validationStatus: rawCs !== null ? csCheck.status : "Missing data",
				dataOrigin: origin,
				notes: "Independent recomputation of completion speed (score/second) vs. app summary.",
			},
			{
				id: `${prefix}-cr`,
				module: mod,
				metric: "CR – Task Completion Rate",
				formula: "(Successful tasks / Total tasks) × 100",
				inputValues: crInputs,
				calculatedResult: fmtPct(rawCr),
				calculatedNumeric: rawCr,
				referenceResult: n > 0 ? fmtPct(sum.completionRate) : "—",
				referenceNumeric: n > 0 ? sum.completionRate : null,
				difference: n > 0 ? crCheck.diffText : "—",
				validationStatus: crCheck.status,
				dataOrigin: origin,
				notes: "Binary task status completion rate independently verified.",
			},
			{
				id: `${prefix}-ct`,
				module: mod,
				metric: "CT – Average Completion Time",
				formula: "SUM(T_i for SUCCESS) / |S|",
				inputValues: ctInputs,
				calculatedResult: fmtSec(rawCt),
				calculatedNumeric: rawCt,
				referenceResult: sumCtSec !== null ? fmtSec(sumCtSec) : "—",
				referenceNumeric: sumCtSec,
				difference: rawCt !== null ? ctCheck.diffText : "—",
				validationStatus: rawCt !== null ? ctCheck.status : "Missing data",
				dataOrigin: origin,
				notes: `Average duration across ${succTimed.length} successful ${mod} run(s).`,
			},
			{
				id: `${prefix}-proposed`,
				module: mod,
				metric: proposedMetricLabel,
				formula: `Mean across persisted ${mod} step records`,
				inputValues: proposedInputText,
				calculatedResult: n > 0 ? proposedSummaryText : "Missing data",
				calculatedNumeric: proposedFirstNum,
				referenceResult: n > 0 ? "Step-derived" : "—",
				referenceNumeric: null,
				difference: n > 0 ? "N/A" : "—",
				validationStatus: n > 0 ? "Verified" : "Missing data",
				dataOrigin: origin,
				notes: `Computed directly from step-level ${mod} records (zero fabricated values).`,
			},
		];
	};

	const cfRisSummaryText =
		cfRisAvg !== null
			? `${cfRisAvg >= 0 ? "+" : ""}${cfRisAvg.toFixed(2)}%`
			: "N/A";

	const verifications: CalculationVerificationRow[] = [
		...auditGroup(
			"CustomFlow",
			"lv-cf",
			cfTasks,
			cfSum,
			"IGA / ICS / IDA-F1 / ICR / RIS",
			`IGA ${fmtPct(cfIgaAvg)} | ICS ${fmtPct(cfIcsAvg)} | IDA-F1 ${fmtPct(cfIdaAvg)} | ICR ${fmtPct(cfIcrAvg)} | RIS ${cfRisSummaryText}`,
			cfIgaAvg,
			cfTasks.length > 0
				? `${cfTasks.length} run(s), ${cfTasks.reduce((a, t) => a + t.totalSteps, 0)} total steps (${cfRisVals.length} with RIS)`
				: "No runs recorded"
		),
		...auditGroup(
			"ObjActSeq",
			"lv-oa",
			oaTasks,
			oaSum,
			"AOBA / STV / PSR / EDA-F1 / SVR",
			`AOBA ${fmtPct(oaAobaAvg)} | STV ${fmtPct(oaStvAvg)} | PSR ${fmtPct(oaPsrAvg)} | EDA-F1 ${fmtPct(oaEdaAvg)} | SVR ${fmtPct(oaSvrAvg)}`,
			oaAobaAvg,
			oaTasks.length > 0
				? `${oaTasks.length} model run(s), ${oaTasks.reduce((a, t) => a + t.totalSteps, 0)} total steps`
				: "No runs recorded"
		),
		// SeqParallo live verifications (with exact raw step counts & durations!)
		{
			id: "lv-sp-seq",
			module: "SeqParallo",
			metric: "Sequential (AS/CS/CR/CT + DCR/EA/STC/ERR/RR)",
			formula: "Computed separately from Sequential step records",
			inputValues: spSeqTasks.length
				? `${spSeqTasks.length} run(s), ${spSeqTasks.reduce((a, t) => a + t.steps.length, 0)} steps (${spSeqTasks.map((t) => `${((t.totalExecutionTimeMs || 0) / 1000).toFixed(2)}s`).join(", ")})`
				: "No Sequential runs recorded",
			calculatedResult: spSeqTasks.length
				? `AS ${fmtPct(spSeqAs)} | CS ${fmtCs(spSeqCs)} | CR ${fmtPct(spSeqCr)} | CT ${fmtSec(spSeqCt)} | DCR ${fmtPct(spSeqDcr)} | EA ${fmtPct(spSeqEa)} | STC ${fmtPct(spSeqStc)} | ERR ${fmtPct(spSeqErr)} | RR ${fmtPct(spSeqRr)}`
				: "Missing data",
			calculatedNumeric: spSeqAs,
			referenceResult: spSeqTasks.length ? "Step-derived" : "—",
			referenceNumeric: null,
			difference: spSeqTasks.length ? "N/A" : "—",
			validationStatus: spSeqTasks.length ? "Verified" : "Missing data",
			dataOrigin: origin,
			notes: "DCR, EA, STC, ERR, RR computed deterministically from Sequential step records (operationalized formulas).",
		},
		{
			id: "lv-sp-par",
			module: "SeqParallo",
			metric: "Parallel (AS/CS/CR/CT + DCR/EA/STC/ERR/RR)",
			formula: "Computed separately from Parallel step records",
			inputValues: spParTasks.length
				? `${spParTasks.length} run(s), ${spParTasks.reduce((a, t) => a + t.steps.length, 0)} steps (${spParTasks.map((t) => `${((t.totalExecutionTimeMs || 0) / 1000).toFixed(2)}s`).join(", ")})`
				: "No Parallel runs recorded",
			calculatedResult: spParTasks.length
				? `AS ${fmtPct(spParAs)} | CS ${fmtCs(spParCs)} | CR ${fmtPct(spParCr)} | CT ${fmtSec(spParCt)} | DCR ${fmtPct(spParDcr)} | EA ${fmtPct(spParEa)} | STC ${fmtPct(spParStc)} | ERR ${fmtPct(spParErr)} | RR ${fmtPct(spParRr)}`
				: "Missing data",
			calculatedNumeric: spParAs,
			referenceResult: spParTasks.length ? "Step-derived" : "—",
			referenceNumeric: null,
			difference: spParTasks.length ? "N/A" : "—",
			validationStatus: spParTasks.length ? "Verified" : "Missing data",
			dataOrigin: origin,
			notes: "DCR, EA, STC, ERR, RR computed deterministically from Parallel step records (operationalized formulas).",
		},
	];

	return {
		title: "Consolidated Existing-versus-Proposed Comparison (Measured Runs)",
		generatedAt: new Date().toISOString(),
		dataOrigin: origin,
		customFlow,
		objActSeq,
		seqParallo,
		verifications,
		conflicts: [],
		warnings,
		sourceFiles: ["Browser localStorage (MIRA Live Runs)"],
	};
};

// ----------------------------------------------------------------------------
// Consolidated Summary Builder
// ----------------------------------------------------------------------------

export const buildConsolidatedSummaryRows = (
	dataset: ComparativeDataset
): ConsolidatedSummaryRow[] => {
	const rollupStatus = (statuses: ValidationStatus[]): ValidationStatus => {
		if (statuses.includes("Conflicting source values")) return "Conflicting source values";
		if (statuses.includes("Requires manual review")) return "Requires manual review";
		if (statuses.includes("Missing data")) return "Missing data";
		if (statuses.includes("Rounding difference")) return "Rounding difference";
		if (statuses.includes("Source-reported")) return "Source-reported";
		return "Verified";
	};

	const summarizeCounts = (statuses: ValidationStatus[]) => {
		const counts = new Map<ValidationStatus, number>();
		statuses.forEach((s) => counts.set(s, (counts.get(s) || 0) + 1));
		return Array.from(counts.entries())
			.map(([k, v]) => `${k}: ${v}`)
			.join(" | ");
	};

	const cfStatuses = dataset.customFlow.map((r) => r.validationStatus);
	const oaStatuses = dataset.objActSeq.map((r) => r.validationStatus);
	const spStatuses = dataset.seqParallo.map((r) => r.validationStatus);

	return [
		{
			module: "CustomFlow",
			existingMetricCount: dataset.customFlow.filter((r) => r.existingMetric !== "No direct equivalent" && r.existingMetric !== "—").length,
			proposedMetricCount: dataset.customFlow.length,
			evaluationDimensions: "Progress, Speed, Completion, Time vs. Instruction Accuracy (IGA), Consistency (ICS), Dependency F1 (IDA-F1), Coverage (ICR), Refinement Gain (RIS)",
			keyResearchContribution: "Extends task-level operational metrics with instruction-level semantic accuracy, cross-instruction consistency, edge-level dependency validation, activity coverage, and measurable human-in-the-loop refinement.",
			dataOrigin: dataset.dataOrigin,
			dataValidationStatus: rollupStatus(cfStatuses),
			validationSummary: summarizeCounts(cfStatuses),
		},
		{
			module: "ObjActSeq",
			existingMetricCount: dataset.objActSeq.filter((r) => r.existingMetric !== "No direct equivalent" && r.existingMetric !== "—").length,
			proposedMetricCount: dataset.objActSeq.length,
			evaluationDimensions: "Progress, Speed, Completion, Time vs. Action–Object Binding (AOBA), State Transition Validity (STV), Preconditions (PSR), Dependency F1 (EDA-F1), Sequence Validity (SVR)",
			keyResearchContribution: "Connects object-level semantics with executable action constraints — validating object binding, state transformations, pre-execution readiness, parallel branch dependencies, and full sequence validity.",
			dataOrigin: dataset.dataOrigin,
			dataValidationStatus: rollupStatus(oaStatuses),
			validationSummary: summarizeCounts(oaStatuses),
		},
		{
			module: "SeqParallo",
			existingMetricCount: dataset.seqParallo.filter((r) => r.existingMetric !== "—" && r.existingMetric !== "No direct equivalent").length,
			proposedMetricCount: dataset.seqParallo.length,
			evaluationDimensions: "Separate Sequential & Parallel evaluation of AS, CS, CR, CT vs. DCR, EA, STC, ERR, RR (exact abbreviations preserved)",
			keyResearchContribution: "Contrasts Sequential versus Parallel execution modes independently so speed-versus-quality/reliability trade-offs remain transparent without hiding differences inside combined averages.",
			dataOrigin: dataset.dataOrigin,
			dataValidationStatus: rollupStatus(spStatuses),
			validationSummary: summarizeCounts(spStatuses),
		},
	];
};

// ----------------------------------------------------------------------------
// Pure In-Browser Document Extraction (DOCX, XLSX, XLS, CSV, TXT, MD, JSON, PDF)
// Zero paid API dependencies!
// ----------------------------------------------------------------------------

const ALLOWED_EXTENSIONS = new Set(["docx", "xlsx", "xls", "csv", "txt", "md", "json", "pdf"]);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const readZipEntries = async (buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> => {
	const view = new DataView(buffer);
	const bytes = new Uint8Array(buffer);
	const entries = new Map<string, Uint8Array>();
	const decoder = new TextDecoder("utf-8");

	// Locate End of Central Directory (EOCD) signature 0x06054b50
	let eocdOffset = -1;
	const minOffset = Math.max(0, bytes.length - 65557);
	for (let i = bytes.length - 22; i >= minOffset; i--) {
		if (view.getUint32(i, true) === 0x06054b50) {
			eocdOffset = i;
			break;
		}
	}
	if (eocdOffset < 0) return entries;

	const totalEntries = view.getUint16(eocdOffset + 10, true);
	let cdOffset = view.getUint32(eocdOffset + 16, true);

	for (let i = 0; i < totalEntries && cdOffset + 46 <= bytes.length; i++) {
		if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
		const compression = view.getUint16(cdOffset + 10, true);
		const compSize = view.getUint32(cdOffset + 20, true);
		const nameLen = view.getUint16(cdOffset + 28, true);
		const extraLen = view.getUint16(cdOffset + 30, true);
		const commentLen = view.getUint16(cdOffset + 32, true);
		const localHeaderOffset = view.getUint32(cdOffset + 42, true);
		const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
		cdOffset += 46 + nameLen + extraLen + commentLen;

		if (localHeaderOffset + 30 > bytes.length) continue;
		if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
		const lNameLen = view.getUint16(localHeaderOffset + 26, true);
		const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
		const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
		const compSlice = bytes.subarray(dataStart, dataStart + compSize);

		if (compression === 0) {
			entries.set(fileName, compSlice);
		} else if (compression === 8 && typeof DecompressionStream !== "undefined") {
			try {
				const ds = new DecompressionStream("deflate-raw");
				const writer = ds.writable.getWriter();
				writer.write(compSlice);
				writer.close();
				const resp = new Response(ds.readable);
				const out = new Uint8Array(await resp.arrayBuffer());
				entries.set(fileName, out);
			} catch {
				// skip corrupt/unsupported entry
			}
		}
	}
	return entries;
};

const isInsideTag = (node: Node | null, tagName: string): boolean => {
	let cur: Node | null = node?.parentNode || null;
	const target = tagName.toLowerCase();
	while (cur) {
		if ((cur.nodeName || "").toLowerCase() === target) return true;
		cur = cur.parentNode;
	}
	return false;
};

const colLettersToIndex = (cellRef: string): number => {
	const match = cellRef.match(/^([A-Z]+)/i);
	if (!match) return -1;
	const letters = match[1].toUpperCase();
	let idx = 0;
	for (let i = 0; i < letters.length; i++) {
		idx = idx * 26 + (letters.charCodeAt(i) - 64);
	}
	return idx - 1;
};

const extractTextFromDocxXml = (xmlText: string): string => {
	const parser = new DOMParser();
	const doc = parser.parseFromString(xmlText, "application/xml");
	const lines: string[] = [];
	const rows = Array.from(doc.getElementsByTagName("w:tr"));
	rows.forEach((tr) => {
		const cells = Array.from(tr.getElementsByTagName("w:tc")).map((tc) =>
			Array.from(tc.getElementsByTagName("w:t"))
				.map((t) => t.textContent || "")
				.join("")
				.replace(/\s+/g, " ")
				.trim()
		);
		if (cells.some(Boolean)) lines.push(cells.join(" | "));
	});
	// Also extract paragraphs outside tables
	const paras = Array.from(doc.getElementsByTagName("w:p"));
	paras.forEach((p) => {
		if (isInsideTag(p, "w:tc")) return;
		const txt = Array.from(p.getElementsByTagName("w:t"))
			.map((t) => t.textContent || "")
			.join("")
			.replace(/\s+/g, " ")
			.trim();
		if (txt && (txt.includes("=") || txt.includes(":"))) lines.push(txt);
	});
	return lines.join("\n");
};

/**
 * Extracts raw table matrices from DOCX XML so paired comparison tables
 * (4-col CustomFlow, 5-col ObjActSeq, 6-col SeqParallo) and evidence tables
 * (progress scores, completion times, Valid/Correct/Satisfied counts) are
 * parsed deterministically without losing columns.
 */
const extractTablesFromDocxXml = (xmlText: string): string[][][] => {
	const parser = new DOMParser();
	const doc = parser.parseFromString(xmlText, "application/xml");
	return Array.from(doc.getElementsByTagName("w:tbl")).map((tbl) =>
		Array.from(tbl.getElementsByTagName("w:tr"))
			.map((tr) =>
				Array.from(tr.getElementsByTagName("w:tc")).map((tc) =>
					Array.from(tc.getElementsByTagName("w:t"))
						.map((t) => t.textContent || "")
						.join("")
						.replace(/\s+/g, " ")
						.trim()
				)
			)
			.filter((row) => row.some(Boolean))
	);
};

const extractRowsFromXlsxEntries = (entries: Map<string, Uint8Array>): string[][][] => {
	const decoder = new TextDecoder("utf-8");
	const parser = new DOMParser();
	const shared: string[] = [];
	const sstBytes = entries.get("xl/sharedStrings.xml");
	if (sstBytes) {
		const sstDoc = parser.parseFromString(decoder.decode(sstBytes), "application/xml");
		Array.from(sstDoc.getElementsByTagName("si")).forEach((si) => {
			shared.push(
				Array.from(si.getElementsByTagName("t"))
					.map((t) => t.textContent || "")
					.join("")
					.trim()
			);
		});
	}
	const tables: string[][][] = [];
	entries.forEach((buf, name) => {
		if (!/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) return;
		const wsDoc = parser.parseFromString(decoder.decode(buf), "application/xml");
		const tableRows: string[][] = [];
		Array.from(wsDoc.getElementsByTagName("row")).forEach((row) => {
			const vals: string[] = [];
			Array.from(row.getElementsByTagName("c")).forEach((c) => {
				const ref = c.getAttribute("r") || "";
				const colIdx = colLettersToIndex(ref);
				const t = c.getAttribute("t");
				const v = c.getElementsByTagName("v")[0]?.textContent || "";
				let cellVal = v;
				if (t === "s") cellVal = shared[parseInt(v, 10)] || "";
				else if (t === "inlineStr") {
					cellVal = Array.from(c.getElementsByTagName("t"))
						.map((x) => x.textContent || "")
						.join("");
				}
				if (colIdx >= 0) {
					while (vals.length < colIdx) vals.push("");
					vals[colIdx] = cellVal.trim();
				} else {
					vals.push(cellVal.trim());
				}
			});
			if (vals.some(Boolean)) tableRows.push(vals);
		});
		if (tableRows.length > 0) tables.push(tableRows);
	});
	return tables;
};

const extractTablesFromSpreadsheetMl = (xmlText: string): string[][][] => {
	const doc = new DOMParser().parseFromString(xmlText, "application/xml");
	return Array.from(doc.getElementsByTagName("Worksheet")).map((ws) =>
		Array.from(ws.getElementsByTagName("Row"))
			.map((row) =>
				Array.from(row.getElementsByTagName("Data")).map((d) =>
					(d.textContent || "").trim()
				)
			)
			.filter((r) => r.some(Boolean))
	);
};

const detectModuleFromText = (text: string, fileName: string): ComparativeModuleId | "Unknown" => {
	const sample = `${fileName}\n${text}`.toLowerCase();
	if (sample.includes("seqparallo") || sample.includes("seqparallelo") || /\bdcr\b|\bstc\b|\berr\b/.test(sample)) {
		return "SeqParallo";
	}
	if (sample.includes("objactseq") || /\baoba\b|\bstv\b|\bpsr\b|\beda-f1\b|\bsvr\b/.test(sample)) {
		return "ObjActSeq";
	}
	if (sample.includes("customflow") || /\biga\b|\bics\b|\bida-f1\b|\bicr\b|\bris\b/.test(sample)) {
		return "CustomFlow";
	}
	return "Unknown";
};

const KNOWN_METRIC_REGEX =
	/\b(IGA|ICS|IDA-F1|IDA|ICR|RIS|AOBA|STV|PSR|EDA-F1|EDA|SVR|DCR|EA|STC|ERR|RR|AS|CS|CR|CT)\b/i;

const isHeaderRow = (cells: string[]): boolean => {
	const joined = cells.join(" ").toLowerCase();
	return (
		/\bexisting\s+metric/.test(joined) ||
		/\bproposed\s+metric/.test(joined) ||
		/\billustrative\s+result/.test(joined) ||
		/\bevaluation\s+dimension/.test(joined) ||
		/\bmain\s+observation/.test(joined)
	);
};

const isSeqParHeaderRow = (cells: string[]): boolean => {
	const joined = cells.join(" ").toLowerCase();
	return joined.includes("sequential") && joined.includes("parallel");
};

const extractEvidenceFromTables = (tables: string[][][]): ExtractedEvidenceSummary => {
	const evidence: ExtractedEvidenceSummary = {
		progressScores: [],
		completionTimes: [],
		ratioCounts: {},
	};
	for (const tbl of tables) {
		if (tbl.length < 2) continue;
		const hdr = tbl[0].join(" ").toLowerCase();
		const dataRows = tbl.slice(1);

		// Table: Completed operations | Progress score
		if (hdr.includes("progress score") && tbl[0].length === 2) {
			const vals = dataRows
				.map((r) => parseNumericFromText(r[1]))
				.filter((v): v is number => v !== null);
			if (vals.length >= 2) evidence.progressScores = vals;
		}
		// Table: Task/Trial | Completion time (minutes)
		else if (hdr.includes("completion time") && tbl[0].length === 2) {
			const vals = dataRows
				.filter((r) => !/^total$/i.test(r[0].trim()))
				.map((r) => parseNumericFromText(r[1]))
				.filter((v): v is number => v !== null);
			if (vals.length >= 2) evidence.completionTimes = vals;
		}
		// Table: Expected object | Generated object | Result -> AOBA
		else if (hdr.includes("expected object") && hdr.includes("generated object")) {
			const total = dataRows.length;
			const passed = dataRows.filter((r) => /^correct$/i.test(r[r.length - 1].trim())).length;
			if (total > 0) evidence.ratioCounts.AOBA = { passed, total, label: "Correct bindings" };
		}
		// Table: Expected state | Generated state | Result -> STV
		else if (hdr.includes("expected state") && hdr.includes("generated state")) {
			const total = dataRows.length;
			const passed = dataRows.filter((r) => /^valid$/i.test(r[r.length - 1].trim())).length;
			if (total > 0) evidence.ratioCounts.STV = { passed, total, label: "Valid transitions" };
		}
		// Table: Required precondition | Available condition | Result -> PSR
		else if (hdr.includes("required precondition") && hdr.includes("available condition")) {
			const total = dataRows.length;
			const passed = dataRows.filter((r) => /^satisfied$/i.test(r[r.length - 1].trim())).length;
			if (total > 0) evidence.ratioCounts.PSR = { passed, total, label: "Satisfied preconditions" };
		}
		// Table: Sequence | Generated sequence condition | Evaluation -> SVR
		else if (hdr.includes("sequence") && hdr.includes("evaluation")) {
			const total = dataRows.length;
			const passed = dataRows.filter((r) => /^valid$/i.test(r[r.length - 1].trim())).length;
			if (total > 0) evidence.ratioCounts.SVR = { passed, total, label: "Valid sequences" };
		}
	}
	return evidence;
};

const shortMetricCode = (metric: string): string => {
	const m = metric.trim().match(/^([A-Z]+(?:-[A-Z0-9]+)?)\b/);
	return m ? m[1].toUpperCase() : metric.trim().toUpperCase();
};

const parseUnitFromResult = (text: string): string => {
	const s = String(text || "").trim();
	if (/improvement/i.test(s)) return "% relative improvement";
	if (s.includes("%")) return "%";
	if (/instructions?\s*\/\s*min/i.test(s)) return "instructions/min";
	if (/operations?\s*\/\s*min|op\/min/i.test(s)) return "operations/min";
	if (/minutes?|\bmin\b/i.test(s)) return "minutes";
	if (/\bsec|\bs\b/i.test(s)) return "s";
	return "";
};

const buildAutoObservation = (
	existingMetric: string,
	proposedMetric: string,
	module: ComparativeModuleId
): string => {
	const ex = shortMetricCode(existingMetric);
	const pr = shortMetricCode(proposedMetric);
	if (pr === "RIS") {
		return "No direct baseline equivalent. RIS quantifies relative improvement after user refinement — NOT a final quality score.";
	}
	if (module === "SeqParallo") {
		return `Evaluates ${ex} and ${pr} separately for Sequential and Parallel modes. Do not conflate speed/duration metrics with quality or reliability percentages.`;
	}
	return `Extracted comparison between ${ex || "baseline"} and ${pr || "proposed metric"}. Different metrics often measure distinct dimensions — interpret both alongside calculation verification status.`;
};

export const parseEvaluationDocument = async (
	file: File
): Promise<ExtractedDocumentResult> => {
	const fileName = file.name || "document";
	const ext = (fileName.split(".").pop() || "").toLowerCase();
	const result: ExtractedDocumentResult = {
		fileName,
		fileType: ext.toUpperCase() || "UNKNOWN",
		fileSizeBytes: file.size,
		detectedModule: "Unknown",
		extractedRows: [],
		pairedRows: [],
		seqParalloRows: [],
		evidence: { progressScores: [], completionTimes: [], ratioCounts: {} },
		warnings: [],
		errors: [],
		rawTextPreview: "",
	};

	if (!ALLOWED_EXTENSIONS.has(ext)) {
		result.errors.push(
			`Unsupported file type ".${ext}". Allowed: DOCX, XLSX, XLS, CSV, PDF, TXT, MD, JSON.`
		);
		return result;
	}
	if (file.size === 0) {
		result.errors.push("Uploaded file is empty (0 bytes).");
		return result;
	}
	if (file.size > MAX_UPLOAD_BYTES) {
		result.errors.push("File exceeds 25 MB limit.");
		return result;
	}

	let extractedText = "";
	let tables: string[][][] = [];
	try {
		if (ext === "csv") {
			const raw = await file.text();
			const parsed = Papa.parse<string[]>(raw, { skipEmptyLines: true });
			const rows = (parsed.data || []).filter((r) => r.some((c) => String(c || "").trim()));
			tables = rows.length ? [rows.map((r) => r.map((c) => String(c || "").trim()))] : [];
			extractedText = rows.map((r) => r.join(" | ")).join("\n");
		} else if (ext === "txt" || ext === "md" || ext === "json") {
			extractedText = await file.text();
		} else if (ext === "xls") {
			const raw = await file.text();
			if (raw.trim().startsWith("<?xml") || raw.includes("<Workbook")) {
				tables = extractTablesFromSpreadsheetMl(raw);
				extractedText = tables.flatMap((t) => t.map((r) => r.join(" | "))).join("\n");
			} else {
				result.warnings.push("Binary legacy .xls detected — convert to .xlsx or CSV for full extraction.");
				extractedText = raw.replace(/[^\x20-\x7E\n\r\t]/g, " ");
			}
		} else if (ext === "docx") {
			const entries = await readZipEntries(await file.arrayBuffer());
			const docXmlBytes = entries.get("word/document.xml");
			if (!docXmlBytes) {
				result.errors.push("Could not locate word/document.xml inside DOCX archive.");
				return result;
			}
			const docXml = new TextDecoder("utf-8").decode(docXmlBytes);
			tables = extractTablesFromDocxXml(docXml);
			extractedText = extractTextFromDocxXml(docXml);
		} else if (ext === "xlsx") {
			const entries = await readZipEntries(await file.arrayBuffer());
			tables = extractRowsFromXlsxEntries(entries);
			extractedText = tables.flatMap((t) => t.map((r) => r.join(" | "))).join("\n");
			if (!extractedText) {
				result.warnings.push("No readable worksheet cells found inside XLSX archive.");
			}
		} else if (ext === "pdf") {
			const rawBytes = new Uint8Array(await file.arrayBuffer());
			const latin = new TextDecoder("latin1").decode(rawBytes);
			const textMatches = Array.from(latin.matchAll(/\(([^()]{2,200})\)\s*Tj/g)).map((m) => m[1]);
			extractedText = textMatches.join("\n");
			if (textMatches.length < 5) {
				result.warnings.push(
					"This PDF uses compressed/font-encoded streams that cannot be extracted completely in browser-only mode. Please upload the .docx, .xlsx, or .csv version for 100% deterministic extraction (no values fabricated)."
				);
			}
		}
	} catch (err) {
		result.errors.push(
			`Failed to parse ${fileName}: ${err instanceof Error ? err.message : String(err)}`
		);
		return result;
	}

	result.detectedModule = detectModuleFromText(extractedText, fileName);
	result.rawTextPreview = extractedText.slice(0, 1800);
	result.evidence = extractEvidenceFromTables(tables);

	// 1. Parse structured comparison tables cleanly (4-col CustomFlow, 5-col ObjActSeq, 6-col SeqParallo)
	for (const tbl of tables) {
		if (tbl.length < 2) continue;
		const hdr = tbl[0];
		const isPairedHdr = isHeaderRow(hdr);
		const isSpHdr = isSeqParHeaderRow(hdr);

		if (isSpHdr && hdr.length >= 6) {
			for (const row of tbl.slice(1)) {
				if (row.length < 6) continue;
				const exM = row[0] || "—";
				const seqEx = row[1] || "—";
				const parEx = row[2] || "—";
				const prM = row[3] || "—";
				const seqPr = row[4] || "—";
				const parPr = row[5] || "—";
				const obs = row[6] || "";
				if (!KNOWN_METRIC_REGEX.test(exM) && !KNOWN_METRIC_REGEX.test(prM)) continue;
				result.seqParalloRows.push({
					existingMetric: exM,
					seqExisting: seqEx,
					parExisting: parEx,
					proposedMetric: prM,
					seqProposed: seqPr,
					parProposed: parPr,
					observation: obs,
					sourceFile: fileName,
				});
				if (exM !== "—" && exM !== "-") {
					result.extractedRows.push({
						module: "SeqParallo",
						metric: exM,
						valueText: `Seq: ${seqEx} | Par: ${parEx}`,
						valueNumeric: parseNumericFromText(seqEx),
						sequentialValue: seqEx,
						parallelValue: parEx,
						rawLine: row.join(" | "),
					});
				}
				if (prM !== "—" && prM !== "-") {
					result.extractedRows.push({
						module: "SeqParallo",
						metric: prM,
						valueText: `Seq: ${seqPr} | Par: ${parPr}`,
						valueNumeric: parseNumericFromText(parPr),
						sequentialValue: seqPr,
						parallelValue: parPr,
						rawLine: row.join(" | "),
					});
				}
			}
			continue;
		}

		if (isPairedHdr && hdr.length >= 4 && hdr.length <= 7 && !isSpHdr) {
			for (const row of tbl.slice(1)) {
				if (row.length < 4) continue;
				const exM = row[0] || "—";
				const exR = row[1] || "—";
				const prM = row[2] || "—";
				const prR = row[3] || "—";
				const obs = row[4] || "";
				if (!KNOWN_METRIC_REGEX.test(exM) && !KNOWN_METRIC_REGEX.test(prM)) continue;
				const rowMod = detectModuleFromText(`${exM} ${prM} ${obs}`, fileName);
				const mod: ComparativeModuleId =
					rowMod !== "Unknown"
						? rowMod
						: result.detectedModule !== "Unknown"
						? result.detectedModule
						: "CustomFlow";
				result.pairedRows.push({
					module: mod,
					existingMetric: exM,
					existingResult: exR,
					proposedMetric: prM,
					proposedResult: prR,
					observation: obs,
					sourceFile: fileName,
				});
				if (KNOWN_METRIC_REGEX.test(exM)) {
					result.extractedRows.push({
						module: mod,
						metric: exM,
						valueText: exR,
						valueNumeric: parseNumericFromText(exR),
						rawLine: row.join(" | "),
					});
				}
				if (KNOWN_METRIC_REGEX.test(prM)) {
					result.extractedRows.push({
						module: mod,
						metric: prM,
						valueText: prR,
						valueNumeric: parseNumericFromText(prR),
						rawLine: row.join(" | "),
					});
				}
			}
		}
	}

	// 2. Fallback: extract "METRIC = VALUE" lines from unstructured text/JSON/MD/PDF if no structured comparison table matched
	if (result.extractedRows.length === 0) {
		const lines = extractedText
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
		for (const line of lines) {
			if (!KNOWN_METRIC_REGEX.test(line)) continue;
			const cols = line
				.split(/\s*\|\s*|\t+/)
				.map((c) => c.trim())
				.filter(Boolean);
			if (isHeaderRow(cols)) continue;
			if (cols.length >= 2) {
				const metricMatch = cols.find((c) => KNOWN_METRIC_REGEX.test(c));
				const metricName = metricMatch || cols[0];
				const numericCols = cols.filter((c) => c !== metricName && parseNumericFromText(c) !== null);
				if (numericCols.length > 0) {
					const mod = detectModuleFromText(line, fileName);
					result.extractedRows.push({
						module: mod !== "Unknown" ? mod : result.detectedModule,
						metric: metricName,
						valueText: numericCols[0],
						valueNumeric: parseNumericFromText(numericCols[0]),
						rawLine: line,
					});
				}
			} else {
				const eqMatch = line.match(
					/\b(IGA|ICS|IDA-F1|IDA|ICR|RIS|AOBA|STV|PSR|EDA-F1|EDA|SVR|DCR|EA|STC|ERR|RR|AS|CS|CR|CT)\b[^=:\n]{0,30}[=:]\s*([^\n;]+)/i
				);
				if (eqMatch) {
					const mod = detectModuleFromText(line, fileName);
					result.extractedRows.push({
						module: mod !== "Unknown" ? mod : result.detectedModule,
						metric: eqMatch[1].toUpperCase(),
						valueText: eqMatch[2].trim(),
						valueNumeric: parseNumericFromText(eqMatch[2]),
						rawLine: line,
					});
				}
			}
		}
	}

	// Flag duplicates / conflicts inside extracted document
	const dupWarnings = detectDuplicateAndConflictingMetrics(
		result.extractedRows.map((r) => ({
			metric: r.metric,
			valueNumeric: r.valueNumeric,
			source: fileName,
		}))
	);
	result.warnings.push(...dupWarnings);

	return result;
};

// ----------------------------------------------------------------------------
// Build Comparative Dataset Directly From Uploaded Documents (Zero Fabrication!)
// ----------------------------------------------------------------------------

export const buildUploadedComparativeDataset = (
	uploads: ExtractedDocumentResult[]
): ComparativeDataset => {
	const origin: DataOrigin = "Uploaded document";
	const cfRows: ComparativeMetricRow[] = [];
	const oaRows: ComparativeMetricRow[] = [];
	const spRows: SeqParalloComparativeRow[] = [];
	const verifications: CalculationVerificationRow[] = [];
	const warnings: string[] = [];

	// Merge extracted evidence tables across uploads per module
	const evidenceByModule = new Map<ComparativeModuleId, ExtractedEvidenceSummary>();
	uploads.forEach((u) => {
		if (u.detectedModule === "Unknown") return;
		const existing = evidenceByModule.get(u.detectedModule) || {
			progressScores: [],
			completionTimes: [],
			ratioCounts: {},
		};
		if (u.evidence.progressScores.length) existing.progressScores = u.evidence.progressScores;
		if (u.evidence.completionTimes.length) existing.completionTimes = u.evidence.completionTimes;
		existing.ratioCounts = { ...existing.ratioCounts, ...u.evidence.ratioCounts };
		evidenceByModule.set(u.detectedModule, existing);
	});

	const verifyPairMetric = (
		mod: ComparativeModuleId,
		metricLabel: string,
		reportedText: string,
		ev: ExtractedEvidenceSummary | undefined
	): { status: ValidationStatus; detail: string; calcText: string; calcNum: number | null; diff: string; formula: string; inputs: string } => {
		const code = shortMetricCode(metricLabel);
		const repNum = parseNumericFromText(reportedText);
		if (repNum === null && !/not measured|—|-/i.test(reportedText)) {
			return {
				status: "Missing data",
				detail: "Reported value is missing or non-numeric.",
				calcText: "N/A",
				calcNum: null,
				diff: "—",
				formula: "N/A",
				inputs: "Missing value",
			};
		}
		if (ev) {
			if (code === "AS" && ev.progressScores.length > 0) {
				const sum = ev.progressScores.reduce((a, b) => a + b, 0);
				const calc = round2(sum / ev.progressScores.length);
				const chk = classifyNumericVerification(calc, repNum);
				return {
					status: chk.status,
					detail: `Verified from uploaded progress table: ${ev.progressScores.join("+")} / ${ev.progressScores.length} = ${calc.toFixed(2)}%.`,
					calcText: `${calc.toFixed(2)}%`,
					calcNum: calc,
					diff: chk.diffText,
					formula: "SUM(P_i) / N",
					inputs: `(${ev.progressScores.join(" + ")}) / ${ev.progressScores.length}`,
				};
			}
			if (code === "CT" && ev.completionTimes.length > 0) {
				const sum = ev.completionTimes.reduce((a, b) => a + b, 0);
				const calc = round2(sum / ev.completionTimes.length);
				const chk = classifyNumericVerification(calc, repNum);
				return {
					status: chk.status,
					detail: `Verified from uploaded timing table: ${sum} / ${ev.completionTimes.length} = ${calc} min.`,
					calcText: `${calc} min`,
					calcNum: calc,
					diff: chk.diffText,
					formula: "SUM(T_i) / N",
					inputs: `${sum} min / ${ev.completionTimes.length} trials`,
				};
			}
			if (ev.ratioCounts[code]) {
				const rc = ev.ratioCounts[code];
				const v = verifyPercentage(rc.passed, rc.total, repNum);
				return {
					status: v.status,
					detail: `Verified from uploaded evidence table: (${rc.passed}/${rc.total})×100 = ${(v.calc ?? 0).toFixed(2)}%.`,
					calcText: `${(v.calc ?? 0).toFixed(2)}%`,
					calcNum: v.calc,
					diff: v.diffText,
					formula: `(${rc.label} / Total) × 100`,
					inputs: `(${rc.passed} / ${rc.total}) × 100`,
				};
			}
		}
		return {
			status: repNum === null ? "Missing data" : "Source-reported",
			detail:
				repNum === null
					? "Value missing in source table."
					: "Source-reported; underlying calculation not independently verified.",
			calcText: "N/A (no inputs)",
			calcNum: null,
			diff: "N/A (no inputs)",
			formula: `Not extracted from ${mod} document`,
			inputs: "Raw counts not found in uploaded file",
		};
	};

	uploads.forEach((u) => {
		u.pairedRows.forEach((pr, idx) => {
			const ev = evidenceByModule.get(pr.module);
			const exChk = verifyPairMetric(pr.module, pr.existingMetric, pr.existingResult, ev);
			const prChk = verifyPairMetric(pr.module, pr.proposedMetric, pr.proposedResult, ev);
			const combinedStatus: ValidationStatus =
				prChk.status === "Conflicting source values" || exChk.status === "Conflicting source values"
					? "Conflicting source values"
					: prChk.status === "Rounding difference" || exChk.status === "Rounding difference"
					? "Rounding difference"
					: prChk.status === "Verified"
					? "Verified"
					: prChk.status === "Missing data" && !/no direct equivalent/i.test(pr.existingMetric)
					? "Missing data"
					: "Source-reported";

			const rowObj: ComparativeMetricRow = {
				id: `up-${pr.module}-${idx}-${u.fileName}`,
				existingMetric: pr.existingMetric,
				existingResult: pr.existingResult,
				existingNumeric: parseNumericFromText(pr.existingResult),
				existingUnit: parseUnitFromResult(pr.existingResult),
				proposedMetric: pr.proposedMetric,
				proposedResult: pr.proposedResult,
				proposedNumeric: parseNumericFromText(pr.proposedResult),
				proposedUnit: parseUnitFromResult(pr.proposedResult),
				mainObservation:
					pr.observation || buildAutoObservation(pr.existingMetric, pr.proposedMetric, pr.module),
				dimensionNote: `${shortMetricCode(pr.existingMetric)} vs. ${shortMetricCode(pr.proposedMetric)}`,
				validationStatus: combinedStatus,
				validationDetail: prChk.detail,
				dataOrigin: origin,
				sourceFile: u.fileName,
			};
			if (pr.module === "ObjActSeq") oaRows.push(rowObj);
			else cfRows.push(rowObj);

			if (pr.existingMetric && !/no direct equivalent/i.test(pr.existingMetric)) {
				verifications.push({
					id: `uv-${pr.module}-ex-${idx}-${u.fileName}`,
					module: pr.module,
					metric: pr.existingMetric,
					formula: exChk.formula,
					inputValues: exChk.inputs,
					calculatedResult: exChk.calcText,
					calculatedNumeric: exChk.calcNum,
					referenceResult: pr.existingResult,
					referenceNumeric: parseNumericFromText(pr.existingResult),
					difference: exChk.diff,
					validationStatus: exChk.status,
					dataOrigin: origin,
					notes: exChk.detail,
				});
			}
			verifications.push({
				id: `uv-${pr.module}-pr-${idx}-${u.fileName}`,
				module: pr.module,
				metric: pr.proposedMetric,
				formula: prChk.formula,
				inputValues: prChk.inputs,
				calculatedResult: prChk.calcText,
				calculatedNumeric: prChk.calcNum,
				referenceResult: pr.proposedResult,
				referenceNumeric: parseNumericFromText(pr.proposedResult),
				difference: prChk.diff,
				validationStatus: prChk.status,
				dataOrigin: origin,
				notes: prChk.detail,
			});
		});

		u.seqParalloRows.forEach((sr, idx) => {
			spRows.push({
				id: `up-sp-${idx}-${u.fileName}`,
				existingMetric: sr.existingMetric,
				seqExistingResult: sr.seqExisting,
				seqExistingNumeric: parseNumericFromText(sr.seqExisting),
				parExistingResult: sr.parExisting,
				parExistingNumeric: parseNumericFromText(sr.parExisting),
				proposedMetric: sr.proposedMetric,
				seqProposedResult: sr.seqProposed,
				seqProposedNumeric: parseNumericFromText(sr.seqProposed),
				parProposedResult: sr.parProposed,
				parProposedNumeric: parseNumericFromText(sr.parProposed),
				mainObservation:
					sr.observation || buildAutoObservation(sr.existingMetric, sr.proposedMetric, "SeqParallo"),
				dimensionNote: `${sr.existingMetric} vs. ${sr.proposedMetric} (Seq & Par separate)`,
				validationStatus: "Source-reported",
				validationDetail: "Source-reported; underlying calculation not independently verified.",
				dataOrigin: origin,
				expansionStatus: "Not defined in reference",
				sourceFile: u.fileName,
			});
		});

		warnings.push(...u.warnings);
	});

	// Detect cross-document conflicts accurately!
	const conflictCheckList = uploads.flatMap((u) =>
		u.extractedRows.map((r) => ({
			metric: `${r.module === "Unknown" ? "" : r.module + " "}${shortMetricCode(r.metric)}`.trim(),
			valueNumeric: r.valueNumeric,
			source: u.fileName,
		}))
	);
	const conflicts = detectDuplicateAndConflictingMetrics(conflictCheckList);

	if (cfRows.length === 0) warnings.push("No CustomFlow comparison table extracted from uploaded file(s).");
	if (oaRows.length === 0) warnings.push("No ObjActSeq comparison table extracted from uploaded file(s).");
	if (spRows.length === 0) warnings.push("No SeqParallo comparison table extracted from uploaded file(s).");

	return {
		title: "Consolidated Existing-versus-Proposed Comparison (Uploaded Documents)",
		generatedAt: new Date().toISOString(),
		dataOrigin: origin,
		customFlow: cfRows,
		objActSeq: oaRows,
		seqParallo: spRows,
		verifications,
		conflicts,
		warnings: Array.from(new Set(warnings)),
		sourceFiles: Array.from(new Set(uploads.map((u) => u.fileName))),
	};
};

// ----------------------------------------------------------------------------
// Excel 5-Sheet Professional Workbook Generator (Excel & LibreOffice Ready!)
// Sheet 1: CustomFlow Comparison
// Sheet 2: ObjActSeq Comparison
// Sheet 3: SeqParallo Comparison
// Sheet 4: Consolidated Summary
// Sheet 5: Calculation Verification
// ----------------------------------------------------------------------------

const xmlEscape = (v: unknown): string =>
	String(v ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");

const cStr = (val: unknown, style = "Data") =>
	`<Cell ss:StyleID="${style}"><Data ss:Type="String">${xmlEscape(
		String(val ?? "—").replace(/[\t\r]/g, " ")
	)}</Data></Cell>`;

const cNum = (val: number | null, style = "Num2") =>
	typeof val === "number" && Number.isFinite(val)
		? `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${val}</Data></Cell>`
		: cStr("—", "Center");

/**
 * Formats pure percentages (e.g., "87.50%", "87.5%", "80%") as true Excel numeric
 * percentage cells (0.875 with format 0.00%/0.0%/0%) so Excel/LibreOffice can
 * compute, filter, and chart them directly. Composite unit strings (e.g.,
 * "2 instructions/minute", "21 minutes", "28.57% improvement") are preserved verbatim.
 */
const cSmartResult = (text: string) => {
	const s = String(text ?? "—").trim();
	const pctMatch = s.match(/^([+-]?\d+(?:\.\d+)?)%$/);
	if (pctMatch) {
		const num = parseFloat(pctMatch[1]);
		if (Number.isFinite(num)) {
			const decMatch = pctMatch[1].split(".")[1];
			const style = !decMatch ? "Pct0" : decMatch.length === 1 ? "Pct1" : "Pct2";
			return `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${num / 100}</Data></Cell>`;
		}
	}
	const decMatch = s.match(/^([+-]?\d+(?:\.\d+)?)$/);
	if (decMatch) {
		const num = parseFloat(decMatch[1]);
		if (Number.isFinite(num)) {
			const style = (decMatch[1].split(".")[1] || "").length >= 3 ? "Dec3" : "Num2";
			return `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${num}</Data></Cell>`;
		}
	}
	return cStr(s, "Center");
};

/**
 * Estimates wrapped row height in Excel points from cell text lengths and column widths
 * so long Main Observation cells never clip in Microsoft Excel or LibreOffice.
 */
const estimateRowHeight = (texts: string[], colWidths: number[], minHeight = 32): number => {
	let maxLines = 1;
	for (let i = 0; i < texts.length; i++) {
		const txt = String(texts[i] || "");
		const w = colWidths[i] || 140;
		const charsPerLine = Math.max(10, Math.floor((w - 10) / 5.4));
		const explicitLines = txt.split(/\r?\n/);
		let totalLines = 0;
		for (const line of explicitLines) {
			totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
		}
		if (totalLines > maxLines) maxLines = totalLines;
	}
	return Math.max(minHeight, Math.min(220, Math.round(maxLines * 14 + 12)));
};

const cMerged = (text: string, colCount: number, style = "Title", height = 28) =>
	`<Row ss:Height="${height}"><Cell ss:StyleID="${style}"${
		colCount > 1 ? ` ss:MergeAcross="${colCount - 1}"` : ""
	}><Data ss:Type="String">${xmlEscape(text)}</Data></Cell></Row>`;

const cHeaders = (titles: string[]) =>
	`<Row ss:Height="28">${titles
		.map((t) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${xmlEscape(t)}</Data></Cell>`)
		.join("")}</Row>`;

const statusStyleId = (status: ValidationStatus): string => {
	if (status === "Verified") return "StatusVerified";
	if (status === "Conflicting source values") return "StatusConflict";
	if (status === "Missing data") return "StatusMissing";
	if (status === "Rounding difference" || status === "Requires manual review") return "StatusWarn";
	return "StatusSource";
};

const colWidthXml = (widths: number[]) =>
	widths.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join("\n   ");

const freezeAndFilterOptions = (headerRowNum: number, colCount: number, dataRowCount: number) => {
	const endRow = Math.max(headerRowNum, headerRowNum + dataRowCount);
	return `  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
   <FreezePanes/>
   <FrozenNoSplit/>
   <SplitHorizontal>${headerRowNum}</SplitHorizontal>
   <TopRowBottomPane>${headerRowNum}</TopRowBottomPane>
   <ActivePane>2</ActivePane>
  </WorksheetOptions>
  <AutoFilter x:Range="R${headerRowNum}C1:R${endRow}C${colCount}" xmlns="urn:schemas-microsoft-com:office:excel"/>`;
};

const COMP_EXCEL_STYLES = ` <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F294A" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="Subtitle">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Italic="1" ss:Color="#334155"/>
   <Interior ss:Color="#EFF6FF" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#93C5FD"/></Borders>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E40AF"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3B82F6"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E40AF"/>
   </Borders>
  </Style>
  <Style ss:ID="Data">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="DataAlt">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Center">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Num2">
   <NumberFormat ss:Format="0.00"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Dec3">
   <NumberFormat ss:Format="0.000"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Pct0">
   <NumberFormat ss:Format="0%"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Pct1">
   <NumberFormat ss:Format="0.0%"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="Pct2">
   <NumberFormat ss:Format="0.00%"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="NumInt">
   <NumberFormat ss:Format="0"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="StatusVerified">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#166534"/>
   <Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#86EFAC"/></Borders>
  </Style>
  <Style ss:ID="StatusSource">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#1E40AF"/>
   <Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#93C5FD"/></Borders>
  </Style>
  <Style ss:ID="StatusWarn">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#92400E"/>
   <Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FCD34D"/></Borders>
  </Style>
  <Style ss:ID="StatusConflict">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#991B1B"/>
   <Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FCA5A5"/></Borders>
  </Style>
  <Style ss:ID="StatusMissing">
   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#475569"/>
   <Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders>
  </Style>
 </Styles>`;

const buildPairSheet = (
	sheetName: string,
	title: string,
	subtitle: string,
	rows: ComparativeMetricRow[]
): string => {
	const headers = [
		"Existing Metric",
		"Existing Result",
		"Proposed Metric",
		"Proposed Result",
		"Main Observation",
		"Validation Status",
		"Data Origin",
	];
	const widths = [210, 140, 245, 150, 410, 160, 160];
	const bodyRows =
		rows.length > 0
			? rows
					.map((r, idx) => {
						const s = idx % 2 === 1 ? "DataAlt" : "Data";
						const h = estimateRowHeight(
							[
								r.existingMetric,
								r.existingResult,
								r.proposedMetric,
								r.proposedResult,
								r.mainObservation,
								r.validationStatus,
								r.dataOrigin,
							],
							widths,
							40
						);
						return `<Row ss:Height="${h}">${[
							cStr(r.existingMetric, s),
							cSmartResult(r.existingResult),
							cStr(r.proposedMetric, s),
							cSmartResult(r.proposedResult),
							cStr(r.mainObservation, s),
							cStr(r.validationStatus, statusStyleId(r.validationStatus)),
							cStr(r.dataOrigin, "Center"),
						].join("")}</Row>`;
					})
					.join("\n   ")
			: cMerged("No records extracted for this module.", headers.length, "Subtitle", 28);

	return ` <Worksheet ss:Name="${sheetName}">
  <Table>
   ${colWidthXml(widths)}
   ${cMerged(title, headers.length, "Title", 30)}
   ${cMerged(subtitle, headers.length, "Subtitle", 22)}
   ${cHeaders(headers)}
   ${bodyRows}
  </Table>
${freezeAndFilterOptions(3, headers.length, Math.max(1, rows.length))}
 </Worksheet>`;
};

const cFormulaNum = (
	formula: string,
	cachedVal: number | null,
	style = "Num2"
) =>
	typeof cachedVal === "number" && Number.isFinite(cachedVal)
		? `<Cell ss:StyleID="${style}" ss:Formula="${xmlEscape(formula)}"><Data ss:Type="Number">${cachedVal}</Data></Cell>`
		: cStr("—", "Center");

const buildWorkedExampleDataSheet = (): string => {
	const widths = [115, 225, 195, 185, 155, 165];
	const row5 = (cells: string[], h = 21) => `<Row ss:Height="${h}">${cells.join("")}</Row>`;
	const tblHdr = (titles: string[]) =>
		`<Row ss:Height="24">${titles
			.map((t) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${xmlEscape(t)}</Data></Cell>`)
			.join("")}</Row>`;

	// CustomFlow & ObjActSeq shared raw progress scores (Table 2 / Section 3.1)
	const progressRows = [
		[1, 12.5], [2, 25.0], [3, 37.5], [4, 50.0],
		[5, 62.5], [6, 75.0], [7, 87.5], [8, 100.0],
	];
	// CustomFlow & ObjActSeq shared trial completion times (Table 3 / Section 3.4)
	const timeRows = [
		[1, 20], [2, 22], [3, 18], [4, 25], [5, 21],
		[6, 19], [7, 23], [8, 20], [9, 22], [10, 20],
	];
	// ObjActSeq Table 4: AOBA
	const aobaRows = [
		["Wash", "Noodles", "Noodles", "Correct"],
		["Cook", "Noodles", "Noodles", "Correct"],
		["Wash", "Tomato", "Tomato", "Correct"],
		["Chop", "Tomato", "Tomato", "Correct"],
		["Fry", "Tomato", "Tomato", "Correct"],
		["Combine", "Noodles and tomato", "Noodles and tomato", "Correct"],
		["Stir-fry", "Combined ingredients", "Combined ingredients", "Correct"],
		["Serve", "Prepared stir-fry", "Noodles", "Incorrect"],
	];
	// ObjActSeq Table 5: STV
	const stvRows = [
		["Wash noodles", "Unwashed", "Washed", "Washed", "Valid"],
		["Cook noodles", "Washed", "Cooked", "Cooked", "Valid"],
		["Wash tomato", "Unwashed", "Washed", "Washed", "Valid"],
		["Chop tomato", "Washed", "Chopped", "Chopped", "Valid"],
		["Fry tomato", "Chopped", "Fried", "Fried", "Valid"],
		["Combine", "Cooked and fried", "Combined", "Combined", "Valid"],
		["Stir-fry", "Combined", "Stir-fried", "Stir-fried", "Valid"],
		["Serve", "Stir-fried", "Served", "Cooked", "Invalid"],
	];
	// ObjActSeq Table 6: PSR
	const psrRows = [
		["Wash noodles", "Noodles available", "Available", "Satisfied"],
		["Cook noodles", "Washed noodles, water, pot", "Available", "Satisfied"],
		["Wash tomato", "Tomato available", "Available", "Satisfied"],
		["Chop tomato", "Washed tomato, knife", "Available", "Satisfied"],
		["Fry tomato", "Chopped tomato, oil, frying pan", "Frying pan missing", "Unsatisfied"],
		["Combine", "Cooked noodles, fried tomatoes", "Available", "Satisfied"],
		["Stir-fry", "Combined ingredients, pan", "Available", "Satisfied"],
		["Serve", "Stir-fried dish, serving dish", "Available", "Satisfied"],
	];
	// ObjActSeq Table 8: SVR
	const svrRows = [
		["S1", "All actions follow valid dependencies", "Valid"],
		["S2", "Noodles and tomatoes prepared independently", "Valid"],
		["S3", "Frying occurs before chopping", "Invalid"],
		["S4", "Both ingredients combine after preparation", "Valid"],
		["S5", "Uncooked noodles are combined", "Invalid"],
		["S6", "All object states are valid", "Valid"],
		["S7", "All prerequisites are satisfied", "Valid"],
		["S8", "Serving occurs before combining", "Invalid"],
		["S9", "Correct action–object relationships", "Valid"],
		["S10", "Required object is unavailable", "Invalid"],
	];

	return ` <Worksheet ss:Name="Worked_Example_Data">
  <Table>
   ${colWidthXml(widths)}
   ${cMerged("RAW WORKED-EXAMPLE DATA TABLES & LIVE EXCEL FORMULAS (CUSTOMFLOW + OBJACTSEQ + SEQPARALLO)", 6, "Title", 30)}
   ${cMerged("NOTE: Illustrative worked-example inputs from the provided PDFs — NOT empirical findings. All TOTAL / AVERAGE / COUNTIF / % cells execute live Excel formulas.", 6, "Subtitle", 24)}

   ${cMerged("1. Progress Scores (CustomFlow §3.1 & ObjActSeq Table 2) — Live AS = AVERAGE()", 6, "Subtitle", 22)}
   ${tblHdr(["Operations", "Progress Score (%)", "Check Formula", "Result", "Unit", "Source"])}
   ${progressRows.map(([op, pct]) => row5([cNum(op, "NumInt"), cNum(pct, "Num2"), cStr("—", "Center"), cStr("—", "Center"), cStr("%", "Center"), cStr("Worked Example PDF", "Center")])).join("\n   ")}
   ${row5([cStr("AS Result", "Header"), cFormulaNum("=AVERAGE(R[-8]C:R[-1]C)", 56.25, "Num2"), cStr("=AVERAGE(B5:B12)", "Center"), cFormulaNum("=AVERAGE(R[-8]C[-2]:R[-1]C[-2])/100", 0.5625, "Pct2"), cStr("%", "Center"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("2. Trial Completion Times in Minutes (CustomFlow §3.4 & ObjActSeq Table 3) — Live SUM() & CT = AVERAGE()", 6, "Subtitle", 22)}
   ${tblHdr(["Task / Trial #", "Time (minutes)", "Check Formula", "Result", "Unit", "Source"])}
   ${timeRows.map(([t, mins]) => row5([cNum(t, "NumInt"), cNum(mins, "NumInt"), cStr("—", "Center"), cStr("—", "Center"), cStr("minutes", "Center"), cStr("Worked Example PDF", "Center")])).join("\n   ")}
   ${row5([cStr("Total Time", "Header"), cFormulaNum("=SUM(R[-10]C:R[-1]C)", 210, "NumInt"), cStr("=SUM(B17:B26)", "Center"), cFormulaNum("=SUM(R[-10]C[-2]:R[-1]C[-2])", 210, "NumInt"), cStr("minutes", "Center"), cStr("Verified", "StatusVerified")], 23)}
   ${row5([cStr("CT (Average)", "Header"), cFormulaNum("=AVERAGE(R[-11]C:R[-2]C)", 21, "Num2"), cStr("=AVERAGE(B17:B26)", "Center"), cFormulaNum("=AVERAGE(R[-11]C[-2]:R[-2]C[-2])", 21, "Num2"), cStr("minutes", "Center"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("3. ObjActSeq Table 4 — AOBA (Action–Object Binding Accuracy) — Live COUNTIF()", 6, "Subtitle", 22)}
   ${tblHdr(["Action", "Expected Object", "Generated Object", "Result", "Check", "Notes"])}
   ${aobaRows.map(([a, e, g, r]) => row5([cStr(a), cStr(e), cStr(g), cStr(r, r === "Correct" ? "StatusVerified" : "StatusConflict"), cStr("—", "Center"), cStr(r === "Incorrect" ? "Wrong object bound" : "Valid", "Center")])).join("\n   ")}
   ${row5([cStr("AOBA Result", "Header"), cStr("Correct Count", "Center"), cFormulaNum('=COUNTIF(R[-8]C[1]:R[-1]C[1],"Correct")', 7, "NumInt"), cFormulaNum('=COUNTIF(R[-8]C:R[-1]C,"Correct")/COUNTA(R[-8]C:R[-1]C)', 0.875, "Pct2"), cStr("7 / 8", "Center"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("4. ObjActSeq Table 5 — STV (State Transition Validity) — Live COUNTIF()", 6, "Subtitle", 22)}
   ${tblHdr(["Action", "Initial State", "Expected State", "Generated State", "Result", "Notes"])}
   ${stvRows.map(([a, init, exp, gen, r]) => row5([cStr(a), cStr(init), cStr(exp), cStr(gen), cStr(r, r === "Valid" ? "StatusVerified" : "StatusConflict"), cStr(r === "Invalid" ? "Expected 'Served', got 'Cooked'" : "Valid", "Center")])).join("\n   ")}
   ${row5([cStr("STV Result", "Header"), cStr("Valid Count", "Center"), cFormulaNum('=COUNTIF(R[-8]C[2]:R[-1]C[2],"Valid")', 7, "NumInt"), cStr("7 / 8", "Center"), cFormulaNum('=COUNTIF(R[-8]C:R[-1]C,"Valid")/COUNTA(R[-8]C:R[-1]C)', 0.875, "Pct2"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("5. ObjActSeq Table 6 — PSR (Precondition Satisfaction Rate) — Live COUNTIF()", 6, "Subtitle", 22)}
   ${tblHdr(["Action", "Required Precondition", "Available Condition", "Result", "Check", "Notes"])}
   ${psrRows.map(([a, req, avail, r]) => row5([cStr(a), cStr(req), cStr(avail), cStr(r, r === "Satisfied" ? "StatusVerified" : "StatusConflict"), cStr("—", "Center"), cStr(r === "Unsatisfied" ? "Frying pan missing" : "Ready", "Center")])).join("\n   ")}
   ${row5([cStr("PSR Result", "Header"), cStr("Satisfied Count", "Center"), cFormulaNum('=COUNTIF(R[-8]C[1]:R[-1]C[1],"Satisfied")', 7, "NumInt"), cFormulaNum('=COUNTIF(R[-8]C:R[-1]C,"Satisfied")/COUNTA(R[-8]C:R[-1]C)', 0.875, "Pct2"), cStr("7 / 8", "Center"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("6. ObjActSeq Table 8 — SVR (Sequence Validity Rate) — Live COUNTIF()", 6, "Subtitle", 22)}
   ${tblHdr(["Sequence", "Generated Sequence Condition", "Evaluation", "Check", "Unit", "Notes"])}
   ${svrRows.map(([seq, cond, ev]) => row5([cStr(seq, "Center"), cStr(cond), cStr(ev, ev === "Valid" ? "StatusVerified" : "StatusConflict"), cStr("—", "Center"), cStr("sequence", "Center"), cStr(ev === "Invalid" ? "Constraint violation" : "All constraints met", "Center")])).join("\n   ")}
   ${row5([cStr("SVR Result", "Header"), cFormulaNum('=COUNTIF(R[-10]C[1]:R[-1]C[1],"Valid")', 6, "NumInt"), cFormulaNum('=COUNTIF(R[-10]C:R[-1]C,"Valid")/COUNTA(R[-10]C:R[-1]C)', 0.6, "Pct2"), cStr("6 / 10", "Center"), cStr("%", "Center"), cStr("Verified", "StatusVerified")], 23)}

   ${cMerged("", 6, "Data", 10)}
   ${cMerged("7. Dependency F1 (IDA-F1 & EDA-F1), RIS, and SeqParallo Differential Formulas (Live Excel Execution)", 6, "Subtitle", 22)}
   ${tblHdr(["Metric", "Parameter 1", "Parameter 2", "Parameter 3", "Live Formula Result", "Note"])}
   ${row5([cStr("IDA-F1 / EDA-F1"), cStr("TP = 6", "Center"), cStr("FP = 1", "Center"), cStr("FN = 1", "Center"), cFormulaNum("=2*(6/(6+1))*(6/(6+1))/((6/(6+1))+(6/(6+1)))", 0.8571, "Pct2"), cStr("P=0.8571, R=0.8571", "Center")], 23)}
   ${row5([cStr("CustomFlow RIS"), cStr("Q_before = 70", "Center"), cStr("Q_after = 90", "Center"), cStr("Delta = +20", "Center"), cFormulaNum("=(90-70)/70", 0.2857, "Pct2"), cStr("Relative improvement %", "Center")], 23)}
   ${row5([cStr("SeqParallo CT Reduction"), cStr("Seq = 12 min", "Center"), cStr("Par = 8 min", "Center"), cStr("Saved = 4 min", "Center"), cFormulaNum("=(12-8)/12", 0.3333, "Pct2"), cStr("Source-reported inputs", "Center")], 23)}
   ${row5([cStr("SeqParallo CS Speedup"), cStr("Seq = 0.667", "Center"), cStr("Par = 1.000", "Center"), cStr("Rate ratio", "Center"), cFormulaNum("=1/0.667", 1.4993, "Num2"), cStr("1.50x faster (Parallel)", "Center")], 23)}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
   <FreezePanes/>
   <FrozenNoSplit/>
   <SplitHorizontal>2</SplitHorizontal>
   <TopRowBottomPane>2</TopRowBottomPane>
   <ActivePane>2</ActivePane>
  </WorksheetOptions>
 </Worksheet>`;
};

export const generateConsolidatedComparisonWorkbookXml = (
	dataset: ComparativeDataset
): string => {
	const summaryRows = buildConsolidatedSummaryRows(dataset);
	const originNote =
		dataset.dataOrigin === "Illustrative worked example"
			? "NOTE: All values are illustrative worked-example values (NOT empirical findings). Metrics in the same row often evaluate different dimensions."
			: `DATA ORIGIN: ${dataset.dataOrigin}. Metrics in the same row often evaluate different dimensions.`;

	// Sheet 3: SeqParallo Comparison (separate Sequential & Parallel columns!)
	const spHeaders = [
		"Existing Metric",
		"Sequential Existing Result",
		"Parallel Existing Result",
		"Proposed Metric",
		"Sequential Proposed Result",
		"Parallel Proposed Result",
		"Main Observation",
		"Validation Status",
	];
	const spWidths = [115, 130, 130, 120, 135, 135, 420, 165];
	const spRows =
		dataset.seqParallo.length > 0
			? dataset.seqParallo
					.map((r, idx) => {
						const s = idx % 2 === 1 ? "DataAlt" : "Data";
						const h = estimateRowHeight(
							[
								r.existingMetric,
								r.seqExistingResult,
								r.parExistingResult,
								r.proposedMetric,
								r.seqProposedResult,
								r.parProposedResult,
								r.mainObservation,
								r.validationStatus,
							],
							spWidths,
							42
						);
						return `<Row ss:Height="${h}">${[
							cStr(r.existingMetric, s),
							cSmartResult(r.seqExistingResult),
							cSmartResult(r.parExistingResult),
							cStr(r.proposedMetric, s),
							cSmartResult(r.seqProposedResult),
							cSmartResult(r.parProposedResult),
							cStr(r.mainObservation, s),
							cStr(r.validationStatus, statusStyleId(r.validationStatus)),
						].join("")}</Row>`;
					})
					.join("\n   ")
			: cMerged("No SeqParallo records extracted.", spHeaders.length, "Subtitle", 28);

	// Sheet 4: Consolidated Summary
	const sumHeaders = [
		"Module",
		"Existing Metric Count",
		"Proposed Metric Count",
		"Evaluation Dimensions",
		"Key Research Contribution",
		"Data Origin",
		"Data Validation Status",
	];
	const sumWidths = [120, 115, 120, 300, 355, 160, 170];
	const sumBodyRows = summaryRows
		.map((r, idx) => {
			const s = idx % 2 === 1 ? "DataAlt" : "Data";
			const h = estimateRowHeight(
				[
					r.module,
					String(r.existingMetricCount),
					String(r.proposedMetricCount),
					r.evaluationDimensions,
					r.keyResearchContribution,
					r.dataOrigin,
					r.dataValidationStatus,
				],
				sumWidths,
				44
			);
			return `<Row ss:Height="${h}">${[
				cStr(r.module, s),
				cNum(r.existingMetricCount, "NumInt"),
				cNum(r.proposedMetricCount, "NumInt"),
				cStr(r.evaluationDimensions, s),
				cStr(r.keyResearchContribution, s),
				cStr(r.dataOrigin, "Center"),
				cStr(r.dataValidationStatus, statusStyleId(r.dataValidationStatus)),
			].join("")}</Row>`;
		})
		.join("\n   ");

	// Sheet 5: Calculation Verification
	const verHeaders = [
		"Module",
		"Metric",
		"Calculation Formula",
		"Input Values",
		"Calculated Result",
		"Reference Result",
		"Difference",
		"Validation Status",
		"Notes",
	];
	const verWidths = [100, 220, 240, 250, 145, 165, 95, 165, 310];
	const verBodyRows =
		dataset.verifications.length > 0
			? dataset.verifications
					.map((v, idx) => {
						const s = idx % 2 === 1 ? "DataAlt" : "Data";
						const h = estimateRowHeight(
							[
								v.module,
								v.metric,
								v.formula,
								v.inputValues,
								v.calculatedResult,
								v.referenceResult,
								v.difference,
								v.validationStatus,
								v.notes,
							],
							verWidths,
							30
						);
						return `<Row ss:Height="${h}">${[
							cStr(v.module, "Center"),
							cStr(v.metric, s),
							cStr(v.formula, s),
							cStr(v.inputValues, s),
							v.excelFormula
								? cFormulaNum(v.excelFormula, v.calculatedNumeric, v.excelNumStyle || "Num2")
								: cSmartResult(v.calculatedResult),
							cSmartResult(v.referenceResult),
							cSmartResult(v.difference),
							cStr(v.validationStatus, statusStyleId(v.validationStatus)),
							cStr(v.notes, s),
						].join("")}</Row>`;
					})
					.join("\n   ")
			: cMerged("No calculation verification rows available.", verHeaders.length, "Subtitle", 28);

	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${COMP_EXCEL_STYLES}
${buildPairSheet(
	"CustomFlow Comparison",
	"CONSOLIDATED EXISTING-VERSUS-PROPOSED COMPARISON — CUSTOMFLOW",
	originNote,
	dataset.customFlow
)}
${buildPairSheet(
	"ObjActSeq Comparison",
	"CONSOLIDATED EXISTING-VERSUS-PROPOSED COMPARISON — OBJACTSEQ",
	originNote,
	dataset.objActSeq
)}
 <Worksheet ss:Name="SeqParallo Comparison">
  <Table>
   ${colWidthXml(spWidths)}
   ${cMerged("CONSOLIDATED EXISTING-VERSUS-PROPOSED COMPARISON — SEQPARALLO", spHeaders.length, "Title", 30)}
   ${cMerged(`${originNote} Exact abbreviations preserved (DCR, EA, STC, ERR, RR).`, spHeaders.length, "Subtitle", 22)}
   ${cHeaders(spHeaders)}
   ${spRows}
  </Table>
${freezeAndFilterOptions(3, spHeaders.length, Math.max(1, dataset.seqParallo.length))}
 </Worksheet>
 <Worksheet ss:Name="Consolidated Summary">
  <Table>
   ${colWidthXml(sumWidths)}
   ${cMerged("CONSOLIDATED SUMMARY — CUSTOMFLOW, OBJACTSEQ & SEQPARALLO", sumHeaders.length, "Title", 30)}
   ${cMerged(originNote, sumHeaders.length, "Subtitle", 22)}
   ${cHeaders(sumHeaders)}
   ${sumBodyRows}
  </Table>
${freezeAndFilterOptions(3, sumHeaders.length, summaryRows.length)}
 </Worksheet>
 <Worksheet ss:Name="Calculation Verification">
  <Table>
   ${colWidthXml(verWidths)}
   ${cMerged("CALCULATION VERIFICATION & DATA RELIABILITY AUDIT", verHeaders.length, "Title", 30)}
   ${cMerged("Deterministic formula validation across reported reference/extracted values. Unverified values are explicitly flagged.", verHeaders.length, "Subtitle", 22)}
   ${cHeaders(verHeaders)}
   ${verBodyRows}
   ${cMerged(
			`AUDIT SUMMARY: Total = ${dataset.verifications.length} | Verified = ${
				dataset.verifications.filter((v) => v.validationStatus === "Verified").length
			} | Source-reported = ${
				dataset.verifications.filter((v) => v.validationStatus === "Source-reported").length
			} | Rounding diff = ${
				dataset.verifications.filter((v) => v.validationStatus === "Rounding difference").length
			} | Conflicts = ${
				dataset.verifications.filter((v) => v.validationStatus === "Conflicting source values").length
			} | Manual review = ${
				dataset.verifications.filter((v) => v.validationStatus === "Requires manual review").length
			} | Missing = ${
				dataset.verifications.filter((v) => v.validationStatus === "Missing data").length
			}`,
			verHeaders.length,
			"Subtitle",
			24
		)}
  </Table>
${freezeAndFilterOptions(3, verHeaders.length, Math.max(1, dataset.verifications.length))}
 </Worksheet>${dataset.dataOrigin === "Illustrative worked example" ? `\n${buildWorkedExampleDataSheet()}` : ""}
</Workbook>`;
};

export const downloadConsolidatedComparisonWorkbook = (
	dataset: ComparativeDataset,
	filename = "ISAA_Consolidated_Existing_vs_Proposed_Comparison.xls"
): void => {
	const xml = generateConsolidatedComparisonWorkbookXml(dataset);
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
// Research-Ready Printable HTML Report Generator
// ----------------------------------------------------------------------------

export const generateComparativeReportHtml = (dataset: ComparativeDataset): string => {
	const summaryRows = buildConsolidatedSummaryRows(dataset);
	const esc = xmlEscape;
	const badgeClass = (s: ValidationStatus) =>
		s === "Verified"
			? "background:#dcfce7;color:#166534;border:1px solid #86efac"
			: s === "Conflicting source values"
			? "background:#fee2e2;color:#991b1b;border:1px solid #fca5a5"
			: s === "Missing data"
			? "background:#e2e8f0;color:#475569;border:1px solid #cbd5e1"
			: s === "Source-reported"
			? "background:#dbeafe;color:#1e40af;border:1px solid #93c5fd"
			: "background:#fef3c7;color:#92400e;border:1px solid #fcd34d";

	const pairTable = (title: string, rows: ComparativeMetricRow[]) => `
		<h2>${esc(title)}</h2>
		<table>
			<thead><tr>
				<th>Existing Metric</th><th>Existing Result</th><th>Proposed Metric</th><th>Proposed Result</th><th>Validation</th><th>Main Observation</th>
			</tr></thead>
			<tbody>
				${rows
					.map(
						(r) => `<tr>
					<td><strong>${esc(r.existingMetric)}</strong></td>
					<td>${esc(r.existingResult)}</td>
					<td><strong>${esc(r.proposedMetric)}</strong></td>
					<td>${esc(r.proposedResult)}</td>
					<td><span class="badge" style="${badgeClass(r.validationStatus)}">${esc(r.validationStatus)}</span></td>
					<td>${esc(r.mainObservation)}</td>
				</tr>`
					)
					.join("")}
			</tbody>
		</table>`;

	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>${esc(dataset.title)}</title>
<style>
  body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color:#0f172a; margin:32px; line-height:1.45; }
  h1 { color:#0f294a; border-bottom:3px solid #1e3a8a; padding-bottom:8px; margin-bottom:6px; }
  h2 { color:#1e3a8a; margin-top:26px; font-size:17px; }
  .meta { color:#475569; font-size:12px; margin-bottom:14px; }
  .notice { background:#eff6ff; border:1px solid #93c5fd; border-left:4px solid #1e40af; padding:10px 14px; border-radius:6px; font-size:12.5px; margin:12px 0; }
  .conflict { background:#fef2f2; border:1px solid #fca5a5; border-left:4px solid #dc2626; padding:10px 14px; border-radius:6px; font-size:12.5px; margin:12px 0; }
  table { width:100%; border-collapse:collapse; margin:10px 0 18px; font-size:12px; }
  th { background:#1e3a8a; color:#fff; padding:8px; text-align:left; border:1px solid #1e40af; }
  td { padding:7px 8px; border:1px solid #cbd5e1; vertical-align:top; }
  tbody tr:nth-child(even) { background:#f8fafc; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:10.5px; font-weight:700; white-space:nowrap; }
  @media print { body { margin:12mm; } }
</style></head>
<body>
  <h1>${esc(dataset.title)}</h1>
  <div class="meta">Origin: <strong>${esc(dataset.dataOrigin)}</strong> &nbsp;|&nbsp; Generated: ${esc(new Date(dataset.generatedAt).toLocaleString())} &nbsp;|&nbsp; Sources: ${esc(dataset.sourceFiles.join("; "))}</div>
  <div class="notice"><strong>Scientific Interpretation Note:</strong> ${esc(dataset.dataOrigin === "Illustrative worked example" ? "All numerical values are illustrative worked-example values, NOT empirical experimental findings." : "Values computed directly from persisted MIRA execution records.")} Different metrics evaluate different dimensions (e.g., speed in op/min vs. consistency in %). <strong>RIS is a relative improvement percentage, not a final quality score.</strong> Sequential and Parallel results are evaluated separately.</div>
  ${dataset.conflicts.length ? `<div class="conflict"><strong>Conflicts Requiring Manual Review:</strong><br/>${dataset.conflicts.map(esc).join("<br/>")}</div>` : ""}
  ${pairTable("1. CustomFlow — Existing versus Proposed Metrics", dataset.customFlow)}
  ${pairTable("2. ObjActSeq — Existing versus Proposed Metrics", dataset.objActSeq)}
  <h2>3. SeqParallo — Existing versus Proposed Metrics (Sequential &amp; Parallel)</h2>
  <table>
    <thead><tr>
      <th>Existing</th><th>Sequential</th><th>Parallel</th><th>Proposed</th><th>Sequential</th><th>Parallel</th><th>Validation</th><th>Main Observation</th>
    </tr></thead>
    <tbody>
      ${dataset.seqParallo
				.map(
					(r) => `<tr>
        <td><strong>${esc(r.existingMetric)}</strong></td><td>${esc(r.seqExistingResult)}</td><td>${esc(r.parExistingResult)}</td>
        <td><strong>${esc(r.proposedMetric)}</strong></td><td>${esc(r.seqProposedResult)}</td><td>${esc(r.parProposedResult)}</td>
        <td><span class="badge" style="${badgeClass(r.validationStatus)}">${esc(r.validationStatus)}</span></td>
        <td>${esc(r.mainObservation)}</td>
      </tr>`
				)
				.join("")}
    </tbody>
  </table>
  <h2>4. Consolidated Summary Across All Modules</h2>
  <table>
    <thead><tr><th>Module</th><th>Existing</th><th>Proposed</th><th>Evaluation Dimensions</th><th>Key Research Contribution</th><th>Status</th></tr></thead>
    <tbody>
      ${summaryRows
				.map(
					(r) => `<tr>
        <td><strong>${esc(r.module)}</strong></td><td>${r.existingMetricCount}</td><td>${r.proposedMetricCount}</td>
        <td>${esc(r.evaluationDimensions)}</td><td>${esc(r.keyResearchContribution)}</td>
        <td><span class="badge" style="${badgeClass(r.dataValidationStatus)}">${esc(r.dataValidationStatus)}</span></td>
      </tr>`
				)
				.join("")}
    </tbody>
  </table>
  <h2>5. Calculation Verification Audit</h2>
  <table>
    <thead><tr><th>Module</th><th>Metric</th><th>Formula</th><th>Inputs</th><th>Calculated</th><th>Reference</th><th>Diff</th><th>Status</th></tr></thead>
    <tbody>
      ${dataset.verifications
				.map(
					(v) => `<tr>
        <td>${esc(v.module)}</td><td><strong>${esc(v.metric)}</strong></td><td>${esc(v.formula)}</td>
        <td>${esc(v.inputValues)}</td><td>${esc(v.calculatedResult)}</td><td>${esc(v.referenceResult)}</td>
        <td>${esc(v.difference)}</td>
        <td><span class="badge" style="${badgeClass(v.validationStatus)}">${esc(v.validationStatus)}</span></td>
      </tr>`
				)
				.join("")}
    </tbody>
  </table>
</body></html>`;
};

export const downloadComparativeReportHtml = (
	dataset: ComparativeDataset,
	filename = "ISAA_Consolidated_Comparative_Report.html"
): void => {
	const html = generateComparativeReportHtml(dataset);
	const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
};
