import React, { useMemo, useRef, useState } from "react";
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
} from "lucide-react";
import {
	ComparativeDataset,
	ComparativeModuleId,
	ExtractedDocumentResult,
	ValidationStatus,
	getReferenceComparativeDataset,
	buildLiveComparativeDataset,
	buildUploadedComparativeDataset,
	buildConsolidatedSummaryRows,
	parseEvaluationDocument,
	downloadConsolidatedComparisonWorkbook,
	downloadComparativeReportHtml,
	generateComparativeReportHtml,
} from "../utils/comparativeEvaluation";

type ModuleFilter = "ALL" | ComparativeModuleId;
type SourceMode = "reference" | "live" | "uploaded";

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
	const [sourceMode, setSourceMode] = useState<SourceMode>("reference");
	const [moduleFilter, setModuleFilter] = useState<ModuleFilter>("ALL");
	const [dataset, setDataset] = useState<ComparativeDataset>(() =>
		getReferenceComparativeDataset()
	);
	const [uploads, setUploads] = useState<ExtractedDocumentResult[]>([]);
	const [isParsing, setIsParsing] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [showReportModal, setShowReportModal] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const summaryRows = useMemo(
		() => buildConsolidatedSummaryRows(dataset),
		[dataset]
	);

	const reportHtml = useMemo(
		() => generateComparativeReportHtml(dataset),
		[dataset]
	);

	const handleSwitchSource = (mode: SourceMode) => {
		setSourceMode(mode);
		if (mode === "reference") {
			setDataset(getReferenceComparativeDataset());
		} else if (mode === "live") {
			setDataset(buildLiveComparativeDataset());
		} else {
			setDataset(buildUploadedComparativeDataset(uploads));
		}
	};

	const handleRefreshLive = () => {
		setSourceMode("live");
		setDataset(buildLiveComparativeDataset());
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

			// Automatically switch to Uploaded Documents mode if structured tables were extracted
			const hasStructured = nextUploads.some(
				(u) => u.pairedRows.length > 0 || u.seqParalloRows.length > 0
			);
			const uploadedDataset = buildUploadedComparativeDataset(nextUploads);
			if (hasStructured) {
				setSourceMode("uploaded");
				setDataset(uploadedDataset);
			} else {
				// Still surface any cross-document conflicts/warnings honestly
				setDataset((prev) => ({
					...prev,
					sourceFiles: Array.from(
						new Set([...prev.sourceFiles, ...parsedList.map((p) => p.fileName)])
					),
					conflicts: Array.from(new Set([...prev.conflicts, ...uploadedDataset.conflicts])),
					warnings: Array.from(
						new Set([...prev.warnings, ...parsedList.flatMap((p) => p.warnings)])
					),
				}));
			}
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
				setSourceMode("reference");
				setDataset(getReferenceComparativeDataset());
			} else {
				setDataset(buildUploadedComparativeDataset(nextUploads));
			}
		} else {
			// Recompute cleanly from active source mode so no stale conflicts/warnings linger
			setDataset(
				sourceMode === "reference"
					? getReferenceComparativeDataset()
					: buildLiveComparativeDataset()
			);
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

	const showCF = moduleFilter === "ALL" || moduleFilter === "CustomFlow";
	const showOA = moduleFilter === "ALL" || moduleFilter === "ObjActSeq";
	const showSP = moduleFilter === "ALL" || moduleFilter === "SeqParallo";

	return (
		<div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-emerald-50/30 py-6 px-4 sm:px-6 lg:px-8">
			<div className="max-w-[1440px] mx-auto space-y-6">
				{/* Title & Action Bar */}
				<div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
					<div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
						<div className="space-y-1">
							<div className="flex items-center gap-2.5 flex-wrap">
								<div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
									<Layers className="w-5 h-5" />
								</div>
								<h2 className="text-xl sm:text-2xl font-bold text-slate-900">
									Consolidated Existing-versus-Proposed Comparison
								</h2>
								<span
									className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
										dataset.dataOrigin === "Illustrative worked example"
											? "bg-amber-50 text-amber-800 border-amber-300"
											: "bg-emerald-50 text-emerald-800 border-emerald-300"
									}`}
								>
									{dataset.dataOrigin}
								</span>
							</div>
							<p className="text-xs sm:text-sm text-slate-600">
								Comparative Evaluation across <strong>CustomFlow</strong>,{" "}
								<strong>ObjActSeq</strong>, and <strong>SeqParallo</strong> with
								deterministic calculation verification, conflict detection, and
								5-sheet Excel export.
							</p>
						</div>

						<div className="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={() => downloadConsolidatedComparisonWorkbook(dataset)}
								className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
							>
								<FileSpreadsheet className="w-4 h-4" />
								Download 5-Sheet Excel
							</button>
							<button
								type="button"
								onClick={() => setShowReportModal(true)}
								className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
							>
								<Eye className="w-4 h-4" />
								Research Report
							</button>
							<button
								type="button"
								onClick={() => downloadComparativeReportHtml(dataset)}
								className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 transition-colors"
							>
								<FileText className="w-4 h-4" />
								Download Report
							</button>
						</div>
					</div>

					{/* Source Mode + Module Filter + Upload Controls */}
					<div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-xs font-semibold text-slate-500 mr-1">
								Data Source:
							</span>
							<button
								type="button"
								onClick={() => handleSwitchSource("reference")}
								className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
									sourceMode === "reference"
										? "bg-blue-600 text-white border-blue-600"
										: "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
								}`}
							>
								Reference Worked Examples
							</button>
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
								title={
									uploads.length === 0
										? "Upload a DOCX, XLSX, XLS, CSV, or PDF file first"
										: "View tables and Excel generated from uploaded documents"
								}
							>
								Uploaded Documents ({uploads.length})
							</button>
							{sourceMode === "live" && (
								<button
									type="button"
									onClick={handleRefreshLive}
									className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
									title="Refresh measured metrics from localStorage"
								>
									<RefreshCw className="w-3.5 h-3.5" />
									Refresh
								</button>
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

				{/* Upload Evaluation Documents Panel */}
				<div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
								<Upload className="w-4 h-4 text-blue-600" />
								Upload Evaluation Documents (DOCX, XLSX, XLS, CSV, PDF, TXT, MD, JSON)
							</h3>
							<p className="text-xs text-slate-500 mt-0.5">
								Parsed deterministically in-browser — original metric names and
								values are preserved, duplicates and conflicting numbers are flagged.
							</p>
						</div>
						<label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-sm transition-colors">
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
						<div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2 text-xs text-rose-800 flex items-center gap-2">
							<XCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
							{uploadError}
						</div>
					)}

					{uploads.length > 0 && (
						<div className="space-y-2.5 pt-2">
							{uploads.map((u, idx) => (
								<div
									key={`${u.fileName}-${idx}`}
									className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
								>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="flex items-center gap-2 flex-wrap">
											<span className="font-semibold text-xs sm:text-sm text-slate-900">
												{u.fileName}
											</span>
											<span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
												{u.fileType}
											</span>
											<span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
												Module: {u.detectedModule}
											</span>
											<span className="text-[11px] text-slate-500">
												{u.extractedRows.length} metric row(s) extracted
											</span>
										</div>
										<button
											type="button"
											onClick={() => handleRemoveUpload(idx)}
											className="p-1 text-slate-400 hover:text-rose-600 rounded"
											title="Remove uploaded file"
										>
											<X className="w-4 h-4" />
										</button>
									</div>

									{u.errors.map((err, ei) => (
										<div key={ei} className="text-xs text-rose-700 font-medium">
											✕ {err}
										</div>
									))}
									{u.warnings.map((w, wi) => (
										<div key={wi} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
											⚠ {w}
										</div>
									))}

									{u.extractedRows.length > 0 && (
										<div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
											<table className="w-full text-xs border-collapse">
												<thead className="bg-slate-100 text-slate-600">
													<tr>
														<th className="px-2.5 py-1.5 text-left">Module</th>
														<th className="px-2.5 py-1.5 text-left">Metric</th>
														<th className="px-2.5 py-1.5 text-left">Extracted Value</th>
														<th className="px-2.5 py-1.5 text-left">Seq / Par</th>
													</tr>
												</thead>
												<tbody className="divide-y divide-slate-100">
													{u.extractedRows.slice(0, 15).map((r, ri) => (
														<tr key={ri}>
															<td className="px-2.5 py-1 font-medium text-slate-700">{r.module}</td>
															<td className="px-2.5 py-1 font-semibold text-slate-900">{r.metric}</td>
															<td className="px-2.5 py-1 text-blue-800 font-mono">{r.valueText}</td>
															<td className="px-2.5 py-1 text-slate-500">
																{r.sequentialValue || r.parallelValue
																	? `Seq: ${r.sequentialValue || "—"} | Par: ${r.parallelValue || "—"}`
																	: "—"}
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
									)}
								</div>
							))}
						</div>
					)}
				</div>

				{/* Conflicts & Scientific Integrity Notices */}
				{dataset.conflicts.length > 0 && (
					<div className="bg-rose-50 border border-rose-300 rounded-xl p-4 space-y-1.5">
						<div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-900">
							<AlertTriangle className="w-4 h-4 text-rose-600" />
							Conflicting Source Values Detected — Manual Review Required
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
							Data Integrity &amp; Interpretation Notes
						</div>
						{dataset.warnings.map((w, i) => (
							<p key={i} className="text-xs text-blue-800 pl-6">
								• {w}
							</p>
						))}
					</div>
				)}

				{/* Table 1: CustomFlow Comparison */}
				{showCF && (
					<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
						<div className="bg-gradient-to-r from-blue-700 to-indigo-700 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-sm sm:text-base font-bold text-white">
								1. CustomFlow — Existing versus Proposed Metrics
							</h3>
							<span className="text-[11px] font-semibold bg-white/20 text-white px-2.5 py-0.5 rounded-full">
								{dataset.customFlow.length} comparisons
							</span>
						</div>
						<div className="overflow-x-auto">
							<table className="w-full text-xs sm:text-sm border-collapse">
								<thead className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider border-b border-slate-200">
									<tr>
										<th className="px-4 py-2.5 text-left">Existing Metric</th>
										<th className="px-4 py-2.5 text-left">Existing Result</th>
										<th className="px-4 py-2.5 text-left">Proposed Metric</th>
										<th className="px-4 py-2.5 text-left">Proposed Result</th>
										<th className="px-4 py-2.5 text-left">Validation</th>
										<th className="px-4 py-2.5 text-left">Main Observation</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{dataset.customFlow.length === 0 ? (
										<tr>
											<td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
												No CustomFlow comparison rows in the current source. Run a CustomFlow task, upload a CustomFlow DOCX/XLSX/CSV, or switch to Reference Worked Examples.
											</td>
										</tr>
									) : (
										dataset.customFlow.map((r) => (
											<tr key={r.id} className="hover:bg-blue-50/40 align-top">
												<td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
													{r.existingMetric}
												</td>
												<td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
													{r.existingResult}
												</td>
												<td className="px-4 py-3 font-semibold text-indigo-900">
													{r.proposedMetric}
												</td>
												<td className="px-4 py-3 font-mono text-xs font-bold text-emerald-800 whitespace-nowrap">
													{r.proposedResult}
												</td>
												<td className="px-4 py-3">
													<span
														title={r.validationDetail}
														className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusBadgeClasses(
															r.validationStatus
														)}`}
													>
														{statusIcon(r.validationStatus)}
														{r.validationStatus}
													</span>
													<div className="text-[10px] text-slate-400 mt-1 max-w-[200px]">
														{r.validationDetail}
													</div>
												</td>
												<td className="px-4 py-3 text-xs text-slate-600 leading-relaxed min-w-[280px]">
													{r.mainObservation}
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					</section>
				)}

				{/* Table 2: ObjActSeq Comparison */}
				{showOA && (
					<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
						<div className="bg-gradient-to-r from-teal-700 to-emerald-700 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-sm sm:text-base font-bold text-white">
								2. ObjActSeq — Existing versus Proposed Metrics
							</h3>
							<span className="text-[11px] font-semibold bg-white/20 text-white px-2.5 py-0.5 rounded-full">
								{dataset.objActSeq.length} comparisons
							</span>
						</div>
						<div className="overflow-x-auto">
							<table className="w-full text-xs sm:text-sm border-collapse">
								<thead className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider border-b border-slate-200">
									<tr>
										<th className="px-4 py-2.5 text-left">Existing Metric</th>
										<th className="px-4 py-2.5 text-left">Existing Result</th>
										<th className="px-4 py-2.5 text-left">Proposed Metric</th>
										<th className="px-4 py-2.5 text-left">Proposed Result</th>
										<th className="px-4 py-2.5 text-left">Validation</th>
										<th className="px-4 py-2.5 text-left">Main Observation</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{dataset.objActSeq.length === 0 ? (
										<tr>
											<td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
												No ObjActSeq comparison rows in the current source. Run an ObjActSeq evaluation, upload an ObjActSeq DOCX/XLSX/CSV, or switch to Reference Worked Examples.
											</td>
										</tr>
									) : (
										dataset.objActSeq.map((r) => (
											<tr key={r.id} className="hover:bg-emerald-50/40 align-top">
												<td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
													{r.existingMetric}
												</td>
												<td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
													{r.existingResult}
												</td>
												<td className="px-4 py-3 font-semibold text-teal-900">
													{r.proposedMetric}
												</td>
												<td className="px-4 py-3 font-mono text-xs font-bold text-emerald-800 whitespace-nowrap">
													{r.proposedResult}
												</td>
												<td className="px-4 py-3">
													<span
														title={r.validationDetail}
														className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusBadgeClasses(
															r.validationStatus
														)}`}
													>
														{statusIcon(r.validationStatus)}
														{r.validationStatus}
													</span>
													<div className="text-[10px] text-slate-400 mt-1 max-w-[200px]">
														{r.validationDetail}
													</div>
												</td>
												<td className="px-4 py-3 text-xs text-slate-600 leading-relaxed min-w-[280px]">
													{r.mainObservation}
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					</section>
				)}

				{/* Table 3: SeqParallo Comparison (Separate Sequential & Parallel columns!) */}
				{showSP && (
					<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
						<div className="bg-gradient-to-r from-purple-700 to-indigo-700 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-sm sm:text-base font-bold text-white">
								3. SeqParallo — Existing versus Proposed Metrics (Sequential &amp; Parallel)
							</h3>
							<span className="text-[11px] font-semibold bg-white/20 text-white px-2.5 py-0.5 rounded-full">
								Exact abbreviations preserved (no invented expansions)
							</span>
						</div>
						<div className="overflow-x-auto">
							<table className="w-full text-xs sm:text-sm border-collapse">
								<thead className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider border-b border-slate-200">
									<tr>
										<th className="px-3.5 py-2.5 text-left">Existing</th>
										<th className="px-3.5 py-2.5 text-left bg-blue-50 text-blue-800">Sequential</th>
										<th className="px-3.5 py-2.5 text-left bg-purple-50 text-purple-800">Parallel</th>
										<th className="px-3.5 py-2.5 text-left">Proposed</th>
										<th className="px-3.5 py-2.5 text-left bg-blue-50 text-blue-800">Sequential</th>
										<th className="px-3.5 py-2.5 text-left bg-purple-50 text-purple-800">Parallel</th>
										<th className="px-3.5 py-2.5 text-left">Validation</th>
										<th className="px-3.5 py-2.5 text-left">Main Observation</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{dataset.seqParallo.length === 0 ? (
										<tr>
											<td colSpan={8} className="px-4 py-6 text-center text-xs text-slate-500">
												No SeqParallo comparison rows in the current source. Run a SeqParallelo task, upload a SeqParallo DOCX/XLSX/CSV, or switch to Reference Worked Examples.
											</td>
										</tr>
									) : (
										dataset.seqParallo.map((r) => (
											<tr
												key={r.id}
												className={`align-top ${
													r.validationStatus === "Conflicting source values"
														? "bg-rose-50/40"
														: "hover:bg-purple-50/30"
												}`}
											>
												<td className="px-3.5 py-3 font-bold text-slate-900">{r.existingMetric}</td>
												<td className="px-3.5 py-3 font-mono text-xs text-blue-900 whitespace-nowrap">{r.seqExistingResult}</td>
												<td className="px-3.5 py-3 font-mono text-xs text-purple-900 whitespace-nowrap">{r.parExistingResult}</td>
												<td className="px-3.5 py-3 font-bold text-purple-900">{r.proposedMetric}</td>
												<td className="px-3.5 py-3 font-mono text-xs font-bold text-blue-900 whitespace-nowrap">{r.seqProposedResult}</td>
												<td className="px-3.5 py-3 font-mono text-xs font-bold text-purple-900 whitespace-nowrap">{r.parProposedResult}</td>
												<td className="px-3.5 py-3">
													<span
														title={r.validationDetail}
														className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusBadgeClasses(
															r.validationStatus
														)}`}
													>
														{statusIcon(r.validationStatus)}
														{r.validationStatus}
													</span>
													<div className="text-[10px] text-slate-400 mt-1 max-w-[190px]">
														{r.validationDetail}
													</div>
												</td>
												<td className="px-3.5 py-3 text-xs text-slate-600 leading-relaxed min-w-[260px]">
													{r.mainObservation}
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					</section>
				)}

				{/* Table 4: Consolidated Summary */}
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
									<th className="px-4 py-2.5 text-left">Module</th>
									<th className="px-4 py-2.5 text-center">Existing Count</th>
									<th className="px-4 py-2.5 text-center">Proposed Count</th>
									<th className="px-4 py-2.5 text-left">Evaluation Dimensions</th>
									<th className="px-4 py-2.5 text-left">Key Research Contribution</th>
									<th className="px-4 py-2.5 text-left">Validation Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{summaryRows.map((s) => (
									<tr key={s.module} className="hover:bg-slate-50 align-top">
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

				{/* Table 5: Calculation Verification */}
				<section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
					<div className="bg-gradient-to-r from-slate-800 to-blue-900 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-sm sm:text-base font-bold text-white">
							5. Calculation Verification Audit
						</h3>
						<span className="text-[11px] text-blue-100">
							{dataset.verifications.filter((v) => v.validationStatus === "Verified").length} /{" "}
							{dataset.verifications.length} deterministically verified
						</span>
					</div>
					<div className="overflow-x-auto">
						<table className="w-full text-xs border-collapse">
							<thead className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider border-b border-slate-200">
								<tr>
									<th className="px-3 py-2.5 text-left">Module</th>
									<th className="px-3 py-2.5 text-left">Metric</th>
									<th className="px-3 py-2.5 text-left">Formula</th>
									<th className="px-3 py-2.5 text-left">Inputs</th>
									<th className="px-3 py-2.5 text-left">Calculated</th>
									<th className="px-3 py-2.5 text-left">Reference</th>
									<th className="px-3 py-2.5 text-left">Diff</th>
									<th className="px-3 py-2.5 text-left">Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{dataset.verifications.map((v) => (
									<tr
										key={v.id}
										className={`align-top ${
											v.validationStatus === "Conflicting source values"
												? "bg-rose-50/40"
												: "hover:bg-slate-50"
										}`}
									>
										<td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">{v.module}</td>
										<td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">{v.metric}</td>
										<td className="px-3 py-2 font-mono text-[11px] text-indigo-800">{v.formula}</td>
										<td className="px-3 py-2 text-slate-600 min-w-[180px]">{v.inputValues}</td>
										<td className="px-3 py-2 font-mono font-bold text-slate-900 whitespace-nowrap">{v.calculatedResult}</td>
										<td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">{v.referenceResult}</td>
										<td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{v.difference}</td>
										<td className="px-3 py-2">
											<span
												title={v.notes}
												className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusBadgeClasses(
													v.validationStatus
												)}`}
											>
												{statusIcon(v.validationStatus)}
												{v.validationStatus}
											</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			</div>

			{/* Research Report Preview Modal */}
			{showReportModal && (
				<div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
					<div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
						<div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
							<h4 className="text-sm sm:text-base font-bold">
								Research-Ready Comparative Evaluation Report Preview
							</h4>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={handlePrintReport}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
								>
									<Printer className="w-3.5 h-3.5" />
									Print / Save PDF
								</button>
								<button
									type="button"
									onClick={() => downloadComparativeReportHtml(dataset)}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
								>
									<FileText className="w-3.5 h-3.5" />
									Download HTML
								</button>
								<button
									type="button"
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
