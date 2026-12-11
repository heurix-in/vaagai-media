import { useEffect, useMemo, useState } from 'react';
import { CONFIG } from './config';
import bankJson from './data/questions.json';
import { buildGame, dailyKey, hashStr, summarise, type Summary } from './game/engine';
import type { Answer, Mode, Question } from './game/types';
import * as store from './game/storage';
import { STR } from './i18n';
import { GoldDefs } from './art/Scene';
import { Hero, Logo } from './art/Brand';
import { Game } from './components/Game';
import { Result } from './components/Result';
import { Leaderboard } from './components/Leaderboard';
import { Ambience, FilmStrip, KineticTitle, Leader } from './components/Motion';
import { setMuted, sfx } from './audio';
import { leaderboardEnabled } from './api';
import { initAnalytics, track } from './analytics';

const BANK = bankJson as Question[];
type Screen = 'home' | 'how' | 'modes' | 'levels' | 'game' | 'result' | 'board';
interface Run { mode: Mode; level: number; seed: number; questions: Question[]; daily: string | null }
interface Done { summary: Summary; answers: Answer[]; best: number; newBest: boolean; unlockedMsg: string | null }

const MODE_ICONS: Record<string, string> = { emoji: '🎬', scene: '🎞️', character: '🕶️', ultimate: '👑', quick: '⚡', daily: '📅' };

