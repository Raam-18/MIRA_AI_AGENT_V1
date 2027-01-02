import React, { useMemo } from "react";
import { Download, Database, Sparkles, FileSpreadsheet } from "lucide-react";
import {
	TaskEvaluation,
	SeqParallelAnalysisRecord,
	loadEvaluationLog,
	loadSeqParallelHistory,
} from "../utils/evaluation";
import {
	buildCustomFlowComparisonRows,
	buildObjActSeqComparisonRows,
	buildSeqParalloComparisonRows,
	downloadCustomFlowComparisonExcel,
	downloadAllCustomFlowComparisonExcel,
	downloadObjActSeqComparisonExcel,
	downloadAllObjActSeqComparisonExcel,
	downloadSeqParalloComparisonExcel,
	downloadAllSeqParalloComparisonExcel,
	groupSeqParalloHistory,
} from "../utils/moduleComparisons";

const splitMetricLabel = (label: string): { code: string; name: string } => {
	const parts = label.split(/\s*[–-]\s*/);
	if (parts.length >= 2 && parts[0].length <= 8) {
		return { code: parts[0].trim(), name: parts.slice(1).join(" – ").trim() };
	}
	return { code: "", name: label };
};

const renderMetricBadge = (label: string, tone: "existing" | "proposed-blue" | "proposed-teal" | "proposed-purple") => {
	const { code, name } = splitMetricLabel(label);
	if (!code) {
		return <span className="font-medium text-slate-600">{name}</span>;
	}
	const badgeClass =
		tone === "existing"
			? "bg-slate-100 text-slate-800 border-slate-300"
			: tone === "proposed-blue"
			? "bg-indigo-100 text-indigo-800 border-indigo-300"
			: tone === "proposed-teal"
			? "bg-emerald-100 text-emerald-800 border-emerald-300"
			: "bg-purple-100 text-purple-800 border-purple-300";
	return (
		<div className="flex items-start gap-2">
			<span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border tracking-wide shrink-0 ${badgeClass}`}>
				{code}
			</span>
			<span className="text-slate-800 font-semibold leading-snug">{name}</span>
		</div>
	);
};

// ----------------------------------------------------------------------------
// Screen 1: CustomFlow — Live Existing vs Proposed Metrics Table
// ----------------------------------------------------------------------------

export const CustomFlowComparisonTable: React.FC<{
	evaluation: TaskEvaluation;
}> = ({ evaluation }) => {
	const rows = useMemo(() => buildCustomFlowComparisonRows(evaluation), [evaluation]);
	const historyCount = useMemo(
		() => loadEvaluationLog().filter((t) => t.flowName === "CustomFlow").length,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[evaluation.requestId, evaluation.status, evaluation.completedSteps]
	);

	return (
		<section className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-sm">
			<div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
				<div className="space-y-0.5">
					<h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
						<Sparkles className="w-3.5 h-3.5 text-amber-200" />
						CustomFlow — Existing versus Proposed Comparison
					</h4>
					<p className="text-[11px] text-blue-100 flex items-center gap-1.5">
						<FileSpreadsheet className="w-3 h-3" />
						Live run values only • Exact UI ↔ Excel formula parity
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						onClick={() => downloadCustomFlowComparisonExcel(evaluation)}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-blue-800 hover:bg-blue-50 shadow-xs transition-all whitespace-nowrap"
					>
						<Download className="w-3.5 h-3.5" />
						This Task Excel
					</button>
					<button
						type="button"
						onClick={downloadAllCustomFlowComparisonExcel}
						disabled={historyCount === 0}
						className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-xs transition-all whitespace-nowrap ${
							historyCount > 0
								? "bg-emerald-500 hover:bg-emerald-600 text-white"
								: "bg-white/20 text-white/70 cursor-not-allowed"
						}`}
					>
						<Database className="w-3.5 h-3.5" />
						All History Excel ({historyCount})
					</button>
				</div>
			</div>
			<div className="overflow-x-auto">
				<table className="w-full text-xs border-collapse">
					<thead className="bg-slate-100/90 text-slate-700 text-[10.5px] uppercase tracking-wider border-b border-slate-200">
						<tr>
							<th className="px-3.5 py-2.5 text-left whitespace-nowrap">Existing Metric</th>
							<th className="px-3 py-2.5 text-center whitespace-nowrap border-r border-slate-200">Result</th>
							<th className="px-3.5 py-2.5 text-left whitespace-nowrap bg-indigo-50/60 text-indigo-900">Proposed Metric</th>
							<th className="px-3 py-2.5 text-center whitespace-nowrap bg-indigo-50/60 text-indigo-900 border-r border-slate-200">Result</th>
							<th className="px-3.5 py-2.5 text-left">Main Observation</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-100">
						{rows.map((r, i) => (
							<tr
								key={r.sNo}
								className={`align-top transition-colors ${
									i % 2 === 1 ? "bg-slate-50/50" : "bg-white"
								} hover:bg-blue-50/40`}
							>
								<td className="px-3.5 py-2.5 min-w-[200px]">{renderMetricBadge(r.existingMetric, "existing")}</td>
								<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
									<span className="inline-block font-mono text-[11.5px] font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
										{r.existingResult}
									</span>
								</td>
								<td className="px-3.5 py-2.5 min-w-[220px]">{renderMetricBadge(r.proposedMetric, "proposed-blue")}</td>
								<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
									<span className="inline-block font-mono text-[11.5px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
										{r.proposedResult}
									</span>
								</td>
								<td className="px-3.5 py-2.5 text-[11.5px] text-slate-600 leading-relaxed min-w-[240px]">{r.mainObservation}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
};

// ----------------------------------------------------------------------------
// Screen 2: ObjActSeq — Live Existing vs Proposed Metrics Table
// ----------------------------------------------------------------------------

export const ObjActSeqComparisonTable: React.FC<{
	evaluations: Array<{ providerLabel: string; evaluation: TaskEvaluation }>;
}> = ({ evaluations }) => {
	const historyCount = useMemo(
		() => loadEvaluationLog().filter((t) => t.flowName === "ObjActSeq").length,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[evaluations.map((e) => `${e.evaluation.requestId}:${e.evaluation.status}`).join("|")]
	);

	if (evaluations.length === 0) return null;

	return (
		<section className="rounded-2xl border border-teal-200/90 bg-white overflow-hidden shadow-sm">
			<div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-cyan-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
				<div className="space-y-0.5">
					<h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
						<Sparkles className="w-3.5 h-3.5 text-amber-200" />
						ObjActSeq — Existing versus Proposed Comparison
					</h4>
					<p className="text-[11px] text-teal-100 flex items-center gap-1.5">
						<FileSpreadsheet className="w-3 h-3" />
						Live evaluated model run(s) • Exact UI ↔ Excel formula parity
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						onClick={() =>
							downloadObjActSeqComparisonExcel(evaluations.map((e) => e.evaluation))
						}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-teal-800 hover:bg-teal-50 shadow-xs transition-all whitespace-nowrap"
					>
						<Download className="w-3.5 h-3.5" />
						This Task Excel
					</button>
					<button
						type="button"
						onClick={downloadAllObjActSeqComparisonExcel}
						disabled={historyCount === 0}
						className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-xs transition-all whitespace-nowrap ${
							historyCount > 0
								? "bg-blue-600 hover:bg-blue-700 text-white"
								: "bg-white/20 text-white/70 cursor-not-allowed"
						}`}
					>
						<Database className="w-3.5 h-3.5" />
						All History Excel ({historyCount})
					</button>
				</div>
			</div>
			<div className="divide-y divide-teal-200">
				{evaluations.map(({ providerLabel, evaluation }) => {
					const rows = buildObjActSeqComparisonRows(evaluation);
					return (
						<div key={evaluation.requestId}>
							<div className="bg-gradient-to-r from-teal-50 to-emerald-50/70 px-4 py-2 text-[11.5px] font-bold text-teal-900 flex flex-wrap items-center justify-between gap-2 border-b border-teal-100">
								<span className="flex items-center gap-2">
									<span className="px-2 py-0.5 rounded-full bg-teal-700 text-white text-[10.5px] font-bold">
										{providerLabel}
									</span>
									{evaluation.model && (
										<span className="font-mono text-[11px] text-teal-800/80">
											{evaluation.model}
										</span>
									)}
								</span>
								<span
									className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
										evaluation.status === "SUCCESS"
											? "bg-emerald-100 text-emerald-800 border-emerald-300"
											: "bg-rose-100 text-rose-800 border-rose-300"
									}`}
								>
									{evaluation.status}
								</span>
							</div>
							<div className="overflow-x-auto">
								<table className="w-full text-xs border-collapse">
									<thead className="bg-slate-100/90 text-slate-700 text-[10.5px] uppercase tracking-wider border-b border-slate-200">
										<tr>
											<th className="px-3.5 py-2.5 text-left whitespace-nowrap">Existing Metric</th>
											<th className="px-3 py-2.5 text-center whitespace-nowrap border-r border-slate-200">Existing Result</th>
											<th className="px-3.5 py-2.5 text-left whitespace-nowrap bg-emerald-50/60 text-emerald-900">Proposed Metric</th>
											<th className="px-3 py-2.5 text-center whitespace-nowrap bg-emerald-50/60 text-emerald-900 border-r border-slate-200">Proposed Result</th>
											<th className="px-3.5 py-2.5 text-left">Main Observation</th>
										</tr>
									</thead>
									<tbody className="divide-y divide-slate-100">
										{rows.map((r, i) => (
											<tr
												key={r.sNo}
												className={`align-top transition-colors ${
													i % 2 === 1 ? "bg-slate-50/50" : "bg-white"
												} hover:bg-emerald-50/40`}
											>
												<td className="px-3.5 py-2.5 min-w-[200px]">{renderMetricBadge(r.existingMetric, "existing")}</td>
												<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
													<span className="inline-block font-mono text-[11.5px] font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
														{r.existingResult}
													</span>
												</td>
												<td className="px-3.5 py-2.5 min-w-[220px]">{renderMetricBadge(r.proposedMetric, "proposed-teal")}</td>
												<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
													<span className="inline-block font-mono text-[11.5px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
														{r.proposedResult}
													</span>
												</td>
												<td className="px-3.5 py-2.5 text-[11.5px] text-slate-600 leading-relaxed min-w-[240px]">{r.mainObservation}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</div>
					);
				})}
			</div>
		</section>
	);
};

// ----------------------------------------------------------------------------
// Screen 3: SeqParallo — Live Sequential vs Parallel Comparison Table
// ----------------------------------------------------------------------------

export const SeqParalloComparisonTable: React.FC<{
	records: SeqParallelAnalysisRecord[];
}> = ({ records }) => {
	const seqRec = records.find((r) => r.executionMode === "Sequential");
	const parRec = records.find((r) => r.executionMode === "Parallel");
	const rows = useMemo(
		() => buildSeqParalloComparisonRows(seqRec, parRec),
		[seqRec, parRec]
	);
	const savedTaskCount = useMemo(
		() => groupSeqParalloHistory(loadSeqParallelHistory()).length,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[records.map((r) => `${r.requestId}:${r.executionMode}:${r.taskStatus}`).join("|")]
	);

	if (records.length === 0) return null;

	return (
		<section className="rounded-2xl border border-purple-200/90 bg-white overflow-hidden shadow-sm">
			<div className="bg-gradient-to-r from-purple-700 via-indigo-700 to-violet-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
				<div className="space-y-0.5">
					<h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
						<Sparkles className="w-3.5 h-3.5 text-amber-200" />
						SeqParallo — Existing versus Proposed Metrics (Sequential &amp; Parallel)
					</h4>
					<p className="text-[11px] text-purple-100 flex items-center gap-1.5">
						<FileSpreadsheet className="w-3 h-3" />
						All metrics live per mode • DCR/EA/STC/ERR/RR use operationalized step-level formulas
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						onClick={() => downloadSeqParalloComparisonExcel(records)}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-purple-800 hover:bg-purple-50 shadow-xs transition-all whitespace-nowrap"
					>
						<Download className="w-3.5 h-3.5" />
						This Task Excel
					</button>
					<button
						type="button"
						onClick={downloadAllSeqParalloComparisonExcel}
						disabled={savedTaskCount === 0}
						className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-xs transition-all whitespace-nowrap ${
							savedTaskCount > 0
								? "bg-emerald-500 hover:bg-emerald-600 text-white"
								: "bg-white/20 text-white/70 cursor-not-allowed"
						}`}
					>
						<Database className="w-3.5 h-3.5" />
						All History Excel ({savedTaskCount})
					</button>
				</div>
			</div>
			<div className="overflow-x-auto">
				<table className="w-full text-xs border-collapse">
					<thead className="bg-slate-100/90 text-slate-700 text-[10.5px] uppercase tracking-wider border-b border-slate-200">
						<tr>
							<th className="px-3 py-2.5 text-left whitespace-nowrap">Existing</th>
							<th className="px-3 py-2.5 text-center bg-blue-50 text-blue-800 whitespace-nowrap">Sequential</th>
							<th className="px-3 py-2.5 text-center bg-purple-50 text-purple-800 whitespace-nowrap border-r border-slate-200">Parallel</th>
							<th className="px-3 py-2.5 text-left whitespace-nowrap">Proposed</th>
							<th className="px-3 py-2.5 text-center bg-blue-50 text-blue-800 whitespace-nowrap">Sequential</th>
							<th className="px-3 py-2.5 text-center bg-purple-50 text-purple-800 whitespace-nowrap border-r border-slate-200">Parallel</th>
							<th className="px-3.5 py-2.5 text-left">Main Observation</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-100">
						{rows.map((r, i) => (
							<tr
								key={r.sNo}
								className={`align-top transition-colors ${
									i % 2 === 1 ? "bg-slate-50/50" : "bg-white"
								} hover:bg-purple-50/30`}
							>
								<td className="px-3 py-2.5 font-extrabold text-slate-900">{r.existingMetric}</td>
								<td className="px-3 py-2.5 text-center whitespace-nowrap">
									<span className="inline-block font-mono text-[11px] font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md tabular-nums">
										{r.seqExisting}
									</span>
								</td>
								<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
									<span className="inline-block font-mono text-[11px] font-bold text-purple-900 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-md tabular-nums">
										{r.parExisting}
									</span>
								</td>
								<td className="px-3 py-2.5 whitespace-nowrap">
									<span className="px-2 py-0.5 rounded text-[10.5px] font-extrabold border bg-purple-100 text-purple-800 border-purple-300">
										{r.proposedMetric}
									</span>
								</td>
								<td className="px-3 py-2.5 text-center whitespace-nowrap">
									<span className="inline-block font-mono text-[11px] font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md tabular-nums">
										{r.seqProposed}
									</span>
								</td>
								<td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
									<span className="inline-block font-mono text-[11px] font-bold text-purple-900 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-md tabular-nums">
										{r.parProposed}
									</span>
								</td>
								<td className="px-3.5 py-2.5 text-[11.5px] text-slate-600 leading-relaxed min-w-[230px]">{r.mainObservation}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
};
