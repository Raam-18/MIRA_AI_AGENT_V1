import React from "react";
import {
	CheckCircle2,
	XCircle,
	Clock,
	Download,
	Trash2,
	Gauge,
	ListChecks,
	FileSpreadsheet,
	Tag,
	Check,
	RotateCcw,
	Sparkles,
	Database,
} from "lucide-react";
import {
	TaskEvaluation,
	formatTimestampLocal,
	formatDuration,
	formatCS,
	downloadEvaluationWorkbook,
	downloadSingleTaskWorkbook,
} from "../utils/evaluation";

export const getCategoryBadgeStyle = (category?: string): string => {
	const cat = (category || "").toLowerCase();
	if (
		cat.includes("cook") ||
		cat.includes("food") ||
		cat.includes("bak") ||
		cat.includes("kitchen")
	) {
		return "bg-amber-100 text-amber-800 border-amber-300";
	}
	if (
		cat.includes("lab") ||
		cat.includes("sci") ||
		cat.includes("elec") ||
		cat.includes("hard")
	) {
		return "bg-indigo-100 text-indigo-800 border-indigo-300";
	}
	if (
		cat.includes("soft") ||
		cat.includes("it") ||
		cat.includes("code") ||
		cat.includes("tech")
	) {
		return "bg-cyan-100 text-cyan-800 border-cyan-300";
	}
	if (cat.includes("clean") || cat.includes("maint") || cat.includes("repair")) {
		return "bg-teal-100 text-teal-800 border-teal-300";
	}
	if (cat.includes("health") || cat.includes("med") || cat.includes("safe")) {
		return "bg-rose-100 text-rose-800 border-rose-300";
	}
	return "bg-violet-100 text-violet-800 border-violet-300";
};

interface LiveProgressBarProps {
	evaluation: TaskEvaluation;
	historyCount?: number;
	onDownloadAll?: () => void;
	onToggleStep?: (stepId: number) => void;
	onCompleteNextStep?: () => void;
	onResetProgress?: () => void;
}

export const LiveProgressBar: React.FC<LiveProgressBarProps> = ({
	evaluation,
	historyCount = 0,
	onDownloadAll,
	onToggleStep,
	onCompleteNextStep,
	onResetProgress,
}) => {
	if (evaluation.totalSteps === 0) return null;

	const barFill =
		evaluation.status === "SUCCESS"
			? "bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500"
			: evaluation.status === "FAILED"
			? "bg-gradient-to-r from-rose-500 to-red-500"
			: "bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500";

	const nextPendingStep = evaluation.steps.find(
		(s) => s.status === "IN_PROGRESS"
	);
	const clampedMps = Math.min(100, Math.max(0, evaluation.mps));

	return (
		<div className="bg-gradient-to-br from-white via-slate-50 to-indigo-50/50 rounded-2xl border border-indigo-200/80 p-4 sm:p-5 shadow-md space-y-3.5 transition-all duration-300">
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<div className="flex items-center gap-2 flex-wrap">
					<div className="p-1.5 bg-indigo-100 rounded-lg text-indigo-600">
						<Sparkles className="w-4 h-4" />
					</div>
					<span className="text-sm font-bold text-gray-900">
						Live Step Progress
					</span>
					<span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white border border-slate-200 text-slate-800 tabular-nums shadow-sm">
						{evaluation.completedSteps} / {evaluation.totalSteps} completed
					</span>
					{evaluation.taskCategory && (
						<span
							className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border shadow-sm ${getCategoryBadgeStyle(
								evaluation.taskCategory
							)}`}
							title="Task category detected by Groq LLM"
						>
							<Tag className="w-3 h-3" />
							{evaluation.taskCategory}
						</span>
					)}
				</div>

				<div className="flex items-center gap-2 flex-wrap">
					<span className="text-sm sm:text-base font-extrabold text-indigo-700 tabular-nums mr-1">
						{clampedMps.toFixed(1)}%
					</span>
					{onCompleteNextStep && nextPendingStep && (
						<button
							type="button"
							onClick={onCompleteNextStep}
							className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white transition-all shadow-sm"
						>
							<Check className="w-3.5 h-3.5" />
							Complete Step {nextPendingStep.stepId}
						</button>
					)}
					{onResetProgress && evaluation.steps.length > 0 && (
						<button
							type="button"
							onClick={onResetProgress}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 active:scale-95 text-slate-700 border border-slate-300 transition-all"
							title="Reset all steps to pending so you can complete them one by one"
						>
							<RotateCcw className="w-3 h-3" />
							Reset Steps
						</button>
					)}
					{onDownloadAll && historyCount > 0 && (
						<button
							type="button"
							onClick={onDownloadAll}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-all"
							title="Download accumulated Excel dataset of all completed tasks"
						>
							<Database className="w-3 h-3" />
							Dataset ({historyCount})
						</button>
					)}
				</div>
			</div>

			{/* Smooth Animated Progress Bar */}
			<div className="w-full h-3.5 bg-slate-200/90 rounded-full overflow-hidden shadow-inner">
				<div
					className={`h-full rounded-full transition-all duration-500 ease-out ${barFill}`}
					style={{ width: `${clampedMps}%` }}
				/>
			</div>

			{/* Interactive Step Dots */}
			<div className="flex flex-wrap items-center gap-2">
				{evaluation.steps.map((step) => {
					const isDone = step.status === "SUCCESS";
					const isFailed = step.status === "FAILED";
					const isNext = nextPendingStep?.stepId === step.stepId;

					const dotClasses = isDone
						? "bg-emerald-500 text-white border-emerald-600 shadow-sm hover:bg-emerald-600"
						: isFailed
						? "bg-rose-500 text-white border-rose-600 shadow-sm hover:bg-rose-600"
						: isNext
						? "bg-indigo-50 text-indigo-700 border-indigo-400 ring-2 ring-indigo-200 animate-pulse hover:bg-indigo-100"
						: "bg-white text-slate-500 border-slate-300 hover:bg-slate-100";

					return (
						<button
							key={step.stepId}
							type="button"
							disabled={!onToggleStep}
							onClick={() => onToggleStep && onToggleStep(step.stepId)}
							title={
								onToggleStep
									? `Step ${step.stepId}: ${step.status} — Click to toggle (Pending / Complete / Flaw)`
									: `Step ${step.stepId}: ${step.status}`
							}
							className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all duration-300 ${
								onToggleStep
									? "cursor-pointer active:scale-95"
									: "cursor-default"
							} ${dotClasses}`}
						>
							{isDone ? (
								<Check className="w-3 h-3" />
							) : isFailed ? (
								<XCircle className="w-3 h-3" />
							) : (
								<span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
							)}
							Step {step.stepId}
						</button>
					);
				})}
			</div>
		</div>
	);
};

