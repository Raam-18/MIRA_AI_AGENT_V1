import React, { useEffect, useState } from "react";
import {
	CheckCircle2,
	XCircle,
	Clock,
	Download,
	Gauge,
	ListChecks,
	GitBranch,
	Tag,
	Target,
	Layers,
	Trophy,
	Zap,
	Sparkles,
	Database,
	Trash2,
} from "lucide-react";
import {
	SeqParallelAnalysisRecord,
	formatTimestampLocal,
	formatDuration,
	formatCS,
	downloadSeqParallelWorkbook,
	downloadEvaluationWorkbook,
	loadEvaluationLog,
	loadSeqParallelHistory,
	saveSeqParallelRecords,
	clearSeqParallelHistory,
	getBestSeqParallelRecommendation,
	splitActionAndObject,
} from "../utils/evaluation";
import { getCategoryBadgeStyle } from "./EvaluationSummary";
import { SeqParalloComparisonTable } from "./ModuleComparisonTable";

interface SeqParallelFinalAnalysisProps {
	records: SeqParallelAnalysisRecord[];
}

export const SeqParallelFinalAnalysis: React.FC<
	SeqParallelFinalAnalysisProps
> = ({ records }) => {
	const [savedHistory, setSavedHistory] = useState<SeqParallelAnalysisRecord[]>(
		() => loadSeqParallelHistory()
	);
	const [allTasksCount, setAllTasksCount] = useState<number>(
		() => loadEvaluationLog().length
	);

	const saveFingerprint = records
		.map(
			(r) =>
				`${r.requestId}:${r.executionMode}:${r.taskStatus}:${r.maxProgressScore}:${r.steps
					.map((s) => s.classification)
					.join(",")}`
		)
		.join("|");

	useEffect(() => {
		if (records && records.length > 0) {
			const updated = saveSeqParallelRecords(records);
			setSavedHistory(updated);
			setAllTasksCount(loadEvaluationLog().length);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [saveFingerprint]);

	if (!records || records.length === 0) return null;

	const handleDownloadAll = () => {
		const latest = saveSeqParallelRecords(records);
		setSavedHistory(latest);
		downloadSeqParallelWorkbook(
			latest.length > 0 ? latest : records,
			"ISAA_SeqParallelo_Final_Analysis.xls"
		);
	};

	const handleDownloadCombinedDataset = () => {
		const all = loadEvaluationLog();
		setAllTasksCount(all.length);
		downloadEvaluationWorkbook(all, "ISAA_All_Tasks_Dataset.xls");
	};

	const handleClearSaved = () => {
		clearSeqParallelHistory();
		setSavedHistory([]);
	};

	const handleDownloadSingle = (rec: SeqParallelAnalysisRecord) => {
		downloadSeqParallelWorkbook(
			[rec],
			`ISAA_${rec.executionMode}_Analysis_${rec.requestId}.xls`
		);
	};

	const savedTaskCount = new Set(
		savedHistory.map((h) => h.requestId)
	).size;

	const seqRec = records.find((r) => r.executionMode === "Sequential");
	const parRec = records.find((r) => r.executionMode === "Parallel");

	const seqTeSec =
		seqRec && typeof seqRec.totalExecutionTimeMs === "number"
			? seqRec.totalExecutionTimeMs / 1000
			: null;
	const parTeSec =
		parRec && typeof parRec.totalExecutionTimeMs === "number"
			? parRec.totalExecutionTimeMs / 1000
			: null;

	const teDeltaText =
		seqTeSec !== null && parTeSec !== null
			? parTeSec < seqTeSec
				? `Parallel faster by ${(seqTeSec - parTeSec).toFixed(2)} s`
				: seqTeSec < parTeSec
				? `Sequential faster by ${(parTeSec - seqTeSec).toFixed(2)} s`
				: "Equal execution time"
			: "—";

	const speedDeltaText =
		seqRec?.speed != null && parRec?.speed != null
			? parRec.speed > seqRec.speed
				? `Parallel +${(parRec.speed - seqRec.speed).toFixed(2)}`
				: seqRec.speed > parRec.speed
				? `Sequential +${(seqRec.speed - parRec.speed).toFixed(2)}`
				: "Equal speed"
			: "—";

	const bestMode = getBestSeqParallelRecommendation(records);

	return (
		<section className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/60 overflow-hidden">
			{/* Header matching classic SeqParallelo style */}
			<div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-blue-600 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
				<div>
					<h3 className="text-lg sm:text-xl font-semibold text-white">
						Final Analysis — Sequential &amp; Parallel Execution
					</h3>
				</div>
				<div className="flex items-center gap-2 flex-wrap">
					<button
						type="button"
						onClick={handleDownloadAll}
						className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-sm transition-all"
						title="Downloads ALL saved Sequential & Parallel tasks with S.No and Dependency Timing Table"
					>
						<Download className="w-4 h-4" />
						Download Excel ({Math.max(savedTaskCount, 1)}{" "}
						{Math.max(savedTaskCount, 1) === 1 ? "Task" : "Tasks"})
					</button>
					{allTasksCount > 0 && (
						<button
							type="button"
							onClick={handleDownloadCombinedDataset}
							className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow-sm transition-all"
							title="Downloads All Data from CustomFlow, ObjActSeq, and SeqParallelo in separate clear sheets"
						>
							<Database className="w-4 h-4" />
							All Data ({allTasksCount})
						</button>
					)}
					{savedHistory.length > 0 && (
						<button
							type="button"
							onClick={handleClearSaved}
							className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold bg-white/15 hover:bg-rose-500 text-white border border-white/25 transition-colors"
							title="Clear saved SeqParallelo history"
						>
							<Trash2 className="w-3.5 h-3.5" />
							Clear
						</button>
					)}
				</div>
			</div>

			{/* Head-to-Head Research Metrics Summary Table */}
			<div className="p-4 sm:p-6 space-y-5">
				{seqRec && parRec && (
					<div className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-xs">
						<div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
							<h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-700">
								Quantitative Comparison Matrix
							</h4>
							<span className="text-[11px] font-mono text-slate-500">
								Trial: {seqRec.requestId}
							</span>
						</div>
						<div className="overflow-x-auto">
							<table className="w-full text-xs sm:text-sm border-collapse">
								<thead>
									<tr className="bg-slate-100/80 text-slate-600 text-[11px] uppercase tracking-wider">
										<th className="px-4 py-2.5 text-left font-semibold">Metric</th>
										<th className="px-4 py-2.5 text-left font-semibold text-blue-700">
											Sequential
										</th>
										<th className="px-4 py-2.5 text-left font-semibold text-purple-700">
											Parallel
										</th>
										<th className="px-4 py-2.5 text-left font-semibold">
											Comparative Observation
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Total Tasks (n)</td>
										<td className="px-4 py-2 font-semibold tabular-nums">{seqRec.totalTasks}</td>
										<td className="px-4 py-2 font-semibold tabular-nums">{parRec.totalTasks}</td>
										<td className="px-4 py-2 text-slate-500">
											{seqRec.totalTasks === parRec.totalTasks
												? "Matched step count"
												: `Difference: ${Math.abs(seqRec.totalTasks - parRec.totalTasks)}`}
										</td>
									</tr>
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Subtasks (n - 1)</td>
										<td className="px-4 py-2 font-semibold tabular-nums">{seqRec.totalSubtasks}</td>
										<td className="px-4 py-2 font-semibold tabular-nums">{parRec.totalSubtasks}</td>
										<td className="px-4 py-2 text-slate-500">n − 1 rule applied</td>
									</tr>
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Max Progress Score</td>
										<td className="px-4 py-2 font-bold text-blue-800 tabular-nums">
											{seqRec.maxProgressScore.toFixed(1)}%
										</td>
										<td className="px-4 py-2 font-bold text-blue-800 tabular-nums">
											{parRec.maxProgressScore.toFixed(1)}%
										</td>
										<td className="px-4 py-2 text-slate-500">
											{seqRec.maxProgressScore === parRec.maxProgressScore
												? "Equivalent completion"
												: parRec.maxProgressScore > seqRec.maxProgressScore
												? "Parallel higher"
												: "Sequential higher"}
										</td>
									</tr>
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Total Time (TE)</td>
										<td className="px-4 py-2 font-bold text-violet-800 tabular-nums">
											{formatDuration(seqRec.totalExecutionTimeMs)}
										</td>
										<td className="px-4 py-2 font-bold text-violet-800 tabular-nums">
											{formatDuration(parRec.totalExecutionTimeMs)}
										</td>
										<td className="px-4 py-2 text-slate-600 font-medium">{teDeltaText}</td>
									</tr>
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Speed (CS)</td>
										<td className="px-4 py-2 font-bold text-teal-800 tabular-nums">
											{formatCS(seqRec.speed)}
										</td>
										<td className="px-4 py-2 font-bold text-teal-800 tabular-nums">
											{formatCS(parRec.speed)}
										</td>
										<td className="px-4 py-2 text-slate-600 font-medium">{speedDeltaText}</td>
									</tr>
									<tr className="hover:bg-slate-50">
										<td className="px-4 py-2 font-medium text-slate-700">Task Status</td>
										<td className="px-4 py-2">
											<span
												className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold shadow-xs ${
													seqRec.taskStatus === "SUCCESS"
														? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white"
														: "bg-gradient-to-r from-rose-500 to-red-600 text-white"
												}`}
											>
												{seqRec.taskStatus === "SUCCESS" ? (
													<CheckCircle2 className="w-3 h-3" />
												) : (
													<XCircle className="w-3 h-3" />
												)}
												{seqRec.taskStatus}
											</span>
										</td>
										<td className="px-4 py-2">
											<span
												className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold shadow-xs ${
													parRec.taskStatus === "SUCCESS"
														? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white"
														: "bg-gradient-to-r from-rose-500 to-red-600 text-white"
												}`}
											>
												{parRec.taskStatus === "SUCCESS" ? (
													<CheckCircle2 className="w-3 h-3" />
												) : (
													<XCircle className="w-3 h-3" />
												)}
												{parRec.taskStatus}
											</span>
										</td>
										<td className="px-4 py-2 text-slate-500">Binary goal verification</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				)}
				{records.map((rec) => {
					const isSuccess = rec.taskStatus === "SUCCESS";
					const isFailed = rec.taskStatus === "FAILED";
					const isParallel = rec.executionMode === "Parallel";
					const modeBadge = isParallel
						? "bg-purple-600 text-white"
						: "bg-blue-600 text-white";
					const borderClass = isSuccess
						? "border-emerald-200"
						: isFailed
						? "border-rose-200"
						: "border-blue-200";
					const headerBg = isSuccess
						? "bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50"
						: isFailed
						? "bg-gradient-to-r from-rose-50 to-orange-50"
						: "bg-blue-50";
					const statusBadge = isSuccess
						? "bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white border-emerald-600/60 shadow-md shadow-emerald-200/80 ring-2 ring-emerald-200/80"
						: isFailed
						? "bg-gradient-to-r from-rose-500 to-red-600 text-white border-rose-600"
						: "bg-blue-600 text-white border-blue-700";

					const { action: rawActions, object: rawObjects } = splitActionAndObject(
						rec.actionObject,
						rec.steps.map((s) => s.instruction).join(" "),
						rec.taskName
					);
					const actions = rawActions
						.split(/,\s*/)
						.map((a) => a.trim())
						.filter(Boolean);
					const objects = rawObjects
						.split(/,\s*/)
						.map((o) => o.trim())
						.filter(Boolean);

					return (
						<div
							key={`${rec.requestId}-${rec.executionMode}`}
							className={`rounded-xl border ${borderClass} overflow-hidden bg-white shadow-sm`}
						>
							{/* Mode Header */}
							<div
								className={`px-5 py-3 ${headerBg} border-b border-gray-200 flex flex-wrap items-center justify-between gap-2.5`}
							>
								<div className="flex items-center gap-2.5 flex-wrap">
									<span
										className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold ${modeBadge}`}
									>
										<Layers className="w-3.5 h-3.5" />
										{rec.executionMode} Execution
									</span>
									<span
										className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold border ${statusBadge}`}
									>
										{isSuccess ? (
											<CheckCircle2 className="w-3.5 h-3.5" />
										) : isFailed ? (
											<XCircle className="w-3.5 h-3.5" />
										) : (
											<Clock className="w-3.5 h-3.5" />
										)}
										Task Status: {rec.taskStatus}
									</span>
									<span
										className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getCategoryBadgeStyle(
											rec.taskDomain
										)}`}
									>
										<Tag className="w-3 h-3" />
										{rec.taskDomain}
									</span>
								</div>

								<button
									type="button"
									onClick={() => handleDownloadSingle(rec)}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 transition-colors shadow-xs"
								>
									<Download className="w-3.5 h-3.5" />
									Download {rec.executionMode} Excel
								</button>
							</div>

							{/* Body */}
							<div className="p-5 space-y-4">
								{/* Task Name & Domain + Separate Actions & Objects Chips */}
								<div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
									<div className="bg-slate-50 rounded-xl px-4 py-3 border border-slate-200 space-y-1">
										<div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
											Task Name &amp; Domain
										</div>
										<div className="text-sm font-bold text-slate-900 capitalize break-words">
											{rec.taskName}
										</div>
										<div className="pt-1">
											<span
												className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getCategoryBadgeStyle(
													rec.taskDomain
												)}`}
											>
												<Tag className="w-3 h-3" />
												Domain: {rec.taskDomain}
											</span>
										</div>
									</div>

									<div className="bg-blue-50/50 rounded-xl px-4 py-3 border border-blue-200/80">
										<div className="text-[11px] font-bold uppercase tracking-wide text-blue-800 flex items-center gap-1 mb-1.5">
											<Zap className="w-3.5 h-3.5 text-blue-600" />
											Actions ({actions.length})
										</div>
										<div className="flex flex-wrap gap-1.5">
											{actions.map((act, idx) => (
												<span
													key={idx}
													className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-white text-blue-700 border border-blue-200 shadow-xs"
												>
													{act}
												</span>
											))}
										</div>
									</div>

									<div className="bg-emerald-50/50 rounded-xl px-4 py-3 border border-emerald-200/80">
										<div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 flex items-center gap-1 mb-1.5">
											<Target className="w-3.5 h-3.5 text-emerald-600" />
											Objects ({objects.length})
										</div>
										<div className="flex flex-wrap gap-1.5">
											{objects.map((obj, idx) => (
												<span
													key={idx}
													className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-white text-emerald-700 border border-emerald-200 shadow-xs"
												>
													{obj}
												</span>
											))}
										</div>
									</div>
								</div>

								{/* Metrics Grid */}
								<div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
									<div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
										<div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
											<ListChecks className="w-3.5 h-3.5" />
											Total Tasks (n)
										</div>
										<div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
											{rec.totalTasks}
										</div>
									</div>

									<div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
										<div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
											<GitBranch className="w-3.5 h-3.5" />
											Subtasks (n - 1)
										</div>
										<div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
											{rec.totalSubtasks}
										</div>
									</div>

									<div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-3 border border-blue-300 shadow-xs">
										<div className="text-[11px] font-semibold text-blue-700">
											Max Progress Score
										</div>
										<div className="text-lg font-extrabold text-blue-900 mt-1 tabular-nums">
											{rec.maxProgressScore.toFixed(1)}%
										</div>
									</div>

									<div className="bg-sky-50/60 rounded-xl p-3 border border-sky-200">
										<div className="text-[11px] font-medium text-sky-700">
											Start Time
										</div>
										<div className="text-xs font-bold font-mono text-sky-900 mt-1.5 whitespace-nowrap">
											{formatTimestampLocal(rec.startTime)}
										</div>
									</div>

									<div className="bg-sky-50/60 rounded-xl p-3 border border-sky-200">
										<div className="text-[11px] font-medium text-sky-700">
											End Time
										</div>
										<div className="text-xs font-bold font-mono text-sky-900 mt-1.5 whitespace-nowrap">
											{formatTimestampLocal(rec.endTime)}
										</div>
									</div>

									<div className="bg-gradient-to-br from-violet-50 to-purple-50 rounded-xl p-3 border border-violet-300 shadow-xs">
										<div className="text-[11px] font-semibold text-violet-700 flex items-center gap-1">
											<Clock className="w-3.5 h-3.5" />
											Total Time (TE)
										</div>
										<div className="text-lg font-extrabold text-violet-900 mt-1 tabular-nums">
											{formatDuration(rec.totalExecutionTimeMs)}
										</div>
									</div>

									<div className="bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl p-3 border border-teal-300 shadow-xs">
										<div className="text-[11px] font-semibold text-teal-700 flex items-center gap-1">
											<Gauge className="w-3.5 h-3.5" />
											Speed (CS)
										</div>
										<div className="text-lg font-extrabold text-teal-900 mt-1 tabular-nums">
											{formatCS(rec.speed)}
										</div>
									</div>
								</div>

								{/* Execution Result & Final Analysis */}
								<div className="bg-slate-50 rounded-xl px-4 py-3 border border-slate-200 text-xs sm:text-sm text-slate-800">
									<span className="font-bold text-slate-900">
										Execution Result &amp; Final Analysis:{" "}
									</span>
									<span>{rec.executionResult}</span>
								</div>
							</div>
						</div>
					);
				})}
				{/* Live Table 3: SeqParallo Sequential vs Parallel Comparison (Screen 3 — Individual + All History Excel) */}
				<SeqParalloComparisonTable records={records} />

				{/* Attractive Best Execution Mode Suggestion — ALWAYS AT THE VERY BOTTOM */}
				{bestMode && (
					<div
						className={`rounded-2xl p-5 sm:p-6 shadow-md text-white relative overflow-hidden ${
							bestMode.winnerMode === "Parallel"
								? "bg-gradient-to-r from-indigo-700 via-purple-700 to-fuchsia-600"
								: "bg-gradient-to-r from-blue-700 via-sky-700 to-teal-600"
						}`}
					>
						<div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
							<div className="flex items-start gap-3.5">
								<div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 backdrop-blur flex items-center justify-center flex-shrink-0 shadow-sm">
									<Trophy className="w-6 h-6 text-amber-200" />
								</div>
								<div className="space-y-1.5 min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
											<Sparkles className="w-3.5 h-3.5" />
											Best Suggestion for This Task
										</span>
										<span className="px-3 py-0.5 rounded-full text-xs font-extrabold bg-white text-slate-900 shadow-sm">
											{bestMode.winnerMode} Mode
										</span>
									</div>
									<p className="text-sm sm:text-base text-white/95 leading-relaxed font-medium">
										{bestMode.reason}
									</p>
								</div>
							</div>
							<div className="flex flex-wrap gap-2 flex-shrink-0">
								{bestMode.highlights.map((chip, idx) => (
									<span
										key={idx}
										className="px-3 py-1 rounded-xl text-xs font-bold bg-white/15 border border-white/25 text-white backdrop-blur whitespace-nowrap"
									>
										{chip}
									</span>
								))}
							</div>
						</div>
					</div>
				)}
			</div>
		</section>
	);
};
