import React from "react";
import Chat from "./customFlow/customFlow";
import CSV from "./ObjActSeq/ObjActSeq";
import Iterative from "./seqParallelo/seqParallelo";
import ComparativeEvaluation from "./components/ComparativeEvaluation";
import {
	BrowserRouter as Router,
	Routes,
	Route,
	NavLink,
} from "react-router-dom";
import { Bot } from "lucide-react";

const navItems = [
	{ to: "/", label: "CustomFlow", end: true },
	{ to: "/upload", label: "ObjActSeq", end: false },
	{ to: "/iterative", label: "SeqParallelo", end: false },
	{ to: "/comparative", label: "Comparative Evaluation", end: false },
];

function App() {
	return (
		<Router>
			<div className="min-h-screen flex flex-col bg-white">
				<header className="sticky top-0 z-40 bg-[#bfdbfe] border-b border-blue-300/70">
					<div className="max-w-[1440px] mx-auto px-4 sm:px-8">
						<div className="flex flex-wrap items-center justify-between gap-3 min-h-[64px] py-2.5">
							{/* Brand Icon + Title */}
							<div className="flex items-center gap-3 min-w-0">
								<div className="w-9 h-9 rounded-xl bg-white shadow-sm flex items-center justify-center flex-shrink-0">
									<Bot className="w-5 h-5 text-blue-600" />
								</div>
								<h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-950 leading-tight truncate">
									Instruction Sequencing AI Agent - ISAA
								</h1>
							</div>

							{/* Mint-Green Navigation Pills */}
							<nav
								aria-label="Primary"
								className="flex items-center gap-2 sm:gap-3 flex-shrink-0"
							>
								{navItems.map(({ to, label, end }) => (
									<NavLink
										key={to}
										to={to}
										end={end}
										className={({ isActive }) =>
											`inline-flex items-center justify-center px-4 sm:px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 transition-all whitespace-nowrap ${
												isActive
													? "bg-[#6ee7b7] ring-2 ring-emerald-500/60 shadow-sm"
													: "bg-[#86efac] hover:bg-[#6ee7b7]"
											}`
										}
									>
										{label}
									</NavLink>
								))}
							</nav>
						</div>
					</div>
				</header>

				<main className="flex-1 flex flex-col min-h-0">
					<Routes>
						<Route path="/upload" element={<CSV />} />
						<Route path="/" element={<Chat />} />
						<Route path="/iterative" element={<Iterative />} />
						<Route path="/comparative" element={<ComparativeEvaluation />} />
					</Routes>
				</main>
			</div>
		</Router>
	);
}

export default App;
