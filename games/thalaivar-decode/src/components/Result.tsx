import { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { fanClass, type Summary } from '../game/engine';
import type { Answer, Lang } from '../game/types';
import type { Strings } from '../i18n';
import { Emblem, Trophy } from '../art/Brand';
import { Confetti, CountUp } from './Motion';
import { CERT_SIZES, canSave, canvasToBlob, drawCertificate, saveFile } from '../cert';
import { leaderboardEnabled, submitScore } from '../api';
import { deviceId } from '../game/storage';
import { sfx } from '../audio';
import { track } from '../analytics';

const TIERS = ['rising', 'mass', 'superstar', 'diehard', 'legendary'] as const;

interface Props {
  summary: Summary; answers: Answer[]; lang: Lang; t: Strings; best: number; newBest: boolean; modeLabel: string;
  untimed: boolean; daily: string | null; unlockedMsg: string | null; onAgain: () => void; onHome: () => void; onBoard: () => void;
}

export function Result({ summary, answers, lang, t, best, newBest, modeLabel, untimed, daily, unlockedMsg, onAgain, onHome, onBoard }: Props) {
  const cls = fanClass(summary.accuracy);
  const tier = TIERS.indexOf(cls);
  const perfect = summary.accuracy === 100;
  const [name, setName] = useState('');
  const [size, setSize] = useState(0);
  const [note, setNote] = useState('');
  const [district, setDistrict] = useState('');
  const [post, setPost] = useState<'idle' | 'busy' | 'done' | 'fail'>('idle');
  const [rank, setRank] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shareText = t.shareText(summary.score, summary.accuracy, t.classes[cls]);
  const url = CONFIG.gameUrl;

  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    const f = (document as any).fonts; if (!f?.load) return;
    Promise.all([f.load('40px "Bebas"'), f.load('40px "Million Dreams"'), f.load('600 40px "Anek Tamil Expanded"', 'தமிழ் Aa'), f.load('400 40px "Anek Tamil Expanded"', 'தமிழ் Aa')])
      .then(() => setFontsReady((n) => n + 1)).catch(() => {});
  }, []);
  useEffect(() => { if (perfect) sfx.fanfare(); track('game_complete', { score: summary.score, accuracy: summary.accuracy, mode: modeLabel }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const [w, h] = CERT_SIZES[size];
    const id = requestAnimationFrame(() => drawCertificate(c, { name: name.trim().slice(0, 40), score: summary.score, accuracy: summary.accuracy, correct: summary.correct, total: summary.total,
      className: t.classes[cls], tier, title: 'THALAIVAR DECODE', challenge: t.challenge, lang, modeLabel }, w, h));
    return () => cancelAnimationFrame(id);
  }, [name, size, summary, cls, tier, t, lang, modeLabel, fontsReady]);

  const download = async () => {
    const c = canvas.current; if (!c) return;
    const blob = await canvasToBlob(c);
    const [w, h] = CERT_SIZES[size];
    const r = await saveFile(`thalaivar-decode-${w}x${h}.png`, blob);
    setNote(r === 'failed' ? '⚠' : ''); track('certificate_download', { size: `${w}x${h}` });
  };
  const nativeShare = async () => {
    try {
      const c = canvas.current; const blob = c ? await canvasToBlob(c) : null;
      const file = blob ? new File([blob], 'thalaivar-decode.png', { type: 'image/png' }) : null;
      const data: ShareData = { title: 'THALAIVAR DECODE', text: shareText, url };
      if (file && (navigator as any).canShare?.({ files: [file] })) (data as any).files = [file];
      await navigator.share(data); track('share', { method: 'native' });
    } catch { /* cancelled */ }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(`${shareText} ${url}`); setNote(t.copied); track('share', { method: 'copy' }); } catch { setNote('⚠'); } };
  const canNative = typeof navigator !== 'undefined' && !!navigator.share && !(window as any).claude;
  const postScore = async () => {
    if (!daily) return; setPost('busy');
    const r = await submitScore({ day: daily, deviceId: deviceId(), name: name.trim().slice(0, 40) || 'Fan', district: district.trim().slice(0, 40),
      answers: answers.map((a) => ({ qid: a.qid, choice: a.choice, ms: a.ms, extraTime: a.extraTime, skipped: a.skipped })) });
    setPost(r.ok ? 'done' : 'fail'); if (r.rank) setRank(r.rank);
  };
  const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

  return (
    <div className="result">
      <p className="eyebrow">{t.results}</p>
      {summary.accuracy >= 80 && <Confetti />}
      <div className="result-hero">
        <div className="emblem-wrap"><div className="rays" aria-hidden="true" />{perfect ? <Trophy /> : <Emblem tier={tier} />}</div>
        <h1 className="class-name">{t.classes[cls]}</h1>
        {perfect && <p className="perfect">{t.perfect}</p>}
        <div className="big-score num"><CountUp value={summary.score} ms={1400} /></div>
        {newBest ? <p className="best new">★ {t.newBest}</p> : <p className="best">{t.personalBest}: {best}</p>}
        {unlockedMsg && <p className="unlocked">🔓 {unlockedMsg}</p>}
      </div>
      <div className="stats">
        <div><b>{summary.correct}/{summary.total}</b><span>{t.correctCount}</span></div>
        <div><b>{summary.accuracy}%</b><span>{t.accuracy}</span></div>
        <div><b>{fmtSec(summary.avgMs)}</b><span>{t.avgTime}</span></div>
        <div><b>{summary.bestStreak}</b><span>{t.bestStreak}</span></div>
      </div>
      {untimed && <p className="note">{t.untimedNote}</p>}

      <div className="row">
        <button className="primary" onClick={onAgain}>{t.playAgain}</button>
        <button onClick={onHome}>{t.home}</button>
        {leaderboardEnabled() && <button onClick={onBoard}>{t.board}</button>}
      </div>

      {daily && leaderboardEnabled() && !untimed && (
        <section className="panel">
          <label>{t.district}<input value={district} maxLength={40} onChange={(e) => setDistrict(e.target.value)} /></label>
          <button className="primary" disabled={post === 'busy' || post === 'done'} onClick={postScore}>{post === 'done' ? `${t.posted}${rank ? ` · ${t.rank} #${rank}` : ''}` : t.submit}</button>
          {post === 'fail' && <p className="note">{t.postFailed}</p>}
        </section>
      )}

      <section className="panel cert">
        <h2>{t.certificate}</h2>
        <label>{t.yourName}<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="" /></label>
        <div className="seg" role="radiogroup">
          {t.sizes.map((s, i) => <button key={s} role="radio" aria-checked={size === i} className={size === i ? 'on' : ''} onClick={() => setSize(i)}>{s}</button>)}
        </div>
        <canvas ref={canvas} className={`cert-canvas s${size}`} aria-label={t.certificate} />
        <div className="row wrap">
          {canSave() && <button className="primary" onClick={download}>⬇ {t.download}</button>}
          <a className="btn" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}&hashtags=${CONFIG.hashtag}`} target="_blank" rel="noopener noreferrer" onClick={() => track('share', { method: 'x' })}>X</a>
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`} target="_blank" rel="noopener noreferrer" onClick={() => track('share', { method: 'whatsapp' })}>WhatsApp</a>
          {canNative && <button onClick={nativeShare}>{t.share}</button>}
          <button onClick={copy}>{t.copy}</button>
        </div>
        {note && <p className="note" role="status">{note}</p>}
      </section>
    </div>
  );
}
