import React, { useState, useEffect, useCallback, useRef } from "react";
import {
	CheckCircle2,
	XCircle,
	Target,
	Zap,
	BookOpen,
	Loader2,
	AlertCircle,
	Settings,
	Clock,
	Pencil,
	Check,
	X,
} from "lucide-react";
import { SearchResult, AIProvider } from "../types";
import {
	generateInstructionsWithTiming,
	InstructionGenerationResult,
} from "../ObjActSeq/aiProviders";
import { AIProviderSelector } from "./AIProviderSelector";
import {
	EvaluationSummary,
	LiveProgressBar,
} from "./EvaluationSummary";
import {
	TaskEvaluation,
	StepEvent,
	buildTaskEvaluation,
	createRequestId,
	formatTimestampLocal,
	formatDuration,
	isConsistencyFlawed,
	parseDependencyIds,
	parseStepNumber,
	hasDependencyOrderViolation,
	loadEvaluationLog,
	appendEvaluationRecord,
	clearEvaluationLog,
	downloadEvaluationWorkbook,
	toIsoUtc,
	calculateTE,
} from "../utils/evaluation";

interface ParsedStepItem {
	number: number;
	description: string;
	requiredState: string;
	resultingState: string;
	type: string;
	dependencies: string;
	consistency: string;
	reason: string;
}

interface ParsedDependencyRow {
	step: string;
	dependsOn: string;
	objects: string;
	classification: string;
	consistency: string;
}

interface TaskDetailsProps {
	result: SearchResult | null;
	hasSearched: boolean;
	duration: string;
	isGeneratingDuration: boolean;
	durationError: string | null;
	generateDuration: () => void;
}

export const TaskDetails: React.FC<TaskDetailsProps> = ({
	result,
	hasSearched,
	duration,
	isGeneratingDuration,
	durationError,
	generateDuration,
}) => {
	if (!hasSearched || !result) return null;
	const { item } = result;

	const actionList = item.Actions
		? item.Actions.split(/,\s*|\n/).map((a) => a.trim()).filter(Boolean)
		: [];
	const objectList = item.Objects
		? item.Objects.split(/,\s*|\n/).map((o) => o.trim()).filter(Boolean)
		: [];

	return (
		<div className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden w-full">
			<div className="bg-gradient-to-r from-blue-700 via-sky-700 to-teal-600 px-5 py-3.5">
				<h3 className="text-base sm:text-lg font-semibold text-white">Task Details</h3>
			</div>

			<div className="divide-y divide-gray-100">
				{/* Duration Box */}
				<div className="p-4 hover:bg-gray-50/70 transition-colors">
					<div className="flex items-center justify-between mb-2">
						<div className="flex items-center gap-2">
							<div className="p-1.5 bg-blue-100 rounded-lg text-blue-600 flex-shrink-0">
								<Clock className="w-4 h-4" />
							</div>
							<h4 className="font-semibold text-gray-900 text-sm">Duration</h4>
						</div>
						{!isGeneratingDuration && !durationError && duration && (
							<button
								onClick={generateDuration}
								className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors flex items-center gap-1"
							>
								<Settings className="w-3 h-3" />
								Regenerate
							</button>
						)}
					</div>

					<div className="pt-0.5">
						{isGeneratingDuration && (
							<div className="flex items-center gap-2 text-blue-600 text-xs py-1">
								<Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
								<span className="font-medium">Estimating complexity...</span>
							</div>
						)}

						{durationError && (
							<div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-700 flex items-start gap-2">
								<AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
								<div className="flex-1 min-w-0">
									<p className="font-medium">Failed to estimate</p>
									<p className="text-red-600 text-[11px] break-words mt-0.5">{durationError}</p>
									<button
										onClick={generateDuration}
										className="mt-1.5 text-xs bg-red-100 hover:bg-red-200 text-red-700 px-2 py-0.5 rounded transition-colors"
									>
										Try Again
									</button>
								</div>
							</div>
						)}

						{duration && !isGeneratingDuration && !durationError && (
							<p className="text-gray-800 font-bold text-base leading-tight break-words">
								{duration}
							</p>
						)}
					</div>
				</div>

				{/* Actions Box */}
				<div className="p-4 hover:bg-gray-50/70 transition-colors">
					<div className="flex items-center gap-2 mb-2">
						<div className="p-1.5 bg-green-100 rounded-lg text-green-600 flex-shrink-0">
							<Zap className="w-4 h-4" />
						</div>
						<h4 className="font-semibold text-gray-900 text-sm">Actions</h4>
					</div>

					<div className="flex flex-wrap gap-1.5">
						{actionList.length > 0 ? (
							actionList.map((action, idx) => (
								<span
									key={idx}
									className="px-2.5 py-1 bg-green-50 text-green-700 border border-green-200 rounded-md text-xs font-medium break-all"
								>
									{action}
								</span>
							))
						) : (
							<span className="text-gray-500 text-xs italic">
								{item.Actions || "None"}
							</span>
						)}
					</div>
				</div>

				{/* Objects Box */}
				<div className="p-4 hover:bg-gray-50/70 transition-colors">
					<div className="flex items-center gap-2 mb-2">
						<div className="p-1.5 bg-purple-100 rounded-lg text-purple-600 flex-shrink-0">
							<Target className="w-4 h-4" />
						</div>
						<h4 className="font-semibold text-gray-900 text-sm">Objects</h4>
					</div>

					<div className="flex flex-wrap gap-1.5">
						{objectList.length > 0 ? (
							objectList.map((object, idx) => (
								<span
									key={idx}
									className="px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-md text-xs font-medium break-all"
								>
									{object}
								</span>
							))
						) : (
							<span className="text-gray-500 text-xs italic">
								{item.Objects || "None"}
							</span>
						)}
					</div>
				</div>
			</div>
		</div>
	);
};

