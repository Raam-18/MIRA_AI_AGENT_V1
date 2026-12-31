import React, { useState, useRef, useEffect } from "react";
import {
	Send,
	User,
	Bot,
	Clock,
	CheckCircle2,
	XCircle,
	Check,
	Tag,
	Pencil,
} from "lucide-react";
import { generateInstructions, finalizeInstructions } from "./agent";
import {
	EvaluationSummary,
	LiveProgressBar,
	getCategoryBadgeStyle,
	getCategoryInlineStyle,
} from "../components/EvaluationSummary";
import {
	buildTaskEvaluation,
	computeCustomFlowQualityScore,
	createRequestId,
	formatTimestampLocal,
	formatDuration,
	formatActionObject,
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
	escapeHtml,
	ISAA_INSTRUCTION_TYPES,
	normalizeInstructionType,
} from "../utils/evaluation";

function Chat() {
	const [messages, setMessages] = useState([]);
	const [inputValue, setInputValue] = useState("");
	const [isLoading, setIsLoading] = useState(false);
	const [currentInstructions, setCurrentInstructions] = useState([]);
	const [editingIndex, setEditingIndex] = useState(-1);
	const [editingText, setEditingText] = useState("");
	const [editingType, setEditingType] = useState("");
	const [typeEditModal, setTypeEditModal] = useState(null);
	const [reviewMode, setReviewMode] = useState(false);
	const [currentReviewIndex, setCurrentReviewIndex] = useState(0);
	const [finalResults, setFinalResults] = useState(null);
	const [dependencies, setDependencies] = useState([]);
	const [activeRequestId, setActiveRequestId] = useState("");
	const [activePrompt, setActivePrompt] = useState("");
	const [activeCategory, setActiveCategory] = useState("");
	const [generationMeta, setGenerationMeta] = useState(null);
	const [taskEvaluation, setTaskEvaluation] = useState(null);
	const [evaluationHistory, setEvaluationHistory] = useState(() =>
		loadEvaluationLog()
	);
	const [acceptedSteps, setAcceptedSteps] = useState({});
	const requestCounterRef = useRef(0);
	const messagesEndRef = useRef(null);

	const scrollToBottom = () => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	};

	useEffect(() => {
		scrollToBottom();
	}, [messages, reviewMode, finalResults, taskEvaluation]);

	const handleClearHistory = () => {
		clearEvaluationLog();
		setEvaluationHistory([]);
	};

	const acceptedCount = Object.values(acceptedSteps).filter(Boolean).length;
	const reviewProgressPct =
		currentInstructions.length > 0
			? Math.round((acceptedCount / currentInstructions.length) * 100)
			: 0;

	const handleSelectStepType = (stepNum, newType, scope = "final") => {
		const normalized = normalizeInstructionType(newType);
		if (scope === "review") {
			setCurrentInstructions((prev) =>
				prev.map((inst, idx) =>
					idx + 1 === stepNum ? { ...inst, type: normalized } : inst
				)
			);
			setTypeEditModal(null);
			return;
		}

		// Sync across finalResults.instructions, dependencies, evaluation & Excel dataset
		const nextInstructions = finalResults?.instructions
			? finalResults.instructions.map((inst, idx) =>
					idx + 1 === stepNum ? { ...inst, type: normalized } : inst
			  )
			: [];
		if (finalResults) {
			setFinalResults({ ...finalResults, instructions: nextInstructions });
		}
		const nextDeps = dependencies.map((d) =>
			Number(d.step) === stepNum ? { ...d, classification: normalized } : d
		);
		setDependencies(nextDeps);
		setCurrentInstructions((prev) =>
			prev.map((inst, idx) =>
				idx + 1 === stepNum ? { ...inst, type: normalized } : inst
			)
		);
		recomputeEvaluation(nextDeps, null, nextInstructions);
		setTypeEditModal(null);
	};

	const recomputeEvaluation = (
		depsList,
		metaOverride = null,
		instructionsOverride = null
	) => {
		const reqId = activeRequestId || createRequestId("CF");
		const taskId = `${reqId}-T1`;
		const genMeta = metaOverride || generationMeta;
		const genStartMs = genMeta?.taskStartMs ?? taskEvaluation?.taskStartMs ?? Date.now();
		const genEndMs = genMeta?.taskEndMs ?? taskEvaluation?.taskEndMs ?? Date.now();
		const category = genMeta?.taskCategory || activeCategory || "General Task";
		const instSource =
			instructionsOverride && instructionsOverride.length > 0
				? instructionsOverride
				: finalResults?.instructions || currentInstructions;

		const stepEvents = depsList.map((dep, idx) => {
			const inst = instSource[idx] || {};
			return {
				requestId: reqId,
				taskId,
				stepId: dep.step,
				description: inst.instruction || `Step ${dep.step}`,
				mandatory: true,
				executionMode:
					parseDependencyIds(dep.dependsOn).length === 0 && dep.step > 1
						? "PARALLEL"
						: "SEQUENTIAL",
				dependencyIds: parseDependencyIds(dep.dependsOn),
				startTime: dep.startTime,
				endTime: dep.endTime,
				startMs: dep.startMs,
				endMs: dep.endMs,
				durationMs: dep.durationMs,
				status: dep.status,
				classification: dep.classification || "",
				consistency: dep.consistency,
				objectsInvolved: Array.isArray(dep.objectsInvolved)
					? dep.objectsInvolved
					: [],
				error: dep.error || "",
			};
		});

		const stepObjects = Array.from(
			new Set(stepEvents.flatMap((s) => s.objectsInvolved || []))
		);
		const actionObject = formatActionObject(
			finalResults?.actions,
			finalResults?.objects?.length ? finalResults.objects : stepObjects
		);

		const allStepsPassed =
			stepEvents.length > 0 &&
			stepEvents.every((s) => s.status === "SUCCESS");
		const anyPending = stepEvents.some((s) => s.status === "IN_PROGRESS");
		const updatedEval = buildTaskEvaluation({
			requestId: reqId,
			taskId,
			flowName: "CustomFlow",
			model: genMeta?.model || "openai/gpt-oss-120b",
			taskCategory: category,
			actionObject,
			taskName: activePrompt || "Custom Flow Request",
			goalDefinition: `All ${stepEvents.length} steps generated and verified without flaws`,
			steps: stepEvents,
			taskStartMs: genStartMs,
			taskEndMs: genEndMs,
			inProgress: anyPending,
			usedFallback: allStepsPassed
				? false
				: Boolean(genMeta?.usedFallback || finalResults?.usedFallback),
			taskError: allStepsPassed ? "" : finalResults?.error || "",
			finalizeDurationMs:
				finalResults?.finalizeDurationMs ?? taskEvaluation?.finalizeDurationMs ?? null,
			refinementBeforeScore:
				typeof taskEvaluation?.refinementBeforeScore === "number"
					? taskEvaluation.refinementBeforeScore
					: taskEvaluation
					? computeCustomFlowQualityScore(taskEvaluation)
					: null,
		});
		const afterScore = computeCustomFlowQualityScore(updatedEval);
		const finalizedEval = {
			...updatedEval,
			refinementAfterScore: afterScore,
		};

		setTaskEvaluation(finalizedEval);
		setEvaluationHistory(appendEvaluationRecord(finalizedEval));
		return finalizedEval;
	};

	const handleToggleStepStatus = (stepId) => {
		if (!dependencies.length) return;
		const nextDeps = dependencies.map((d) => {
			if (d.step !== stepId) return d;
			if (d.status === "IN_PROGRESS") {
				return {
					...d,
					status: "SUCCESS",
					consistency: d.step === 1 ? "—" : "Yes",
					error: "",
				};
			}
			if (d.status === "SUCCESS") {
				return {
					...d,
					status: "FAILED",
					consistency: d.step === 1 ? "—" : "No",
					error: "Flaw reported on this step",
				};
			}
			return {
				...d,
				status: "IN_PROGRESS",
				consistency: "—",
				error: "",
			};
		});
		setDependencies(nextDeps);
		recomputeEvaluation(nextDeps);
	};

	const handleCompleteNextStep = () => {
		const nextPending = dependencies.find((d) => d.status === "IN_PROGRESS");
		if (!nextPending) return;
		const nextDeps = dependencies.map((d) =>
			d.step === nextPending.step
				? {
						...d,
						status: "SUCCESS",
						consistency: d.step === 1 ? "—" : "Yes",
						error: "",
				  }
				: d
		);
		setDependencies(nextDeps);
		recomputeEvaluation(nextDeps);
	};

	const handleResetProgress = () => {
		const resetDeps = dependencies.map((d) => ({
			...d,
			status: "IN_PROGRESS",
			error: "",
		}));
		setDependencies(resetDeps);
		recomputeEvaluation(resetDeps);
	};

	const handleSendMessage = async () => {
		const promptText = inputValue.trim();
		if (!promptText || isLoading) return;

		setMessages((prev) => prev.filter((msg) => !msg.isInstructionRelated));
		setFinalResults(null);
		setDependencies([]);
		setReviewMode(false);
		setCurrentInstructions([]);
		setAcceptedSteps({});
		setActiveCategory("");
		setTaskEvaluation(null);

		const callSeq = ++requestCounterRef.current;
		const requestId = createRequestId("CF");
		const startMs = Date.now();
		setActiveRequestId(requestId);
		setActivePrompt(promptText);

		const userMessage = {
			id: Date.now(),
			type: "user",
			content: promptText,
			timestamp: new Date(),
			isInstructionRelated: false,
		};

		setMessages((prev) => [...prev, userMessage]);
		setInputValue("");
		setIsLoading(true);

		const pendingEval = buildTaskEvaluation({
			requestId,
			taskId: `${requestId}-T1`,
			flowName: "CustomFlow",
			model: "openai/gpt-oss-120b",
			taskName: promptText,
			goalDefinition: `Generate valid, consistent ISAA steps for: ${promptText}`,
			steps: [],
			taskStartMs: startMs,
			taskEndMs: null,
			inProgress: true,
		});
		setTaskEvaluation(pendingEval);

		try {
			const genResult = await generateInstructions(promptText);
			if (callSeq !== requestCounterRef.current) return;
			const instructions = genResult.instructions || [];
			const detectedCategory = genResult.taskCategory || "General Task";
			setGenerationMeta(genResult);
			setActiveCategory(detectedCategory);

			if (genResult.error || genResult.usedFallback || instructions.length === 0) {
				const failedEval = buildTaskEvaluation({
					requestId,
					taskId: `${requestId}-T1`,
					flowName: "CustomFlow",
					model: genResult.model || "openai/gpt-oss-120b",
					taskCategory: detectedCategory,
					taskName: promptText,
					goalDefinition: `Generate valid, consistent ISAA steps for: ${promptText}`,
					steps: [],
					taskStartMs: genResult.taskStartMs ?? startMs,
					taskEndMs: genResult.taskEndMs ?? Date.now(),
					taskError:
						genResult.error || "No instructions were generated by Groq LLM.",
					usedFallback: Boolean(genResult.usedFallback),
				});
				setTaskEvaluation(failedEval);
				setEvaluationHistory(appendEvaluationRecord(failedEval));

				const errorMessage = {
					id: Date.now() + 1,
					type: "bot",
					content: `<p style="color:#b91c1c; font-weight:600;">Failed to generate instructions.</p><p>${escapeHtml(
						genResult.error || "Empty response from Groq LLM."
					)}</p>`,
					timestamp: new Date(),
					isInstructionRelated: true,
				};
				setMessages((prev) => [...prev, errorMessage]);
				setIsLoading(false);
				return;
			}

			setCurrentInstructions(instructions);

			// Clean bot response bubble: Task Category badge + clean numbered steps with Type ONLY (no time, no tick)
			const allInstructionsHtml = instructions
				.map(
					(instruction) => `
				<li style="margin-bottom:10px; line-height:1.45;">
					<div style="color:#111827; font-weight:500;">${escapeHtml(
						instruction.instruction || "(Missing instruction text)"
					)}</div>
					<div style="margin-top:3px;">
						<span style="display:inline-block; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:9999px; padding:1px 9px; font-size:11px; font-weight:600;">
							Type: ${escapeHtml(instruction.type || "Simple Instruction")}
						</span>
					</div>
				</li>
			`
				)
				.join("");

			const botMessage = {
				id: Date.now() + 1,
				type: "bot",
				content: `<div style="margin-bottom:10px;">
					<span style="${getCategoryInlineStyle(detectedCategory)} margin-bottom:8px;">
						Task Domain: ${escapeHtml(detectedCategory)}
					</span>
					<p style="margin:0;">I've generated <strong>${instructions.length}</strong> instructions for "<strong>${escapeHtml(
						promptText
					)}</strong>". Complete each step below one by one to track progress:</p>
				</div>
				<ol style="padding-left:20px; list-style-type:decimal; margin:0;">
					${allInstructionsHtml}
				</ol>`,
				timestamp: new Date(),
				isInstructionRelated: true,
			};

			setMessages((prev) => [...prev, botMessage]);
			setReviewMode(true);
			setCurrentReviewIndex(0);
		} catch (error) {
			if (callSeq !== requestCounterRef.current) return;
			const endMs = Date.now();
			const errMsg =
				error instanceof Error
					? error.message
					: "Error generating instructions.";
			const failedEval = buildTaskEvaluation({
				requestId,
				taskId: `${requestId}-T1`,
				flowName: "CustomFlow",
				model: "openai/gpt-oss-120b",
				taskName: promptText,
				goalDefinition: `Generate valid, consistent ISAA steps for: ${promptText}`,
				steps: [],
				taskStartMs: startMs,
				taskEndMs: endMs,
				taskError: errMsg,
			});
			setTaskEvaluation(failedEval);
			setEvaluationHistory(appendEvaluationRecord(failedEval));

			const errorMessage = {
				id: Date.now() + 1,
				type: "bot",
				content:
					"Sorry, I encountered an error generating instructions. Please try again.",
				timestamp: new Date(),
				isInstructionRelated: true,
			};
			setMessages((prev) => [...prev, errorMessage]);
		}

		setIsLoading(false);
	};

	const handleAcceptInstruction = () => {
		const updatedAccepted = { ...acceptedSteps, [currentReviewIndex]: true };
		setAcceptedSteps(updatedAccepted);
		if (currentReviewIndex < currentInstructions.length - 1) {
			setCurrentReviewIndex(currentReviewIndex + 1);
		} else {
			finalizeAllInstructions(currentInstructions);
		}
	};

	const handleEditInstruction = () => {
		setEditingIndex(currentReviewIndex);
		setEditingText(currentInstructions[currentReviewIndex].instruction);
		setEditingType(
			normalizeInstructionType(currentInstructions[currentReviewIndex].type)
		);
	};

	const handleUpdateInstruction = () => {
		const trimmedText = editingText.trim();
		const trimmedType = editingType.trim();
		const editErrors = [];
		if (!trimmedText) editErrors.push("Missing instruction text");
		if (!trimmedType) editErrors.push("Missing instruction type");

		const updatedInstructions = [...currentInstructions];
		updatedInstructions[currentReviewIndex] = {
			...updatedInstructions[currentReviewIndex],
			instruction: trimmedText,
			type: trimmedType,
			status: editErrors.length === 0 ? "SUCCESS" : "FAILED",
			error: editErrors.join("; "),
		};
		setCurrentInstructions(updatedInstructions);
		setAcceptedSteps((prev) => ({ ...prev, [currentReviewIndex]: true }));
		setEditingIndex(-1);
		setEditingText("");
		setEditingType("");

		if (currentReviewIndex < updatedInstructions.length - 1) {
			setCurrentReviewIndex(currentReviewIndex + 1);
		} else {
			finalizeAllInstructions(updatedInstructions);
		}
	};

	const finalizeAllInstructions = async (instructionsToFinalize) => {
		const instList = instructionsToFinalize || currentInstructions;
		const callSeq = requestCounterRef.current;
		setIsLoading(true);
		setReviewMode(false);

		const reqId = activeRequestId || createRequestId("CF");
		const taskId = `${reqId}-T1`;
		const genStartMs = generationMeta?.taskStartMs ?? Date.now();
		const genEndMs = generationMeta?.taskEndMs ?? Date.now();
		const detectedCategory =
			generationMeta?.taskCategory || activeCategory || "General Task";

		try {
			const results = await finalizeInstructions(instList);
			if (callSeq !== requestCounterRef.current) return;
			const rawDeps = Array.isArray(results.dependencies)
				? results.dependencies
				: [];

			const totalRows = Math.max(instList.length, rawDeps.length);
			const enrichedDeps = [];
			const stepEvents = [];

			for (let idx = 0; idx < totalRows; idx++) {
				const depRow =
					rawDeps.find((r) => parseStepNumber(r?.step, -1) === idx + 1) ||
					rawDeps[idx] ||
					{};
				const inst = results.instructions?.[idx] || instList[idx] || {};

				const stepNum = parseStepNumber(depRow.step, idx + 1);
				const depIds = parseDependencyIds(depRow.dependsOn);
				const objectsInvolved = Array.isArray(depRow.objectsInvolved)
					? depRow.objectsInvolved
					: depRow.objectsInvolved
					? [String(depRow.objectsInvolved)]
					: [];
				const classification = depRow.classification || inst.type || "";
				const consistency = depRow.consistency || "—";

				const startMs =
					typeof inst.startMs === "number" ? inst.startMs : genStartMs;
				const endMs = typeof inst.endMs === "number" ? inst.endMs : genEndMs;
				const durationMs =
					typeof inst.durationMs === "number"
						? inst.durationMs
						: calculateTE(startMs, endMs);
				const startTime = inst.startTime || toIsoUtc(startMs);
				const endTime = inst.endTime || toIsoUtc(endMs);
				const stepErrors = [];
				if (!inst.instruction || !String(inst.instruction).trim()) {
					stepErrors.push("Missing instruction text");
				}
				if (!classification || !String(classification).trim()) {
					stepErrors.push("Missing classification");
				}
				if (inst.error) stepErrors.push(inst.error);
				if (depRow.error) stepErrors.push(depRow.error);
				if (isConsistencyFlawed(consistency)) {
					stepErrors.push("Consistency check failed (No)");
				}
				if (hasDependencyOrderViolation(stepNum, depIds)) {
					stepErrors.push(`Dependency order violation (${depIds.join(", ")})`);
				}
				if (startMs === null || endMs === null) {
					stepErrors.push("Missing start/end timestamp");
				}

				const stepStatus = stepErrors.length === 0 ? "SUCCESS" : "FAILED";
				const errorText = stepErrors.join("; ");

				enrichedDeps.push({
					step: stepNum,
					dependsOn: depRow.dependsOn ?? [],
					objectsInvolved,
					classification: classification || "—",
					consistency,
					startTime,
					endTime,
					startMs,
					endMs,
					durationMs,
					status: stepStatus,
					error: errorText,
				});

				stepEvents.push({
					requestId: reqId,
					taskId,
					stepId: stepNum,
					description: inst.instruction || "",
					mandatory: true,
					executionMode:
						depIds.length === 0 && stepNum > 1 ? "PARALLEL" : "SEQUENTIAL",
					dependencyIds: depIds,
					startTime,
					endTime,
					startMs,
					endMs,
					durationMs,
					status: stepStatus,
					classification: classification || "",
					consistency,
					objectsInvolved,
					actionObject: objectsInvolved.length > 0 ? objectsInvolved.join(", ") : "—",
					error: errorText,
				});
			}

			const stepObjects = Array.from(
				new Set(stepEvents.flatMap((s) => s.objectsInvolved || []))
			);
			const actionObject = formatActionObject(
				results.actions,
				results.objects?.length ? results.objects : stepObjects
			);

			const evaluation = buildTaskEvaluation({
				requestId: reqId,
				taskId,
				flowName: "CustomFlow",
				model: generationMeta?.model || "openai/gpt-oss-120b",
				taskCategory: detectedCategory,
				actionObject,
				taskName: activePrompt || "Custom Flow Request",
				goalDefinition: `All ${stepEvents.length} steps generated and verified without flaws`,
				steps: stepEvents,
				taskStartMs: genStartMs,
				taskEndMs: genEndMs,
				usedFallback: Boolean(
					generationMeta?.usedFallback || results.usedFallback
				),
				taskError: results.error || "",
				finalizeDurationMs: results.finalizeDurationMs ?? null,
			});

			setFinalResults(results);
			setDependencies(enrichedDeps);
			setTaskEvaluation(evaluation);
			setEvaluationHistory(appendEvaluationRecord(evaluation));

			const finalMessage = {
				id: Date.now(),
				type: "bot",
				content:
					evaluation.status === "SUCCESS"
						? `<span style="${getCategoryInlineStyle(detectedCategory)} margin-right:6px;">${escapeHtml(
								detectedCategory
						  )}</span>Finalized analysis ready — <span style="display:inline-flex; align-items:center; gap:4px; background:linear-gradient(90deg,#10b981,#14b8a6); color:#ffffff; border-radius:9999px; padding:2px 10px; font-size:11px; font-weight:700; box-shadow:0 2px 6px rgba(16,185,129,0.32);">✓ Task Successful</span> (${evaluation.completedSteps}/${evaluation.totalSteps} steps passed).`
						: `<span style="${getCategoryInlineStyle(detectedCategory)} margin-right:6px;">${escapeHtml(
								detectedCategory
						  )}</span>Finalized analysis ready — <span style="display:inline-flex; align-items:center; gap:4px; background:linear-gradient(90deg,#f43f5e,#dc2626); color:#ffffff; border-radius:9999px; padding:2px 10px; font-size:11px; font-weight:700;">✕ Task Failed</span> (${evaluation.completedSteps}/${evaluation.totalSteps} steps passed).`,
				timestamp: new Date(),
				isInstructionRelated: true,
			};

			setMessages((prev) => [...prev, finalMessage]);
		} catch (error) {
			if (callSeq !== requestCounterRef.current) return;
			const errMsg =
				error instanceof Error
					? error.message
					: "Error finalizing instructions.";
			const failedEval = buildTaskEvaluation({
				requestId: reqId,
				taskId,
				flowName: "CustomFlow",
				model: generationMeta?.model || "openai/gpt-oss-120b",
				taskCategory: detectedCategory,
				taskName: activePrompt || "Custom Flow Request",
				goalDefinition: `Finalize and verify instructions`,
				steps: [],
				taskStartMs: genStartMs,
				taskEndMs: Date.now(),
				taskError: errMsg,
			});
			setTaskEvaluation(failedEval);
			setEvaluationHistory(appendEvaluationRecord(failedEval));

			const errorMessage = {
				id: Date.now(),
				type: "bot",
				content: "Error finalizing instructions. Please try again.",
				timestamp: new Date(),
				isInstructionRelated: true,
			};
			setMessages((prev) => [...prev, errorMessage]);
		}

		setIsLoading(false);
	};

	const handleKeyPress = (e) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSendMessage();
		}
	};

	return (
		<div className="h-[calc(100vh-65px)] bg-white flex flex-col min-h-0 overflow-hidden">
			{/* Scrollable Chat Area */}
			<div className="flex-1 overflow-y-auto min-h-0">
				<div className="max-w-6xl mx-auto p-4 sm:p-6">
					{/* Messages */}
					<div className="space-y-4 mb-6">
						{messages.map((message) => (
							<div
								key={message.id}
								className={`flex ${
									message.type === "user" ? "justify-end" : "justify-start"
								}`}
							>
								<div
									className={`flex items-start space-x-3 max-w-3xl ${
										message.type === "user"
											? "flex-row-reverse space-x-reverse"
											: ""
									}`}
								>
									<div
										className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm ${
											message.type === "user" ? "bg-blue-600" : ""
										}`}
									>
										{message.type === "user" ? (
											<User className="w-4 h-4 text-white" />
										) : (
											<div className="w-8 h-8 bg-slate-900 rounded-full flex items-center justify-center">
												<Bot className="w-4 h-4 text-white" />
											</div>
										)}
									</div>
									<div
										className={`rounded-2xl p-4 shadow-sm transition-all ${
											message.type === "user"
												? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white"
												: "bg-white text-gray-800 border border-gray-200"
										}`}
									>
										{message.type === "bot" ? (
											<div
												dangerouslySetInnerHTML={{ __html: message.content }}
											/>
										) : (
											<p className="font-medium">{message.content}</p>
										)}
										<div className="text-[11px] opacity-65 mt-2">
											{message.timestamp.toLocaleTimeString()}
										</div>
									</div>
								</div>
							</div>
						))}
					</div>

					{/* Step-by-Step Review Mode */}
					{reviewMode && currentInstructions.length > 0 && (
						<div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 mb-6 shadow-sm space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-3">
								<h3 className="text-base sm:text-lg font-bold text-slate-900">
									Step {currentReviewIndex + 1} of {currentInstructions.length}
								</h3>

								<div className="flex items-center gap-2 flex-wrap">
									{activeCategory && (
										<span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
											<Tag className="w-3 h-3" />
											{activeCategory}
										</span>
									)}
									<span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums">
										Progress: {acceptedCount} / {currentInstructions.length} (
										{reviewProgressPct}%)
									</span>
								</div>
							</div>

							{/* Smooth Animated Progress Bar */}
							<div className="space-y-2.5">
								<div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden shadow-inner">
									<div
										className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-500 transition-all duration-500 ease-out"
										style={{ width: `${reviewProgressPct}%` }}
									/>
								</div>

								{/* Step Pills */}
								<div className="flex flex-wrap gap-2">
									{currentInstructions.map((_, idx) => {
										const isAccepted = Boolean(acceptedSteps[idx]);
										const isActive = idx === currentReviewIndex;
										return (
											<span
												key={idx}
												className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all duration-300 ${
													isAccepted
														? "bg-emerald-500 text-white border-emerald-600 shadow-sm"
														: isActive
														? "bg-indigo-100 text-indigo-800 border-indigo-400 ring-2 ring-indigo-200"
														: "bg-slate-50 text-slate-500 border-slate-200"
												}`}
											>
												{isAccepted && <Check className="w-3 h-3" />}
												Step {idx + 1}
											</span>
										);
									})}
								</div>
							</div>

							{/* Active Step Card */}
							<div className="bg-gradient-to-br from-indigo-50 to-blue-50/70 rounded-xl p-5 border border-indigo-200 shadow-sm">
								<div className="flex flex-wrap items-center justify-between gap-2 mb-3">
									<span className="text-sm font-bold text-indigo-900">
										Step {currentReviewIndex + 1}
									</span>
									<div className="flex flex-wrap items-center gap-2 text-xs">
										<span className="px-2.5 py-1 bg-white text-indigo-700 rounded-full font-mono border border-indigo-200 flex items-center gap-1 shadow-sm">
											<Clock className="w-3 h-3" />
											{formatTimestampLocal(
												currentInstructions[currentReviewIndex]?.startTime
											)}{" "}
											→{" "}
											{formatTimestampLocal(
												currentInstructions[currentReviewIndex]?.endTime
											)}{" "}
											(
											{formatDuration(
												currentInstructions[currentReviewIndex]?.durationMs
											)}
											)
										</span>
										<button
											type="button"
											onClick={() =>
												setTypeEditModal({
													stepNum: currentReviewIndex + 1,
													currentType: normalizeInstructionType(
														currentInstructions[currentReviewIndex]?.type
													),
													scope: "review",
												})
											}
											title="Click to select instruction type"
											className="px-2.5 py-1 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-full border border-blue-200 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
										>
											{currentInstructions[currentReviewIndex]?.type}
											<Pencil className="w-3 h-3 opacity-80" />
										</button>
									</div>
								</div>

								{editingIndex === currentReviewIndex ? (
									<div className="space-y-3">
										<textarea
											value={editingText}
											onChange={(e) => setEditingText(e.target.value)}
											className="w-full p-3 border border-indigo-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm"
											rows="3"
										/>
										<div className="space-y-1.5">
											<label className="block text-xs font-semibold text-indigo-900">
												Instruction Type (Click to Select):
											</label>
											<div className="flex flex-wrap gap-1.5">
												{ISAA_INSTRUCTION_TYPES.map((t) => {
													const isSelected =
														normalizeInstructionType(editingType) === t;
													return (
														<button
															key={t}
															type="button"
															onClick={() => setEditingType(t)}
															className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all inline-flex items-center gap-1 cursor-pointer ${
																isSelected
																	? "bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-200"
																	: "bg-white hover:bg-blue-50 text-slate-700 border-slate-300"
															}`}
														>
															{isSelected && <Check className="w-3 h-3" />}
															{t}
														</button>
													);
												})}
											</div>
										</div>
										<div className="flex space-x-2">
											<button
												onClick={handleUpdateInstruction}
												className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-all shadow-sm"
											>
												<Check className="w-4 h-4" />
												Update &amp; Complete Step
											</button>
											<button
												onClick={() => {
													setEditingIndex(-1);
													setEditingText("");
												}}
												className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 px-4 py-2 rounded-xl text-sm font-medium transition-all"
											>
												Cancel
											</button>
										</div>
									</div>
								) : (
									<div>
										<p className="text-gray-900 font-medium text-base leading-relaxed mb-4">
											{currentInstructions[currentReviewIndex]?.instruction}
										</p>
										<div className="flex flex-wrap gap-2">
											<button
												onClick={handleAcceptInstruction}
												className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm"
											>
												<Check className="w-4 h-4" />
												{currentReviewIndex < currentInstructions.length - 1
													? `Mark Step ${currentReviewIndex + 1} Completed`
													: `Complete Final Step & Analyze`}
											</button>
											<button
												onClick={handleEditInstruction}
												className="inline-flex items-center gap-1.5 bg-white hover:bg-blue-50 active:scale-95 text-blue-700 border border-blue-300 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm"
											>
												<Pencil className="w-3.5 h-3.5" />
												Edit
											</button>
										</div>
									</div>
								)}
							</div>
						</div>
					)}

					{/* Show Evaluation Summary if task failed before finalize */}
					{taskEvaluation && !finalResults && !isLoading && !reviewMode && (
						<div className="mb-6">
							<EvaluationSummary
								evaluation={taskEvaluation}
								history={evaluationHistory}
								onClearHistory={handleClearHistory}
								title="CustomFlow Task Evaluation"
							/>
						</div>
					)}

					{/* Final Results: Progress on TOP -> Details -> Final Analysis at BOTTOM */}
					{finalResults && (
						<div className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 mb-6 shadow-md space-y-6">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<h3 className="text-xl font-bold text-gray-900">
									Task Progress &amp; Analysis
								</h3>
								{activeCategory && (
									<span
										className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${getCategoryBadgeStyle(
											activeCategory
										)}`}
									>
										<Tag className="w-3.5 h-3.5" />
										Domain: {activeCategory}
									</span>
								)}
							</div>

							{/* Live Step Progress on TOP */}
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
									onToggleStep={handleToggleStepStatus}
									onCompleteNextStep={handleCompleteNextStep}
									onResetProgress={handleResetProgress}
								/>
							)}

							{/* Final Instructions Cards (clickable to toggle status!) */}
							<div>
								<div className="flex flex-wrap items-center justify-between gap-2 mb-4">
									<h4 className="text-lg font-bold text-gray-800">
										Final Instructions
									</h4>
									<span className="text-xs text-gray-500">
										Click any step card to toggle Pending / Completed / Flaw
									</span>
								</div>
								<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
									{finalResults.instructions.map((instruction, index) => {
										const depInfo = dependencies.find(
											(d) => Number(d.step) === index + 1
										);
										const status = depInfo?.status || instruction.status || "IN_PROGRESS";
										const borderClass =
											status === "SUCCESS"
												? "border-emerald-500 bg-emerald-50/30"
												: status === "FAILED"
												? "border-rose-500 bg-rose-50/30"
												: "border-indigo-400 bg-indigo-50/30";
										return (
											<button
												key={index}
												type="button"
												onClick={() => handleToggleStepStatus(index + 1)}
												className={`text-left rounded-xl p-4 border border-gray-200 border-l-4 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between gap-2.5 cursor-pointer ${borderClass}`}
											>
												<div className="flex items-center justify-between gap-2 w-full">
													<span className="font-bold text-gray-900 inline-flex items-center gap-1.5 text-sm">
														{status === "SUCCESS" ? (
															<CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
														) : status === "FAILED" ? (
															<XCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
														) : (
															<Clock className="w-4 h-4 text-indigo-500 flex-shrink-0" />
														)}
														Step {index + 1}
													</span>
													<button
														type="button"
														onClick={(e) => {
															e.stopPropagation();
															setTypeEditModal({
																stepNum: index + 1,
																currentType: normalizeInstructionType(
																	depInfo?.classification || instruction.type
																),
																scope: "final",
															});
														}}
														title="Click to select instruction type"
														className="px-2.5 py-0.5 bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs font-semibold rounded-full whitespace-nowrap inline-flex items-center gap-1 border border-blue-200 transition-colors cursor-pointer"
													>
														{depInfo?.classification || instruction.type}
														<Pencil className="w-2.5 h-2.5 opacity-80" />
													</button>
												</div>
												<p className="text-gray-700 text-sm leading-relaxed break-words">
													{instruction.instruction}
												</p>
												<div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-gray-200/80 text-[11px] font-mono text-gray-600 w-full">
													<span>
														Start:{" "}
														<strong className="text-indigo-700">
															{formatTimestampLocal(instruction.startTime)}
														</strong>
													</span>
													<span>
														End:{" "}
														<strong className="text-indigo-700">
															{formatTimestampLocal(instruction.endTime)}
														</strong>
													</span>
													<span>
														TE:{" "}
														<strong className="text-purple-700">
															{formatDuration(instruction.durationMs)}
														</strong>
													</span>
												</div>
											</button>
										);
									})}
								</div>
							</div>

							{/* Dependency & Step Timing Table */}
							<div>
								<h4 className="text-lg font-bold text-gray-800 mb-3">
									Dependency &amp; Step Timing Table
								</h4>
								<div className="overflow-x-auto border border-gray-200 rounded-xl shadow-sm">
									<table className="min-w-full table-auto border-collapse text-sm">
										<thead>
											<tr className="bg-slate-100 text-slate-700 text-xs uppercase tracking-wider">
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Step
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Depends On
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Objects Involved
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Classification
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Consistency
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap bg-indigo-50 text-indigo-800">
													Start Time
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap bg-indigo-50 text-indigo-800">
													End Time
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap bg-purple-50 text-purple-800">
													Duration (TE)
												</th>
												<th className="px-3 py-3 text-left whitespace-nowrap">
													Status
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-gray-200">
											{Array.isArray(dependencies) &&
												dependencies.map(
													(
														{
															step,
															dependsOn,
															objectsInvolved,
															classification,
															consistency,
															startTime,
															endTime,
															durationMs,
															status,
															error,
														},
														idx
													) => (
														<tr
															key={step || idx}
															className="hover:bg-slate-50 transition-colors"
														>
															<td className="px-3 py-2.5 font-bold whitespace-nowrap">
																{step}
															</td>
															<td className="px-3 py-2.5 whitespace-nowrap">
																{Array.isArray(dependsOn)
																	? dependsOn.length > 0
																		? dependsOn.join(", ")
																		: "—"
																	: dependsOn || "—"}
															</td>
															<td className="px-3 py-2.5">
																{Array.isArray(objectsInvolved)
																	? objectsInvolved.join(", ")
																	: objectsInvolved || "—"}
															</td>
															<td className="px-3 py-2.5 whitespace-nowrap">
																<button
																	type="button"
																	onClick={() =>
																		setTypeEditModal({
																			stepNum: step,
																			currentType: normalizeInstructionType(
																				classification
																			),
																			scope: "final",
																		})
																	}
																	title="Click to select instruction type"
																	className="px-2.5 py-0.5 bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs font-semibold rounded-full inline-flex items-center gap-1 border border-blue-200 transition-colors cursor-pointer"
																>
																	{classification || "Simple Instruction"}
																	<Pencil className="w-2.5 h-2.5 opacity-80" />
																</button>
															</td>
															<td className="px-3 py-2.5 whitespace-nowrap">
																<span
																	className={`px-2 py-0.5 rounded-full text-xs font-medium ${
																		isConsistencyFlawed(consistency)
																			? "bg-red-100 text-red-700"
																			: consistency === "Yes"
																			? "bg-green-100 text-green-700"
																			: "bg-gray-100 text-gray-700"
																	}`}
																>
																	{consistency || "—"}
																</span>
															</td>
															<td className="px-3 py-2.5 font-mono text-xs text-sky-800 whitespace-nowrap bg-sky-50/40">
																{formatTimestampLocal(startTime)}
															</td>
															<td className="px-3 py-2.5 font-mono text-xs text-sky-800 whitespace-nowrap bg-sky-50/40">
																{formatTimestampLocal(endTime)}
															</td>
															<td className="px-3 py-2.5 font-mono text-xs font-semibold text-violet-800 whitespace-nowrap bg-violet-50/40">
																{formatDuration(durationMs)}
															</td>
															<td className="px-3 py-2.5 whitespace-nowrap">
																<button
																	type="button"
																	onClick={() => handleToggleStepStatus(step)}
																	title={
																		(error ? `${error} — ` : "") +
																		"Click to cycle Pending / Completed / Failed"
																	}
																	className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border transition-all active:scale-95 cursor-pointer ${
																		status === "SUCCESS"
																			? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200"
																			: status === "FAILED"
																			? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
																			: "bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200"
																	}`}
																>
																	{status === "SUCCESS" ? (
																		<Check className="w-3.5 h-3.5 text-emerald-700" />
																	) : status === "FAILED" ? (
																		<XCircle className="w-3.5 h-3.5 text-rose-700" />
																	) : (
																		<Clock className="w-3 h-3 text-indigo-700" />
																	)}
																	{status}
																</button>
															</td>
														</tr>
													)
												)}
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
											{taskEvaluation.totalSteps} steps succeeded • Max Progress Score:{" "}
											{taskEvaluation.mps.toFixed(1)}%)
										</span>
										<span className="font-mono">
											LLM Total (TE): {formatDuration(taskEvaluation.teMs)}
											{typeof taskEvaluation.finalizeDurationMs === "number"
												? ` • Analysis Call: ${formatDuration(
														taskEvaluation.finalizeDurationMs
												  )}`
												: ""}
										</span>
									</div>
								)}
							</div>

							{/* Actions and Objects */}
							<div className="grid md:grid-cols-2 gap-6">
								<div>
									<h4 className="text-lg font-bold text-gray-800 mb-3">
										Actions
									</h4>
									<div className="bg-slate-50 rounded-xl p-4 border border-gray-200 shadow-sm">
										<div className="flex flex-wrap gap-2">
											{Array.isArray(finalResults.actions) &&
												finalResults.actions.map((action, index) => (
													<span
														key={index}
														className="px-3 py-1 bg-blue-100 text-blue-800 text-sm font-medium rounded-full shadow-sm"
													>
														{action}
													</span>
												))}
										</div>
									</div>
								</div>
								<div>
									<h4 className="text-lg font-bold text-gray-800 mb-3">
										Objects
									</h4>
									<div className="bg-slate-50 rounded-xl p-4 border border-gray-200 shadow-sm">
										<div className="flex flex-wrap gap-2">
											{Array.isArray(finalResults.objects) &&
												finalResults.objects.map((object, index) => (
													<span
														key={index}
														className="px-3 py-1 bg-emerald-100 text-emerald-800 text-sm font-medium rounded-full shadow-sm"
													>
														{object}
													</span>
												))}
										</div>
									</div>
								</div>
							</div>

							{/* Final Analysis at BOTTOM — appears once all steps reach completion/failure */}
							{taskEvaluation &&
								(taskEvaluation.status === "SUCCESS" ||
								taskEvaluation.status === "FAILED" ? (
									<div className="pt-4 border-t-2 border-dashed border-gray-200 space-y-3">
										<h3 className="text-xl font-bold text-gray-900">
											Final Analysis
										</h3>
										<EvaluationSummary
											evaluation={taskEvaluation}
											history={evaluationHistory}
											onClearHistory={handleClearHistory}
											onToggleStep={handleToggleStepStatus}
											onCompleteNextStep={handleCompleteNextStep}
											onResetProgress={handleResetProgress}
											showProgressBar={false}
											title="CustomFlow Final Analysis"
										/>
									</div>
								) : (
									<div className="pt-4 border-t border-dashed border-indigo-200">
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
									</div>
								))}
						</div>
					)}

					{/* Loading */}
					{isLoading && (
						<div className="flex justify-center py-6">
							<div className="inline-flex items-center gap-2.5 bg-white px-5 py-2.5 rounded-full border border-indigo-200 shadow-sm text-indigo-700 text-sm font-medium">
								<div className="animate-spin rounded-full h-4 w-4 border-2 border-indigo-200 border-t-indigo-600"></div>
								<span>Generating with Groq AI...</span>
							</div>
						</div>
					)}

					<div ref={messagesEndRef} />
				</div>
			</div>

			{/* Select Instruction Type Option Modal (Click Option Pills — NO Dropdown) */}
			{typeEditModal && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
					<div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
						<div className="flex items-center justify-between pb-3 border-b border-slate-100">
							<div className="flex items-center gap-2.5">
								<span className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">
									{typeEditModal.stepNum}
								</span>
								<h3 className="font-bold text-slate-900 text-base">
									Select Instruction Type (Step {typeEditModal.stepNum})
								</h3>
							</div>
							<button
								type="button"
								onClick={() => setTypeEditModal(null)}
								className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
							>
								<XCircle className="w-5 h-5" />
							</button>
						</div>
						<p className="text-xs text-slate-600">
							Click any ISAA instruction type option below to apply immediately:
						</p>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
							{ISAA_INSTRUCTION_TYPES.map((type) => {
								const isSelected = typeEditModal.currentType === type;
								return (
									<button
										key={type}
										type="button"
										onClick={() =>
											handleSelectStepType(
												typeEditModal.stepNum,
												type,
												typeEditModal.scope
											)
										}
										className={`text-left px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all flex items-center justify-between gap-2 cursor-pointer ${
											isSelected
												? "bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-200"
												: "bg-slate-50 hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300"
										}`}
									>
										<span>{type}</span>
										{isSelected && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
									</button>
								);
							})}
						</div>
						<div className="flex justify-end pt-2">
							<button
								type="button"
								onClick={() => setTypeEditModal(null)}
								className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200"
							>
								Close
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Fixed Input Area */}
			<div className="border-t border-slate-200 px-4 py-4 bg-white flex-shrink-0">
				<div className="max-w-3xl mx-auto flex items-center gap-3">
					<div className="flex-1">
						<textarea
							value={inputValue}
							onChange={(e) => setInputValue(e.target.value)}
							onKeyPress={handleKeyPress}
							placeholder="Enter your instruction (e.g., 'Verify UPS and approve switches in the laboratory.')"
							className="w-full px-4 py-2.5 border border-slate-500/70 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-500 resize-none bg-white text-sm text-slate-900 placeholder:text-slate-400"
							rows="1"
							disabled={isLoading || reviewMode}
						/>
					</div>
					<button
						onClick={handleSendMessage}
						disabled={!inputValue.trim() || isLoading || reviewMode}
						className="bg-[#86efac] hover:bg-[#4ade80] disabled:bg-[#bbf7d0] disabled:opacity-70 active:scale-95 text-slate-900 px-7 py-2.5 rounded-lg transition-all flex items-center justify-center h-[42px]"
						aria-label="Send instruction"
					>
						<Send className="w-4 h-4" />
					</button>
				</div>
			</div>
		</div>
	);
}

export default Chat;
