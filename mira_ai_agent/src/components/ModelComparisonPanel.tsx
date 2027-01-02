import React, { useEffect, useState } from "react";
import {
	Download,
	CheckCircle2,
	XCircle,
	Clock,
	GitCompareArrows,
	Trophy,
	Sparkles,
	Trash2,
} from "lucide-react";
import { ObjActSeqProviderId } from "../ObjActSeq/aiProviders";
import {
	TaskEvaluation,
	ObjActSeqComparisonSnapshot,
	formatTimestampLocal,
	formatDuration,
	formatCS,
	downloadModelComparisonWorkbook,
	getBestModelRecommendation,
	loadComparisonHistory,
	saveComparisonSnapshot,
	clearComparisonHistory,
} from "../utils/evaluation";
import { ObjActSeqComparisonTable } from "./ModuleComparisonTable";

const PROVIDER_LABELS: Record<
	ObjActSeqProviderId,
	{ label: string; headerTextClass: string }
> = {
	groq: { label: "Groq", headerTextClass: "text-blue-700" },
	gemini: { label: "Gemini", headerTextClass: "text-purple-700" },
	cloudflare: { label: "Cloudflare", headerTextClass: "text-orange-700" },
	cohere: { label: "Cohere", headerTextClass: "text-rose-700" },
	openrouter: { label: "OpenRouter", headerTextClass: "text-teal-700" },
};

interface ModelComparisonPanelProps {
	evaluationsByProvider: Partial<Record<ObjActSeqProviderId, TaskEvaluation>>;
	isComparing?: boolean;
}

