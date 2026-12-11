export type QType = 'emoji' | 'scene' | 'character';
export type Lang = 'en' | 'ta';
export interface Question {
  id: string; type: QType; level: number; difficulty: string;
  clue_en: string; clue_ta: string;
  emoji: string | null;
  scene: { bg: string; props: string[] } | null;
  asset_path: string | null;
  character_en: string | null; character_ta: string | null;
  options: string[]; correct: string;
  explanation_en: string; explanation_ta: string;
  movie_title: string; movie_title_ta: string; release_year: number;
  base_score: number; hint_en: string | null; hint_ta: string | null; source: string;
}
export interface Film { en: string; ta: string; year: number }
export type Mode = 'emoji' | 'scene' | 'character' | 'ultimate' | 'quick' | 'daily';
export interface Answer { qid: string; choice: string | null; ms: number; correct: boolean; points: number; skipped?: boolean; extraTime?: boolean }
