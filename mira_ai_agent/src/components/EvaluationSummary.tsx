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
	Database,
	Target,
	Zap,
	GitBranch,
	Sparkles,
} from "lucide-react";
import {
	TaskEvaluation,
	calculateSubtaskCount,
	formatTimestampLocal,
	formatDuration,
	formatCS,
	downloadEvaluationWorkbook,
	downloadSingleTaskWorkbook,
	computeObjActSeqCoreMetrics,
	computeCustomFlowCoreMetrics,
} from "../utils/evaluation";
import { CustomFlowComparisonTable } from "./ModuleComparisonTable";

export const getCategoryBadgeStyle = (category?: string): string => {
	const cat = (category || "").toLowerCase();
	if (
		cat.includes("cook") ||
		cat.includes("food") ||
		cat.includes("bak") ||
		cat.includes("kitchen")
	) {
		return "bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-600/40 shadow-sm shadow-amber-200/80";
	}
	if (
		cat.includes("manufact") ||
		cat.includes("industr") ||
		cat.includes("prod") ||
		cat.includes("engin") ||
		cat.includes("assembl") ||
		cat.includes("fabric") ||
		cat.includes("construct") ||
		cat.includes("auto") ||
		cat.includes("mech")
	) {
		return "bg-gradient-to-r from-violet-600 to-purple-600 text-white border-violet-700/40 shadow-sm shadow-violet-200/80";
	}
	if (
		cat.includes("lab") ||
		cat.includes("sci") ||
		cat.includes("elec") ||
		cat.includes("hard") ||
		cat.includes("chem")
	) {
		return "bg-gradient-to-r from-indigo-500 to-blue-600 text-white border-indigo-700/40 shadow-sm shadow-indigo-200/80";
	}
	if (
		cat.includes("soft") ||
		cat.includes("it") ||
		cat.includes("code") ||
		cat.includes("tech") ||
		cat.includes("data") ||
		cat.includes("cyber")
	) {
		return "bg-gradient-to-r from-sky-500 to-cyan-600 text-white border-sky-600/40 shadow-sm shadow-sky-200/80";
	}
	if (
		cat.includes("clean") ||
		cat.includes("maint") ||
		cat.includes("repair") ||
		cat.includes("house") ||
		cat.includes("home")
	) {
		return "bg-gradient-to-r from-teal-500 to-cyan-600 text-white border-teal-600/40 shadow-sm shadow-teal-200/80";
	}
	if (
		cat.includes("health") ||
		cat.includes("med") ||
		cat.includes("safe") ||
		cat.includes("bio") ||
		cat.includes("pharma")
	) {
		return "bg-gradient-to-r from-rose-500 to-pink-600 text-white border-rose-600/40 shadow-sm shadow-rose-200/80";
	}
	if (
		cat.includes("edu") ||
		cat.includes("learn") ||
		cat.includes("admin") ||
		cat.includes("office") ||
		cat.includes("busin") ||
		cat.includes("logist") ||
		cat.includes("finan") ||
		cat.includes("plan")
	) {
		return "bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white border-fuchsia-700/40 shadow-sm shadow-fuchsia-200/80";
	}
	return "bg-gradient-to-r from-indigo-500 to-purple-600 text-white border-indigo-600/40 shadow-sm shadow-indigo-200/80";
};

