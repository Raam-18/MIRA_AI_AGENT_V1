import React, { useState, useEffect, useRef } from "react";
import {
	XCircle,
	Target,
	Zap,
	Loader2,
	AlertCircle,
	Settings,
	Clock,
	GitCompareArrows,
} from "lucide-react";
import { SearchResult } from "../types";
import {
	generateInstructionsWithTiming,
	InstructionGenerationResult,
	ObjActSeqProviderId,
} from "../ObjActSeq/aiProviders";
import { ModelComparisonPanel } from "./ModelComparisonPanel";
import {
	ModelRunColumn,
	parseStepwiseFromText,
	parseDependencyFromText,
	parseTaskCategoryFromText,
} from "./ModelRunColumn";
import {
	TaskEvaluation,
	StepEvent,
	buildTaskEvaluation,
	createRequestId,
	isConsistencyFlawed,
	formatActionObject,
	parseDependencyIds,
	parseStepNumber,
	hasDependencyOrderViolation,
	loadEvaluationLog,
	appendEvaluationRecord,
	clearEvaluationLog,
	toIsoUtc,
	calculateTE,
} from "../utils/evaluation";

type ProviderId = ObjActSeqProviderId;

const PROVIDER_META: Record<
	ProviderId,
	{
		label: string;
		defaultModel: string;
		reqPrefix: string;
		dotClass: string;
		pillClass: string;
	}
> = {
	groq: {
		label: "Groq",
		defaultModel: "openai/gpt-oss-120b",
		reqPrefix: "OA-GQ",
		dotClass: "bg-blue-600",
		pillClass: "bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200",
	},
	openrouter: {
		label: "OpenRouter",
		defaultModel: "nvidia/nemotron-3.5-lightning:free",
		reqPrefix: "OA-OR",
		dotClass: "bg-teal-600",
		pillClass: "bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200",
	},
	gemini: {
		label: "Gemini",
		defaultModel: "gemini-3-flash-preview",
		reqPrefix: "OA-GM",
		dotClass: "bg-purple-600",
		pillClass:
			"bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200",
	},
	cloudflare: {
		label: "Cloudflare",
		defaultModel: "@cf/zai-org/glm-4.7-flash",
		reqPrefix: "OA-CF",
		dotClass: "bg-orange-500",
		pillClass:
			"bg-orange-50 hover:bg-orange-100 text-orange-700 border-orange-200",
	},
	cohere: {
		label: "Cohere",
		defaultModel: "command-a-03-2025",
		reqPrefix: "OA-CH",
		dotClass: "bg-rose-600",
		pillClass:
			"bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200",
	},
};

export interface ModelDurationEntry {
	providerId: ProviderId;
	label: string;
	modelName: string;
	teMs: number | null;
	status: "LOADING" | "SUCCESS" | "FAILED" | "PENDING";
}

export interface ModelDurationEstimateItem {
	providerId: ProviderId;
	label: string;
	model: string;
	estimate: string;
	status: "loading" | "success" | "error";
	error?: string;
}

interface TaskDetailsProps {
	result: SearchResult | null;
	hasSearched: boolean;
	duration: string;
	durationProvider?: string;
	isGeneratingDuration: boolean;
	durationError: string | null;
	generateDuration: () => void;
	modelDurations?: ModelDurationEntry[];
	durationEstimates?: ModelDurationEstimateItem[];
}

