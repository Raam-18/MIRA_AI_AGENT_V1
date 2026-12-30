/**
 * Groq API key loader (used by CustomFlow, ObjActSeq, and SeqParallelo).
 *
 * Required environment variables (in root `.env` or Vercel Environment Variables):
 *   - VITE_GROQ_API_KEY_PRIMARY   : Primary Groq API key (`gsk_...`)
 *   - VITE_GROQ_API_KEY_SECONDARY : Optional backup Groq API key for failover
 *
 * Where to get keys: https://console.groq.com/keys
 * Note: Vite loads `.env` from the repository root (`envDir: '..'` in vite.config.ts).
 *       Always keep the `VITE_` prefix so Vite exposes the keys at build/dev time.
 */
export const getGroqApiKeys = (): string[] => {
	const keys = [
		import.meta.env.VITE_GROQ_API_KEY_PRIMARY,
		import.meta.env.VITE_GROQ_API_KEY_SECONDARY,
	]
		.map((k) => (typeof k === "string" ? k.trim() : ""))
		.filter(Boolean);

	if (keys.length === 0) {
		console.warn(
			"No Groq API keys configured. Set VITE_GROQ_API_KEY_PRIMARY and VITE_GROQ_API_KEY_SECONDARY in root .env (https://console.groq.com/keys)."
		);
	}

	return keys;
};