interface EvaluationSummaryProps {
	evaluation: TaskEvaluation;
	history?: TaskEvaluation[];
	onClearHistory?: () => void;
	onToggleStep?: (stepId: number) => void;
	onCompleteNextStep?: () => void;
	onResetProgress?: () => void;
	showProgressBar?: boolean;
	title?: string;
}

export const EvaluationSummary: React.FC<EvaluationSummaryProps> = ({
	evaluation,
	history = [],
	onClearHistory,
	onToggleStep,
	onCompleteNextStep,
	onResetProgress,
	showProgressBar = false,
	title = "Final Analysis — Task Evaluation",
}) => {
	const allTasksDataset = history.length > 0 ? history : [evaluation];

	const statusConfig =
		evaluation.status === "SUCCESS"
			? {
					headerBg: "bg-gradient-to-r from-emerald-50 via-green-50 to-teal-50",
					badge: "bg-green-100 text-green-800 border-green-300",
					border: "border-emerald-300",
					icon: <CheckCircle2 className="w-5 h-5 text-emerald-600" />,
					label: "SUCCESS",
			  }
			: evaluation.status === "FAILED"
			? {
					headerBg: "bg-gradient-to-r from-rose-50 via-red-50 to-orange-50",
					badge: "bg-red-100 text-red-800 border-red-300",
					border: "border-rose-300",
					icon: <XCircle className="w-5 h-5 text-rose-600" />,
					label: "FAILED",
			  }
			: {
					headerBg: "bg-gradient-to-r from-blue-50 via-indigo-50 to-violet-50",
					badge: "bg-indigo-100 text-indigo-800 border-indigo-300",
					border: "border-indigo-200",
					icon: <Clock className="w-5 h-5 text-indigo-600 animate-pulse" />,
					label: "IN PROGRESS",
			  };

	const handleDownloadCurrentTask = () => {
		downloadSingleTaskWorkbook(evaluation);
	};

	const handleDownloadAllTasks = () => {
		downloadEvaluationWorkbook(
			allTasksDataset,
			"ISAA_All_Tasks_Dataset.xls"
		);
	};

	const allStepsComplete =
		evaluation.totalSteps > 0 &&
		evaluation.completedSteps === evaluation.totalSteps;

	return (
		<div
			className={`bg-white rounded-2xl border-2 ${statusConfig.border} shadow-lg overflow-hidden transition-all duration-300`}
		>
			{/* Header: Final Status + Category + 2 Download Buttons */}
			<div
				className={`px-5 py-3.5 ${statusConfig.headerBg} border-b border-gray-200/80 flex flex-wrap items-center justify-between gap-3`}
			>
				<div className="flex items-center gap-2.5 flex-wrap">
					{statusConfig.icon}
					<h4 className="text-sm sm:text-base font-bold text-gray-900">
						{title}
					</h4>
					<span
						className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-sm ${statusConfig.badge}`}
					>
						Task Status: {statusConfig.label}
					</span>
					{evaluation.taskCategory && (
						<span
							className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border shadow-sm ${getCategoryBadgeStyle(
								evaluation.taskCategory
							)}`}
							title="Task category detected by Groq LLM"
						>
							<Tag className="w-3 h-3" />
							{evaluation.taskCategory}
						</span>
					)}
					<span className="text-xs text-gray-500 font-mono">
						{evaluation.requestId}
					</span>
				</div>

				{/* Two Dedicated Download Buttons */}
				<div className="flex items-center gap-2 flex-wrap">
					<button
						type="button"
						onClick={handleDownloadCurrentTask}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 active:scale-95 text-white transition-all shadow-sm"
						title="Download Excel report for THIS task only (with formulas & step log)"
					>
						<Download className="w-3.5 h-3.5" />
						Current Task Report
					</button>
					<button
						type="button"
						onClick={handleDownloadAllTasks}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white transition-all shadow-sm"
						title="Download full accumulated Excel dataset of ALL saved tasks with formula-based averages (AS, CR, CT)"
					>
						<Database className="w-3.5 h-3.5" />
						All Tasks Dataset ({allTasksDataset.length})
					</button>
					{onClearHistory && history.length > 0 && (
						<button
							type="button"
							onClick={onClearHistory}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/90 hover:bg-red-50 text-gray-600 hover:text-red-700 border border-gray-200 transition-all"
							title="Clear saved Excel dataset"
						>
							<Trash2 className="w-3.5 h-3.5" />
							Clear
						</button>
					)}
				</div>
			</div>

			{/* Body */}
			<div className="p-5 space-y-4">
				{showProgressBar && (
					<LiveProgressBar
						evaluation={evaluation}
						onToggleStep={onToggleStep}
						onCompleteNextStep={onCompleteNextStep}
						onResetProgress={onResetProgress}
					/>
				)}

				{/* Single-Task Calculated Metrics ONLY (matching Word layout) */}
				<div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
					<div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
						<div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
							<ListChecks className="w-3.5 h-3.5" />
							Total Steps (TT)
						</div>
						<div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
							{evaluation.totalSteps}
						</div>
					</div>

					<div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
						<div className="text-[11px] font-medium text-slate-500">
							Sub Steps (ST)
						</div>
						<div className="text-base font-bold text-slate-900 mt-1 flex items-center gap-1.5 tabular-nums">
							<span>{evaluation.completedSteps}</span>
							{allStepsComplete && (
								<CheckCircle2
									className="w-4 h-4 text-emerald-600 flex-shrink-0"
									aria-label="All steps completed"
								/>
							)}
						</div>
					</div>

					<div className="bg-blue-50 rounded-xl p-3 border border-blue-200">
						<div className="text-[11px] font-medium text-blue-700">
							MPS (ST/TT×100)
						</div>
						<div className="text-base font-bold text-blue-900 mt-1 flex items-center gap-1.5 tabular-nums">
							<span>{evaluation.mps.toFixed(1)}%</span>
							{evaluation.totalSteps > 0 && evaluation.mps === 100 && (
								<CheckCircle2
									className="w-4 h-4 text-emerald-600 flex-shrink-0"
									aria-label="100% complete"
								/>
							)}
						</div>
					</div>

					<div className="bg-indigo-50 rounded-xl p-3 border border-indigo-200">
						<div className="text-[11px] font-medium text-indigo-700">
							Start Time (ST)
						</div>
						<div className="text-xs font-bold font-mono text-indigo-900 mt-1.5 whitespace-nowrap">
							{formatTimestampLocal(evaluation.taskStartTime)}
						</div>
					</div>

					<div className="bg-indigo-50 rounded-xl p-3 border border-indigo-200">
						<div className="text-[11px] font-medium text-indigo-700">
							End Time (ET)
						</div>
						<div className="text-xs font-bold font-mono text-indigo-900 mt-1.5 whitespace-nowrap">
							{formatTimestampLocal(evaluation.taskEndTime)}
						</div>
					</div>

					<div className="bg-purple-50 rounded-xl p-3 border border-purple-200">
						<div className="text-[11px] font-medium text-purple-700 flex items-center gap-1">
							<Clock className="w-3.5 h-3.5" />
							Total Time (TE)
						</div>
						<div className="text-base font-bold text-purple-900 mt-1 tabular-nums">
							{formatDuration(evaluation.teMs)}
						</div>
					</div>

					<div className="bg-emerald-50 rounded-xl p-3 border border-emerald-200">
						<div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
							<Gauge className="w-3.5 h-3.5" />
							Speed (CS)
						</div>
						<div className="text-base font-bold text-emerald-900 mt-1 tabular-nums">
							{formatCS(evaluation.csPerSec, "sec")}
						</div>
					</div>
				</div>

				{/* Failure reason banner if failed */}
				{evaluation.status === "FAILED" && evaluation.failureReason && (
					<div className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
						<XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
						<div className="min-w-0">
							<span className="font-semibold">Failure Reason: </span>
							<span className="break-words">{evaluation.failureReason}</span>
						</div>
					</div>
				)}

				{/* Auto-saved dataset note */}
				<div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
					<span className="inline-flex items-center gap-1.5">
						<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
						Auto-saved to your Excel dataset ({allTasksDataset.length}{" "}
						{allTasksDataset.length === 1 ? "task" : "tasks"} stored). Download
						the current task or the full formula-calculated dataset anytime.
					</span>
					<span className="text-[11px] text-gray-400">
						Model: {evaluation.model} • v{evaluation.calculationVersion}
					</span>
				</div>
			</div>
		</div>
	);
};
