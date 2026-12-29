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
	ChevronLeft,
	ChevronRight,
	ChevronsLeft,
	ChevronsRight,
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
	formatDuration,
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

interface TaskDetailsProps {
	result: SearchResult | null;
	hasSearched: boolean;
	duration: string;
	durationProvider?: string;
	isGeneratingDuration: boolean;
	durationError: string | null;
	generateDuration: () => void;
	modelDurations?: ModelDurationEntry[];
}

export const TaskDetails: React.FC<TaskDetailsProps> = ({
	result,
	hasSearched,
	duration,
	durationProvider,
	isGeneratingDuration,
	durationError,
	generateDuration,
	modelDurations = [],
}) => {
	if (!hasSearched || !result) return null;
	const { item } = result;

	const actionList = item.Actions
		? item.Actions.split(/,\s*|\n/).map((a) => a.trim()).filter(Boolean)
		: [];
	const objectList = item.Objects
		? item.Objects.split(/,\s*|\n/).map((o) => o.trim()).filter(Boolean)
		: [];

	const completedTimes = modelDurations
		.filter((m) => m.status === "SUCCESS" && typeof m.teMs === "number")
		.map((m) => m.teMs as number);
	const fastestMs =
		completedTimes.length >= 2 ? Math.min(...completedTimes) : null;

	return (
		<div className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden w-full">
			<div className="bg-gradient-to-r from-blue-700 via-sky-700 to-teal-600 px-5 py-3.5">
				<h3 className="text-base sm:text-lg font-semibold text-white">Task Details</h3>
			</div>

			<div className="divide-y divide-gray-100">
				{/* Duration Box — Live Per-Model Execution Time + Task Estimate */}
				<div className="p-4 hover:bg-gray-50/70 transition-colors space-y-3">
					<div className="flex items-center justify-between gap-2">
						<div className="flex items-center gap-2">
							<div className="p-1.5 bg-blue-100 rounded-lg text-blue-600 flex-shrink-0">
								<Clock className="w-4 h-4" />
							</div>
							<div>
								<h4 className="font-semibold text-gray-900 text-sm leading-tight">
									Duration by Model
								</h4>
								<p className="text-[10px] text-slate-500">
									AI response generation time (TE)
								</p>
							</div>
						</div>
						{!isGeneratingDuration && (
							<button
								onClick={generateDuration}
								className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors flex items-center gap-1"
							>
								<Settings className="w-3 h-3" />
								{duration ? "Regenerate" : "Estimate"}
							</button>
						)}
					</div>

					{/* Per-Model Actual Execution Times (seconds only) */}
					{modelDurations.length > 0 && (
						<div className="space-y-1.5">
							{modelDurations.map((entry) => {
								const isFastest =
									fastestMs !== null &&
									entry.status === "SUCCESS" &&
									entry.teMs === fastestMs;
								const meta = PROVIDER_META[entry.providerId];
								return (
									<div
										key={entry.providerId}
										className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
											isFastest
												? "bg-emerald-50 border-emerald-200"
												: "bg-slate-50 border-slate-200"
										}`}
									>
										<div className="min-w-0 flex items-center gap-2">
											<span
												className={`w-2 h-2 rounded-full flex-shrink-0 ${meta.dotClass}`}
											/>
											<div className="min-w-0">
												<div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
													<span>{entry.label}</span>
													{isFastest && (
														<span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
															Fastest
														</span>
													)}
												</div>
												<div className="text-[10px] font-mono text-slate-500 truncate">
													{entry.modelName}
												</div>
											</div>
										</div>

										<div className="flex-shrink-0 text-right">
											{entry.status === "LOADING" ? (
												<span className="inline-flex items-center gap-1 text-blue-600 font-medium">
													<Loader2 className="w-3 h-3 animate-spin" />
													Running...
												</span>
											) : entry.status === "SUCCESS" ? (
												<span className="font-mono font-bold text-violet-800 whitespace-nowrap">
													{formatDuration(entry.teMs)}
												</span>
											) : entry.status === "FAILED" ? (
												<span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
													Failed
												</span>
											) : (
												<span className="text-slate-400">Waiting...</span>
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}

					{/* Task Complexity Real-World Estimate */}
					<div className="pt-2 border-t border-slate-100">
						<div className="flex items-center justify-between gap-2 mb-1">
							<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
								Estimated Work Duration
							</span>
							{duration && durationProvider && (
								<span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
									by {durationProvider}
								</span>
							)}
						</div>
						<p className="text-[10px] text-slate-400 mb-1">
							Real-world time estimate to complete this task
						</p>
						{isGeneratingDuration && (
							<div className="flex items-center gap-2 text-blue-600 text-xs py-0.5">
								<Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
								<span className="font-medium">Estimating work time...</span>
							</div>
						)}

						{durationError && (
							<div className="bg-red-50 border border-red-200 rounded-lg p-2 text-xs text-red-700 flex items-start gap-2">
								<AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0 mt-0.5" />
								<div className="flex-1 min-w-0">
									<p className="font-medium">Failed to estimate</p>
									<p className="text-[10px] text-red-600 break-words mt-0.5">
										{durationError}
									</p>
									<button
										onClick={generateDuration}
										className="mt-1 text-[11px] bg-red-100 hover:bg-red-200 text-red-700 px-2 py-0.5 rounded transition-colors"
									>
										Try Again
									</button>
								</div>
							</div>
						)}

						{duration && !isGeneratingDuration && !durationError && (
							<div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold text-sm leading-tight break-words">
								<Clock className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0" />
								<span>{duration}</span>
							</div>
						)}

						{!duration && !isGeneratingDuration && !durationError && (
							<p className="text-xs text-slate-400 italic">Not estimated yet</p>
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
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const isScrubbingRef = useRef(false);
	const columnRefs = useRef<Partial<Record<ProviderId, HTMLDivElement | null>>>({});
	const [scrollMetrics, setScrollMetrics] = useState({
		scrollWidth: 0,
		clientWidth: 0,
		scrollLeft: 0,
	});
	const [activeScrollModel, setActiveScrollModel] = useState<ProviderId | null>(null);

	const activeProviders: ProviderId[] =
		selectedModels.length > 0 ? selectedModels : ["groq"];
	const isMultiModel = activeProviders.length > 1;

	const getColumnScrollLeft = (prov: ProviderId): number => {
		const el = scrollContainerRef.current;
		const node = columnRefs.current[prov];
		if (!el || !node) return 0;
		const raw =
			node.getBoundingClientRect().left -
			el.getBoundingClientRect().left +
			el.scrollLeft;
		const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
		return Math.min(maxScroll, Math.max(0, raw));
	};

	const updateScrollState = () => {
		const el = scrollContainerRef.current;
		if (!el) return;
		const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
		setScrollMetrics({
			scrollWidth: el.scrollWidth,
			clientWidth: el.clientWidth,
			scrollLeft: Math.min(maxScroll, Math.max(0, el.scrollLeft)),
		});

		// Detect whichever model column is closest to the left edge of the viewport
		let closest: ProviderId | null = null;
		let minDist = Infinity;
		for (const prov of activeProviders) {
			const node = columnRefs.current[prov];
			if (!node) continue;
			const dist = Math.abs(
				node.getBoundingClientRect().left - el.getBoundingClientRect().left
			);
			if (dist < minDist) {
				minDist = dist;
				closest = prov;
			}
		}
		if (closest) setActiveScrollModel(closest);
	};

	const handleScrubberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const el = scrollContainerRef.current;
		if (!el) return;
		const nextLeft = Number(e.target.value);
		isScrubbingRef.current = true;
		// Instant direct pixel update — zero CSS smooth-scroll fighting or snap bounce
		el.scrollLeft = nextLeft;
		setScrollMetrics((prev) => ({
			...prev,
			scrollLeft: nextLeft,
		}));
		let closest: ProviderId | null = null;
		let minDist = Infinity;
		for (const prov of activeProviders) {
			const node = columnRefs.current[prov];
			if (!node) continue;
			const dist = Math.abs(
				node.getBoundingClientRect().left - el.getBoundingClientRect().left
			);
			if (dist < minDist) {
				minDist = dist;
				closest = prov;
			}
		}
		if (closest) setActiveScrollModel(closest);
		requestAnimationFrame(() => {
			isScrubbingRef.current = false;
		});
	};

	const handleMainCarouselScroll = () => {
		if (isScrubbingRef.current) return;
		updateScrollState();
	};

	const scrollModelsBy = (direction: "left" | "right") => {
		const el = scrollContainerRef.current;
		if (!el) return;
		const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
		if (maxScroll <= 4) return;
		const stepDelta = Math.max(420, Math.floor(el.clientWidth * 0.78));
		// Smooth wrap-around rotation: at the end → rotate to start; at start → rotate to end
		if (direction === "right" && el.scrollLeft >= maxScroll - 8) {
			el.scrollTo({ left: 0, behavior: "smooth" });
		} else if (direction === "left" && el.scrollLeft <= 8) {
			el.scrollTo({ left: maxScroll, behavior: "smooth" });
		} else {
			const target =
				direction === "left"
					? Math.max(0, el.scrollLeft - stepDelta)
					: Math.min(maxScroll, el.scrollLeft + stepDelta);
			el.scrollTo({ left: target, behavior: "smooth" });
		}
	};

	const scrollToEdge = (edge: "start" | "end") => {
		const el = scrollContainerRef.current;
		if (!el) return;
		const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
		el.scrollTo({
			left: edge === "start" ? 0 : maxScroll,
			behavior: "smooth",
		});
	};

	const scrollToModel = (prov: ProviderId) => {
		const el = scrollContainerRef.current;
		if (!el) return;
		// Scroll horizontally ONLY (never hijacks vertical page scroll)
		el.scrollTo({
			left: getColumnScrollLeft(prov),
			behavior: "smooth",
		});
		setActiveScrollModel(prov);
	};

	// Keep synced top scrollbar width accurate across model toggles, loading, and resizes
	useEffect(() => {
		if (!isMultiModel) return;
		updateScrollState();
		const el = scrollContainerRef.current;
		if (!el || typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(() => updateScrollState());
		ro.observe(el);
		window.addEventListener("resize", updateScrollState);
		return () => {
			ro.disconnect();
			window.removeEventListener("resize", updateScrollState);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isMultiModel, activeProviders.length, runs]);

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

	const currentModelIdx = Math.max(
		0,
		activeScrollModel ? activeProviders.indexOf(activeScrollModel) : 0
	);
	const maxScroll = Math.max(0, scrollMetrics.scrollWidth - scrollMetrics.clientWidth);
	const showScrubber = isMultiModel && maxScroll > 4;

	const renderHorizontalNavBar = (position: "top" | "bottom") => {
		if (!isMultiModel) return null;
		return (
			<div
				className={`bg-white/95 backdrop-blur rounded-xl border border-slate-200 px-3 py-2.5 shadow-sm space-y-2 ${
					position === "top" ? "sticky top-[70px] z-20" : ""
				}`}
			>
				<div className="flex flex-wrap items-center justify-between gap-2.5">
					<div className="flex items-center gap-1.5 flex-wrap">
						<span className="text-[11px] font-semibold text-slate-500 mr-1 whitespace-nowrap">
							{currentModelIdx + 1} / {activeProviders.length}:
						</span>
						{activeProviders.map((prov) => {
							const isActive = activeProviders[currentModelIdx] === prov;
							return (
								<button
									key={`${position}-${prov}`}
									type="button"
									onClick={() => scrollToModel(prov)}
									className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all whitespace-nowrap ${
										isActive
											? `${PROVIDER_META[prov].pillClass} ring-2 ring-offset-1 ring-slate-300 shadow-xs`
											: `${PROVIDER_META[prov].pillClass} opacity-80 hover:opacity-100`
									}`}
								>
									{PROVIDER_META[prov].label}
								</button>
							);
						})}
					</div>

					<div className="flex items-center gap-1">
						<button
							type="button"
							onClick={() => scrollToEdge("start")}
							aria-label="Jump to first model"
							title="Jump to start"
							className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium transition-colors"
						>
							<ChevronsLeft className="w-3.5 h-3.5" />
							<span className="hidden sm:inline">Start</span>
						</button>
						<button
							type="button"
							onClick={() => scrollModelsBy("left")}
							aria-label="Scroll models left (wraps to end)"
							title="Previous model (rotates left)"
							className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-xs transition-colors"
						>
							<ChevronLeft className="w-4 h-4" />
						</button>
						<button
							type="button"
							onClick={() => scrollModelsBy("right")}
							aria-label="Scroll models right (wraps to start)"
							title="Next model (rotates right)"
							className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-xs transition-colors"
						>
							<ChevronRight className="w-4 h-4" />
						</button>
						<button
							type="button"
							onClick={() => scrollToEdge("end")}
							aria-label="Jump to last model"
							title="Jump to end"
							className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium transition-colors"
						>
							<span className="hidden sm:inline">End</span>
							<ChevronsRight className="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				{/* Butter-smooth horizontal drag scrubber (direct pixel sync, never stuck or snapping) */}
				{showScrubber && (
					<div className="flex items-center gap-2.5 pt-0.5">
						<span className="text-[10px] font-medium text-slate-400 whitespace-nowrap select-none">
							Slide
						</span>
						<input
							type="range"
							min={0}
							max={Math.round(maxScroll)}
							step={1}
							value={Math.min(Math.round(maxScroll), Math.max(0, Math.round(scrollMetrics.scrollLeft)))}
							onChange={handleScrubberChange}
							onInput={handleScrubberChange as unknown as React.FormEventHandler<HTMLInputElement>}
							aria-label={`${position} horizontal model slider`}
							className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-grab active:cursor-grabbing accent-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-300"
						/>
						<span className="text-[10px] font-mono text-slate-400 w-9 text-right whitespace-nowrap select-none">
							{maxScroll > 0 ? Math.round((scrollMetrics.scrollLeft / maxScroll) * 100) : 0}%
						</span>
					</div>
				)}
			</div>
		);
	};

	return (
		<div className="w-full space-y-4">
			{/* Section Header with friendly mode indicator */}
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2.5 flex-wrap">
					<h3 className="text-lg sm:text-xl font-bold text-slate-900">
						{isMultiModel
							? `Side-by-Side Model Evaluation (${activeProviders.length} Models)`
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
							? "Use Top or Bottom Controls to Rotate Horizontally"
							: "Full-Screen Single Model View"}
					</span>
				</div>
			</div>

			{/* Sticky Top Horizontal Rotation Controls + Smooth Slide Bar */}
			{renderHorizontalNavBar("top")}

			{/* Full-Screen Single Model OR Smooth Horizontal-Scroll Carousel for 2–5+ Models */}
			<div
				ref={scrollContainerRef}
				onScroll={handleMainCarouselScroll}
				className={
					isMultiModel
						? "relative flex overflow-x-auto gap-6 pb-4 items-start"
						: "w-full"
				}
			>
				{activeProviders.map((prov) => {
					const run = runs[prov];
					const colWidthClass = isMultiModel
						? activeProviders.length === 2
							? "w-[92vw] sm:w-[580px] xl:flex-1 xl:min-w-[580px] flex-shrink-0"
							: "w-[92vw] sm:w-[580px] lg:w-[600px] flex-shrink-0"
						: "w-full";
					return (
						<div
							key={prov}
							ref={(el) => {
								columnRefs.current[prov] = el;
							}}
							className={colWidthClass}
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
								isSideBySide={isMultiModel}
								onEditStepType={(stepNum, newType) =>
									handleEditStepType(prov, stepNum, newType)
								}
								onToggleStep={(stepId) => handleToggleStep(prov, stepId)}
								onCompleteNextStep={() => handleCompleteNextStep(prov)}
								onResetProgress={() => handleResetProgress(prov)}
								onClearHistory={handleClearHistory}
								onRetry={() => handleRetryProvider(prov)}
							/>
						</div>
					);
				})}
			</div>

			{/* Bottom Horizontal Rotation Controls (synced with top so users can move easily at the end too) */}
			{renderHorizontalNavBar("bottom")}

			{/* Full-Width Bottom Comparison Table */}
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
