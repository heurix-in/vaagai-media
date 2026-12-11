import { useEffect, useState } from 'react';
import { fetchBoard, leaderboardEnabled, type Board } from '../api';
import type { Strings } from '../i18n';

/** Shows only real data from the API. With no API configured it says so instead of showing anything made up. */
export function Leaderboard({ t, day, onBack }: { t: Strings; day: string; onBack: () => void }) {
  const [tab, setTab] = useState<'daily' | 'all'>('daily');
  const [board, setBoard] = useState<Board | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'off' | 'err'>(leaderboardEnabled() ? 'loading' : 'off');
  useEffect(() => { if (!leaderboardEnabled()) return; fetchBoard(day).then((b) => { setBoard(b); setState(b ? 'ok' : 'err'); }); }, [day]);
  const rows = board ? (tab === 'daily' ? board.daily : board.allTime) : [];
  return (
    <div className="page">
      <h1 className="h">{t.board}</h1>
      {state === 'off' && <p className="note">{t.noBoard}</p>}
      {state === 'loading' && <p className="note">{t.loading}</p>}
      {state === 'err' && <p className="note">{t.postFailed}</p>}
      {state === 'ok' && board && (
        <>
          <div className="seg"><button className={tab === 'daily' ? 'on' : ''} onClick={() => setTab('daily')}>{t.dailyBoard}</button><button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>{t.allTime}</button></div>
          {tab === 'daily' && <p className="eyebrow">{t.fans(board.participants)}</p>}
          {rows.length === 0 ? <p className="note">{t.noScores}</p> : (
            <ol className="board">{rows.map((r) => (
              <li key={`${r.rank}-${r.name}`}><span className="rk">#{r.rank}</span><span className="nm">{r.name}{r.district ? <small> · {r.district}</small> : null}</span><span className="sc num">{r.score}</span></li>
            ))}</ol>
          )}
        </>
      )}
      <div className="row"><button onClick={onBack}>{t.back}</button></div>
    </div>
  );
}