interface ResultsTableProps {
	result: SearchResult | null;
	hasSearched: boolean;
	query: string;
}

export const ResultsTable: React.FC<ResultsTableProps> = ({
	result,
	hasSearched,
	query,
}) => {
	const [instructions, setInstructions] = useState<string>("");
	const [generationResult, setGenerationResult] =
		useState<InstructionGenerationResult | null>(null);
	const [isGeneratingInstructions, setIsGeneratingInstructions] =
		useState(false);
	const [instructionsError, setInstructionsError] = useState<string | null>(
		null
	);
	const [selectedProvider, setSelectedProvider] = useState<AIProvider>("groq");
	const [customStepTypes, setCustomStepTypes] = useState<Record<number, string>>({});
	const [editingStepIndex, setEditingStepIndex] = useState<number | null>(null);
	const [editingTagText, setEditingTagText] = useState<string>("");
	const [activeRequestId, setActiveRequestId] = useState<string>("");
	const [taskEvaluation, setTaskEvaluation] = useState<TaskEvaluation | null>(
		null
	);
	const [evaluationHistory, setEvaluationHistory] = useState<TaskEvaluation[]>(
		() => loadEvaluationLog()
	);
	const [stepStatusOverrides, setStepStatusOverrides] = useState<
		Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS">
	>({});
	const requestCounterRef = useRef(0);

	const parseTaskCategoryFromText = (text: string): string => {
		const sections = text.split("####").filter((s) => s.trim());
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

	const handleToggleStep = (stepId: number) => {
		if (!taskEvaluation) return;
		const existing = taskEvaluation.steps.find((s) => s.stepId === stepId);
		if (!existing) return;
		const nextStatus: "SUCCESS" | "FAILED" | "IN_PROGRESS" =
			existing.status === "IN_PROGRESS"
				? "SUCCESS"
				: existing.status === "SUCCESS"
				? "FAILED"
				: "IN_PROGRESS";
		setStepStatusOverrides((prev) => ({ ...prev, [stepId]: nextStatus }));
	};

	const handleCompleteNextStep = () => {
		if (!taskEvaluation) return;
		const nextPending = taskEvaluation.steps.find(
			(s) => s.status === "IN_PROGRESS"
		);
		if (!nextPending) return;
		setStepStatusOverrides((prev) => ({
			...prev,
			[nextPending.stepId]: "SUCCESS",
		}));
	};

	const handleResetProgress = () => {
		if (!taskEvaluation) return;
		const next: Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS"> = {};
		taskEvaluation.steps.forEach((s) => {
			next[s.stepId] = "IN_PROGRESS";
		});
		setStepStatusOverrides(next);
	};

	const handleClearHistory = () => {
		clearEvaluationLog();
		setEvaluationHistory([]);
	};

	const generateAIInstructions = useCallback(
		async (providerOverride?: AIProvider) => {
			if (!result?.item) return;
			const providerToUse = providerOverride ?? selectedProvider;
			const callSeq = ++requestCounterRef.current;
			const reqId = createRequestId("OA");
			const startedAtMs = Date.now();

			setActiveRequestId(reqId);
			setIsGeneratingInstructions(true);
			setInstructionsError(null);
			setInstructions("");
			setGenerationResult(null);
			setCustomStepTypes({});
			setStepStatusOverrides({});
			setEditingStepIndex(null);
			setEditingTagText("");
			setTaskEvaluation(
				buildTaskEvaluation({
					requestId: reqId,
					taskId: `${reqId}-T1`,
					flowName: "ObjActSeq",
					model: providerToUse,
					taskName: result.item.Description,
					goalDefinition: `Generate valid, consistent ISAA steps for: ${result.item.Description}`,
					steps: [],
					taskStartMs: startedAtMs,
					taskEndMs: null,
					inProgress: true,
				})
			);

			try {
				const genResult = await generateInstructionsWithTiming(
					result.item.Description,
					result.item.Actions,
					result.item.Objects,
					providerToUse
				);
				if (callSeq !== requestCounterRef.current) return;
				setGenerationResult(genResult);
				setInstructions(genResult.text);
			} catch (error) {
				if (callSeq !== requestCounterRef.current) return;
				const endedAtMs = Date.now();
				const errMsg =
					error instanceof Error
						? error.message
						: "Failed to generate instructions";
				setInstructionsError(errMsg);
				const failedEval = buildTaskEvaluation({
					requestId: reqId,
					taskId: `${reqId}-T1`,
					flowName: "ObjActSeq",
					model: providerToUse,
					taskName: result.item.Description,
					goalDefinition: `Generate valid, consistent ISAA steps for: ${result.item.Description}`,
					steps: [],
					taskStartMs: startedAtMs,
					taskEndMs: endedAtMs,
					taskError: errMsg,
				});
				setTaskEvaluation(failedEval);
				setEvaluationHistory(appendEvaluationRecord(failedEval));
			} finally {
				if (callSeq === requestCounterRef.current) {
					setIsGeneratingInstructions(false);
				}
			}
		},
		[result, selectedProvider]
	);

	useEffect(() => {
		if (result && result.item) {
			setCustomStepTypes({});
			setStepStatusOverrides({});
			setEditingStepIndex(null);
			setEditingTagText("");
			generateAIInstructions(selectedProvider);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [result]);

	const handleProviderChange = (provider: AIProvider) => {
		setSelectedProvider(provider);
		if (result?.item) {
			generateAIInstructions(provider);
		}
	};

	const getStepTypeColor = (stepType: string) => {
		const type = (stepType || "").toLowerCase();
		if (type.includes("simple")) {
			return "bg-blue-100 text-blue-700 border-blue-200";
		} else if (type.includes("goal") || type.includes("purpose")) {
			return "bg-purple-100 text-purple-700 border-purple-200";
		} else if (type.includes("reason")) {
			return "bg-green-100 text-green-700 border-green-200";
		} else if (
			type.includes("sequence") ||
			type.includes("instruction in sequence")
		) {
			return "bg-indigo-100 text-indigo-700 border-indigo-200";
		} else if (type.includes("exclusive")) {
			return "bg-orange-100 text-orange-700 border-orange-200";
		} else if (type.includes("mandatory")) {
			return "bg-red-100 text-red-700 border-red-200";
		}
		return "bg-gray-100 text-gray-700 border-gray-200";
	};

	const parseStepwiseData = (lines: string[]): ParsedStepItem[] => {
		const parsed: ParsedStepItem[] = [];
		let currentStep: ParsedStepItem | null = null;
		let stepNumber = 0;

		lines.forEach((line) => {
			const trimmedLine = line.trim();
			const cleanLine = trimmedLine
				.replace(/^\*+\s*/, "")
				.replace(/\*\*/g, "")
				.trim();

			if (cleanLine.match(/^\d+\./)) {
				if (currentStep) {
					parsed.push(currentStep);
				}
				stepNumber++;
				currentStep = {
					number: stepNumber,
					description: cleanLine.replace(/^\d+\.\s*/, ""),
					requiredState: "",
					resultingState: "",
					type: "",
					dependencies: "",
					consistency: "",
					reason: "",
				};
			} else if (cleanLine.toLowerCase().startsWith("required state:")) {
				if (currentStep)
					currentStep.requiredState = cleanLine
						.replace(/^required state:\s*/i, "")
						.trim();
			} else if (cleanLine.toLowerCase().startsWith("resulting state:")) {
				if (currentStep)
					currentStep.resultingState = cleanLine
						.replace(/^resulting state:\s*/i, "")
						.trim();
			} else if (cleanLine.toLowerCase().startsWith("type:")) {
				if (currentStep)
					currentStep.type = cleanLine.replace(/^type:\s*/i, "").trim();
			} else if (cleanLine.toLowerCase().startsWith("dependencies:")) {
				if (currentStep)
					currentStep.dependencies = cleanLine
						.replace(/^dependencies:\s*/i, "")
						.trim();
			} else if (cleanLine.toLowerCase().startsWith("consistency:")) {
				if (currentStep)
					currentStep.consistency = cleanLine
						.replace(/^consistency:\s*/i, "")
						.trim();
			} else if (cleanLine.toLowerCase().startsWith("reason:")) {
				if (currentStep)
					currentStep.reason = cleanLine.replace(/^reason:\s*/i, "").trim();
			}
		});

		if (currentStep) {
			parsed.push(currentStep);
		}
		return parsed;
	};

	const parseStepwiseFromText = (text: string): ParsedStepItem[] => {
		const sections = text.split("####").filter((s) => s.trim());
		for (const section of sections) {
			const lines = section
				.trim()
				.split("\n")
				.filter((line) => line.trim());
			const rawTitle = lines[0]?.trim() || "";
			const cleanTitle = rawTitle.replace(/[*#_`]/g, "").trim().toLowerCase();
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

	const parseDependencyFromText = (text: string): ParsedDependencyRow[] => {
		const sections = text.split("####").filter((s) => s.trim());
		for (const section of sections) {
			const lines = section
				.trim()
				.split("\n")
				.filter((line) => line.trim());
			const rawTitle = lines[0]?.trim() || "";
			const cleanTitle = rawTitle.replace(/[*#_`]/g, "").trim().toLowerCase();
			if (cleanTitle.includes("dependency table")) {
				return parseDependencyTable(lines.slice(1));
			}
		}
		return [];
	};

	const getStepTimingInfo = useCallback(
		(stepNum: number, genResult: InstructionGenerationResult | null) => {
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
				timingSource: "call" as const,
			};
		},
		[]
	);

	// Recompute & persist ObjActSeq evaluation whenever a generation completes or custom types change
	useEffect(() => {
		if (!generationResult || !result?.item || !activeRequestId) return;

		const stepwiseItems = parseStepwiseFromText(generationResult.text);
		const depRows = parseDependencyFromText(generationResult.text);
		const totalSteps = Math.max(stepwiseItems.length, depRows.length);
		const taskId = `${activeRequestId}-T1`;
		const taskCategory = parseTaskCategoryFromText(generationResult.text);
		const stepEvents: StepEvent[] = [];

		for (let idx = 0; idx < totalSteps; idx++) {
			const stepItem =
				stepwiseItems.find((s) => s.number === idx + 1) || stepwiseItems[idx];
			const depRow =
				depRows.find((r) => parseStepNumber(r.step, -1) === idx + 1) ||
				depRows[idx];
			const stepNum =
				stepItem?.number ||
				(depRow ? parseStepNumber(depRow.step, idx + 1) : idx + 1);

			const classification =
				customStepTypes[stepNum] ||
				depRow?.classification ||
				stepItem?.type ||
				"";
			const consistency =
				depRow?.consistency || stepItem?.consistency || "N/A";
			const depIds = parseDependencyIds(
				depRow?.dependsOn || stepItem?.dependencies
			);
			const timing = getStepTimingInfo(stepNum, generationResult);

			const stepErrors: string[] = [];
			if (!stepItem?.description && !depRow) {
				stepErrors.push("Missing step description");
			}
			if (stepItem && !stepItem.requiredState) {
				stepErrors.push("Missing required state");
			}
			if (stepItem && !stepItem.resultingState) {
				stepErrors.push("Missing resulting state");
			}
			if (!classification.trim()) {
				stepErrors.push("Missing classification");
			}
			if (
				isConsistencyFlawed(stepItem?.consistency) ||
				isConsistencyFlawed(depRow?.consistency)
			) {
				stepErrors.push("Consistency check failed (No)");
			}
			if (hasDependencyOrderViolation(stepNum, depIds)) {
				stepErrors.push(`Dependency order violation (${depIds.join(", ")})`);
			}
			if (timing.startMs === null || timing.endMs === null) {
				stepErrors.push("Missing start/end timestamp");
			}

			const overrideStatus = stepStatusOverrides[stepNum];
			const computedStatus =
				overrideStatus || (stepErrors.length === 0 ? "SUCCESS" : "FAILED");
			const errorText =
				computedStatus === "FAILED"
					? stepErrors.join("; ") || "Flaw reported on this step"
					: "";

			stepEvents.push({
				requestId: activeRequestId,
				taskId,
				stepId: stepNum,
				description: stepItem?.description || `Step ${stepNum}`,
				mandatory: true,
				executionMode: depIds.length === 0 && stepNum > 1 ? "PARALLEL" : "SEQUENTIAL",
				dependencyIds: depIds,
				startTime: timing.startTime,
				endTime: timing.endTime,
				startMs: timing.startMs,
				endMs: timing.endMs,
				durationMs: timing.durationMs,
				status: computedStatus,
				classification,
				consistency,
				objectsInvolved: depRow?.objects
					? depRow.objects.split(/,\s*/).filter(Boolean)
					: [],
				error: errorText,
				timingSource: timing.timingSource,
			});
		}

		const anyPending = stepEvents.some((s) => s.status === "IN_PROGRESS");
		const evalRecord = buildTaskEvaluation({
			requestId: activeRequestId,
			taskId,
			flowName: "ObjActSeq",
			model: generationResult.model,
			taskCategory,
			taskName: result.item.Description,
			goalDefinition: `All ${stepEvents.length} ObjActSeq steps generated and verified without flaws`,
			steps: stepEvents,
			taskStartMs: generationResult.taskStartMs,
			taskEndMs: generationResult.taskEndMs,
			inProgress: anyPending,
		});

		setTaskEvaluation(evalRecord);
		setEvaluationHistory(appendEvaluationRecord(evalRecord));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [generationResult, customStepTypes, stepStatusOverrides, activeRequestId]);

	const formatISAAInstructions = (text: string) => {
		const sections = text.split("####").filter((section) => section.trim());
		const formattedSections: JSX.Element[] = [];

		sections.forEach((section, index) => {
			const lines = section
				.trim()
				.split("\n")
				.filter((line) => line.trim());
			const rawTitle = lines[0]?.trim() || "";
			const cleanTitle = rawTitle.replace(/[*#_`]/g, "").trim().toLowerCase();

			if (
				cleanTitle.includes("stepwise instructions") ||
				(cleanTitle.includes("classification") &&
					!cleanTitle.includes("dependency"))
			) {
				// Parse stepwise instructions
				const parsedSteps = parseStepwiseData(lines.slice(1));
				const steps = (
					<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
						{parsedSteps.map((s) => renderStep(s, s.number))}
					</div>
				);
				formattedSections.push(
					<div key={index} className="space-y-6">
						<h5 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
							<BookOpen className="w-5 h-5 text-indigo-600" />
							Stepwise Instructions with Classification
						</h5>
						<div>{steps}</div>
					</div>
				);
			} else if (cleanTitle.includes("dependency table")) {
				// Parse dependency table
				const dependencyData = parseDependencyTable(lines.slice(1));
				formattedSections.push(
					<div key={index} className="grid grid-cols-1 lg:grid-cols-1 gap-6">
						{/* Dependency Table with Start Time, End Time, Duration & Step Status */}
						<div className="space-y-4">
							<h5 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
								<Target className="w-5 h-5 text-purple-600" />
								Dependency &amp; Step Timing Table
							</h5>
							<div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
								<table className="w-full text-sm">
									<thead className="bg-gray-50 border-b border-gray-200">
										<tr>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Step
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Depends On
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Objects Involved
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Classification
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Consistency Condition Satisfied?
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-indigo-700 bg-indigo-50 uppercase tracking-wider whitespace-nowrap">
												Start Time
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-indigo-700 bg-indigo-50 uppercase tracking-wider whitespace-nowrap">
												End Time
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-purple-700 bg-purple-50 uppercase tracking-wider whitespace-nowrap">
												Duration (TE)
											</th>
											<th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
												Status
											</th>
										</tr>
									</thead>
									<tbody className="bg-white divide-y divide-gray-200">
										{dependencyData.map((row, rowIndex) => {
											const stepNum = parseStepNumber(row.step, rowIndex + 1);
											const classification =
												customStepTypes[stepNum] || row.classification;
											const stepEval = taskEvaluation?.steps.find(
												(s) => s.stepId === stepNum
											);
											const timing = getStepTimingInfo(
												stepNum,
												generationResult
											);
											const stepStatus =
												stepEval?.status ||
												(isConsistencyFlawed(row.consistency)
													? "FAILED"
													: "SUCCESS");

											return (
												<tr key={rowIndex} className="hover:bg-gray-50">
													<td className="px-3 py-3 whitespace-nowrap">
														<div className="flex items-center">
															<div className="w-6 h-6 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center text-xs font-bold mr-2">
																{row.step}
															</div>
															<span className="text-sm font-medium text-gray-900">
																{row.step}
															</span>
														</div>
													</td>
													<td className="px-3 py-3 whitespace-nowrap text-sm text-gray-700">
														{row.dependsOn}
													</td>
													<td className="px-3 py-3 text-sm text-gray-700">
														{row.objects}
													</td>
													<td className="px-3 py-3 whitespace-nowrap">
														<span
															className={`px-2 py-1 rounded-full text-xs font-medium border ${getStepTypeColor(
																classification
															)}`}
														>
															{classification}
														</span>
													</td>
													<td className="px-3 py-3 whitespace-nowrap">
														<span
															className={`px-2 py-1 rounded-full text-xs font-medium ${
																isConsistencyFlawed(row.consistency)
																	? "bg-red-100 text-red-700"
																	: row.consistency === "Yes"
																	? "bg-green-100 text-green-700"
																	: "bg-gray-100 text-gray-700"
															}`}
														>
															{row.consistency}
														</span>
													</td>
													<td
														className="px-3 py-3 font-mono text-xs text-indigo-800 whitespace-nowrap bg-indigo-50/40"
														title={timing.startTime || ""}
													>
														{formatTimestampLocal(timing.startTime)}
													</td>
													<td
														className="px-3 py-3 font-mono text-xs text-indigo-800 whitespace-nowrap bg-indigo-50/40"
														title={timing.endTime || ""}
													>
														{formatTimestampLocal(timing.endTime)}
													</td>
													<td
														className="px-3 py-3 font-mono text-xs font-semibold text-purple-800 whitespace-nowrap bg-purple-50/40"
														title={`Measured via ${timing.timingSource}`}
													>
														{formatDuration(timing.durationMs)}
														{timing.timingSource === "call" && (
															<span className="ml-1 text-[10px] font-normal text-gray-400">
																(call)
															</span>
														)}
													</td>
													<td className="px-3 py-3 whitespace-nowrap">
														<button
															type="button"
															onClick={() => handleToggleStep(stepNum)}
															title={
																(stepEval?.error ? `${stepEval.error} — ` : "") +
																"Click to cycle Pending / Completed / Failed"
															}
															className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border transition-all active:scale-95 cursor-pointer ${
																stepStatus === "SUCCESS"
																	? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200"
																	: stepStatus === "FAILED"
																	? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
																	: "bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200"
															}`}
														>
															{stepStatus === "SUCCESS" ? (
																<Check className="w-3.5 h-3.5 text-emerald-700" />
															) : stepStatus === "FAILED" ? (
																<XCircle className="w-3.5 h-3.5 text-rose-700" />
															) : (
																<Clock className="w-3 h-3 text-indigo-700" />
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
							{taskEvaluation && (
								<div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 px-1">
									<span className="inline-flex items-center gap-1.5">
										Overall Task Status:{" "}
										<strong
											className={`inline-flex items-center gap-1 ${
												taskEvaluation.status === "SUCCESS"
													? "text-emerald-700"
													: taskEvaluation.status === "FAILED"
													? "text-rose-700"
													: "text-indigo-700"
											}`}
										>
											{taskEvaluation.status === "SUCCESS" ? (
												<CheckCircle2 className="w-3.5 h-3.5" />
											) : taskEvaluation.status === "FAILED" ? (
												<XCircle className="w-3.5 h-3.5" />
											) : (
												<Clock className="w-3.5 h-3.5" />
											)}
											{taskEvaluation.status}
										</strong>{" "}
										({taskEvaluation.completedSteps}/
										{taskEvaluation.totalSteps} steps succeeded • MPS:{" "}
										{taskEvaluation.mps.toFixed(1)}%)
									</span>
									<span className="font-mono">
										LLM Total (TE): {formatDuration(taskEvaluation.teMs)}
									</span>
								</div>
							)}
						</div>
					</div>
				);
			} else if (
				cleanTitle.includes("final sequenced plan") ||
				cleanTitle.includes("final plan")
			) {
				// Parse final plan
				const planSteps = parseFinalPlan(lines.slice(1));
				formattedSections.push(
					<div key={index} className="space-y-6">
						<h5 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
							<BookOpen className="w-5 h-5 text-blue-600" />
							Final Sequenced Plan
						</h5>
						<div className="bg-white rounded-lg border border-gray-200 p-6">
							<ol className="space-y-2.5">
								{planSteps.map((step, stepIndex) => {
									const stepEval = taskEvaluation?.steps.find(
										(s) => s.stepId === stepIndex + 1
									);
									const stepStatus =
										stepEval?.status || taskEvaluation?.status || "IN_PROGRESS";
									return (
										<li
											key={stepIndex}
											onClick={() => handleToggleStep(stepIndex + 1)}
											className="flex items-start gap-2.5 text-gray-800 leading-relaxed cursor-pointer hover:bg-slate-50 rounded-lg px-2 py-1 -mx-2 transition-colors"
										>
											{stepStatus === "SUCCESS" ? (
												<CheckCircle2
													className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-1"
													aria-label="Step completed"
												/>
											) : stepStatus === "FAILED" ? (
												<XCircle
													className="w-4 h-4 text-rose-600 flex-shrink-0 mt-1"
													aria-label="Step failed"
												/>
											) : (
												<Clock
													className="w-4 h-4 text-indigo-500 flex-shrink-0 mt-1"
													aria-label="Step pending"
												/>
											)}
											<span className="font-semibold text-gray-500 flex-shrink-0">
												{stepIndex + 1}.
											</span>
											<span className="break-words">{step}</span>
										</li>
									);
								})}
							</ol>
						</div>
					</div>
				);
			}
		});

		return <div className="space-y-8">{formattedSections}</div>;
	};

	const renderStep = (step: ParsedStepItem, stepNumber: number) => {
		const currentType =
			customStepTypes[stepNumber] || step.type || "Simple Instruction";
		const isEditing = editingStepIndex === stepNumber;
		const timing = getStepTimingInfo(stepNumber, generationResult);
		const stepEval = taskEvaluation?.steps.find((s) => s.stepId === stepNumber);
		const isStepSuccess = stepEval
			? stepEval.status === "SUCCESS"
			: !isConsistencyFlawed(step.consistency);

		const handleStartEdit = () => {
			setEditingStepIndex(stepNumber);
			setEditingTagText(currentType);
		};

		const handleSaveEdit = () => {
			const trimmed = editingTagText.trim();
			if (trimmed) {
				setCustomStepTypes((prev) => ({
					...prev,
					[stepNumber]: trimmed,
				}));
			}
			setEditingStepIndex(null);
		};

		const handleCancelEdit = () => {
			setEditingStepIndex(null);
			setEditingTagText("");
		};

		return (
			<div
				key={stepNumber}
				className="bg-white rounded-xl border border-gray-200 p-4 sm:p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
			>
				<div>
					{/* Step Header */}
					<div className="flex items-start justify-between gap-2 mb-3 pb-3 border-b border-gray-100">
						<div className="flex items-center gap-3 min-w-0">
							<div
								className={`w-8 h-8 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 shadow-sm transition-colors ${
									stepEval?.status === "IN_PROGRESS"
										? "bg-indigo-500"
										: isStepSuccess
										? "bg-emerald-600"
										: "bg-rose-500"
								}`}
							>
								{stepNumber}
							</div>
							<h6 className="font-semibold text-gray-900 text-sm leading-snug break-words">
								{step.description}
							</h6>
						</div>
						<button
							type="button"
							onClick={() => handleToggleStep(stepNumber)}
							className={`flex-shrink-0 p-1.5 rounded-full transition-all active:scale-95 cursor-pointer ${
								stepEval?.status === "IN_PROGRESS"
									? "bg-indigo-100 text-indigo-700 hover:bg-indigo-200"
									: isStepSuccess
									? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
									: "bg-rose-100 text-rose-700 hover:bg-rose-200"
							}`}
							title={
								(stepEval?.status === "IN_PROGRESS"
									? "Pending"
									: isStepSuccess
									? "Step completed"
									: stepEval?.error || "Step flawed") +
								" — Click to toggle"
							}
						>
							{stepEval?.status === "IN_PROGRESS" ? (
								<Clock className="w-3.5 h-3.5" aria-label="Pending" />
							) : isStepSuccess ? (
								<Check className="w-3.5 h-3.5" aria-label="Completed" />
							) : (
								<XCircle className="w-3.5 h-3.5" aria-label="Failed" />
							)}
						</button>
					</div>

					{/* Required & Resulting States Stacked */}
					<div className="space-y-2.5 text-xs mb-3">
						<div className="bg-slate-50 border border-slate-200/90 rounded-lg p-2.5">
							<span className="font-semibold text-slate-700 block text-[11px] uppercase tracking-wider mb-1">
								Required State:
							</span>
							<p className="text-slate-700 leading-relaxed break-words">
								{step.requiredState || "N/A"}
							</p>
						</div>

						<div className="bg-indigo-50/60 border border-indigo-200/80 rounded-lg p-2.5">
							<span className="font-semibold text-indigo-900 block text-[11px] uppercase tracking-wider mb-1">
								Resulting State:
							</span>
							<p className="text-slate-700 leading-relaxed break-words">
								{step.resultingState || "N/A"}
							</p>
						</div>
					</div>
				</div>

				{/* Metadata & Badges */}
				<div className="space-y-2.5 pt-2 border-t border-gray-100 text-xs">
					<div className="flex items-center justify-between text-gray-600">
						<span className="font-medium text-gray-500">Dependencies:</span>
						<span className="font-semibold text-gray-800 break-words">
							{step.dependencies || "none"}
						</span>
					</div>

					<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
						{isEditing ? (
							<div className="flex items-center gap-1.5 w-full">
								<input
									type="text"
									value={editingTagText}
									onChange={(e) => setEditingTagText(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											handleSaveEdit();
										} else if (e.key === "Escape") {
											handleCancelEdit();
										}
									}}
									placeholder="Type instruction tag..."
									className="text-xs bg-white border border-blue-500 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-gray-800 shadow-sm flex-1 min-w-0"
									autoFocus
								/>
								<button
									type="button"
									onClick={handleSaveEdit}
									className="p-1 rounded-md bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 transition-colors flex-shrink-0"
									title="Save tag (Enter)"
								>
									<Check className="w-3.5 h-3.5" />
								</button>
								<button
									type="button"
									onClick={handleCancelEdit}
									className="p-1 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 transition-colors flex-shrink-0"
									title="Cancel (Esc)"
								>
									<X className="w-3.5 h-3.5" />
								</button>
							</div>
						) : (
							<div className="inline-flex items-center gap-1 flex-wrap">
								<span
									className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${getStepTypeColor(
										currentType
									)}`}
								>
									<span className="break-words">{currentType}</span>
									<button
										type="button"
										onClick={handleStartEdit}
										title="Edit tag"
										className="p-0.5 rounded hover:bg-black/10 text-current transition-colors opacity-75 hover:opacity-100 focus:outline-none"
									>
										<Pencil className="w-3 h-3" />
									</button>
								</span>
							</div>
						)}

						<span className="flex items-center gap-1.5 text-xs font-medium text-gray-600 flex-shrink-0">
							Consistency:
							<span
								className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
									step.consistency?.toLowerCase().includes("yes")
										? "bg-green-100 text-green-800"
										: step.consistency?.toLowerCase().includes("no")
										? "bg-red-100 text-red-800"
										: "bg-gray-100 text-gray-700"
								}`}
							>
								{step.consistency || "N/A"}
							</span>
						</span>
					</div>

					{/* Per-step LLM Start / End / Duration */}
					<div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-gray-100 font-mono text-[10px] text-gray-600">
						<span>
							Start:{" "}
							<strong className="text-indigo-700">
								{formatTimestampLocal(timing.startTime)}
							</strong>
						</span>
						<span>
							End:{" "}
							<strong className="text-indigo-700">
								{formatTimestampLocal(timing.endTime)}
							</strong>
						</span>
						<span>
							TE:{" "}
							<strong className="text-purple-700">
								{formatDuration(timing.durationMs)}
							</strong>
						</span>
					</div>
				</div>
			</div>
		);
	};

	const parseDependencyTable = (lines: string[]): ParsedDependencyRow[] => {
		const dependencies: ParsedDependencyRow[] = [];

		lines.forEach((line) => {
			const trimmedLine = line.trim();
			const isSeparator = /^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(trimmedLine);
			const isHeader =
				trimmedLine.startsWith("|") &&
				/\|\s*step\s*\|/i.test(trimmedLine);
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

	const parseFinalPlan = (lines: string[]) => {
		return lines
			.filter((line) => line.trim().match(/^\d+\./))
			.map((line) => line.trim().replace(/^\d+\.\s*/, ""));
	};

	const formatInstructions = (text: string) => {
		// Check if the text contains the new ISAA format
		if (
			text.includes("#### Stepwise Instructions") ||
			text.includes("#### Dependency Table")
		) {
			return formatISAAInstructions(text);
		}

		// Fallback to old format parsing
		const lines = text.split("\n").filter((line) => line.trim());
		const formattedSteps: JSX.Element[] = [];
		let stepNumber = 0;

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i].trim();

			if (line.match(/^\d+\./)) {
				// This is a numbered step
				stepNumber++;
				const stepContent = line.replace(/^\d+\.\s*/, "");

				// Extract duration and type from the step content
				const durationMatch = stepContent.match(/DUR\s+([^T]+)/);
				const typeMatch = stepContent.match(/Type:\s*(.+)$/);

				let stepText = stepContent;
				let duration = "";
				let instructionType = "";

				if (durationMatch) {
					duration = durationMatch[1].trim();
					// Remove DUR part from step text
					stepText = stepContent.replace(/DUR\s+[^T]+/, "").trim();
				}

				if (typeMatch) {
					instructionType = typeMatch[1].trim();
					// Remove Type part from step text
					stepText = stepText.replace(/Type:\s*.+$/, "").trim();
				}

				// Clean up any remaining colons or extra spaces
				stepText = stepText.replace(/:\s*$/, "").trim();

				formattedSteps.push(
					<div key={stepNumber} className="mb-6 last:mb-0">
						<div className="flex gap-4">
							<div className="w-8 h-8 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">
								{stepNumber}
							</div>
							<div className="flex-1 min-w-0">
								<p className="text-gray-800 leading-relaxed font-medium mb-2 break-words">
									{stepText}
								</p>
								<div className="flex items-center gap-4 text-sm text-gray-600 mb-2">
									{duration && (
										<span className="flex items-center gap-1">
											<Clock className="w-4 h-4 flex-shrink-0" />
											<span className="break-words">{duration}</span>
										</span>
									)}
								</div>
								{instructionType && (
									<span
										className={`
                    px-3 py-1 rounded-full text-xs font-medium border
                    ${getStepTypeColor(instructionType)}
                  `}
									>
										{instructionType}
									</span>
								)}
							</div>
						</div>
					</div>
				);
			}
		}

		return formattedSteps.length > 0 ? (
			formattedSteps
		) : (
			<p className="text-gray-700 leading-relaxed break-words">{text}</p>
		);
	};

	if (!hasSearched) {
		return null;
	}

	if (!result) {
		return (
			<div className="w-full max-w-4xl mx-auto mt-8">
				<div className="bg-white rounded-xl shadow-lg border border-gray-200 p-8">
					<div className="text-center">
						<XCircle className="w-16 h-16 mx-auto text-red-500 mb-4" />
						<h3 className="text-xl font-semibold text-gray-900 mb-2">
							No matching description found
						</h3>
						<p className="text-gray-600 mb-4">
							We couldn't find a close match for "{query}" in the CSV data.
						</p>
						<div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-4">
							<p className="font-medium mb-2">Tips for better results:</p>
							<ul className="text-left space-y-1">
								<li>• Try using different keywords or phrases</li>
								<li>• Check for typos in your search query</li>
								<li>• Use more general terms if your search is too specific</li>
								<li>• Ensure your CSV contains relevant descriptions</li>
							</ul>
						</div>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="w-full  mx-auto space-y-6">
			{/* Task Details Section */}
			{/* <TaskDetails
        result={result}
        hasSearched={hasSearched}
        duration={duration}
        isGeneratingDuration={isGeneratingDuration}
        durationError={durationError}
        generateDuration={generateDuration}
      /> */}

			{/* Instructions Section — Unified Slate/Indigo Theme */}
			<div className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden">
				<div className="bg-gradient-to-r from-blue-700 via-sky-700 to-teal-600 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2.5">
						<div className="p-1.5 bg-white/15 rounded-lg border border-white/20">
							<BookOpen className="w-5 h-5 text-white" />
						</div>
						<h3 className="text-lg sm:text-xl font-bold text-white">
							ISAA Protocol Instructions
						</h3>
					</div>
					{!isGeneratingInstructions &&
						!instructionsError &&
						instructions && (
							<button
								onClick={() => generateAIInstructions(selectedProvider)}
								className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors"
							>
								<Settings className="w-3.5 h-3.5" />
								Regenerate
							</button>
						)}
				</div>

				<div className="p-5 sm:p-6 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40">
					<div className="flex items-start gap-4">
						<div className="flex-1 min-w-0">

							{/* AI Provider Selector */}
							<div className="mb-4">
								<label className="block text-sm font-medium text-slate-700 mb-2">
									Choose AI Provider:
								</label>
								<div className="max-w-md">
									<AIProviderSelector
										selectedProvider={selectedProvider}
										onProviderChange={handleProviderChange}
										disabled={isGeneratingInstructions}
									/>
								</div>
							</div>

							{isGeneratingInstructions && (
								<div className="flex items-center gap-3 py-8">
									<Loader2 className="w-6 h-6 text-indigo-600 animate-spin flex-shrink-0" />
									<div className="min-w-0">
										<p className="text-indigo-800 font-semibold">
											Generating ISAA instructions...
										</p>
										<p className="text-sm text-slate-600">
											AI is analyzing task details, dependencies, and creating
											classified steps
										</p>
									</div>
								</div>
							)}

							{instructionsError && (
								<div className="space-y-4">
									{taskEvaluation && (
										<EvaluationSummary
											evaluation={taskEvaluation}
											history={evaluationHistory}
											onClearHistory={handleClearHistory}
											title="ObjActSeq Task Evaluation"
										/>
									)}
									<div className="bg-red-50 border border-red-200 rounded-lg p-4">
										<div className="flex items-start gap-3">
											<AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
											<div className="min-w-0">
												<p className="text-red-800 font-medium">
													Failed to generate instructions
												</p>
												<p className="text-sm text-red-600 mt-1 break-words">
													{instructionsError}
												</p>
												<button
													onClick={() =>
														generateAIInstructions(selectedProvider)
													}
													className="mt-3 text-sm bg-red-100 hover:bg-red-200 text-red-700 px-3 py-1 rounded-lg transition-colors"
												>
													Try Again
												</button>
											</div>
										</div>
									</div>
								</div>
							)}

							{/* Scrollable Instructions Area: Progress on TOP -> Instructions -> Final Analysis at BOTTOM */}
							{instructions &&
								!isGeneratingInstructions &&
								!instructionsError && (
									<div className="space-y-5">
										{taskEvaluation && (
											<LiveProgressBar
												evaluation={taskEvaluation}
												historyCount={evaluationHistory.length}
												onDownloadAll={() =>
													downloadEvaluationWorkbook(
														evaluationHistory.length > 0
															? evaluationHistory
															: [taskEvaluation],
														"ISAA_All_Tasks_Dataset.xls"
													)
												}
												onToggleStep={handleToggleStep}
												onCompleteNextStep={handleCompleteNextStep}
												onResetProgress={handleResetProgress}
											/>
										)}
										<div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
											<div className="p-6 space-y-4">
												{formatInstructions(instructions)}
											</div>

										{/* Step Type Legend - Fixed at bottom */}
										<div className="bg-white border-t border-gray-200 p-4">
											<h5 className="text-sm font-medium text-gray-700 mb-3">
												ISAA Protocol Types:
											</h5>
											<div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-blue-100 border border-blue-200 rounded"></div>
													<span className="text-gray-600">
														Simple Instruction
													</span>
												</div>
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-purple-100 border border-purple-200 rounded"></div>
													<span className="text-gray-600">
														Instruction with Goal
													</span>
												</div>
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-green-100 border border-green-200 rounded"></div>
													<span className="text-gray-600">
														Instruction with Reason
													</span>
												</div>
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-indigo-100 border border-indigo-200 rounded"></div>
													<span className="text-gray-600">
														Instruction with Sequence
													</span>
												</div>
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-orange-100 border border-orange-200 rounded"></div>
													<span className="text-gray-600">
														Exclusive Instruction
													</span>
												</div>
												<div className="flex items-center gap-2">
													<div className="w-3 h-3 bg-red-100 border border-red-200 rounded"></div>
													<span className="text-gray-600">
														Mandatory Instruction
													</span>
												</div>
											</div>
										</div>
										</div>

										{/* Final Analysis at BOTTOM — appears once all steps reach completion/failure */}
										{taskEvaluation &&
											(taskEvaluation.status === "SUCCESS" ||
											taskEvaluation.status === "FAILED" ? (
												<div className="pt-2 space-y-3">
													<h4 className="text-lg font-bold text-gray-900">
														Final Analysis
													</h4>
													<EvaluationSummary
														evaluation={taskEvaluation}
														history={evaluationHistory}
														onClearHistory={handleClearHistory}
														onToggleStep={handleToggleStep}
														onCompleteNextStep={handleCompleteNextStep}
														onResetProgress={handleResetProgress}
														showProgressBar={false}
														title="ObjActSeq Final Analysis"
													/>
												</div>
											) : (
												<div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/70 border border-indigo-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-indigo-800">
													<span className="inline-flex items-center gap-2 font-medium">
														<Clock className="w-4 h-4 animate-pulse" />
														Complete the remaining{" "}
														<strong>
															{taskEvaluation.totalSteps -
																taskEvaluation.completedSteps}
														</strong>{" "}
														step(s) above to reveal the{" "}
														<strong>Final Analysis</strong> &amp; Excel reports.
													</span>
													<button
														type="button"
														onClick={handleCompleteNextStep}
														className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
													>
														<Check className="w-3.5 h-3.5" />
														Complete Next Step
													</button>
												</div>
											))}
									</div>
								)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
};