export default function App() {
  const [p, setP] = useState(store.prefs.get());
  const [screen, setScreen] = useState<Screen>('home');
  const [mode, setMode] = useState<Mode>('emoji');
  const [run, setRun] = useState<Run | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [rolling, setRolling] = useState(false);
  const t = STR[p.lang];
  const today = dailyKey();

  useEffect(() => { store.prefs.set(p); setMuted(p.muted); document.documentElement.lang = p.lang; document.documentElement.dataset.reduced = String(p.reduced); }, [p]);
  useEffect(() => { initAnalytics(); }, []);
  useEffect(() => { window.scrollTo?.(0, 0); }, [screen]);

  const go = (s: Screen) => { sfx.click(); setScreen(s); };
  const start = (m: Mode, level = 1) => {
    const daily = m === 'daily' ? today : null;
    const seed = daily ? hashStr(`daily:${daily}`) : (Math.random() * 2 ** 32) >>> 0;
    const count = m === 'ultimate' ? CONFIG.ultimateQuestions : CONFIG.questionsPerGame;
    const questions = buildGame(BANK, { mode: m, level, seed, count });
    setRun({ mode: m, level, seed, questions, daily }); setDone(null); setRolling(true); setScreen('game');
    track('game_start', { mode: m, level });
  };
  const modeLabel = (r: Run) => {
    const name = t.modes[r.mode][0];
    return ['emoji', 'scene', 'character'].includes(r.mode) ? `${name} · ${t.levels[r.level - 1]}` : r.daily ? `${name} · ${r.daily}` : name;
  };
  const finish = (answers: Answer[]) => {
    if (!run) return;
    const summary = summarise(answers, run.questions.length);
    const key = p.untimed ? `${run.mode}:${run.level}:untimed` : `${run.mode}:${run.level}`;
    const newBest = store.recordBest(key, summary.score);
    let unlockedMsg: string | null = null;
    if (['emoji', 'scene', 'character'].includes(run.mode) && summary.correct >= CONFIG.unlockCorrect && run.level < 5 && store.unlockedLevel(run.mode) <= run.level) {
      store.unlock(run.mode, run.level + 1); unlockedMsg = t.levels[run.level];
    }
    if (run.daily) store.markDaily(run.daily, summary.score);
    setDone({ summary, answers, best: store.personalBest(key), newBest, unlockedMsg });
    setScreen('result');
  };

  const dailyDone = store.dailyPlayed(today);

  return (
    <div className="app">
      <GoldDefs />
      <Ambience />
      <header className="top">
        <button className="link-btn" onClick={() => go('home')}><Logo small /></button>
        <div className="top-actions">
          <button className="ghost sm" onClick={() => setP({ ...p, lang: p.lang === 'en' ? 'ta' : 'en' })} lang={p.lang === 'en' ? 'ta' : 'en'}>{t.langToggle}</button>
          <button className="ghost sm" aria-pressed={!p.muted} aria-label={t.sound} onClick={() => setP({ ...p, muted: !p.muted })}>{p.muted ? '🔇' : '🔊'}</button>
          <button className="ghost sm" aria-expanded={showSettings} aria-label={t.settings} onClick={() => setShowSettings((s) => !s)}>⚙</button>
        </div>
      </header>
      {showSettings && (
        <div className="settings panel">
          <label className="check"><input type="checkbox" checked={!p.muted} onChange={(e) => setP({ ...p, muted: !e.target.checked })} /> {t.sound}</label>
          <label className="check"><input type="checkbox" checked={p.untimed} onChange={(e) => setP({ ...p, untimed: e.target.checked })} /> {t.untimedSetting}</label>
          <label className="check"><input type="checkbox" checked={p.reduced} onChange={(e) => setP({ ...p, reduced: e.target.checked })} /> {t.motion}</label>
          {p.untimed && <p className="note">{t.untimedNote}</p>}
        </div>
      )}

      <main key={screen} className={`screen screen-${screen}`}>
        {screen === 'home' && (
          <div className="home">
            <div className="hero-wrap"><Hero /></div>
            <p className="eyebrow">{CONFIG.brand} <span className="dot" /> {p.lang === 'ta' ? 'சூப்பர் ஸ்டார் பிறந்தநாள் சிறப்பு' : 'Birthday Special'}</p>
            <p className="script" aria-hidden="true">Superstar</p>
            <KineticTitle lines={['THALAIVAR', 'DECODE']} />
            <p className="subtitle">{p.lang === 'ta' ? 'ரஜினி படத்தைக் கண்டுபிடி' : 'Guess the Rajini Movie'}</p>
            <p className="tagline">{t.tagline}</p>
            <div className="stack">
              <button className="primary big" onClick={() => go('modes')}>▶ {t.play}</button>
              <button onClick={() => (dailyDone == null ? start('daily') : go('board'))}>{MODE_ICONS.daily} {t.daily}{dailyDone != null ? ` · ${dailyDone}` : ''}</button>
              <button onClick={() => go('how')}>{t.how}</button>
              {leaderboardEnabled() && <button onClick={() => go('board')}>{t.board}</button>}
            </div>
            {dailyDone != null && !leaderboardEnabled() && <p className="note">{t.alreadyDaily}</p>}
            <div className="strips"><FilmStrip lang={p.lang} /><FilmStrip lang={p.lang} reverse /></div>
            <p className="fine">{t.original}</p>
          </div>
        )}

        {screen === 'how' && (
          <div className="page">
            <h1 className="h">{t.how}</h1>
            <ol className="how">{t.howBody.map((l) => <li key={l}>{l}</li>)}</ol>
            <div className="row"><button className="primary" onClick={() => go('modes')}>{t.play}</button><button onClick={() => go('home')}>{t.back}</button></div>
          </div>
        )}

        {screen === 'modes' && (
          <div className="page">
            <h1 className="h">{t.chooseMode}</h1>
            <div className="cards">
              {(['emoji', 'scene', 'character'] as Mode[]).map((m, i) => (
                <button key={m} className="card" style={{ animationDelay: `${i * 0.08}s` }} onClick={() => { setMode(m); go('levels'); }}>
                  <span className="icon">{MODE_ICONS[m]}</span><span className="tag">{'ABC'[i]}</span>
                  <b>{t.modes[m][0]}</b><small>{t.modes[m][1]}</small>
                </button>
              ))}
              <button className="card feature" style={{ animationDelay: '.24s' }} onClick={() => start('ultimate')}>
                <span className="icon">{MODE_ICONS.ultimate}</span><span className="tag">D</span><b>{t.modes.ultimate[0]}</b><small>{t.modes.ultimate[1]}</small>
              </button>
              <button className="card" style={{ animationDelay: '.32s' }} onClick={() => start('quick')}><span className="icon">{MODE_ICONS.quick}</span><b>{t.quick}</b><small>{t.quickSub}</small></button>
              <button className="card" style={{ animationDelay: '.4s' }} onClick={() => (dailyDone == null ? start('daily') : go('board'))}><span className="icon">{MODE_ICONS.daily}</span><b>{t.daily}</b><small>{dailyDone != null ? t.alreadyDaily : t.modes.daily[1]}</small></button>
            </div>
            <div className="row"><button onClick={() => go('home')}>{t.back}</button></div>
          </div>
        )}

        {screen === 'levels' && (
          <LevelSelect t={t} mode={mode} onPick={(lv) => start(mode, lv)} onBack={() => go('modes')} />
        )}

        {screen === 'game' && run && rolling && <Leader label={p.lang === 'ta' ? 'தவிர்க்க தட்டவும்' : 'Tap to skip'} onDone={() => setRolling(false)} />}
        {screen === 'game' && run && !rolling && (
          <Game key={run.seed + run.mode} questions={run.questions} lang={p.lang} t={t} untimed={p.untimed} seed={run.seed} onFinish={finish} onQuit={() => go('home')} />
        )}

        {screen === 'result' && run && done && (
          <Result summary={done.summary} answers={done.answers} lang={p.lang} t={t} best={done.best} newBest={done.newBest} modeLabel={modeLabel(run)}
            untimed={p.untimed} daily={run.daily} unlockedMsg={done.unlockedMsg}
            onAgain={() => (run.daily ? go('modes') : start(run.mode, run.level))} onHome={() => go('home')} onBoard={() => go('board')} />
        )}

        {screen === 'board' && <Leaderboard t={t} day={today} onBack={() => go('home')} />}
      </main>
      <footer className="foot"><a href={CONFIG.siteUrl} target="_blank" rel="noopener noreferrer">{CONFIG.siteUrl.replace(/^https?:\/\//, '')}</a> · #{CONFIG.hashtag}</footer>
    </div>
  );
}

function LevelSelect({ t, mode, onPick, onBack }: { t: (typeof STR)['en']; mode: Mode; onPick: (lv: number) => void; onBack: () => void }) {
  const open = useMemo(() => store.unlockedLevel(mode), [mode]);
  return (
    <div className="page">
      <p className="eyebrow">{t.modes[mode][0]}</p>
      <h1 className="h">{t.chooseLevel}</h1>
      <div className="levels">
        {t.levels.map((name, i) => {
          const lv = i + 1; const locked = lv > open; const best = store.personalBest(`${mode}:${lv}`);
          return (
            <button key={name} className={`level ${locked ? 'locked' : ''}`} style={{ animationDelay: `${i * 0.07}s` }} disabled={locked} onClick={() => onPick(lv)}>
              <span className="lv">{lv}</span>
              <span className="lv-body"><b>{name}</b><small>{locked ? `🔒 ${t.locked(lv - 1)}` : best ? `${t.personalBest}: ${best}` : '★'.repeat(lv)}</small></span>
            </button>
          );
        })}
      </div>
      <div className="row"><button onClick={onBack}>{t.back}</button></div>
    </div>
  );
}