export const ModelComparisonPanel: React.FC<ModelComparisonPanelProps> = ({
	evaluationsByProvider,
	isComparing = false,
}) => {
	const entries = (Object.keys(PROVIDER_LABELS) as ObjActSeqProviderId[])
		.filter((id) => Boolean(evaluationsByProvider[id]))
		.map((id) => ({
			id,
			providerLabel: PROVIDER_LABELS[id].label,
			headerTextClass: PROVIDER_LABELS[id].headerTextClass,
			evaluation: evaluationsByProvider[id]!,
		}));

	if (entries.length === 0) return null;

	const titleProviders = entries.map((e) => e.providerLabel).join(" vs ");

	// Comparative observations across all compared models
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

	const hasAnyFailure = entries.some((e) => Boolean(e.evaluation.failureReason));

	const renderStatus = (ev: TaskEvaluation) => {
		if (ev.status === "SUCCESS") {
			return (
				<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-xs">
					<CheckCircle2 className="w-3 h-3" />
					SUCCESS
				</span>
			);
		}
		if (ev.status === "FAILED") {
			return (
				<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white shadow-xs">
					<XCircle className="w-3 h-3" />
					FAILED
				</span>
			);
		}
		return (
			<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
				<Clock className="w-3 h-3 animate-pulse" />
				IN PROGRESS
			</span>
		);
	};

	const [savedSnapshots, setSavedSnapshots] = useState<
		ObjActSeqComparisonSnapshot[]
	>(() => loadComparisonHistory());

	const entryPayload = entries.map(({ providerLabel, evaluation }) => ({
		providerLabel,
		evaluation,
	}));

	// Automatically persist completed comparison into Task #1, #2, #3... history
	const saveFingerprint = entries
		.map(
			(e) =>
				`${e.id}:${e.evaluation.requestId}:${e.evaluation.status}:${e.evaluation.mps}:${e.evaluation.teMs}`
		)
		.join("|");

	useEffect(() => {
		if (!isComparing && entryPayload.length >= 1) {
			const updated = saveComparisonSnapshot(entryPayload);
			setSavedSnapshots(updated);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isComparing, saveFingerprint]);

	const handleDownloadComparison = () => {
		const latest = !isComparing
			? saveComparisonSnapshot(entryPayload)
			: savedSnapshots;
		setSavedSnapshots(latest);
		downloadModelComparisonWorkbook(
			latest.length > 0 ? latest : entryPayload,
			"ISAA_ObjActSeq_Model_Comparison.xls"
		);
	};

	const handleDownloadThisTaskComparison = () => {
		const reqTag = entries[0]?.evaluation.requestId || "Current";
		downloadModelComparisonWorkbook(
			entryPayload,
			`ISAA_ObjActSeq_Comparison_${reqTag}.xls`
		);
	};

	const handleClearSaved = () => {
		clearComparisonHistory();
		setSavedSnapshots([]);
	};

	const bestModel = getBestModelRecommendation(entryPayload);

	return (
		<section className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden">
			<div className="bg-gradient-to-r from-blue-700 via-sky-700 to-teal-600 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2.5 flex-wrap">
					<GitCompareArrows className="w-5 h-5 text-white" />
					<h4 className="text-sm sm:text-base font-bold text-white">
						Model Performance Comparison — {titleProviders}
					</h4>
					{savedSnapshots.length > 0 && (
						<span className="text-xs font-semibold bg-white/20 text-white px-2.5 py-0.5 rounded-full border border-white/25">
							Saved: {savedSnapshots.length}{" "}
							{savedSnapshots.length === 1 ? "Task" : "Tasks"}
						</span>
					)}
					{isComparing && (
						<span className="text-xs bg-white/20 text-white px-2 py-0.5 rounded-full">
							Comparing...
						</span>
					)}
				</div>

				<div className="flex items-center gap-2 flex-wrap">
					<button
						type="button"
						onClick={handleDownloadThisTaskComparison}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-blue-800 hover:bg-blue-50 transition-colors shadow-sm"
						title="Downloads model comparison Excel ONLY for this current single task"
					>
						<Download className="w-3.5 h-3.5" />
						This Task Excel
					</button>
					<button
						type="button"
						onClick={handleDownloadComparison}
						className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-white transition-colors shadow-sm"
						title="Downloads clean Model Comparison Excel for ALL saved tasks (Task #1, #2, #3...) with S.No and Model Averages"
					>
						<Download className="w-3.5 h-3.5" />
						All Saved ({Math.max(savedSnapshots.length, 1)}{" "}
						{Math.max(savedSnapshots.length, 1) === 1 ? "Task" : "Tasks"})
					</button>
					{savedSnapshots.length > 0 && (
						<button
							type="button"
							onClick={handleClearSaved}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/15 hover:bg-rose-500 text-white border border-white/25 transition-colors"
							title="Clear saved comparison history"
						>
							<Trash2 className="w-3.5 h-3.5" />
							Clear Saved
						</button>
					)}
				</div>
			</div>

			<div className="overflow-x-auto">
				<table className="w-full text-xs sm:text-sm border-collapse">
					<thead>
						<tr className="bg-slate-100 text-slate-600 text-[11px] uppercase tracking-wider border-b border-slate-200">
							<th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">
								Metric
							</th>
							{entries.map((entry) => (
								<th
									key={entry.id}
									className={`px-4 py-2.5 text-left font-semibold whitespace-nowrap ${entry.headerTextClass}`}
								>
									{entry.providerLabel}
								</th>
							))}
							<th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">
								Comparative Observation
							</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-100">
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Model ID
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-mono text-xs text-slate-800 whitespace-nowrap"
								>
									{entry.evaluation.model || "—"}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">
								Actual responding model
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Total Steps (TT)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-semibold tabular-nums"
								>
									{entry.evaluation.totalSteps}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">
								Generated step count
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Subtasks (n - 1)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-semibold tabular-nums"
								>
									{entry.evaluation.subtaskCount}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">n − 1 rule applied</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Max Progress Score
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-bold text-blue-800 tabular-nums"
								>
									{entry.evaluation.mps.toFixed(1)}%
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-600 font-medium">
								{mpsObservation}
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Start Time (ST)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-mono text-xs text-sky-900 whitespace-nowrap"
								>
									{formatTimestampLocal(entry.evaluation.taskStartTime)}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">
								Standard AM/PM time
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								End Time (ET)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-mono text-xs text-sky-900 whitespace-nowrap"
								>
									{formatTimestampLocal(entry.evaluation.taskEndTime)}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">
								Standard AM/PM time
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Total Time (TE)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-bold text-violet-800 tabular-nums whitespace-nowrap"
								>
									{formatDuration(entry.evaluation.teMs)}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-600 font-medium">
								{timeObservation}
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Speed (CS)
							</td>
							{entries.map((entry) => (
								<td
									key={entry.id}
									className="px-4 py-2.5 font-bold text-teal-800 tabular-nums"
								>
									{formatCS(entry.evaluation.csPerSec)}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-600 font-medium">
								{speedObservation}
							</td>
						</tr>
						<tr className="hover:bg-slate-50">
							<td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
								Task Status
							</td>
							{entries.map((entry) => (
								<td key={entry.id} className="px-4 py-2.5">
									{renderStatus(entry.evaluation)}
								</td>
							))}
							<td className="px-4 py-2.5 text-slate-500">
								Binary goal verification
							</td>
						</tr>
						{hasAnyFailure && (
							<tr className="bg-rose-50/50">
								<td className="px-4 py-2.5 font-semibold text-rose-800 align-top whitespace-nowrap">
									Failure Reason
								</td>
								{entries.map((entry) => (
									<td
										key={entry.id}
										className="px-4 py-2.5 text-xs text-rose-700 align-top break-words max-w-[280px]"
									>
										{entry.evaluation.failureReason || "—"}
									</td>
								))}
								<td className="px-4 py-2.5 text-xs text-slate-500 align-top">
									Exact API / parsing diagnostic
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{/* Live Table 2: ObjActSeq Existing vs Proposed (Screen 2 — Individual + All History Excel) */}
			<div className="p-4 sm:p-5 bg-slate-50/60 border-t border-slate-200">
				<ObjActSeqComparisonTable
					evaluations={entries.map((entry) => ({
						providerLabel: entry.providerLabel,
						evaluation: entry.evaluation,
					}))}
				/>
			</div>

			{/* Attractive Best Model Suggestion — ALWAYS AT THE VERY BOTTOM */}
			{bestModel && (
				<div className="p-5 sm:p-6 bg-gradient-to-r from-emerald-700 via-teal-700 to-sky-700 text-white border-t-2 border-emerald-400">
					<div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
						<div className="flex items-start gap-3.5">
							<div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 backdrop-blur flex items-center justify-center flex-shrink-0 shadow-sm">
								<Trophy className="w-6 h-6 text-amber-200" />
							</div>
							<div className="space-y-1.5 min-w-0">
								<div className="flex flex-wrap items-center gap-2">
									<span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
										<Sparkles className="w-3.5 h-3.5" />
										Best Model Suggestion for This Task
									</span>
									<span className="px-3 py-0.5 rounded-full text-xs font-extrabold bg-white text-emerald-900 shadow-sm">
										{bestModel.winnerLabel}
									</span>
									<span className="text-[11px] font-mono text-white/90 bg-white/15 px-2.5 py-0.5 rounded-lg border border-white/20">
										{bestModel.winnerModel}
									</span>
								</div>
								<p className="text-sm sm:text-base text-white/95 leading-relaxed font-medium">
									{bestModel.reason}
								</p>
							</div>
						</div>

						<div className="flex flex-wrap gap-2 flex-shrink-0">
							{bestModel.highlights.map((chip, idx) => (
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
		</section>
	);
};
