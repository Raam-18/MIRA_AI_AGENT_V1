import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
	Upload,
	FileSpreadsheet,
	FileText,
	CheckCircle2,
	AlertTriangle,
	Info,
	XCircle,
	ShieldCheck,
	RefreshCw,
	Eye,
	X,
	Printer,
	Layers,
	ArrowRight,
	Download,
	Trash2,
} from "lucide-react";
import {
	ComparativeDataset,
	ComparativeModuleId,
	ExtractedDocumentResult,
	ValidationStatus,
	buildLiveComparativeDataset,
	buildUploadedComparativeDataset,
	buildConsolidatedSummaryRows,
	parseEvaluationDocument,
	downloadConsolidatedComparisonWorkbook,
	downloadComparativeReportHtml,
	generateComparativeReportHtml,
} from "../utils/comparativeEvaluation";
import {
	loadEvaluationLog,
	loadSeqParallelHistory,
	clearEvaluationLog,
	clearComparisonHistory,
	clearSeqParallelHistory,
	formatTimestampLocal,
	formatDuration,
} from "../utils/evaluation";
import {
	downloadAllCustomFlowComparisonExcel,
	downloadAllObjActSeqComparisonExcel,
	downloadAllSeqParalloComparisonExcel,
	groupSeqParalloHistory,
} from "../utils/moduleComparisons";

type ModuleFilter = "ALL" | ComparativeModuleId;
type SourceMode = "live" | "uploaded";

const statusBadgeClasses = (status: ValidationStatus): string => {
	switch (status) {
		case "Verified":
			return "bg-emerald-100 text-emerald-800 border-emerald-300";
		case "Source-reported":
			return "bg-blue-100 text-blue-800 border-blue-300";
		case "Rounding difference":
			return "bg-amber-100 text-amber-800 border-amber-300";
		case "Conflicting source values":
			return "bg-rose-100 text-rose-800 border-rose-300";
		case "Missing data":
			return "bg-slate-200 text-slate-700 border-slate-300";
		case "Requires manual review":
			return "bg-orange-100 text-orange-800 border-orange-300";
		default:
			return "bg-slate-100 text-slate-700 border-slate-300";
	}
};

const statusIcon = (status: ValidationStatus) => {
	if (status === "Verified") return <CheckCircle2 className="w-3.5 h-3.5" />;
	if (status === "Conflicting source values") return <XCircle className="w-3.5 h-3.5" />;
	if (status === "Requires manual review" || status === "Rounding difference") {
		return <AlertTriangle className="w-3.5 h-3.5" />;
	}
	return <Info className="w-3.5 h-3.5" />;
};

