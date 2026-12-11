// All deploy-time settings live here. Values come from Vite env vars (see .env.example).
const env = (import.meta as any).env ?? {};

export const CONFIG = {
  brand: 'Vaagai Media',
  siteUrl: (env.VITE_SITE_URL as string) || 'https://vaagaimedia.in',
  gameUrl: (env.VITE_GAME_URL as string) || 'https://vaagaimedia.in/rajinikanth/thalaivar-decode/',
  /** Optional logo image. Leave empty to use the built-in text wordmark. */
  logoUrl: (env.VITE_LOGO_URL as string) || '',
  /** Leaderboard API base, e.g. https://thalaivar-decode-api.example.workers.dev. Empty = offline only. */
  apiBase: (env.VITE_API_BASE as string) || '',
  /** Google Analytics 4 measurement id. Empty = no analytics. */
  gaId: (env.VITE_GA_ID as string) || '',
  questionsPerGame: 15,
  ultimateQuestions: 20,
  secondsPerQuestion: 20,
  extraTimeSeconds: 10,
  /** Correct answers out of 15 needed to unlock the next level. */
  unlockCorrect: 8,
  hashtag: 'ThalaivarDecode',
};
