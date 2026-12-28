import React, { useState, useCallback } from "react";
import { Database, UploadCloud, Search, CheckCircle2 } from "lucide-react";
import { CSVUploader } from "../components/CSVUploader";
import { SearchBox } from "../components/SearchBox";
import { ResultsTable, TaskDetails } from "../components/ResultsTable";
import { CSVSearcher } from "./searchUtils";

import { CSVRow, SearchResult } from "../types";
import { generateDurationEstimate } from "./aiProviders";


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
	const [duration, setDuration] = useState("");
	const [isGeneratingDuration, setIsGeneratingDuration] = useState(false);
	const [durationError, setDurationError] = useState<string | null>(null);

	const handleDataLoaded = useCallback((data: CSVRow[]) => {
		setCsvData(data);
		setSearcher(new CSVSearcher(data));
		setSearchResult(null);
		setHasSearched(false);
		setCurrentQuery("");
		setDuration("");
		setIsGeneratingDuration(false);
		setDurationError(null);
	}, []);

	const handleSearch = useCallback(
		async (query: string) => {
			if (!searcher) return;

			setIsSearching(true);
			setCurrentQuery(query);

			// Add a small delay to show loading state
			await new Promise((resolve) => setTimeout(resolve, 500));

			try {
				const result = searcher.search(query);
				setSearchResult(result);
				setHasSearched(true);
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
		setIsGeneratingDuration(true);
		setDurationError(null);
		setDuration("");
		try {
			const estimatedDuration = await generateDurationEstimate(
				searchResult.item.Description,
				searchResult.item.Actions,
				searchResult.item.Objects
			);
			setDuration(estimatedDuration);
		} catch (error) {
			setDurationError(
				error instanceof Error
					? error.message
					: "Failed to generate duration estimate"
			);
		} finally {
			setIsGeneratingDuration(false);
		}
	}, [searchResult]);

	React.useEffect(() => {
		if (searchResult && searchResult.item) {
			generateDuration();
		} else {
			setDuration("");
			setDurationError(null);
			setIsGeneratingDuration(false);
		}
	}, [searchResult, generateDuration]);

	return (
		<div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-sky-50/50">
			{/* Main Content */}
			<div className="max-w-7xl mx-auto px-2 md:px-4 py-4 md:py-8">
				<div className="space-y-6 md:space-y-8">
					{/* Top Row: Upload CSV File, Select Description, and Task Details */}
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

						{/* Select Description */}
						{csvData.length > 0 && (
							<div className="lg:w-1/3 w-full space-y-2 md:space-y-4">
								<div className="flex items-center gap-2 md:gap-3">
									<div className="w-7 h-7 md:w-8 md:h-8 bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-full flex items-center justify-center font-bold text-xs md:text-sm shadow-sm">
										2
									</div>
									<h2 className="text-lg md:text-xl font-semibold text-slate-900">
										Select Description
									</h2>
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
									isGeneratingDuration={isGeneratingDuration}
									durationError={durationError}
									generateDuration={generateDuration}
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
												2. Search &amp; Select
											</div>
											<p className="text-xs text-slate-500">
												Find a task using fast fuzzy search.
											</p>
										</div>
										<div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
											<div className="flex items-center gap-2 text-emerald-700 font-semibold text-xs">
												<CheckCircle2 className="w-4 h-4" />
												3. Evaluate &amp; Export
											</div>
											<p className="text-xs text-slate-500">
												Track step timings, status &amp; download Excel.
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
						/>
					)}
				</div>
			</div>
		</div>
	);
}

export default App;
