import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from '../src/App';
import { Game } from '../src/components/Game';
import { Result } from '../src/components/Result';
import { STR } from '../src/i18n';
import bankJson from '../src/data/questions.json';
import type { Question } from '../src/game/types';
import { buildGame } from '../src/game/engine';

const BANK = bankJson as Question[];
describe('screens render', () => {
  it('home', () => { const h = renderToString(<App />); expect(h).toContain('THALAIVAR'); expect(h).toContain('One Clue'); expect(h).toContain('filmstrip'); expect(h).toContain('Superstar'); expect(h).toContain('hero-img'); });
  for (const type of ['emoji', 'scene', 'character'] as const) {
    for (const lang of ['en', 'ta'] as const) {
      it(`game ${type} ${lang}`, () => {
        const qs = buildGame(BANK, { mode: type, level: 2, seed: 5, count: 15 });
        const h = renderToString(<Game questions={qs} lang={lang} t={STR[lang]} untimed={false} seed={5} onFinish={() => {}} onQuit={() => {}} />);
        expect(h).toContain('answer');
        // emoji puzzles show only the emoji, with no written clue under them
        if (qs[0].type === 'emoji') { expect(h).not.toContain('clue-text'); expect(h).not.toContain(lang === 'ta' ? qs[0].clue_ta : qs[0].clue_en); }
        else expect(h).toContain('clue-text');
      });
    }
  }
  it('every scene question renders its props', () => {
    for (const q of BANK.filter((x) => x.type === 'scene')) {
      const h = renderToString(<Game questions={[q]} lang="en" t={STR.en} untimed seed={1} onFinish={() => {}} onQuit={() => {}} />);
      expect(h).toContain('scene-prop');
    }
  });
  it('result', () => {
    const h = renderToString(<Result summary={{ score: 2400, correct: 15, total: 15, accuracy: 100, avgMs: 4200, bestStreak: 15 }} answers={[]} lang="ta" t={STR.ta}
      best={2400} newBest modeLabel="Quick Play" untimed={false} daily={null} unlockedMsg={null} onAgain={() => {}} onHome={() => {}} onBoard={() => {}} />);
    expect(h).toContain('லெஜெண்டரி');
  });
});
