import React, { useState } from "react";
import {
	CheckCircle2,
	XCircle,
	Target,
	BookOpen,
	Loader2,
	AlertCircle,
	Clock,
	Pencil,
	Check,
	X,
	Cpu,
	RefreshCw,
} from "lucide-react";
import {
	InstructionGenerationResult,
	ObjActSeqProviderId,
} from "../ObjActSeq/aiProviders";
import { EvaluationSummary, LiveProgressBar } from "./EvaluationSummary";
import {
	TaskEvaluation,
	formatTimestampLocal,
	formatDuration,
	isConsistencyFlawed,
	parseStepNumber,
	downloadEvaluationWorkbook,
	toIsoUtc,
	calculateTE,
	ISAA_INSTRUCTION_TYPES,
	normalizeInstructionType,
} from "../utils/evaluation";

export interface ParsedStepItem {
	number: number;
	description: string;
	requiredState: string;
	resultingState: string;
	type: string;
	dependencies: string;
	consistency: string;
	reason: string;
}

export interface ParsedDependencyRow {
	step: string;
	dependsOn: string;
	objects: string;
	classification: string;
	consistency: string;
}

export const parseStepwiseData = (lines: string[]): ParsedStepItem[] => {
	const parsed: ParsedStepItem[] = [];
	let currentStep: ParsedStepItem | null = null;
	let stepNumber = 0;

	lines.forEach((line) => {
		const cleanLine = line
			.trim()
			.replace(/^\*+\s*/, "")
			.replace(/\*\*/g, "")
			.trim();

		if (cleanLine.match(/^(?:step\s+)?\d+[.):]\s+/i)) {
			if (currentStep) parsed.push(currentStep);
			stepNumber++;
			currentStep = {
				number: stepNumber,
				description: cleanLine.replace(/^(?:step\s+)?\d+[.):]\s*/i, ""),
				requiredState: "",
				resultingState: "",
				type: "",
				dependencies: "",
				consistency: "",
				reason: "",
			};
		} else if (cleanLine.toLowerCase().startsWith("required state:")) {
			if (currentStep) {
				currentStep.requiredState = cleanLine
					.replace(/^required state:\s*/i, "")
					.trim();
			}
		} else if (cleanLine.toLowerCase().startsWith("resulting state:")) {
			if (currentStep) {
				currentStep.resultingState = cleanLine
					.replace(/^resulting state:\s*/i, "")
					.trim();
			}
		} else if (cleanLine.toLowerCase().startsWith("type:")) {
			if (currentStep) {
				currentStep.type = cleanLine.replace(/^type:\s*/i, "").trim();
			}
		} else if (cleanLine.toLowerCase().startsWith("dependencies:")) {
			if (currentStep) {
				currentStep.dependencies = cleanLine
					.replace(/^dependencies:\s*/i, "")
					.trim();
			}
		} else if (cleanLine.toLowerCase().startsWith("consistency:")) {
			if (currentStep) {
				currentStep.consistency = cleanLine
					.replace(/^consistency:\s*/i, "")
					.trim();
			}
		} else if (cleanLine.toLowerCase().startsWith("reason:")) {
			if (currentStep) {
				currentStep.reason = cleanLine.replace(/^reason:\s*/i, "").trim();
			}
		}
	});

	if (currentStep) parsed.push(currentStep);
	return parsed;
};

export const parseDependencyTableRows = (
	lines: string[]
): ParsedDependencyRow[] => {
	const dependencies: ParsedDependencyRow[] = [];

	lines.forEach((line) => {
		const trimmedLine = line.trim();
		const isSeparator = /^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(trimmedLine);
		const isHeader =
			trimmedLine.startsWith("|") && /\|\s*step\s*\|/i.test(trimmedLine);
		if (trimmedLine.startsWith("|") && !isSeparator && !isHeader) {
			const columns = trimmedLine
				.split("|")
				.map((col) => col.trim())
				.filter((col) => col);
			if (columns.length >= 5) {
				dependencies.push({
					step: columns[0],
					dependsOn: columns[1] === "—" ? "None" : columns[1],
					objects: columns[2],
					classification: columns[3],
					consistency: columns[4] === "—" ? "N/A" : columns[4],
				});
			}
		}
	});

	return dependencies;
};