export const TaskDetails: React.FC<TaskDetailsProps> = ({
	result,
	hasSearched,
	duration,
	isGeneratingDuration,
	durationError,
	generateDuration,
	durationEstimates = [],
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
				{/* Duration Box — Real-World Task Duration Estimate From EACH Selected Model */}
				<div className="p-4 hover:bg-gray-50/70 transition-colors">
					<div className="flex items-center justify-between gap-2 mb-2.5">
						<div className="flex items-center gap-2.5">
							<div className="p-1.5 bg-blue-100 rounded-lg text-blue-600 flex-shrink-0">
								<Clock className="w-4 h-4" />
							</div>
							<h4 className="font-semibold text-gray-900 text-sm">
								Duration
							</h4>
						</div>
						{!isGeneratingDuration && (
							<button
								onClick={generateDuration}
								className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors flex items-center gap-1"
							>
								<Settings className="w-3.5 h-3.5" />
								Regenerate
							</button>
						)}
					</div>

					{durationEstimates.length > 0 ? (
						<div className="space-y-2">
							{durationEstimates.map((item) => {
								const meta = PROVIDER_META[item.providerId];
								return (
									<div
										key={item.providerId}
										className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
									>
										<div className="min-w-0 flex items-center gap-2">
											<span
												className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${meta.dotClass}`}
											/>
											<span className="text-xs font-semibold text-slate-700 truncate">
												{item.label}
											</span>
										</div>

										<div className="flex-shrink-0 text-right">
											{item.status === "loading" ? (
												<span className="inline-flex items-center gap-1 text-xs text-blue-600 font-medium">
													<Loader2 className="w-3 h-3 animate-spin" />
													Estimating...
												</span>
											) : item.status === "success" ? (
												<span className="text-sm font-bold text-slate-900 whitespace-nowrap">
													{item.estimate}
												</span>
											) : (
												<span
													title={item.error || "Failed to estimate"}
													className="text-[11px] font-medium text-rose-600 whitespace-nowrap"
												>
													{item.error?.includes("429")
														? "Quota limit"
														: "Unavailable"}
												</span>
											)}
										</div>
									</div>
								);
							})}
						</div>
					) : (
						<>
							{isGeneratingDuration && (
								<div className="flex items-center gap-2 text-blue-600 text-sm py-0.5">
									<Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
									<span className="font-medium">Estimating duration...</span>
								</div>
							)}

							{durationError && (
								<div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-700 flex items-start gap-2">
									<AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
									<div className="flex-1 min-w-0">
										<p className="font-medium">Failed to estimate duration</p>
										<p className="text-[11px] text-red-600 break-words mt-0.5">
											{durationError}
										</p>
										<button
											onClick={generateDuration}
											className="mt-1.5 text-[11px] bg-red-100 hover:bg-red-200 text-red-700 px-2.5 py-0.5 rounded transition-colors font-medium"
										>
											Try Again
										</button>
									</div>
								</div>
							)}

							{duration && !isGeneratingDuration && !durationError && (
								<p className="text-slate-900 font-bold text-base sm:text-lg leading-snug break-words">
									{duration}
								</p>
							)}

							{!duration && !isGeneratingDuration && !durationError && (
								<p className="text-xs text-slate-400 italic">Not estimated yet</p>
							)}
						</>
					)}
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

interface ProviderRunState {
	reqId: string;
	isLoading: boolean;
	error: string | null;
	genResult: InstructionGenerationResult | null;
	evaluation: TaskEvaluation | null;
	customStepTypes: Record<number, string>;
	stepStatusOverrides: Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS">;
}

interface ResultsTableProps {
	result: SearchResult | null;
	hasSearched: boolean;
	query: string;
	selectedModels?: ProviderId[];
	searchNonce?: number;
	onModelDurationsChange?: (durations: ModelDurationEntry[]) => void;
}

export const ResultsTable: React.FC<ResultsTableProps> = ({
	result,
	hasSearched,
	query,
	selectedModels = ["groq"],
	searchNonce = 0,
	onModelDurationsChange,
}) => {
	const [runs, setRuns] = useState<Partial<Record<ProviderId, ProviderRunState>>>({});
	const [evaluationHistory, setEvaluationHistory] = useState<TaskEvaluation[]>(
		() => loadEvaluationLog()
	);
	const requestCounterRef = useRef(0);
	const sectionRefs = useRef<Partial<Record<ProviderId, HTMLDivElement | null>>>({});

	// Preserve consistent display order: Groq → Cloudflare → Cohere → Gemini → OpenRouter
	const DISPLAY_ORDER: ProviderId[] = [
		"groq",
		"cloudflare",
		"cohere",
		"gemini",
		"openrouter",
	];
	const activeProviders: ProviderId[] =
		selectedModels.length > 0
			? [...selectedModels].sort(
					(a, b) => DISPLAY_ORDER.indexOf(a) - DISPLAY_ORDER.indexOf(b)
			  )
			: ["groq"];
	const isMultiModel = activeProviders.length > 1;

	const jumpToModelSection = (prov: ProviderId) => {
		const node = sectionRefs.current[prov];
		if (node) {
			node.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	};

	const buildEvalFromResult = (
		genRes: InstructionGenerationResult,
		reqId: string,
		customTypesMap: Record<number, string>,
		overridesMap: Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS">
	): TaskEvaluation => {
		const stepwiseItems = parseStepwiseFromText(genRes.text);
		const depRows = parseDependencyFromText(genRes.text);
		const totalSteps = Math.max(stepwiseItems.length, depRows.length);
		const taskId = `${reqId}-T1`;
		const taskCategory = parseTaskCategoryFromText(genRes.text);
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
				customTypesMap[stepNum] ||
				depRow?.classification ||
				stepItem?.type ||
				"";
			const consistency =
				depRow?.consistency || stepItem?.consistency || "N/A";
			const depIds = parseDependencyIds(
				depRow?.dependsOn || stepItem?.dependencies
			);
			const streamed = genRes.stepTimings?.[stepNum];
			const startMs = streamed?.startMs ?? genRes.taskStartMs;
			const endMs = streamed?.endMs ?? genRes.taskEndMs;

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
			if (startMs === null || endMs === null) {
				stepErrors.push("Missing start/end timestamp");
			}

			const overrideStatus = overridesMap[stepNum];
			const computedStatus =
				overrideStatus || (stepErrors.length === 0 ? "SUCCESS" : "FAILED");
			const errorText =
				computedStatus === "FAILED"
					? stepErrors.join("; ") || "Flaw reported on this step"
					: "";

			stepEvents.push({
				requestId: reqId,
				taskId,
				stepId: stepNum,
				description: stepItem?.description || `Step ${stepNum}`,
				mandatory: true,
				executionMode:
					depIds.length === 0 && stepNum > 1 ? "PARALLEL" : "SEQUENTIAL",
				dependencyIds: depIds,
				startTime: toIsoUtc(startMs),
				endTime: toIsoUtc(endMs),
				startMs,
				endMs,
				durationMs: calculateTE(startMs, endMs),
				status: computedStatus,
				classification,
				consistency,
				objectsInvolved: depRow?.objects
					? depRow.objects.split(/,\s*/).filter(Boolean)
					: [],
				actionObject: depRow?.objects || "—",
				error: errorText,
			});
		}

		const actionObject = formatActionObject(
			result?.item.Actions,
			result?.item.Objects ||
				Array.from(
					new Set(stepEvents.flatMap((s) => s.objectsInvolved || []))
				)
		);

		const anyPending = stepEvents.some((s) => s.status === "IN_PROGRESS");
		return buildTaskEvaluation({
			requestId: reqId,
			taskId,
			flowName: "ObjActSeq",
			model: genRes.model,
			taskCategory,
			actionObject,
			taskName: result?.item.Description || "",
			goalDefinition: `All ${stepEvents.length} ObjActSeq steps generated and verified without flaws`,
			steps: stepEvents,
			taskStartMs: genRes.taskStartMs,
			taskEndMs: genRes.taskEndMs,
			inProgress: anyPending,
		});
	};

	const executeProvider = async (prov: ProviderId, callSeq: number) => {
		if (!result?.item) return;
		const reqId = createRequestId(PROVIDER_META[prov].reqPrefix);
		const startMs = Date.now();

		setRuns((prev) => ({
			...prev,
			[prov]: {
				reqId,
				isLoading: true,
				error: null,
				genResult: null,
				evaluation: null,
				customStepTypes: {},
				stepStatusOverrides: {},
			},
		}));

		try {
			const genRes = await generateInstructionsWithTiming(
				result.item.Description,
				result.item.Actions,
				result.item.Objects,
				prov
			);
			if (callSeq !== requestCounterRef.current) return;

			const ev = buildEvalFromResult(genRes, reqId, {}, {});
			setRuns((prev) => ({
				...prev,
				[prov]: {
					reqId,
					isLoading: false,
					error: null,
					genResult: genRes,
					evaluation: ev,
					customStepTypes: {},
					stepStatusOverrides: {},
				},
			}));
			setEvaluationHistory(appendEvaluationRecord(ev));
		} catch (err) {
			if (callSeq !== requestCounterRef.current) return;
			const endMs = Date.now();
			const errMsg =
				err instanceof Error ? err.message : `Failed with ${prov}`;
			const failedEv = buildTaskEvaluation({
				requestId: reqId,
				taskId: `${reqId}-T1`,
				flowName: "ObjActSeq",
				model: PROVIDER_META[prov].defaultModel,
				taskName: result.item.Description,
				goalDefinition: `Generate valid, consistent ISAA steps for: ${result.item.Description}`,
				steps: [],
				taskStartMs: startMs,
				taskEndMs: endMs,
				taskError: errMsg,
			});

			setRuns((prev) => ({
				...prev,
				[prov]: {
					reqId,
					isLoading: false,
					error: errMsg,
					genResult: null,
					evaluation: failedEv,
					customStepTypes: {},
					stepStatusOverrides: {},
				},
			}));
			setEvaluationHistory(appendEvaluationRecord(failedEv));
		}
	};

	// Trigger all selected model(s) concurrently on each new search
	useEffect(() => {
		if (!result?.item) return;
		const callSeq = ++requestCounterRef.current;
		setRuns({});
		const modelsToRun: ProviderId[] =
			selectedModels.length > 0 ? selectedModels : ["groq"];
		Promise.allSettled(modelsToRun.map((prov) => executeProvider(prov, callSeq)));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [result, searchNonce]);

	// Publish live per-model execution durations to Task Details
	useEffect(() => {
		if (!onModelDurationsChange) return;
		const modelsToShow: ProviderId[] =
			selectedModels.length > 0 ? selectedModels : ["groq"];
		const list: ModelDurationEntry[] = modelsToShow.map((prov) => {
			const run = runs[prov];
			const modelName =
				run?.genResult?.model ||
				run?.evaluation?.model ||
				PROVIDER_META[prov].defaultModel;
			if (!run) {
				return {
					providerId: prov,
					label: PROVIDER_META[prov].label,
					modelName,
					teMs: null,
					status: hasSearched && result ? "LOADING" : "PENDING",
				};
			}
			if (run.isLoading) {
				return {
					providerId: prov,
					label: PROVIDER_META[prov].label,
					modelName,
					teMs: null,
					status: "LOADING",
				};
			}
			if (run.error || run.evaluation?.status === "FAILED") {
				return {
					providerId: prov,
					label: PROVIDER_META[prov].label,
					modelName,
					teMs: run.evaluation?.teMs ?? null,
					status: "FAILED",
				};
			}
			return {
				providerId: prov,
				label: PROVIDER_META[prov].label,
				modelName,
				teMs: run.evaluation?.teMs ?? null,
				status: "SUCCESS",
			};
		});
		onModelDurationsChange(list);
	}, [runs, selectedModels, hasSearched, result, onModelDurationsChange]);

	const handleRetryProvider = (prov: ProviderId) => {
		if (!result?.item) return;
		// Keep sibling model's result intact when retrying one model
		executeProvider(prov, requestCounterRef.current);
	};

	const updateProviderEval = (
		prov: ProviderId,
		updater: (current: ProviderRunState) => {
			customStepTypes: Record<number, string>;
			stepStatusOverrides: Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS">;
		}
	) => {
		setRuns((prev) => {
			const cur = prev[prov];
			if (!cur || !cur.genResult) return prev;
			const { customStepTypes, stepStatusOverrides } = updater(cur);
			const nextEval = buildEvalFromResult(
				cur.genResult,
				cur.reqId,
				customStepTypes,
				stepStatusOverrides
			);
			setEvaluationHistory(appendEvaluationRecord(nextEval));
			return {
				...prev,
				[prov]: {
					...cur,
					customStepTypes,
					stepStatusOverrides,
					evaluation: nextEval,
				},
			};
		});
	};

	const handleEditStepType = (prov: ProviderId, stepNum: number, newType: string) => {
		updateProviderEval(prov, (cur) => ({
			customStepTypes: { ...cur.customStepTypes, [stepNum]: newType },
			stepStatusOverrides: cur.stepStatusOverrides,
		}));
	};

	const handleToggleStep = (prov: ProviderId, stepId: number) => {
		updateProviderEval(prov, (cur) => {
			const existing = cur.evaluation?.steps.find((s) => s.stepId === stepId);
			const nextStatus: "SUCCESS" | "FAILED" | "IN_PROGRESS" =
				existing?.status === "IN_PROGRESS"
					? "SUCCESS"
					: existing?.status === "SUCCESS"
					? "FAILED"
					: "IN_PROGRESS";
			return {
				customStepTypes: cur.customStepTypes,
				stepStatusOverrides: {
					...cur.stepStatusOverrides,
					[stepId]: nextStatus,
				},
			};
		});
	};

	const handleCompleteNextStep = (prov: ProviderId) => {
		updateProviderEval(prov, (cur) => {
			const nextPending = cur.evaluation?.steps.find(
				(s) => s.status === "IN_PROGRESS"
			);
			if (!nextPending) {
				return {
					customStepTypes: cur.customStepTypes,
					stepStatusOverrides: cur.stepStatusOverrides,
				};
			}
			return {
				customStepTypes: cur.customStepTypes,
				stepStatusOverrides: {
					...cur.stepStatusOverrides,
					[nextPending.stepId]: "SUCCESS",
				},
			};
		});
	};

	const handleResetProgress = (prov: ProviderId) => {
		updateProviderEval(prov, (cur) => {
			const nextOverrides: Record<number, "SUCCESS" | "FAILED" | "IN_PROGRESS"> = {};
			cur.evaluation?.steps.forEach((s) => {
				nextOverrides[s.stepId] = "IN_PROGRESS";
			});
			return {
				customStepTypes: cur.customStepTypes,
				stepStatusOverrides: nextOverrides,
			};
		});
	};

	const handleClearHistory = () => {
		clearEvaluationLog();
		setEvaluationHistory([]);
	};

	if (!hasSearched) return null;

	if (!result) {
		return (
			<div className="w-full max-w-4xl mx-auto mt-8">
				<div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center space-y-4">
					<XCircle className="w-14 h-14 mx-auto text-rose-500" />
					<h3 className="text-xl font-semibold text-slate-900">
						No matching description found
					</h3>
					<p className="text-slate-600 text-sm">
						We couldn&apos;t find a close match for &quot;{query}&quot; in the CSV data.
					</p>
				</div>
			</div>
		);
	}

	const evaluationsByProvider: Partial<Record<ProviderId, TaskEvaluation>> = {};
	activeProviders.forEach((p) => {
		if (runs[p]?.evaluation) {
			evaluationsByProvider[p] = runs[p]!.evaluation!;
		}
	});
	const anyLoading = activeProviders.some((p) => runs[p]?.isLoading);
	const hasAnyComparisonData = Object.keys(evaluationsByProvider).length > 0;

	return (
		<div className="w-full space-y-6">
			{/* Section Header with quick vertical jump pills */}
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2.5 flex-wrap">
					<h3 className="text-lg sm:text-xl font-bold text-slate-900">
						{isMultiModel
							? `Model Evaluation (${activeProviders.length} Models)`
							: `${PROVIDER_META[activeProviders[0]].label} Evaluation`}
					</h3>
					<span
						className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
							isMultiModel
								? "bg-teal-50 text-teal-700 border-teal-200"
								: "bg-blue-50 text-blue-700 border-blue-200"
						}`}
					>
						{isMultiModel && <GitCompareArrows className="w-3.5 h-3.5" />}
						{isMultiModel
							? "Stacked Vertically • Normal Page Scroll"
							: "Full-Width Single Model View"}
					</span>
				</div>

				{/* Optional vertical quick-jump pills (scrolls down smoothly, zero horizontal scrolling) */}
				{isMultiModel && (
					<div className="flex items-center gap-1.5 flex-wrap">
						{activeProviders.map((prov, idx) => (
							<button
								key={prov}
								type="button"
								onClick={() => jumpToModelSection(prov)}
								className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap ${PROVIDER_META[prov].pillClass}`}
							>
								{idx + 1}. {PROVIDER_META[prov].label}
							</button>
						))}
					</div>
				)}
			</div>

			{/* Vertically Stacked Full-Width Model Sections */}
			<div className="w-full space-y-8">
				{activeProviders.map((prov) => {
					const run = runs[prov];
					return (
						<section
							key={prov}
							ref={(el) => {
								sectionRefs.current[prov] = el as HTMLDivElement | null;
							}}
							className="w-full scroll-mt-24"
						>
							<ModelRunColumn
								providerId={prov}
								providerLabel={PROVIDER_META[prov].label}
								defaultModelLabel={PROVIDER_META[prov].defaultModel}
								genResult={run?.genResult}
								evaluation={run?.evaluation}
								isLoading={run ? run.isLoading : true}
								error={run?.error}
								customStepTypes={run?.customStepTypes || {}}
								evaluationHistory={evaluationHistory}
								isSideBySide={false}
								onEditStepType={(stepNum, newType) =>
									handleEditStepType(prov, stepNum, newType)
								}
								onToggleStep={(stepId) => handleToggleStep(prov, stepId)}
								onCompleteNextStep={() => handleCompleteNextStep(prov)}
								onResetProgress={() => handleResetProgress(prov)}
								onClearHistory={handleClearHistory}
								onRetry={() => handleRetryProvider(prov)}
							/>
						</section>
					);
				})}
			</div>

			{/* Full-Width Bottom Comparison Table & Best Model Recommendation */}
			{hasAnyComparisonData && (isMultiModel || Object.keys(evaluationsByProvider).length > 1) && (
				<div className="pt-2">
					<ModelComparisonPanel
						evaluationsByProvider={evaluationsByProvider}
						isComparing={anyLoading}
					/>
				</div>
			)}
		</div>
	);
};
