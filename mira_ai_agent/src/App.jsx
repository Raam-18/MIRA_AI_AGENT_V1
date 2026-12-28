import React from "react";
import Chat from "./customFlow/customFlow";
import CSV from "./ObjActSeq/ObjActSeq";
import Iterative from "./seqParallelo/seqParallelo";
import {
	BrowserRouter as Router,
	Routes,
	Route,
	NavLink,
} from "react-router-dom";
import {
	Bot,
	MessageSquareText,
	Database,
	GitCompareArrows,
} from "lucide-react";

const navItems = [
	{
		to: "/",
		label: "CustomFlow",
		icon: MessageSquareText,
		end: true,
	},
	{
		to: "/upload",
		label: "ObjActSeq",
		icon: Database,
		end: false,
	},
	{
		to: "/iterative",
		label: "SeqParallelo",
		icon: GitCompareArrows,
		end: false,
	},
];

function App() {
	return (
		<Router>
			<header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
				<div className="h-[3px] w-full bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500" />
				<div className="max-w-7xl mx-auto px-4 sm:px-6">
					<div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
						{/* Brand Logo + Title */}
						<div className="flex items-center gap-3 min-w-0">
							<div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-teal-500 shadow-sm shadow-blue-200 flex items-center justify-center flex-shrink-0">
								<Bot className="w-5 h-5 text-white" />
							</div>
							<div className="min-w-0">
								<div className="flex items-center gap-2">
									<h1 className="text-sm sm:text-base md:text-lg font-bold tracking-tight text-slate-900 leading-tight truncate">
										Instruction Sequencing AI Agent
									</h1>
									<span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
										ISAA
									</span>
								</div>
								<p className="text-[11px] font-medium text-slate-500 leading-tight flex items-center gap-1.5 mt-0.5">
									<span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
									Task Sequencing &amp; Live Evaluation Platform
								</p>
							</div>
						</div>

						{/* Clean Segmented Pill Nav (no clipping) */}
						<nav
							aria-label="Primary"
							className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 flex-shrink-0"
						>
							{navItems.map(({ to, label, icon: Icon, end }) => (
								<NavLink
									key={to}
									to={to}
									end={end}
									className={({ isActive }) =>
										`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
											isActive
												? "bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/80"
												: "text-slate-600 hover:text-slate-900 hover:bg-white/60"
										}`
									}
								>
									<Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
									<span>{label}</span>
								</NavLink>
							))}
						</nav>
					</div>
				</div>
			</header>

			<Routes>
				<Route path="/upload" element={<CSV />} />
				<Route path="/" element={<Chat />} />
				<Route path="/iterative" element={<Iterative />} />
			</Routes>
		</Router>
	);
}

export default App;