export const parseStepwiseFromText = (text: string): ParsedStepItem[] => {
	const sections = text.split(/(?:^|\n)#{2,4}\s+/).filter((s) => s.trim());
	for (const section of sections) {
		const lines = section
			.trim()
			.split("\n")
			.filter((line) => line.trim());
		const cleanTitle = (lines[0] || "")
			.replace(/[*#_`]/g, "")
			.trim()
			.toLowerCase();
		if (
			cleanTitle.includes("stepwise instructions") ||
			(cleanTitle.includes("classification") &&
				!cleanTitle.includes("dependency"))
		) {
			return parseStepwiseData(lines.slice(1));
		}
	}
	return parseStepwiseData(text.split("\n").filter((l) => l.trim()));
};

export const parseDependencyFromText = (
	text: string
): ParsedDependencyRow[] => {
	const sections = text.split(/(?:^|\n)#{2,4}\s+/).filter((s) => s.trim());
	for (const section of sections) {
		const lines = section
			.trim()
			.split("\n")
			.filter((line) => line.trim());
		const cleanTitle = (lines[0] || "")
			.replace(/[*#_`]/g, "")
			.trim()
			.toLowerCase();
		if (cleanTitle.includes("dependency table")) {
			return parseDependencyTableRows(lines.slice(1));
		}
	}
	return [];
};

export const parseTaskCategoryFromText = (text: string): string => {
	const sections = text.split(/(?:^|\n)#{2,4}\s+/).filter((s) => s.trim());
	for (const section of sections) {
		const lines = section
			.trim()
			.split("\n")
			.filter((line) => line.trim());
		const cleanTitle = (lines[0] || "")
			.replace(/[*#_`]/g, "")
			.trim()
			.toLowerCase();
		if (cleanTitle.includes("task category")) {
			const value = (lines[1] || "")
				.replace(/^\[|\]$/g, "")
				.replace(/[*_`]/g, "")
				.trim();
			if (value) return value;
		}
	}
	return "General Task";
};

const parseFinalPlanLines = (lines: string[]): string[] =>
	lines
		.filter((line) => line.trim().match(/^\d+\./))
		.map((line) => line.trim().replace(/^\d+\.\s*/, ""));

const getStepTypeColor = (stepType: string) => {
	const type = (stepType || "").toLowerCase();
	if (type.includes("simple")) return "bg-blue-100 text-blue-700 border-blue-200";
	if (type.includes("goal") || type.includes("purpose"))
		return "bg-purple-100 text-purple-700 border-purple-200";
	if (type.includes("reason")) return "bg-green-100 text-green-700 border-green-200";
	if (type.includes("sequence")) return "bg-indigo-100 text-indigo-700 border-indigo-200";
	if (type.includes("exclusive")) return "bg-orange-100 text-orange-700 border-orange-200";
	if (type.includes("mandatory")) return "bg-red-100 text-red-700 border-red-200";
	return "bg-slate-100 text-slate-700 border-slate-200";
};

interface ModelRunColumnProps {
	providerId: ObjActSeqProviderId;
	providerLabel: string;
	defaultModelLabel: string;
	genResult?: InstructionGenerationResult | null;
	evaluation?: TaskEvaluation | null;
	isLoading: boolean;
	error?: string | null;
	customStepTypes: Record<number, string>;
	evaluationHistory: TaskEvaluation[];
	isSideBySide: boolean;
	onEditStepType: (stepNum: number, newType: string) => void;
	onToggleStep: (stepId: number) => void;
	onCompleteNextStep: () => void;
	onResetProgress: () => void;
	onClearHistory: () => void;
	onRetry: () => void;
}

export const ModelRunColumn: React.FC<ModelRunColumnProps> = ({
	providerId,
	providerLabel,
	defaultModelLabel,
	genResult,
	evaluation,
	isLoading,
	error,
	customStepTypes,
	evaluationHistory,
	isSideBySide,
	onEditStepType,
	onToggleStep,
	onCompleteNextStep,
	onResetProgress,
	onClearHistory,
	onRetry,
}) => {
	const [editingStep, setEditingStep] = useState<number | null>(null);
	const [editingText, setEditingText] = useState("");

	const headerGradient =
		providerId === "groq"
			? "bg-gradient-to-r from-blue-700 to-indigo-700"
			: providerId === "gemini"
			? "bg-gradient-to-r from-indigo-600 via-purple-600 to-violet-600"
			: providerId === "cloudflare"
			? "bg-gradient-to-r from-orange-600 via-amber-600 to-orange-500"
			: providerId === "cohere"
			? "bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-600"
			: "bg-gradient-to-r from-teal-700 to-emerald-700";
	const accentRing =
		providerId === "groq"
			? "border-blue-200"
			: providerId === "gemini"
			? "border-purple-200"
			: providerId === "cloudflare"
			? "border-orange-200"
			: providerId === "cohere"
			? "border-rose-200"
			: "border-teal-200";

	const getTiming = (stepNum: number) => {
		const streamed = genResult?.stepTimings?.[stepNum];
		if (streamed && streamed.startMs !== null && streamed.endMs !== null) {
			return streamed;
		}
		const startMs = genResult?.taskStartMs ?? null;
		const endMs = genResult?.taskEndMs ?? null;
		return {
			startMs,
			endMs,
			startTime: toIsoUtc(startMs),
			endTime: toIsoUtc(endMs),
			durationMs: calculateTE(startMs, endMs),
		};
	};

	const renderStepCard = (step: ParsedStepItem) => {
		const stepNum = step.number;
		const currentType =
			customStepTypes[stepNum] || step.type || "Simple Instruction";
		const isEditing = editingStep === stepNum;
		const timing = getTiming(stepNum);
		const stepEval = evaluation?.steps.find((s) => s.stepId === stepNum);
		const status = stepEval?.status || "SUCCESS";

		return (
			<div
				key={stepNum}
				className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between gap-2 h-full"
			>
				<div className="space-y-2">
					<div className="flex items-start justify-between gap-1.5 pb-2 border-b border-slate-100">
						<div className="flex items-start gap-2 min-w-0">
							<div
								className={`w-6 h-6 text-white rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5 ${
									status === "IN_PROGRESS"
										? "bg-blue-500"
										: status === "SUCCESS"
										? "bg-emerald-600"
										: "bg-rose-500"
								}`}
							>
								{stepNum}
							</div>
							<h6 className="font-semibold text-slate-900 text-xs leading-snug break-words">
								{step.description}
							</h6>
						</div>
						<button
							type="button"
							onClick={() => onToggleStep(stepNum)}
							title="Click to toggle Completed / Pending / Failed"
							className={`flex-shrink-0 p-1 rounded-full transition-colors ${
								status === "IN_PROGRESS"
									? "bg-blue-100 text-blue-700 hover:bg-blue-200"
									: status === "SUCCESS"
									? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
									: "bg-rose-100 text-rose-700 hover:bg-rose-200"
							}`}
						>
							{status === "IN_PROGRESS" ? (
								<Clock className="w-3 h-3" />
							) : status === "SUCCESS" ? (
								<Check className="w-3 h-3" />
							) : (
								<XCircle className="w-3 h-3" />
							)}
						</button>
					</div>

					<div className="space-y-1.5 text-[11px]">
						<div className="bg-slate-50 border border-slate-200/80 rounded-lg p-1.5">
							<span className="font-semibold text-slate-500 block text-[9px] uppercase tracking-wider mb-0.5">
								Required State
							</span>
							<p className="text-slate-700 leading-snug break-words">
								{step.requiredState || "N/A"}
							</p>
						</div>
						<div className="bg-sky-50/60 border border-sky-200/70 rounded-lg p-2">
							<span className="font-semibold text-sky-900 block text-[10px] uppercase tracking-wider mb-0.5">
								Resulting State
							</span>
							<p className="text-slate-700 leading-relaxed break-words">
								{step.resultingState || "N/A"}
							</p>
						</div>
					</div>
				</div>

				<div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
					<div className="flex items-center justify-between gap-2 text-slate-600">
						<span className="font-medium text-slate-500">Dependencies:</span>
						<span className="font-semibold text-slate-800 break-words">
							{step.dependencies || "none"}
						</span>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-2">
						{isEditing ? (
							<div className="w-full space-y-1.5 bg-slate-50 p-2 rounded-xl border border-blue-200">
								<div className="flex items-center justify-between">
									<span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
										Select Type
									</span>
									<button
										type="button"
										onClick={() => setEditingStep(null)}
										title="Close"
										className="p-0.5 rounded bg-white text-slate-500 hover:text-rose-600 border border-slate-200"
									>
										<X className="w-3 h-3" />
									</button>
								</div>
								<div className="flex flex-wrap gap-1">
									{ISAA_INSTRUCTION_TYPES.map((t) => {
										const isSelected = normalizeInstructionType(editingText) === t;
										return (
											<button
												key={t}
												type="button"
												onClick={() => {
													setEditingText(t);
													onEditStepType(stepNum, t);
													setEditingStep(null);
												}}
												className={`px-2 py-1 rounded-full text-[10px] font-semibold border transition-all inline-flex items-center gap-1 cursor-pointer ${
													isSelected
														? "bg-blue-600 text-white border-blue-600 shadow-xs"
														: "bg-white hover:bg-blue-50 text-slate-700 border-slate-200"
												}`}
											>
												{isSelected && <Check className="w-2.5 h-2.5" />}
												{t}
											</button>
										);
									})}
								</div>
							</div>
						) : (
							<span
								className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${getStepTypeColor(
									currentType
								)}`}
							>
								<span className="break-words">{currentType}</span>
								<button
									type="button"
									onClick={() => {
										setEditingStep(stepNum);
										setEditingText(normalizeInstructionType(currentType));
									}}
									title="Select instruction type"
									className="p-0.5 rounded hover:bg-black/10 opacity-75 hover:opacity-100"
								>
									<Pencil className="w-2.5 h-2.5" />
								</button>
							</span>
						)}

						<span className="text-[11px] font-medium text-slate-600 flex items-center gap-1">
							Consistency:
							<span
								className={`px-1.5 py-0.5 rounded font-semibold ${
									isConsistencyFlawed(step.consistency)
										? "bg-rose-100 text-rose-800"
										: step.consistency?.toLowerCase().includes("yes")
										? "bg-emerald-100 text-emerald-800"
										: "bg-slate-100 text-slate-700"
								}`}
							>
								{step.consistency || "N/A"}
							</span>
						</span>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100 font-mono text-[10px] text-slate-600">
						<span>
							Start:{" "}
							<strong className="text-sky-800">
								{formatTimestampLocal(timing.startTime)}
							</strong>
						</span>
						<span>
							End:{" "}
							<strong className="text-sky-800">
								{formatTimestampLocal(timing.endTime)}
							</strong>
						</span>
						<span>
							TE:{" "}
							<strong className="text-violet-700">
								{formatDuration(timing.durationMs)}
							</strong>
						</span>
					</div>
				</div>
			</div>
		);
	};

	const renderFormattedOutput = (text: string) => {
		const sections = text.split(/(?:^|\n)#{2,4}\s+/).filter((s) => s.trim());
		const stepwiseSection = sections.find((s) => {
			const title = (s.split("\n")[0] || "").replace(/[*#_`]/g, "").trim().toLowerCase();
			return (
				title.includes("stepwise instructions") ||
				(title.includes("classification") && !title.includes("dependency"))
			);
		});
		const depSection = sections.find((s) =>
			(s.split("\n")[0] || "").toLowerCase().includes("dependency table")
		);
		const planSection = sections.find((s) => {
			const title = (s.split("\n")[0] || "").toLowerCase();
			return title.includes("final sequenced plan") || title.includes("final plan");
		});

		const parsedSteps = stepwiseSection
			? parseStepwiseData(stepwiseSection.split("\n").slice(1).filter((l) => l.trim()))
			: parseStepwiseData(text.split("\n").filter((l) => l.trim()));
		const depRows = depSection
			? parseDependencyTableRows(depSection.split("\n").slice(1).filter((l) => l.trim()))
			: [];
		const planSteps = planSection
			? parseFinalPlanLines(planSection.split("\n").slice(1).filter((l) => l.trim()))
			: [];

		return (
			<div className="space-y-4">
				{/* Stepwise Instructions — Single Horizontal Scroll Row */}
				{parsedSteps.length > 0 && (
					<div className="space-y-2.5">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h5 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
								<BookOpen className="w-4 h-4 text-blue-600" />
								Stepwise Instructions ({parsedSteps.length})
							</h5>
							<span className="text-[11px] text-slate-500">
								Scroll sideways to view all steps → Click check icon to toggle status
							</span>
						</div>
						<div className="flex flex-nowrap overflow-x-auto gap-3 pb-3 items-stretch">
							{parsedSteps.map((s) => (
								<div
									key={s.number}
									className="w-[260px] sm:w-[280px] flex-shrink-0 flex flex-col"
								>
									{renderStepCard(s)}
								</div>
							))}
						</div>
					</div>
				)}

				{/* Dependency & Step Timing Table */}
				{depRows.length > 0 && (
					<div className="space-y-2.5">
						<h5 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
							<Target className="w-4 h-4 text-indigo-600" />
							Dependency &amp; Step Timing Table
						</h5>
						<div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
							<table className="w-full text-xs sm:text-sm border-collapse">
								<thead className="bg-slate-100 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
									<tr>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Step</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Depends On</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Objects</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Classification</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Consistency</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap text-sky-800 bg-sky-50">
											Start Time
										</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap text-sky-800 bg-sky-50">
											End Time
										</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap text-violet-800 bg-violet-50">
											Duration (TE)
										</th>
										<th className="px-3 py-2.5 text-left whitespace-nowrap">Status</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{depRows.map((row, rowIndex) => {
										const stepNum = parseStepNumber(row.step, rowIndex + 1);
										const classification =
											customStepTypes[stepNum] || row.classification;
										const stepEval = evaluation?.steps.find(
											(s) => s.stepId === stepNum
										);
										const timing = getTiming(stepNum);
										const stepStatus =
											stepEval?.status ||
											(isConsistencyFlawed(row.consistency)
												? "FAILED"
												: "SUCCESS");

										return (
											<tr key={rowIndex} className="hover:bg-slate-50">
												<td className="px-3 py-2.5 whitespace-nowrap">
													<div className="w-6 h-6 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center text-xs font-bold">
														{row.step}
													</div>
												</td>
												<td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
													{row.dependsOn}
												</td>
												<td className="px-3 py-2.5 text-slate-700">
													{row.objects}
												</td>
												<td className="px-3 py-2.5 whitespace-nowrap">
													<span
														className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${getStepTypeColor(
															classification
														)}`}
													>
														{classification}
													</span>
												</td>
												<td className="px-3 py-2.5 whitespace-nowrap">
													<span
														className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
															isConsistencyFlawed(row.consistency)
																? "bg-rose-100 text-rose-700"
																: row.consistency === "Yes"
																? "bg-emerald-100 text-emerald-700"
																: "bg-slate-100 text-slate-700"
														}`}
													>
														{row.consistency}
													</span>
												</td>
												<td className="px-3 py-2.5 font-mono text-[11px] text-sky-800 whitespace-nowrap bg-sky-50/40">
													{formatTimestampLocal(timing.startTime)}
												</td>
												<td className="px-3 py-2.5 font-mono text-[11px] text-sky-800 whitespace-nowrap bg-sky-50/40">
													{formatTimestampLocal(timing.endTime)}
												</td>
												<td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-violet-800 whitespace-nowrap bg-violet-50/40">
													{formatDuration(timing.durationMs)}
												</td>
												<td className="px-3 py-2.5 whitespace-nowrap">
													<button
														type="button"
														onClick={() => onToggleStep(stepNum)}
														className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
															stepStatus === "SUCCESS"
																? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200"
																: stepStatus === "FAILED"
																? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
																: "bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200"
														}`}
													>
														{stepStatus === "SUCCESS" ? (
															<Check className="w-3 h-3" />
														) : stepStatus === "FAILED" ? (
															<XCircle className="w-3 h-3" />
														) : (
															<Clock className="w-3 h-3" />
														)}
														{stepStatus}
													</button>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{/* Final Sequenced Plan */}
				{planSteps.length > 0 && (
					<div className="space-y-2">
						<h5 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
							<BookOpen className="w-4 h-4 text-teal-600" />
							Final Sequenced Plan
						</h5>
						<div className="bg-slate-50/70 rounded-xl border border-slate-200 p-4">
							<ol className="space-y-2 text-xs sm:text-sm">
								{planSteps.map((step, idx) => {
									const sEval = evaluation?.steps.find(
										(s) => s.stepId === idx + 1
									);
									const sStatus = sEval?.status || evaluation?.status || "SUCCESS";
									return (
										<li
											key={idx}
											onClick={() => onToggleStep(idx + 1)}
											className="flex items-start gap-2 cursor-pointer hover:bg-white rounded-lg px-2 py-1 -mx-2 transition-colors"
										>
											{sStatus === "SUCCESS" ? (
												<CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
											) : sStatus === "FAILED" ? (
												<XCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
											) : (
												<Clock className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
											)}
											<span className="font-semibold text-slate-500 flex-shrink-0">
												{idx + 1}.
											</span>
											<span className="text-slate-800 break-words">{step}</span>
										</li>
									);
								})}
							</ol>
						</div>
					</div>
				)}

				{parsedSteps.length === 0 && (
					<p className="text-sm text-slate-700 whitespace-pre-wrap break-words bg-slate-50 p-4 rounded-xl border border-slate-200">
						{text}
					</p>
				)}
			</div>
		);
	};

	const activeModelName = genResult?.model || evaluation?.model || defaultModelLabel;

	return (
		<div
			className={`bg-white rounded-2xl border ${accentRing} shadow-md overflow-hidden flex flex-col`}
		>
			{/* Friendly Model Column Header */}
			<div
				className={`${headerGradient} px-5 py-3.5 flex flex-wrap items-center justify-between gap-2`}
			>
				<div className="flex items-center gap-2.5 min-w-0">
					<div className="w-8 h-8 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center flex-shrink-0">
						<Cpu className="w-4 h-4 text-white" />
					</div>
					<div className="min-w-0">
						<h4 className="text-sm sm:text-base font-bold text-white leading-tight">
							{providerLabel}
						</h4>
						<p className="text-[11px] font-mono text-white/80 truncate">
							{activeModelName}
						</p>
					</div>
				</div>

				<div className="flex items-center gap-2">
					{isLoading ? (
						<span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/20 text-white">
							<Loader2 className="w-3 h-3 animate-spin" />
							Generating...
						</span>
					) : evaluation?.status === "SUCCESS" ? (
						<span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400/25 text-emerald-50 border border-emerald-300/40">
							<CheckCircle2 className="w-3 h-3" />
							SUCCESS
						</span>
					) : evaluation?.status === "FAILED" ? (
						<span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/30 text-rose-50 border border-rose-300/40">
							<XCircle className="w-3 h-3" />
							FAILED
						</span>
					) : null}

					{!isLoading && (
						<button
							type="button"
							onClick={onRetry}
							className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors"
							title={`Regenerate with ${providerLabel}`}
						>
							<RefreshCw className="w-3 h-3" />
							Retry
						</button>
					)}
				</div>
			</div>

			{/* Column Body */}
			<div className="p-4 sm:p-5 space-y-5 flex-1">
				{isLoading && (
					<div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
						<div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center">
							<Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
						</div>
						<div className="space-y-1">
							<p className="text-sm font-semibold text-slate-900">
								Running {providerLabel}...
							</p>
							<p className="text-xs text-slate-500">
								Generating classified steps, dependencies, and live timings.
							</p>
						</div>
					</div>
				)}

				{!isLoading && error && (
					<div className="space-y-4">
						<div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
							<AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
							<div className="min-w-0 space-y-2">
								<p className="text-sm font-semibold text-rose-900">
									{providerLabel} could not complete this task
								</p>
								<p className="text-xs text-rose-700 break-words">{error}</p>
								<button
									type="button"
									onClick={onRetry}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors"
								>
									<RefreshCw className="w-3.5 h-3.5" />
									Try {providerLabel} Again
								</button>
							</div>
						</div>
						{evaluation && (
							<EvaluationSummary
								evaluation={evaluation}
								history={evaluationHistory}
								onClearHistory={onClearHistory}
								compact={isSideBySide}
								title={`${providerLabel} Score Summary`}
							/>
						)}
					</div>
				)}

				{!isLoading && !error && genResult?.text && (
					<>
						{/* Per-model Step Progress Bar */}
						{evaluation && (
							<LiveProgressBar
								evaluation={evaluation}
								historyCount={evaluationHistory.length}
								onDownloadAll={() =>
									downloadEvaluationWorkbook(
										evaluationHistory.length > 0
											? evaluationHistory
											: [evaluation],
										"ISAA_All_Tasks_Dataset.xls"
									)
								}
								onToggleStep={onToggleStep}
								onCompleteNextStep={onCompleteNextStep}
								onResetProgress={onResetProgress}
							/>
						)}

						{/* All Steps, Dependency Table & Final Plan */}
						{renderFormattedOutput(genResult.text)}

						{/* Final Score & Evaluation Summary Card */}
						{evaluation && (
							<div className="pt-3 border-t-2 border-dashed border-slate-200 space-y-2.5">
								<h5 className="text-sm sm:text-base font-bold text-slate-900">
									{providerLabel} — Final Score &amp; Analysis
								</h5>
								<EvaluationSummary
									evaluation={evaluation}
									history={evaluationHistory}
									onClearHistory={onClearHistory}
									onToggleStep={onToggleStep}
									onCompleteNextStep={onCompleteNextStep}
									onResetProgress={onResetProgress}
									showProgressBar={false}
									compact={isSideBySide}
									title={`${providerLabel} Final Analysis`}
								/>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
};
