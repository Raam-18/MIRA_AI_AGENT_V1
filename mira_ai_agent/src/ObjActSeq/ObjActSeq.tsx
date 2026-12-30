import React, { useState, useCallback } from "react";
import { Database, UploadCloud, Search, CheckCircle2, Cpu, Check } from "lucide-react";
import { CSVUploader } from "../components/CSVUploader";
import { SearchBox } from "../components/SearchBox";
import {
	ResultsTable,
	TaskDetails,
	ModelDurationEntry,
	ModelDurationEstimateItem,
} from "../components/ResultsTable";
import { CSVSearcher } from "./searchUtils";

import { CSVRow, SearchResult } from "../types";
import {
	AI_PROVIDERS,
	generateDurationEstimateForProvider,
	ObjActSeqProviderId,
} from "./aiProviders";

export type ObjActSeqModelId = ObjActSeqProviderId;

const timeArenaTasksCsvUrl = new URL("./dataset/TimeArenaTask.csv", import.meta.url)
	.href;

const genericAdminTasksCsvUrl = new URL(
	"./dataset/Generic_Admin_Tasks_100000_rows_.csv",
	import.meta.url
).href;

function App() {
	const [csvData, setCsvData] = useState<CSVRow[]>([]);
	const [searcher, setSearcher] = useState<CSVSearcher | null>(null);
	const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
	const [hasSearched, setHasSearched] = useState(false);
	const [isSearching, setIsSearching] = useState(false);
	const [currentQuery, setCurrentQuery] = useState("");
	const [searchNonce, setSearchNonce] = useState(0);
	const [selectedModels, setSelectedModels] = useState<ObjActSeqModelId[]>([
		"groq",
	]);
	const [duration, setDuration] = useState("");
	const [durationProvider, setDurationProvider] = useState("");
	const [isGeneratingDuration, setIsGeneratingDuration] = useState(false);
	const [durationError, setDurationError] = useState<string | null>(null);
	const [modelDurations, setModelDurations] = useState<ModelDurationEntry[]>([]);
	const [durationEstimates, setDurationEstimates] = useState<
		ModelDurationEstimateItem[]
	>([]);

	const handleToggleModel = useCallback((modelId: ObjActSeqModelId) => {
		setSelectedModels((prev) => {
			if (prev.includes(modelId)) {
				// Always keep at least one model selected
				if (prev.length === 1) return prev;
				return prev.filter((id) => id !== modelId);
			}
			return [...prev, modelId];
		});
	}, []);

	const allModelIds = AI_PROVIDERS.map((p) => p.id as ObjActSeqModelId);
	const allSelected = selectedModels.length === allModelIds.length;

	const handleToggleSelectAll = useCallback(() => {
		setSelectedModels((prev) =>
			prev.length === AI_PROVIDERS.length
				? ["groq"]
				: AI_PROVIDERS.map((p) => p.id as ObjActSeqModelId)
		);
	}, []);

	const handleDataLoaded = useCallback((data: CSVRow[]) => {
		setCsvData(data);
		setSearcher(new CSVSearcher(data));
		setSearchResult(null);
		setHasSearched(false);
		setCurrentQuery("");
		setDuration("");
		setDurationProvider("");
		setIsGeneratingDuration(false);
		setDurationError(null);
		setModelDurations([]);
		setDurationEstimates([]);
	}, []);

	const handleSearch = useCallback(
		async (query: string) => {
			if (!searcher) return;

			setIsSearching(true);
			setCurrentQuery(query);

			// Add a small delay to show loading state
			await new Promise((resolve) => setTimeout(resolve, 400));

			try {
				const result = searcher.search(query);
				setSearchResult(result);
				setHasSearched(true);
				setSearchNonce((n) => n + 1);
			} catch (error) {
				console.error("Search failed:", error);
				setSearchResult(null);
				setHasSearched(true);
			} finally {
				setIsSearching(false);
			}
		},
		[searcher]
	);

	const generateDuration = useCallback(async () => {
		if (!searchResult?.item) return;
		const modelsToQuery: ObjActSeqModelId[] =
			selectedModels.length > 0 ? selectedModels : ["groq"];

		setIsGeneratingDuration(true);
		setDurationError(null);
		setDuration("");
		setDurationProvider("");
		setDurationEstimates(
			modelsToQuery.map((id) => {
				const meta = AI_PROVIDERS.find((p) => p.id === id);
				return {
					providerId: id,
					label: meta?.name || id,
					model: "",
					estimate: "",
					status: "loading",
				};
			})
		);

		try {
			const settled = await Promise.allSettled(
				modelsToQuery.map(async (id) => {
					const meta = AI_PROVIDERS.find((p) => p.id === id);
					try {
						const res = await generateDurationEstimateForProvider(
							id,
							searchResult.item.Description,
							searchResult.item.Actions,
							searchResult.item.Objects
						);
						const item: ModelDurationEstimateItem = {
							providerId: id,
							label: res.providerLabel,
							model: res.model,
							estimate: res.estimate,
							status: "success",
						};
						setDurationEstimates((prev) =>
							prev.map((x) => (x.providerId === id ? item : x))
						);
						return item;
					} catch (err) {
						const item: ModelDurationEstimateItem = {
							providerId: id,
							label: meta?.name || id,
							model: "",
							estimate: "",
							status: "error",
							error: err instanceof Error ? err.message : String(err),
						};
						setDurationEstimates((prev) =>
							prev.map((x) => (x.providerId === id ? item : x))
						);
						return item;
					}
				})
			);

			const firstOk = settled
				.map((r) => (r.status === "fulfilled" ? r.value : null))
				.find((v) => v && v.status === "success");
			if (firstOk) {
				setDuration(firstOk.estimate);
				setDurationProvider(firstOk.label);
			}
		} catch (error) {
			setDurationError(
				error instanceof Error
					? error.message
					: "Failed to generate duration estimates"
			);
		} finally {
			setIsGeneratingDuration(false);
		}
	}, [searchResult, selectedModels]);

	React.useEffect(() => {
		if (searchResult && searchResult.item) {
			generateDuration();
		} else {
			setDuration("");
			setDurationProvider("");
			setDurationError(null);
			setIsGeneratingDuration(false);
			setDurationEstimates([]);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [searchResult, searchNonce]);

	return (
		<div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-sky-50/50">
			{/* Main Content */}
			<div className="max-w-7xl mx-auto px-2 md:px-4 py-4 md:py-8">
				<div className="space-y-6 md:space-y-8">
					{/* Top Row: Upload CSV File, Select Model & Description, and Task Details */}
					<div className="flex flex-col lg:flex-row gap-6 md:gap-8 items-start">
						{/* Upload CSV File */}
						<div className="lg:w-1/3 w-full space-y-2 md:space-y-4">
							<div className="flex items-center gap-2 md:gap-3">
								<div className="w-7 h-7 md:w-8 md:h-8 bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-full flex items-center justify-center font-bold text-xs md:text-sm shadow-sm">
									1
								</div>
								<h2 className="text-lg md:text-xl font-semibold text-slate-900">
									Upload CSV File
								</h2>
							</div>
							<CSVUploader onDataLoaded={handleDataLoaded} />
							<div className="space-y-3">
								<div className="flex flex-wrap gap-2">
									<a
										href={timeArenaTasksCsvUrl}
										download="TimeArenaTask.csv"
										className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 shadow-sm hover:bg-indigo-50 transition-colors"
									>
										<Database className="w-3 h-3" />
										<span>Download TimeArena Tasks dataset</span>
									</a>
									<a
										href={genericAdminTasksCsvUrl}
										download="Generic_Admin_Tasks_100000_rows_.csv"
										className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 shadow-sm hover:bg-indigo-50 transition-colors"
									>
										<Database className="w-3 h-3" />
										<span>Download Generic Dataset (1 Lakhs rows)</span>
									</a>
								</div>
							</div>
						</div>

						{/* Select Model(s) BEFORE Search + Select Description */}
						{csvData.length > 0 && (
							<div className="lg:w-1/3 w-full space-y-3 md:space-y-4">
								<div className="flex items-center gap-2 md:gap-3">
									<div className="w-7 h-7 md:w-8 md:h-8 bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-full flex items-center justify-center font-bold text-xs md:text-sm shadow-sm">
										2
									</div>
									<h2 className="text-lg md:text-xl font-semibold text-slate-900">
										Select Model &amp; Description
									</h2>
								</div>

								{/* Pre-Search Multi-Model Selector (All 5 AI Providers) */}
								<div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm space-y-2.5">
									<div className="flex flex-wrap items-center justify-between gap-2">
										<span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
											<Cpu className="w-3.5 h-3.5 text-indigo-600" />
											Choose Model(s) ({selectedModels.length} / {AI_PROVIDERS.length})
										</span>
										<div className="flex items-center gap-1.5">
											<button
												type="button"
												onClick={handleToggleSelectAll}
												className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors"
											>
												{allSelected
													? "Only Groq"
													: `Select All (${AI_PROVIDERS.length})`}
											</button>
											<span
												className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
													selectedModels.length > 1
														? "bg-teal-50 text-teal-700 border border-teal-200"
														: "bg-slate-100 text-slate-600 border border-slate-200"
												}`}
											>
												{selectedModels.length > 1
													? "Compare"
													: "Single"}
											</span>
										</div>
									</div>

									<div className="grid grid-cols-1 gap-2">
										{AI_PROVIDERS.map((provider, index) => {
											const id = provider.id as ObjActSeqModelId;
											const isChecked = selectedModels.includes(id);
											const selectedStyle =
												id === "groq"
													? "bg-blue-50 border-blue-400 ring-1 ring-blue-200"
													: id === "gemini"
													? "bg-purple-50 border-purple-400 ring-1 ring-purple-200"
													: id === "cloudflare"
													? "bg-orange-50 border-orange-400 ring-1 ring-orange-200"
													: id === "cohere"
													? "bg-rose-50 border-rose-400 ring-1 ring-rose-200"
													: "bg-teal-50 border-teal-400 ring-1 ring-teal-200";
											const checkBg =
												id === "groq"
													? "bg-blue-600 border-blue-600"
													: id === "gemini"
													? "bg-purple-600 border-purple-600"
													: id === "cloudflare"
													? "bg-orange-500 border-orange-500"
													: id === "cohere"
													? "bg-rose-600 border-rose-600"
													: "bg-teal-600 border-teal-600";
											return (
												<button
													key={provider.id}
													type="button"
													onClick={() => handleToggleModel(id)}
													aria-pressed={isChecked}
													className={`text-left px-3 py-2 rounded-lg border transition-all flex items-center gap-2.5 ${
														isChecked
															? `${selectedStyle} shadow-xs`
															: "bg-slate-50/70 border-slate-200 hover:border-slate-300 hover:bg-white"
													}`}
												>
													<span
														className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border ${
															isChecked
																? `${checkBg} text-white`
																: "bg-white border-slate-300"
														}`}
													>
														{isChecked && <Check className="w-3 h-3" />}
													</span>
													<span className="min-w-0 flex-1">
														<span className="block text-xs font-bold text-slate-900">
															{index + 1}. {provider.name}
														</span>
														<span className="block text-[10px] text-slate-500 leading-tight mt-0.5 truncate">
															{provider.description}
														</span>
													</span>
												</button>
											);
										})}
									</div>
								</div>

								<SearchBox
									onSearch={handleSearch}
									isSearching={isSearching}
									disabled={!searcher}
									csvData={csvData}
								/>
							</div>
						)}

						{/* Task Details */}
						{csvData.length > 0 && hasSearched && (
							<div className="lg:w-1/3 w-full">
								<TaskDetails
									result={searchResult}
									hasSearched={hasSearched}
									duration={duration}
									durationProvider={durationProvider}
									isGeneratingDuration={isGeneratingDuration}
									durationError={durationError}
									generateDuration={generateDuration}
									modelDurations={modelDurations}
									durationEstimates={durationEstimates}
								/>
							</div>
						)}

						{/* Clean, Polished Empty State when no CSV uploaded */}
						{csvData.length === 0 && (
							<div className="lg:w-2/3 w-full">
								<div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 space-y-6">
									<div className="flex flex-col sm:flex-row sm:items-center gap-4">
										<div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-teal-500 shadow-md shadow-blue-200 flex items-center justify-center flex-shrink-0">
											<UploadCloud className="w-7 h-7 text-white" />
										</div>
										<div className="space-y-1">
											<span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
												ObjActSeq Workspace
											</span>
											<h3 className="text-xl sm:text-2xl font-bold text-slate-900">
												Get started by uploading your CSV
											</h3>
											<p className="text-sm text-slate-500">
												Upload a dataset with <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">Description</code>,{" "}
												<code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">Actions</code>, and{" "}
												<code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">Objects</code> columns — or download a sample dataset on the left.
											</p>
										</div>
									</div>

									<div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
										<div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
											<div className="flex items-center gap-2 text-blue-700 font-semibold text-xs">
												<UploadCloud className="w-4 h-4" />
												1. Upload Dataset
											</div>
											<p className="text-xs text-slate-500">
												Drop any <code className="px-1 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[11px]">.csv</code> file or pick a sample dataset.
											</p>
										</div>
										<div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
											<div className="flex items-center gap-2 text-teal-700 font-semibold text-xs">
												<Search className="w-4 h-4" />
												2. Select Model &amp; Search
											</div>
											<p className="text-xs text-slate-500">
												Pick 1 to 5 models (Groq, Gemini, Cloudflare, Cohere, OpenRouter), then search your task.
											</p>
										</div>
										<div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
											<div className="flex items-center gap-2 text-emerald-700 font-semibold text-xs">
												<CheckCircle2 className="w-4 h-4" />
												3. Compare &amp; Export
											</div>
											<p className="text-xs text-slate-500">
												Compare models, track timings &amp; download Excel.
											</p>
										</div>
									</div>
								</div>
							</div>
						)}
					</div>

					{/* ISAA Protocol Instructions - Full Width Below */}
					{csvData.length > 0 && hasSearched && (
						<ResultsTable
							result={searchResult}
							hasSearched={hasSearched}
							query={currentQuery}
							selectedModels={selectedModels}
							searchNonce={searchNonce}
							onModelDurationsChange={setModelDurations}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

export default App;
