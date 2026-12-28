export const getGroqApiKeys = (): string[] => {
	const keys = [
		import.meta.env.VITE_GROQ_API_KEY_PRIMARY,
		import.meta.env.VITE_GROQ_API_KEY_SECONDARY,
	]
		.map((k) => (typeof k === "string" ? k.trim() : ""))
		.filter(Boolean);

	if (keys.length === 0) {
		console.warn(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in .env."
		);
	}

	return keys;
};