export const getCategoryInlineStyle = (category?: string): string => {
	const cat = (category || "").toLowerCase();
	let bg = "linear-gradient(90deg,#6366f1,#9333ea)";
	let shadow = "rgba(99,102,241,0.32)";
	if (
		cat.includes("cook") ||
		cat.includes("food") ||
		cat.includes("bak") ||
		cat.includes("kitchen")
	) {
		bg = "linear-gradient(90deg,#f59e0b,#f97316)";
		shadow = "rgba(245,158,11,0.35)";
	} else if (
		cat.includes("manufact") ||
		cat.includes("industr") ||
		cat.includes("prod") ||
		cat.includes("engin") ||
		cat.includes("assembl") ||
		cat.includes("fabric") ||
		cat.includes("construct") ||
		cat.includes("auto") ||
		cat.includes("mech")
	) {
		bg = "linear-gradient(90deg,#7c3aed,#9333ea)";
		shadow = "rgba(124,58,237,0.35)";
	} else if (
		cat.includes("lab") ||
		cat.includes("sci") ||
		cat.includes("elec") ||
		cat.includes("hard") ||
		cat.includes("chem")
	) {
		bg = "linear-gradient(90deg,#6366f1,#2563eb)";
		shadow = "rgba(79,70,229,0.35)";
	} else if (
		cat.includes("soft") ||
		cat.includes("it") ||
		cat.includes("code") ||
		cat.includes("tech") ||
		cat.includes("data") ||
		cat.includes("cyber")
	) {
		bg = "linear-gradient(90deg,#0ea5e9,#0891b2)";
		shadow = "rgba(14,165,233,0.35)";
	} else if (
		cat.includes("clean") ||
		cat.includes("maint") ||
		cat.includes("repair") ||
		cat.includes("house") ||
		cat.includes("home")
	) {
		bg = "linear-gradient(90deg,#14b8a6,#0891b2)";
		shadow = "rgba(20,184,166,0.35)";
	} else if (
		cat.includes("health") ||
		cat.includes("med") ||
		cat.includes("safe") ||
		cat.includes("bio") ||
		cat.includes("pharma")
	) {
		bg = "linear-gradient(90deg,#f43f5e,#db2777)";
		shadow = "rgba(244,63,94,0.35)";
	} else if (
		cat.includes("edu") ||
		cat.includes("learn") ||
		cat.includes("admin") ||
		cat.includes("office") ||
		cat.includes("busin") ||
		cat.includes("logist") ||
		cat.includes("finan") ||
		cat.includes("plan")
	) {
		bg = "linear-gradient(90deg,#c026d3,#db2777)";
		shadow = "rgba(192,38,211,0.35)";
	}
	return `display:inline-flex; align-items:center; gap:5px; background:${bg}; color:#ffffff; border:1px solid rgba(255,255,255,0.28); border-radius:9999px; padding:2px 11px; font-size:11px; font-weight:700; box-shadow:0 2px 6px ${shadow}; letter-spacing:0.01em;`;
};