const ComparativeEvaluation: React.FC = () => {
	const [sourceMode, setSourceMode] = useState<SourceMode>("live");
	const [moduleFilter, setModuleFilter] = useState<ModuleFilter>("ALL");
	const [dataset, setDataset] = useState<ComparativeDataset>(() =>
		buildLiveComparativeDataset()
	);
	const [uploads, setUploads] = useState<ExtractedDocumentResult[]>([]);
	const [isParsing, setIsParsing] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [showReportModal, setShowReportModal] = useState(false);
	const [refreshTick, setRefreshTick] = useState(0);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const liveRunsList = useMemo(() => {
		const log = loadEvaluationLog();
		const sp = loadSeqParallelHistory();
		const items: Array<{
			id: string;
			module: ComparativeModuleId;
			taskName: string;
			detail: string;
			startTime: string | null;
			teMs: number | null;
			asPct: number;
			status: string;
		}> = [];
		// Only include CustomFlow & ObjActSeq from evaluation_log_v1 — SeqParallelo
		// is read solely from seqparallelo_history_v1 so no run is ever double-counted!
		log.forEach((ev) => {
			if (ev.flowName !== "CustomFlow" && ev.flowName !== "ObjActSeq") return;
			items.push({
				id: ev.requestId,
				module: ev.flowName,
				taskName: ev.taskName,
				detail: ev.model || "—",
				startTime: ev.taskStartTime,
				teMs: ev.teMs,
				asPct: ev.mps,
				status: ev.status,
			});
		});
		sp.forEach((r) => {
			items.push({
				id: `${r.requestId}-${r.executionMode}`,
				module: "SeqParallo",
				taskName: r.taskName,
				detail: r.executionMode,
				startTime: r.startTime,
				teMs: r.totalExecutionTimeMs,
				asPct: r.maxProgressScore,
				status: r.taskStatus,
			});
		});
		return items;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [refreshTick, dataset.generatedAt]);

	const liveCounts = useMemo(() => {
		const log = loadEvaluationLog();
		const cfRuns = log.filter((t) => t.flowName === "CustomFlow");
		const oaRuns = log.filter((t) => t.flowName === "ObjActSeq");
		const spHistory = loadSeqParallelHistory();
		const spPairs = groupSeqParalloHistory(spHistory);

		const uniqueCfTasks = new Set(cfRuns.map((t) => t.taskName.trim().toLowerCase())).size;
		const uniqueOaTasks = new Set(oaRuns.map((t) => t.taskName.trim().toLowerCase())).size;
		const uniqueSpTasks = spPairs.length;

		return {
			customFlow: cfRuns.length,
			customFlowTasks: uniqueCfTasks,
			objActSeq: oaRuns.length,
			objActSeqTasks: uniqueOaTasks,
			seqParallo: uniqueSpTasks,
			seqParalloExecutions: spHistory.length,
			uniqueTasks: uniqueCfTasks + uniqueOaTasks + uniqueSpTasks,
			totalExecutions: cfRuns.length + oaRuns.length + spHistory.length,
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [refreshTick, dataset.generatedAt]);

	const summaryRows = useMemo(
		() => buildConsolidatedSummaryRows(dataset),
		[dataset]
	);

	const reportHtml = useMemo(
		() => generateComparativeReportHtml(dataset),
		[dataset]
	);

	const filteredVerifications = useMemo(
		() =>
			moduleFilter === "ALL"
				? dataset.verifications
				: dataset.verifications.filter((v) => v.module === moduleFilter),
		[dataset.verifications, moduleFilter]
	);

	const auditCounts = useMemo(() => {
		const vs = dataset.verifications;
		const activeModules = [
			liveCounts.customFlow > 0,
			liveCounts.objActSeq > 0,
			liveCounts.seqParallo > 0,
		].filter(Boolean).length;
		return {
			totalRuns: liveCounts.uniqueTasks,
			totalExecutions: liveCounts.totalExecutions,
			activeModules,
			verified: vs.filter((v) => v.validationStatus === "Verified").length,
			pendingOrMissing: vs.filter(
				(v) =>
					v.validationStatus === "Missing data" ||
					v.validationStatus === "Requires manual review" ||
					v.validationStatus === "Rounding difference"
			).length,
			conflicts: dataset.conflicts.length,
			totalChecks: vs.length,
		};
	}, [dataset, liveCounts]);

	const handleRefreshLive = () => {
		setSourceMode("live");
		setDataset(buildLiveComparativeDataset());
		setRefreshTick((t) => t + 1);
	};

	const handleClearAllHistory = () => {
		if (!window.confirm("Clear ALL saved live runs across CustomFlow, ObjActSeq, and SeqParallelo?")) return;
		clearEvaluationLog();
		clearComparisonHistory();
		clearSeqParallelHistory();
		setSourceMode("live");
		setDataset(buildLiveComparativeDataset());
		setRefreshTick((t) => t + 1);
	};

	const handleSwitchSource = (mode: SourceMode) => {
		setSourceMode(mode);
		if (mode === "live") {
			setDataset(buildLiveComparativeDataset());
			setRefreshTick((t) => t + 1);
		} else {
			setDataset(buildUploadedComparativeDataset(uploads));
		}
	};

	const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = Array.from(e.target.files || []);
		if (files.length === 0) return;
		setIsParsing(true);
		setUploadError(null);
		try {
			const parsedList: ExtractedDocumentResult[] = [];
			for (const file of files) {
				const parsed = await parseEvaluationDocument(file);
				parsedList.push(parsed);
			}
			const nextUploads = [...uploads, ...parsedList];
			setUploads(nextUploads);
			const uploadedDataset = buildUploadedComparativeDataset(nextUploads);
			setSourceMode("uploaded");
			setDataset(uploadedDataset);
		} catch (err) {
			setUploadError(
				err instanceof Error ? err.message : "Document extraction failed."
			);
		} finally {
			setIsParsing(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	const handleRemoveUpload = (idx: number) => {
		const nextUploads = uploads.filter((_, i) => i !== idx);
		setUploads(nextUploads);
		if (sourceMode === "uploaded") {
			if (nextUploads.length === 0) {
				setSourceMode("live");
				setDataset(buildLiveComparativeDataset());
			} else {
				setDataset(buildUploadedComparativeDataset(nextUploads));
			}
		}
	};

	const handlePrintReport = () => {
		const win = window.open("", "_blank");
		if (!win) return;
		win.document.write(reportHtml);
		win.document.close();
		win.focus();
		win.print();
	};

	return (
		<div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-emerald-50/30 py-6 px-4 sm:px-6 lg:px-8">
			<div className="max-w-[1440px] mx-auto space-y-6">
				{/* Header & Actions */}
				<div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
					<div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
						<div className="space-y-1">
							<div className="flex items-center gap-2.5 flex-wrap">
								<div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
									<Layers className="w-5 h-5" />
								</div>
								<h2 className="text-xl sm:text-2xl font-bold text-slate-900">
									Consolidated Comparative Evaluation
								</h2>
								<span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-emerald-50 text-emerald-800 border-emerald-300">
									{dataset.dataOrigin}
								</span>
							</div>
							<p className="text-xs sm:text-sm text-slate-600">
								Live <strong>Consolidated Summary (4)</strong> and{" "}
								<strong>Calculation Verification Audit (5)</strong> across all
								executed runs (no dummy data). Module tables 1, 2, and 3 now live
								directly on <strong>CustomFlow</strong>,{" "}
								<strong>ObjActSeq</strong>, and <strong>SeqParallelo</strong>.
							</p>
						</div>

						<div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
							<button
								type="button"
								onClick={() => downloadConsolidatedComparisonWorkbook(dataset)}
								className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors whitespace-nowrap shrink-0"
							>
								<FileSpreadsheet className="w-4 h-4" />
								Download Consolidated Excel
							</button>
							<button
								type="button"
								onClick={() => setShowReportModal(true)}
								className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors whitespace-nowrap shrink-0"
							>
								<Eye className="w-4 h-4" />
								Research Report
							</button>
							<button
								type="button"
								onClick={() => downloadComparativeReportHtml(dataset)}
								className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 transition-colors whitespace-nowrap shrink-0"
							>
								<FileText className="w-4 h-4" />
								Download Report
							</button>
						</div>
					</div>

					{/* Compact Live KPI Strip */}
					<div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
						<div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
							<div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
								Unique Tasks Run
							</div>
							<div className="flex items-baseline gap-2">
								<span className="text-lg font-bold text-slate-900 tabular-nums">
									{auditCounts.totalRuns}
								</span>
								<span className="text-[10.5px] font-medium text-slate-500 tabular-nums">
									({auditCounts.totalExecutions} executions)
								</span>
							</div>
						</div>
						<div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2">
							<div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wide">
								Verified Checks
							</div>
							<div className="text-lg font-bold text-emerald-800 tabular-nums">
								{auditCounts.verified} / {auditCounts.totalChecks}
							</div>
						</div>
						<div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2">
							<div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wide">
								Active Modules
							</div>
							<div className="text-lg font-bold text-blue-900 tabular-nums">
								{auditCounts.activeModules} / 3
							</div>
						</div>
						<div
							className={`rounded-xl border px-3.5 py-2 ${
								auditCounts.conflicts > 0
									? "border-rose-300 bg-rose-50"
									: "border-amber-200 bg-amber-50/70"
							}`}
						>
							<div
								className={`text-[11px] font-semibold uppercase tracking-wide ${
									auditCounts.conflicts > 0 ? "text-rose-700" : "text-amber-700"
								}`}
							>
								{auditCounts.conflicts > 0 ? "Conflicts" : "Pending / Missing"}
							</div>
							<div
								className={`text-lg font-bold tabular-nums ${
									auditCounts.conflicts > 0 ? "text-rose-800" : "text-amber-800"
								}`}
							>
								{auditCounts.conflicts > 0
									? auditCounts.conflicts
									: auditCounts.pendingOrMissing}
							</div>
						</div>
					</div>

					{/* Source Mode + Refresh + Module Filter */}
					<div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-xs font-semibold text-slate-500 mr-1">
								Data Source:
							</span>
							<button
								type="button"
								onClick={() => handleSwitchSource("live")}
								className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
									sourceMode === "live"
										? "bg-emerald-600 text-white border-emerald-600"
										: "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
								}`}
							>
								My Measured MIRA Runs
							</button>
							<button
								type="button"
								onClick={() => handleSwitchSource("uploaded")}
								disabled={uploads.length === 0}
								className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
									sourceMode === "uploaded"
										? "bg-indigo-600 text-white border-indigo-600"
										: uploads.length === 0
										? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
										: "bg-white text-slate-700 border-slate-300 hover:bg-indigo-50"
								}`}
							>
								Uploaded Documents ({uploads.length})
							</button>
							{sourceMode === "live" && (
								<>
									<button
										type="button"
										onClick={handleRefreshLive}
										className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
									>
										<RefreshCw className="w-3.5 h-3.5" />
										Refresh
									</button>
									<button
										type="button"
										onClick={handleClearAllHistory}
										disabled={auditCounts.totalRuns === 0}
										className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
											auditCounts.totalRuns > 0
												? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200"
												: "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
										}`}
									>
										<Trash2 className="w-3.5 h-3.5" />
										Clear All History
									</button>
								</>
							)}
						</div>

						<div className="flex flex-wrap items-center gap-1.5">
							{(["ALL", "CustomFlow", "ObjActSeq", "SeqParallo"] as ModuleFilter[]).map(
								(m) => (
									<button
										key={m}
										type="button"
										onClick={() => setModuleFilter(m)}
										className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
											moduleFilter === m
												? "bg-indigo-600 text-white border-indigo-600"
												: "bg-white text-slate-700 border-slate-300 hover:bg-indigo-50"
										}`}
									>
										{m === "ALL" ? "All Modules" : m}
									</button>
								)
							)}
						</div>
					</div>
				</div>

				{/* Quick Access to Module Comparison Tables (Now on Screens 1, 2, 3!) */}
				<div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
					{[
						{
							title: "1. CustomFlow Comparison",
							count: liveCounts.customFlow,
							label: `${liveCounts.customFlowTasks} task(s)`,
							to: "/",
							borderAccent: "border-t-4 border-t-blue-600",
							color: "from-blue-600 to-indigo-600",
							onDownloadAll: downloadAllCustomFlowComparisonExcel,
						},
						{
							title: "2. ObjActSeq Comparison",
							count: liveCounts.objActSeq,
							label: `${liveCounts.objActSeqTasks} task(s) · ${liveCounts.objActSeq} model run(s)`,
							to: "/upload",
							borderAccent: "border-t-4 border-t-teal-600",
							color: "from-teal-600 to-emerald-600",
							onDownloadAll: downloadAllObjActSeqComparisonExcel,
						},
						{
							title: "3. SeqParallo Comparison",
							count: liveCounts.seqParallo,
							label: `${liveCounts.seqParallo} task(s) · ${liveCounts.seqParalloExecutions} mode run(s)`,
							to: "/iterative",
							borderAccent: "border-t-4 border-t-purple-600",
							color: "from-purple-600 to-indigo-600",
							onDownloadAll: downloadAllSeqParalloComparisonExcel,
						},
					].map((card) => (
						<div
							key={card.title}
							className={`bg-white rounded-xl border border-slate-200 ${card.borderAccent} shadow-xs hover:shadow-md transition-shadow p-4 flex items-center justify-between gap-3`}
						>
							<div className="min-w-0">
								<div className="text-xs font-bold text-slate-900 truncate">
									{card.title}
								</div>
								<div className="text-[11px] text-slate-500 mt-0.5">
									{card.label}
								</div>
								<Link
									to={card.to}
									className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline mt-1"
								>
									Open module screen
									<ArrowRight className="w-3 h-3" />
								</Link>
							</div>
							<button
								type="button"
								onClick={card.onDownloadAll}
								disabled={card.count === 0}
								className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
									card.count > 0
										? `bg-gradient-to-r ${card.color} text-white hover:opacity-95`
										: "bg-slate-100 text-slate-400 cursor-not-allowed"
								}`}
								title={
									card.count > 0
										? `Download all ${card.count} saved history run(s)`
										: "Run a task on this screen first"
								}
							>
								<Download className="w-3.5 h-3.5" />
								All Excel
							</button>
						</div>
					))}
				</div>

				{/* Optional Document Upload Panel */}
				<div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
								<Upload className="w-4 h-4 text-blue-600" />
								Upload Evaluation Documents to Verify (Optional)
							</h3>
							<p className="text-xs text-slate-500 mt-0.5">
								Supports DOCX, XLSX, XLS, CSV, PDF, TXT, MD, JSON — parsed
								deterministically in-browser.
							</p>
						</div>
						<label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-sm transition-colors">
							<Upload className="w-4 h-4" />
							{isParsing ? "Extracting..." : "Choose File(s)"}
							<input
								ref={fileInputRef}
								type="file"
								multiple
								accept=".docx,.xlsx,.xls,.csv,.pdf,.txt,.md,.json"
								onChange={handleFileChange}
								className="hidden"
							/>
						</label>
					</div>

					{uploadError && (
						<div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
							<XCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
							{uploadError}
						</div>
					)}

					{uploads.length > 0 && (
						<div className="space-y-2 pt-1">
							{uploads.map((u, idx) => (
								<div
									key={`${u.fileName}-${idx}`}
									className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
								>
									<div className="flex items-center gap-2 flex-wrap">
										<span className="font-semibold text-slate-900">{u.fileName}</span>
										<span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-100 text-blue-800">
											{u.detectedModule}
										</span>
										<span className="text-slate-500">
											{u.extractedRows.length} extracted row(s)
										</span>
									</div>
									<button
										type="button"
										onClick={() => handleRemoveUpload(idx)}
										aria-label={`Remove ${u.fileName}`}
										className="p-1 text-slate-400 hover:text-rose-600 rounded"
									>
										<X className="w-4 h-4" />
									</button>
								</div>
							))}
						</div>
					)}
				</div>

				{/* Conflicts & Live Data Notices */}
				{dataset.conflicts.length > 0 && (
					<div className="bg-rose-50 border border-rose-300 rounded-xl p-4 space-y-1">
						<div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-900">
							<AlertTriangle className="w-4 h-4 text-rose-600" />
							Conflicting Source Values Detected
						</div>
						{dataset.conflicts.map((c, i) => (
							<p key={i} className="text-xs text-rose-800 pl-6">
								• {c}
							</p>
						))}
					</div>
				)}

				{dataset.warnings.length > 0 && (
					<div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 space-y-1">
						<div className="flex items-center gap-2 text-xs font-bold text-blue-900">
							<Info className="w-4 h-4 text-blue-600" />
							Live Evaluation Notes
						</div>
						{dataset.warnings.map((w, i) => (
							<p key={i} className="text-xs text-blue-800 pl-6">
								• {w}
							</p>
						))}
					</div>
				)}

				{/* Transparent Saved Runs Log — Shows EXACTLY which real runs are stored */}
				{sourceMode === "live" && liveRunsList.length > 0 && (
					<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
						<div className="bg-gradient-to-r from-indigo-700 to-blue-700 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-xs sm:text-sm font-bold text-white">
								Your Saved Executed Runs ({auditCounts.totalRuns} Task{auditCounts.totalRuns === 1 ? "" : "s"} · {liveRunsList.length} Execution{liveRunsList.length === 1 ? "" : "s"})
							</h3>
							<span className="text-[11px] text-blue-100">
								No dummy data • Click &quot;Clear All History&quot; above to reset
							</span>
						</div>
						<div className="overflow-x-auto max-h-64">
							<table className="w-full text-xs border-collapse">
								<thead className="bg-slate-100 text-slate-600 text-[10.5px] uppercase tracking-wider sticky top-0 border-b border-slate-200">
									<tr>
										<th className="px-3 py-2 text-left">Module</th>
										<th className="px-3 py-2 text-left">Task Name</th>
										<th className="px-3 py-2 text-left">Model / Mode</th>
										<th className="px-3 py-2 text-left whitespace-nowrap">Start Time</th>
										<th className="px-3 py-2 text-center whitespace-nowrap">Duration</th>
										<th className="px-3 py-2 text-center whitespace-nowrap">AS</th>
										<th className="px-3 py-2 text-center whitespace-nowrap">Status</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{liveRunsList.map((r) => (
										<tr key={r.id} className="hover:bg-slate-50">
											<td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{r.module}</td>
											<td className="px-3 py-2 text-slate-700 max-w-[260px] truncate" title={r.taskName}>{r.taskName}</td>
											<td className="px-3 py-2 font-mono text-[11px] text-indigo-800 whitespace-nowrap">{r.detail}</td>
											<td className="px-3 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">{formatTimestampLocal(r.startTime)}</td>
											<td className="px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">{formatDuration(r.teMs)}</td>
											<td className="px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">{r.asPct.toFixed(1)}%</td>
											<td className="px-3 py-2 text-center">
												<span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${r.status === "SUCCESS" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-rose-50 text-rose-800 border-rose-200"}`}>
													{r.status}
												</span>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</section>
				)}

				{/* 4. Consolidated Summary Across All Modules (ONLY 4 & 5 on this screen!) */}
				<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
					<div className="bg-slate-900 px-5 py-3 flex items-center gap-2">
						<ShieldCheck className="w-4 h-4 text-emerald-400" />
						<h3 className="text-sm sm:text-base font-bold text-white">
							4. Consolidated Summary Across All Modules
						</h3>
					</div>
					<div className="overflow-x-auto">
						<table className="w-full text-xs sm:text-sm border-collapse">
							<thead className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider border-b border-slate-200">
								<tr>
									<th className="px-4 py-2.5 text-left whitespace-nowrap">Module</th>
									<th className="px-4 py-2.5 text-center whitespace-nowrap">Existing Count</th>
									<th className="px-4 py-2.5 text-center whitespace-nowrap">Proposed Count</th>
									<th className="px-4 py-2.5 text-left">Evaluation Dimensions</th>
									<th className="px-4 py-2.5 text-left">Key Research Contribution</th>
									<th className="px-4 py-2.5 text-left whitespace-nowrap">Validation Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{summaryRows.map((s) => (
									<tr
										key={s.module}
										className={`align-top ${
											moduleFilter !== "ALL" && moduleFilter === s.module
												? "bg-indigo-50/50"
												: "hover:bg-slate-50"
										}`}
									>
										<td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">{s.module}</td>
										<td className="px-4 py-3 text-center font-bold tabular-nums">{s.existingMetricCount}</td>
										<td className="px-4 py-3 text-center font-bold tabular-nums text-indigo-800">{s.proposedMetricCount}</td>
										<td className="px-4 py-3 text-xs text-slate-700 min-w-[230px]">{s.evaluationDimensions}</td>
										<td className="px-4 py-3 text-xs text-slate-600 min-w-[260px]">{s.keyResearchContribution}</td>
										<td className="px-4 py-3">
											<span
												title={s.validationSummary}
												className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusBadgeClasses(
													s.dataValidationStatus
												)}`}
											>
												{statusIcon(s.dataValidationStatus)}
												{s.dataValidationStatus}
											</span>
											<div className="text-[10px] text-slate-400 mt-1">{s.validationSummary}</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>

				{/* 5. Calculation Verification Audit (ONLY 4 & 5 on this screen!) */}
				<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
					<div className="bg-gradient-to-r from-slate-800 to-blue-900 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-sm sm:text-base font-bold text-white">
							5. Calculation Verification Audit
						</h3>
						<span className="text-[11px] text-blue-100">
							Showing {filteredVerifications.length} of {dataset.verifications.length} row(s) ·{" "}
							{filteredVerifications.filter((v) => v.validationStatus === "Verified").length} deterministically verified
						</span>
					</div>
					<div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-[10.5px]">
						<span className="font-semibold text-slate-500 uppercase tracking-wide mr-1">
							Legend:
						</span>
						{(
							[
								"Verified",
								"Source-reported",
								"Rounding difference",
								"Conflicting source values",
								"Requires manual review",
								"Missing data",
							] as ValidationStatus[]
						).map((st) => (
							<span
								key={st}
								className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border ${statusBadgeClasses(
									st
								)}`}
							>
								{statusIcon(st)}
								{st}
							</span>
						))}
					</div>
					<div className="overflow-x-auto">
						<table className="w-full text-[11px] border-collapse table-fixed">
							<thead className="bg-slate-100 text-slate-700 text-[10px] uppercase tracking-wider border-b border-slate-200">
								<tr>
									<th className="w-[8%] px-2 py-2 text-left whitespace-nowrap">Module</th>
									<th className="w-[15%] px-2 py-2 text-left whitespace-nowrap">Metric</th>
									<th className="w-[17%] px-2 py-2 text-left whitespace-nowrap">Formula</th>
									<th className="w-[17%] px-2 py-2 text-left whitespace-nowrap">Inputs</th>
									<th className="w-[11%] px-2 py-2 text-left whitespace-nowrap">Calculated</th>
									<th className="w-[10%] px-2 py-2 text-left whitespace-nowrap">App Summary</th>
									<th className="w-[7%] px-2 py-2 text-left whitespace-nowrap">Diff</th>
									<th className="w-[15%] px-2 py-2 text-left whitespace-nowrap">Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{filteredVerifications.length === 0 ? (
									<tr>
										<td colSpan={8} className="px-4 py-6 text-center text-xs text-slate-500">
											No live verification rows yet. Run a task in CustomFlow, ObjActSeq, or SeqParallelo, or upload an evaluation document above.
										</td>
									</tr>
								) : (
									filteredVerifications.map((v) => (
										<tr
											key={v.id}
											className={`align-top ${
												v.validationStatus === "Conflicting source values"
													? "bg-rose-50/40"
													: "hover:bg-slate-50"
											}`}
										>
											<td className="px-2 py-2 font-semibold text-slate-700 whitespace-nowrap">{v.module}</td>
											<td className="px-2 py-2 font-semibold text-slate-900 break-words">{v.metric}</td>
											<td className="px-2 py-2 font-mono text-[10.5px] text-indigo-800 break-words leading-snug">{v.formula}</td>
											<td className="px-2 py-2 text-slate-600 break-words leading-snug">{v.inputValues}</td>
											<td className="px-2 py-2 font-mono font-bold text-slate-900 break-words">{v.calculatedResult}</td>
											<td className="px-2 py-2 font-mono text-slate-700 break-words">{v.referenceResult}</td>
											<td className="px-2 py-2 font-mono text-slate-600 break-words">{v.difference}</td>
											<td className="px-2 py-2">
												<span
													title={v.notes}
													className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border leading-tight ${statusBadgeClasses(
														v.validationStatus
													)}`}
												>
													{statusIcon(v.validationStatus)}
													<span className="break-words">{v.validationStatus}</span>
												</span>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>
				</section>
			</div>

			{/* Research Report Preview Modal */}
			{showReportModal && (
				<div
					role="dialog"
					aria-modal="true"
					aria-label="Consolidated Comparative Evaluation Report Preview"
					className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
				>
					<div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
						<div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
							<h4 className="text-sm sm:text-base font-bold">
								Consolidated Comparative Evaluation Report Preview
							</h4>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={handlePrintReport}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
								>
									<Printer className="w-3.5 h-3.5" />
									Print / Save PDF
								</button>
								<button
									type="button"
									onClick={() => downloadComparativeReportHtml(dataset)}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
								>
									<FileText className="w-3.5 h-3.5" />
									Download HTML
								</button>
								<button
									type="button"
									aria-label="Close report preview"
									onClick={() => setShowReportModal(false)}
									className="p-1.5 text-slate-300 hover:text-white rounded"
								>
									<X className="w-4 h-4" />
								</button>
							</div>
						</div>
						<iframe
							title="Comparative Evaluation Report Preview"
							srcDoc={reportHtml}
							className="flex-1 w-full bg-white min-h-[65vh]"
						/>
					</div>
				</div>
			)}
		</div>
	);
};

export default ComparativeEvaluation;