export const splitActionObject = (
	raw?: string
): { actions: string[]; objects: string[] } => {
	if (!raw || raw.trim() === "—") return { actions: [], objects: [] };
	const parts = raw.split(/\s*(?:→|->)\s*/);
	const parseList = (str?: string) =>
		str
			? Array.from(
					new Set(
						str
							.split(/,\s*/)
							.map((s) => s.trim())
							.filter(Boolean)
					)
			  )
			: [];
	if (parts.length >= 2) {
		return {
			actions: parseList(parts[0]),
			objects: parseList(parts.slice(1).join(", ")),
		};
	}
	return { actions: [], objects: parseList(parts[0]) };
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
			? "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500"
			: evaluation.status === "FAILED"
			? "bg-gradient-to-r from-rose-500 to-red-500"
			: "bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500";

	const nextPendingStep = evaluation.steps.find(
		(s) => s.status === "IN_PROGRESS"
	);
	const clampedMps = Math.min(100, Math.max(0, evaluation.mps));
	const subtaskCount = calculateSubtaskCount(evaluation.totalSteps);

	return (
		<div className="bg-gradient-to-br from-white via-slate-50 to-indigo-50/40 rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3.5">
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<div className="flex items-center gap-2 flex-wrap">
					<div className="p-1.5 bg-indigo-100 rounded-lg text-indigo-600">
						<Sparkles className="w-4 h-4" />
					</div>
					<span className="text-sm font-bold text-slate-900">
						Step Progress
					</span>
					<span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-800 tabular-nums shadow-xs">
						{evaluation.completedSteps} / {evaluation.totalSteps} completed
					</span>
					<span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-600 tabular-nums">
						Subtasks: {subtaskCount}
					</span>
					{evaluation.taskCategory && (
						<span
							className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getCategoryBadgeStyle(
								evaluation.taskCategory
							)}`}
						>
							<Tag className="w-3 h-3" />
							{evaluation.taskCategory}
						</span>
					)}
				</div>

				<div className="flex items-center gap-2 flex-wrap">
					<span className="text-sm font-bold text-indigo-700 tabular-nums mr-1">
						{clampedMps.toFixed(1)}%
					</span>
					{onCompleteNextStep && nextPendingStep && (
						<button
							type="button"
							onClick={onCompleteNextStep}
							className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white transition-all shadow-sm"
						>
							<Check className="w-3.5 h-3.5" />
							Complete Step {nextPendingStep.stepId}
						</button>
					)}
					{onResetProgress && evaluation.steps.length > 0 && (
						<button
							type="button"
							onClick={onResetProgress}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors"
						>
							<RotateCcw className="w-3 h-3" />
							Reset
						</button>
					)}
					{onDownloadAll && historyCount > 0 && (
						<button
							type="button"
							onClick={onDownloadAll}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors"
						>
							<Database className="w-3 h-3" />
							All Data ({historyCount})
						</button>
					)}
				</div>
			</div>

			{/* Smooth Progress Bar */}
			<div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden shadow-inner">
				<div
					className={`h-full rounded-full transition-all duration-300 ease-out ${barFill}`}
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
						? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-emerald-600 shadow-xs hover:brightness-105"
						: isFailed
						? "bg-rose-600 text-white border-rose-700 hover:bg-rose-700"
						: isNext
						? "bg-indigo-50 text-indigo-700 border-indigo-400 hover:bg-indigo-100"
						: "bg-white text-slate-600 border-slate-300 hover:bg-slate-100";

					return (
						<button
							key={step.stepId}
							type="button"
							disabled={!onToggleStep}
							onClick={() => onToggleStep && onToggleStep(step.stepId)}
							className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
								onToggleStep ? "cursor-pointer" : "cursor-default"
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
	compact?: boolean;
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
	compact = false,
	title = "Final Analysis",
}) => {
	const allTasksDataset = history.length > 0 ? history : [evaluation];
	const subtaskCount = calculateSubtaskCount(evaluation.totalSteps);
	const rawActionObject =
		(evaluation.actionObject || "").trim() ||
		Array.from(
			new Set(
				evaluation.steps.flatMap((s) =>
					Array.isArray(s.objectsInvolved) ? s.objectsInvolved : []
				)
			)
		).join(", ") ||
		"—";
	const { actions, objects } = splitActionObject(rawActionObject);

	const statusConfig =
		evaluation.status === "SUCCESS"
			? {
					headerBg: "bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50",
					badge:
						"bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white border-emerald-600/60 shadow-md shadow-emerald-200/80 ring-2 ring-emerald-200/80",
					border: "border-emerald-300",
					icon: <CheckCircle2 className="w-5 h-5 text-emerald-600" />,
					label: "SUCCESS",
			  }
			: evaluation.status === "FAILED"
			? {
					headerBg: "bg-gradient-to-r from-rose-50 via-red-50 to-orange-50",
					badge:
						"bg-gradient-to-r from-rose-500 to-red-600 text-white border-rose-600 shadow-sm shadow-rose-200",
					border: "border-rose-200",
					icon: <XCircle className="w-5 h-5 text-rose-600" />,
					label: "FAILED",
			  }
			: {
					headerBg: "bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50",
					badge:
						"bg-gradient-to-r from-blue-500 to-indigo-600 text-white border-blue-600 shadow-sm",
					border: "border-blue-200",
					icon: <Clock className="w-5 h-5 text-blue-600" />,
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

	return (
		<div
			className={`bg-white rounded-2xl border ${statusConfig.border} shadow-md shadow-slate-200/60 overflow-hidden`}
		>
			{/* Refined Top Status Accent Bar */}
			<div
				className={`h-1 w-full ${
					evaluation.status === "SUCCESS"
						? "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500"
						: evaluation.status === "FAILED"
						? "bg-gradient-to-r from-rose-500 via-red-500 to-orange-500"
						: "bg-gradient-to-r from-blue-500 via-indigo-500 to-sky-500"
				}`}
			/>
			{/* Header: Attractive Task Status + Domain + 2 Download Buttons */}
			<div
				className={`px-5 py-3.5 ${statusConfig.headerBg} border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3`}
			>
				<div className="flex items-center gap-2.5 flex-wrap">
					{statusConfig.icon}
					<h4 className="text-sm sm:text-base font-bold text-slate-900">
						{title}
					</h4>
					<span
						className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusConfig.badge}`}
					>
						{evaluation.status === "SUCCESS" ? (
							<CheckCircle2 className="w-3.5 h-3.5" />
						) : evaluation.status === "FAILED" ? (
							<XCircle className="w-3.5 h-3.5" />
						) : (
							<Clock className="w-3.5 h-3.5" />
						)}
						Task Status: {statusConfig.label}
					</span>
					{evaluation.taskCategory && (
						<span
							className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getCategoryBadgeStyle(
								evaluation.taskCategory
							)}`}
						>
							<Tag className="w-3 h-3" />
							{evaluation.taskCategory}
						</span>
					)}
					<span className="text-[11px] font-semibold text-slate-600 bg-white/90 px-2 py-0.5 rounded-md border border-slate-200 font-mono">
						Trial: {evaluation.requestId}
					</span>
				</div>

				<div className="flex items-center gap-2 flex-wrap">
					<button
						type="button"
						onClick={handleDownloadCurrentTask}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm"
					>
						<Download className="w-3.5 h-3.5" />
						Current Task Report
					</button>
					<button
						type="button"
						onClick={handleDownloadAllTasks}
						className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-sm"
					>
						<Database className="w-3.5 h-3.5" />
						All Tasks Dataset ({allTasksDataset.length})
					</button>
					{onClearHistory && history.length > 0 && (
						<button
							type="button"
							onClick={onClearHistory}
							className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 transition-colors"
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

				{/* Task Name Banner */}
				<div className="bg-gradient-to-r from-slate-50 to-blue-50/40 rounded-xl px-4 py-3 border border-slate-200/90 flex flex-wrap items-center justify-between gap-2">
					<div className="min-w-0">
						<div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
							Task Name
						</div>
						<div className="text-base font-bold text-slate-900 mt-0.5 capitalize break-words">
							{evaluation.taskName}
						</div>
					</div>
					{evaluation.taskCategory && (
						<span
							className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border ${getCategoryBadgeStyle(
								evaluation.taskCategory
							)}`}
						>
							<Tag className="w-3 h-3" />
							Domain: {evaluation.taskCategory}
						</span>
					)}
				</div>

				{/* Refined Action & Object Pill Cards */}
				<div
					className={`grid gap-3.5 ${
						compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"
					}`}
				>
					<div className="bg-blue-50/40 rounded-xl p-3.5 border border-blue-100">
						<div className="flex items-center gap-1.5 text-xs font-bold text-blue-800 mb-2">
							<Zap className="w-3.5 h-3.5 text-blue-600" />
							Actions ({actions.length})
						</div>
						<div className="flex flex-wrap gap-1.5">
							{actions.length > 0 ? (
								actions.map((action, idx) => (
									<span
										key={idx}
										className="px-2.5 py-1 rounded-full text-xs font-medium bg-white text-blue-700 border border-blue-200 shadow-xs"
									>
										{action}
									</span>
								))
							) : (
								<span className="text-xs text-slate-400 italic">—</span>
							)}
						</div>
					</div>

					<div className="bg-emerald-50/40 rounded-xl p-3.5 border border-emerald-100">
						<div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 mb-2">
							<Target className="w-3.5 h-3.5 text-emerald-600" />
							Objects ({objects.length})
						</div>
						<div className="flex flex-wrap gap-1.5">
							{objects.length > 0 ? (
								objects.map((object, idx) => (
									<span
										key={idx}
										className="px-2.5 py-1 rounded-full text-xs font-medium bg-white text-emerald-700 border border-emerald-200 shadow-xs"
									>
										{object}
									</span>
								))
							) : (
								<span className="text-xs text-slate-400 italic">—</span>
							)}
						</div>
					</div>
				</div>

				{/* Metrics Grid — zero overlap in both compact multi-model and full-width views */}
				<div
					className={
						compact
							? "grid grid-cols-2 sm:grid-cols-3 gap-3"
							: "grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3"
					}
				>
					<div className="bg-slate-50/90 rounded-xl p-3 border border-slate-200 min-w-0">
						<div className="text-[11px] font-medium text-slate-500 flex items-center gap-1 leading-tight">
							<ListChecks className="w-3.5 h-3.5 flex-shrink-0" />
							<span>Total Steps (TT)</span>
						</div>
						<div className="text-lg font-bold text-slate-900 mt-1.5 tabular-nums whitespace-nowrap">
							{evaluation.totalSteps}
						</div>
					</div>

					<div className="bg-slate-50/90 rounded-xl p-3 border border-slate-200 min-w-0">
						<div className="text-[11px] font-medium text-slate-500 flex items-center gap-1 leading-tight">
							<GitBranch className="w-3.5 h-3.5 flex-shrink-0" />
							<span>Subtasks (n - 1)</span>
						</div>
						<div className="text-lg font-bold text-slate-900 mt-1.5 tabular-nums whitespace-nowrap">
							{subtaskCount}
						</div>
					</div>

					<div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-3 border border-blue-300 shadow-xs min-w-0">
						<div className="text-[11px] font-semibold text-blue-700 leading-tight">
							Max Progress Score
						</div>
						<div className="text-lg font-extrabold text-blue-900 mt-1.5 flex items-center gap-1.5 tabular-nums whitespace-nowrap">
							<span>{evaluation.mps.toFixed(1)}%</span>
							{evaluation.totalSteps > 0 && evaluation.mps === 100 && (
								<CheckCircle2
									className="w-4 h-4 text-emerald-500 flex-shrink-0"
									aria-label="100% complete"
								/>
							)}
						</div>
					</div>

					<div className="bg-gradient-to-br from-violet-50 to-purple-50 rounded-xl p-3 border border-violet-300 shadow-xs min-w-0">
						<div className="text-[11px] font-semibold text-violet-700 flex items-center gap-1 leading-tight">
							<Clock className="w-3.5 h-3.5 flex-shrink-0" />
							<span>Total Time (TE)</span>
						</div>
						<div className="text-lg font-extrabold text-violet-900 mt-1.5 tabular-nums whitespace-nowrap">
							{formatDuration(evaluation.teMs)}
						</div>
					</div>

					<div className="bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl p-3 border border-teal-300 shadow-xs min-w-0">
						<div className="text-[11px] font-semibold text-teal-700 flex items-center gap-1 leading-tight">
							<Gauge className="w-3.5 h-3.5 flex-shrink-0" />
							<span>Speed (CS)</span>
						</div>
						<div className="text-lg font-extrabold text-teal-900 mt-1.5 tabular-nums whitespace-nowrap">
							{formatCS(evaluation.csPerSec)}
						</div>
					</div>

					<div className="bg-sky-50/60 rounded-xl p-3 border border-sky-200 min-w-0">
						<div className="text-[11px] font-medium text-sky-700 leading-tight">
							Start Time (ST)
						</div>
						<div className="text-xs sm:text-sm font-bold font-mono text-sky-900 mt-2 whitespace-nowrap">
							{formatTimestampLocal(evaluation.taskStartTime)}
						</div>
					</div>

					<div className="bg-sky-50/60 rounded-xl p-3 border border-sky-200 min-w-0">
						<div className="text-[11px] font-medium text-sky-700 leading-tight">
							End Time (ET)
						</div>
						<div className="text-xs sm:text-sm font-bold font-mono text-sky-900 mt-2 whitespace-nowrap">
							{formatTimestampLocal(evaluation.taskEndTime)}
						</div>
					</div>
				</div>

				{/* Success confirmation banner if all steps passed */}
				{evaluation.status === "SUCCESS" && (
					<div className="bg-gradient-to-r from-emerald-50 via-green-50 to-teal-50 border border-emerald-300 rounded-xl px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2 shadow-xs">
						<CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
						<span className="font-semibold">
							Task Completed Successfully —{" "}
							<span className="font-medium text-emerald-800">
								All {evaluation.completedSteps} / {evaluation.totalSteps} steps passed without flaws.
							</span>
						</span>
					</div>
				)}

				{/* Failure reason banner if failed */}
				{evaluation.status === "FAILED" && evaluation.failureReason && (
					<div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
						<XCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
						<div className="min-w-0">
							<span className="font-semibold">Failure Reason: </span>
							<span className="break-words">{evaluation.failureReason}</span>
						</div>
					</div>
				)}

				{/* Core Evaluation Metrics (5 journal metrics per module — vibrant color-coded cards) */}
				{evaluation.totalSteps > 0 && (
					(() => {
						const palettes = [
							{
								card: "bg-gradient-to-br from-blue-50 via-sky-50 to-white border-blue-300 shadow-xs",
								label: "text-blue-700",
								value: "text-blue-950",
								sub: "text-blue-600/80",
							},
							{
								card: "bg-gradient-to-br from-emerald-50 via-teal-50 to-white border-emerald-300 shadow-xs",
								label: "text-emerald-700",
								value: "text-emerald-950",
								sub: "text-emerald-600/80",
							},
							{
								card: "bg-gradient-to-br from-violet-50 via-purple-50 to-white border-violet-300 shadow-xs",
								label: "text-violet-700",
								value: "text-violet-950",
								sub: "text-violet-600/80",
							},
							{
								card: "bg-gradient-to-br from-amber-50 via-orange-50 to-white border-amber-300 shadow-xs",
								label: "text-amber-700",
								value: "text-amber-950",
								sub: "text-amber-700/80",
							},
							{
								card: "bg-gradient-to-br from-cyan-50 via-indigo-50 to-white border-cyan-300 shadow-xs",
								label: "text-cyan-700",
								value: "text-cyan-950",
								sub: "text-cyan-700/80",
							},
						];

						if (evaluation.flowName === "ObjActSeq") {
							const m = computeObjActSeqCoreMetrics(evaluation);
							const items = [
								{ label: "AOBA", value: `${m.aoba.pct.toFixed(1)}%`, sub: `${m.aoba.correct}/${m.aoba.total} pairs`, title: "Action–Object Binding Accuracy = (Correct pairs / Total pairs) × 100" },
								{ label: "STV", value: `${m.stv.pct.toFixed(1)}%`, sub: `${m.stv.valid}/${m.stv.total} valid`, title: "State Transition Validity = (Valid transitions / Total transitions) × 100" },
								{ label: "PSR", value: `${m.psr.pct.toFixed(1)}%`, sub: `${m.psr.satisfied}/${m.psr.total} satisfied`, title: "Precondition Satisfaction Rate = (Satisfied sets / Total sets) × 100" },
								{ label: "EDA-F1", value: `${m.eda.f1Pct.toFixed(1)}%`, sub: `P:${m.eda.precision.toFixed(2)} R:${m.eda.recall.toFixed(2)}`, title: `Execution Dependency Accuracy (TP=${m.eda.tp}, FP=${m.eda.fp}, FN=${m.eda.fn})` },
								{ label: "SVR", value: `${m.svr.pct.toFixed(1)}%`, sub: `${m.svr.valid}/${m.svr.total} sequences`, title: "Sequence Validity Rate = (Valid sequences / Total sequences) × 100" },
							];
							return (
								<div className="bg-gradient-to-r from-indigo-50/60 via-white to-teal-50/60 rounded-xl p-3.5 border border-indigo-200/80 space-y-2.5">
									<div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-indigo-900">
										<span className="inline-flex items-center gap-1.5">
											<Sparkles className="w-3.5 h-3.5 text-indigo-600" />
											ObjActSeq Core Evaluation Metrics (AOBA, STV, PSR, EDA-F1, SVR)
										</span>
										<span className="font-medium text-indigo-600/80 bg-white px-2 py-0.5 rounded-full border border-indigo-100">
											Automated from task run
										</span>
									</div>
									<div className={`grid gap-2.5 ${compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-5"}`}>
										{items.map((item, idx) => {
											const p = palettes[idx % palettes.length];
											return (
												<div key={item.label} title={item.title} className={`rounded-xl px-3 py-2.5 border ${p.card}`}>
													<div className={`text-[10px] font-bold uppercase tracking-wide ${p.label}`}>{item.label}</div>
													<div className={`text-base font-extrabold tabular-nums mt-0.5 ${p.value}`}>{item.value}</div>
													<div className={`text-[10px] font-medium tabular-nums ${p.sub}`}>{item.sub}</div>
												</div>
											);
										})}
									</div>
								</div>
							);
						}
						const m = computeCustomFlowCoreMetrics(evaluation);
						const items = [
							{ label: "IGA", value: `${m.iga.pct.toFixed(1)}%`, sub: `${m.iga.correct}/${m.iga.total} valid`, title: "Instruction Generation Accuracy = (Correct instructions / Total expected) × 100" },
							{ label: "ICS", value: `${m.ics.pct.toFixed(1)}%`, sub: `${m.ics.consistent}/${m.ics.total} consistent`, title: "Instruction Consistency Score = (Consistent instructions / Total instructions) × 100" },
							{ label: "IDA (F1)", value: `${m.ida.f1Pct.toFixed(1)}%`, sub: `P:${m.ida.precision.toFixed(2)} R:${m.ida.recall.toFixed(2)}`, title: `Instruction Dependency Accuracy (TP=${m.ida.tp}, FP=${m.ida.fp}, FN=${m.ida.fn})` },
							{ label: "ICR", value: `${m.icr.pct.toFixed(1)}%`, sub: `${m.icr.covered}/${m.icr.total} covered`, title: "Instruction Coverage Ratio = (Covered activities / Total required) × 100" },
							{ label: "RIS", value: m.ris.pct === null ? "N/A" : `${m.ris.pct >= 0 ? "+" : ""}${m.ris.pct.toFixed(1)}%`, sub: m.ris.qBefore !== null && m.ris.qAfter !== null ? `${m.ris.qBefore.toFixed(0)} → ${m.ris.qAfter.toFixed(0)}` : "No refinement", title: "Refinement Improvement Score = [(Q_after − Q_before) / Q_before] × 100" },
						];
						return (
							<div className="bg-gradient-to-r from-blue-50/60 via-white to-emerald-50/60 rounded-xl p-3.5 border border-blue-200/80 space-y-2.5">
								<div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-blue-900">
									<span className="inline-flex items-center gap-1.5">
										<Sparkles className="w-3.5 h-3.5 text-blue-600" />
										CustomFlow Core Evaluation Metrics (IGA, ICS, IDA, ICR, RIS)
									</span>
									<span className="font-medium text-blue-600/80 bg-white px-2 py-0.5 rounded-full border border-blue-100">
										Automated from task run
									</span>
								</div>
								<div className={`grid gap-2.5 ${compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-5"}`}>
									{items.map((item, idx) => {
										const p = palettes[idx % palettes.length];
										return (
											<div key={item.label} title={item.title} className={`rounded-xl px-3 py-2.5 border ${p.card}`}>
												<div className={`text-[10px] font-bold uppercase tracking-wide ${p.label}`}>{item.label}</div>
												<div className={`text-base font-extrabold tabular-nums mt-0.5 ${p.value}`}>{item.value}</div>
												<div className={`text-[10px] font-medium tabular-nums ${p.sub}`}>{item.sub}</div>
											</div>
										);
									})}
								</div>
							</div>
						);
					})()
				)}

				{/* Live Table 1: CustomFlow Existing vs Proposed (Screen 1 — Individual + All History Excel) */}
				{evaluation.flowName === "CustomFlow" && evaluation.totalSteps > 0 && (
					<CustomFlowComparisonTable evaluation={evaluation} />
				)}

				<div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
					<span className="inline-flex items-center gap-1.5">
						<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
						{allTasksDataset.length}{" "}
						{allTasksDataset.length === 1 ? "task" : "tasks"} saved to Excel dataset (Average Completion Time calculated per Task Domain).
					</span>
				</div>
			</div>
		</div>
	);
};
