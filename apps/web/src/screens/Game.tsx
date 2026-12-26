import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ACHIEVEMENTS,
  altKeys,
  buildAnswerIndex,
  computeStars,
  findMatches,
  findPoints,
  timeBonus,
  timeLimitSeconds,
  type Stars,
} from '@chaizi/core';
import { levelById, nextStoryLevel, levelNumber, storyOrder } from '../data';
import { useGame } from '../store';
import Board from '../components/Board';
import Tiles from '../components/Tiles';
import { sfxClick, sfxFail, sfxFound, sfxTick, sfxWin, sfxWrong, vibrate } from '../audio';
import { submitScore } from '../api';
import { fmtTime } from '../format';

type Props = { levelId: string; mode: 'story' | 'daily'; date?: string };

type WinResult = { stars: Stars; score: number; bonus: number; timeMs: number; comboMax: number; hintsUsed: number };
type BoardSubmit = { phase: 'idle' | 'sending' | 'done' | 'offline'; rank?: number; total?: number; improved?: boolean };

export default function Game({ levelId, mode, date }: Props) {
  const navigate = useNavigate();
  const level = levelById[levelId];
  const answers = level?.answers ?? [];
  const index = useMemo(() => buildAnswerIndex(answers), [answers]);
  const limit = useMemo(() => timeLimitSeconds(answers.length), [answers]);

  const recordLevel = useGame((s) => s.recordLevel);
  const recordDaily = useGame((s) => s.recordDaily);
  const addCollected = useGame((s) => s.addCollected);
  const noteCombo = useGame((s) => s.noteCombo);
  const queuePending = useGame((s) => s.queuePending);
  const markSkipped = useGame((s) => s.markSkipped);
  const profile = useGame((s) => s.profile);
  const setName = useGame((s) => s.setName);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [found, setFound] = useState<Set<number>>(new Set());
  const [hintedPy, setHintedPy] = useState<Set<number>>(new Set());
  const [glow, setGlow] = useState<Set<number>>(new Set());
  const [hintStage, setHintStage] = useState<Record<number, number>>({});
  const [hintsUsed, setHintsUsed] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(limit);
  const [status, setStatus] = useState<'playing' | 'won' | 'failed'>('playing');
  const [result, setResult] = useState<WinResult | null>(null);
  const [newAch, setNewAch] = useState<string[]>([]);
  const [boardState, setBoardState] = useState<BoardSubmit>({ phase: 'idle' });
  const [toast, setToast] = useState<{ id: number; msg: string } | null>(null);
  const [session, setSession] = useState(0);

  const deadlineRef = useRef(0);
  const toastTimer = useRef(0);
  const lastTickRef = useRef(0);
  const cardRef = useRef<HTMLElement>(null);
  const glowTimer = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast({ id: Date.now(), msg });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  }, []);

  const begin = useCallback(() => {
    deadlineRef.current = Date.now() + limit * 1000;
    lastTickRef.current = 0;
    setSelected(new Set());
    setFound(new Set());
    setHintedPy(new Set());
    setGlow(new Set());
    setHintStage({});
    setHintsUsed(0);
    setScore(0);
    setCombo(0);
    setTimeLeft(limit);
    setStatus('playing');
    setResult(null);
    setNewAch([]);
    setBoardState({ phase: 'idle' });
    setToast(null);
  }, [limit]);

  useEffect(() => {
    begin();
  }, [begin, session]);

  useEffect(() => {
    if (status !== 'playing') return;
    const id = window.setInterval(() => {
      const remain = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
      setTimeLeft(remain);
      const sec = Math.ceil(remain);
      if (remain <= 20 && sec !== lastTickRef.current) {
        lastTickRef.current = sec;
        if (remain > 0) sfxTick();
      }
      if (remain <= 0) setStatus('failed');
    }, 200);
    return () => window.clearInterval(id);
  }, [status, session]);

  useEffect(() => {
    if (status === 'failed') {
      sfxFail();
      vibrate([120, 60, 120]);
    }
  }, [status]);

  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setGlow(new Set());
    window.clearTimeout(glowTimer.current);
  }, []);

  const onPaint = useCallback((ci: number, si: number, on: boolean) => {
    setGlow((g) => (g.size ? new Set() : g));
    setSelected((prev) => {
      const next = new Set(prev);
      const k = ci * 100 + si;
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
  }, []);

  const shakeCard = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }, []);

  const finish = useCallback(
    (rawScore: number, comboPeak: number, hints: number) => {
      const remain = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
      const bonus = timeBonus(remain);
      const ratio = limit > 0 ? remain / limit : 0;
      const stars = computeStars({ completed: true, timeRatio: ratio, hintsUsed: hints });
      const finalScore = rawScore + bonus;
      const timeMs = Math.max(1000, Math.round(limit * 1000 - remain * 1000));
      setScore(finalScore);
      setTimeLeft(remain);
      setResult({ stars, score: finalScore, bonus, timeMs, comboMax: comboPeak, hintsUsed: hints });
      setStatus('won');
      sfxWin();
      vibrate([30, 40, 60]);
      if (mode === 'story') {
        const unlocked = recordLevel(levelId, { stars, score: finalScore, timeMs, hintsUsed: hints });
        setNewAch(unlocked);
      } else if (mode === 'daily' && date) {
        const unlocked = recordDaily(date, { stars, score: finalScore, timeMs });
        setNewAch(unlocked);
        const st = useGame.getState();
        const payload = {
          date,
          clientId: st.profile.clientId,
          name: st.profile.name || '无名侠',
          score: finalScore,
          found: answers.length,
          total: answers.length,
          timeMs,
          stars,
          comboMax: comboPeak,
        };
        setBoardState({ phase: 'sending' });
        submitScore(payload)
          .then((r) => setBoardState({ phase: 'done', rank: r.rank, total: r.total, improved: r.improved }))
          .catch(() => {
            queuePending(payload);
            setBoardState({ phase: 'offline' });
          });
      }
    },
    [limit, mode, date, levelId, answers.length, recordLevel, recordDaily, queuePending],
  );

  const submit = useCallback(() => {
    if (status !== 'playing') return;
    if (!selected.size) {
      showToast('先点选笔画，再提交');
      return;
    }
    const matches = findMatches(index, selected);
    if (!matches.length) {
      setCombo(0);
      sfxWrong();
      vibrate([40, 30, 40]);
      shakeCard();
      showToast('这些笔画拼不成字，再试试');
      return;
    }
    const ai = matches[0];
    const ans = answers[ai];
    if (found.has(ai)) {
      showToast(`「${ans.c}」已经找到过了`);
      clearSelection();
      return;
    }
    const newFound = new Set(found);
    newFound.add(ai);
    const pts = findPoints(combo);
    const newCombo = combo + 1;
    const nextScore = score + pts;
    setFound(newFound);
    setScore(nextScore);
    setCombo(newCombo);
    noteCombo(newCombo);
    addCollected([ans.c]);
    sfxFound(newCombo);
    vibrate(20);
    clearSelection();
    showToast(`找到「${ans.c}」 +${pts}`);
    if (newFound.size >= answers.length) finish(nextScore, newCombo, hintsUsed);
  }, [status, selected, index, found, combo, score, answers, hintsUsed, noteCombo, addCollected, clearSelection, showToast, shakeCard, finish]);

  const hint = useCallback(() => {
    if (status !== 'playing') return;
    sfxClick();
    const unfound = answers.map((_, i) => i).filter((i) => !found.has(i));
    if (!unfound.length) {
      showToast('已经全部找到了');
      return;
    }
    const stageOf = (i: number) => hintStage[i] ?? 0;
    const minStage = Math.min(...unfound.map(stageOf));
    const pool = unfound.filter((i) => stageOf(i) === minStage);
    const ai = pool[Math.floor(Math.random() * pool.length)];
    const stage = Math.min(minStage, 2);
    setHintsUsed((n) => n + 1);
    setHintStage((s) => ({ ...s, [ai]: Math.min(stage + 1, 3) }));
    if (stage === 0) {
      setHintedPy((p) => new Set(p).add(ai));
      showToast(`提示：这个字读作「${answers[ai].p}」`);
    } else if (stage === 1) {
      const alt = answers[ai].a[0];
      clearSelection();
      setGlow(new Set(altKeys(alt)));
      showToast('已高亮它的位置，看清笔画');
      window.clearTimeout(glowTimer.current);
      glowTimer.current = window.setTimeout(() => setGlow(new Set()), 4500);
    } else {
      const alts = answers[ai].a;
      const alt = alts[Math.floor(Math.random() * alts.length)];
      setSelected(new Set(altKeys(alt)));
      setGlow(new Set());
      showToast('已为你选中笔画，点提交试试');
    }
  }, [status, answers, found, hintStage, showToast, clearSelection]);

  const resetSelection = useCallback(() => {
    sfxClick();
    clearSelection();
    showToast('已清空选择');
  }, [clearSelection, showToast]);

  const replay = useCallback(() => {
    sfxClick();
    setSession((n) => n + 1);
  }, []);

  const goBack = useCallback(() => {
    navigate(mode === 'story' ? '/levels' : '/daily');
  }, [navigate, mode]);

  const nextId = mode === 'story' ? nextStoryLevel(levelId) : null;
  const isLastStory = mode === 'story' && nextId === null;
  const goNext = useCallback(() => {
    sfxClick();
    if (nextId) navigate(`/play/${nextId}`);
    else navigate('/levels');
  }, [navigate, nextId]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') submit();
      else if (ev.key === 'r' || ev.key === 'R') resetSelection();
      else if (ev.key === 'h' || ev.key === 'H') hint();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submit, resetSelection, hint]);

  useEffect(() => () => window.clearTimeout(glowTimer.current), []);

  if (!level) return <Navigate to={mode === 'story' ? '/levels' : '/'} replace />;

  const achTitles = newAch.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title ?? id);
  const timerLow = timeLeft <= 20 && status === 'playing';

  return (
    <div className="app game">
      <header className="top g-top">
        <button className="nav-btn" onClick={goBack} aria-label="返回">
          <svg viewBox="0 0 32 32">
            <path d="M19.5 6 L9.5 16 L19.5 26" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="title-wrap">
          <h1 className="title g-title">{mode === 'daily' ? '每日一题' : `第${levelNumber(levelId)}关`}</h1>
          <div className="subtitle">找出{answers.length}个字</div>
        </div>
        <div className="hud">
          <div className={`timer${timerLow ? ' low' : ''}`}>{fmtTime(Math.ceil(timeLeft))}</div>
          <div className="hud-score">
            {score}
            <small>分</small>
            {combo >= 2 && <span className="combo">连击×{Math.min(combo, 8)}</span>}
          </div>
        </div>
      </header>

      <Tiles answers={answers} found={found} hinted={hintedPy} />

      <main className="card" ref={cardRef}>
        <div className="corner tl">
          <span className="rank">A</span>
          <span className="heart">♥</span>
        </div>
        <div className="corner br">
          <span className="rank">A</span>
          <span className="heart">♥</span>
        </div>
        <Board chars={level.chars} selected={selected} glow={glow} locked={status !== 'playing'} onPaint={onPaint} />
        <button className="submit" onClick={submit} disabled={status !== 'playing'}>
          <svg viewBox="0 0 32 32">
            <path d="M5 17.5 L13 25 L27 8" fill="none" stroke="#fff" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>提交</span>
        </button>
      </main>

      <footer className="tools">
        {mode === 'story' && (
          <button
            className="tool"
            onClick={() => {
              markSkipped(levelId);
              if (nextId) navigate(`/play/${nextId}`);
              else navigate('/levels');
            }}
          >
            <span className="orb">
              <svg viewBox="0 0 32 32">
                <path d="M7 6.5 L21 16 L7 25.5 Z" fill="#6b4314" stroke="#6b4314" strokeWidth="2" strokeLinejoin="round" />
                <rect x="22.5" y="6.5" width="4" height="19" rx="1.6" fill="#6b4314" />
              </svg>
            </span>
            <span className="lbl">跳过</span>
          </button>
        )}
        <button className="tool" onClick={hint}>
          <span className="orb">
            <svg viewBox="0 0 32 32">
              <rect x="14.2" y="2.5" width="3.6" height="4" rx="1.6" fill="#6b4314" />
              <path d="M16 5.5c-5.2 0-8.2 4-8.2 9v4.2L5 22.5h22l-2.8-3.8v-4.2c0-5-3-9-8.2-9z" fill="#6b4314" />
              <circle cx="16" cy="27" r="2.7" fill="#6b4314" />
            </svg>
          </span>
          <span className="lbl">提示</span>
        </button>
        <button className="tool" onClick={resetSelection}>
          <span className="orb">
            <svg viewBox="0 0 32 32">
              <path d="M25.5 17.5a9.5 9.5 0 1 1-3.2-7.4" fill="none" stroke="#6b4314" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M23.2 4.6 L29 11.2 L21 12.6 Z" fill="#6b4314" />
            </svg>
          </span>
          <span className="lbl">重置</span>
        </button>
      </footer>

      <div className={`toast${toast ? ' show' : ''}`}>{toast?.msg ?? ''}</div>

      {status === 'won' && result && mode === 'story' && (
        <div className="overlay show">
          <div className="panel win">
            <div className="win-badge">{isLastStory ? '通关' : '过关'}</div>
            <h2>{isLastStory ? '全部通关！' : '恭喜过关！'}</h2>
            <div className="win-phrase">{level.phrase}</div>
            <div className="win-note">{level.note}</div>
            <div className={`stars big s${result.stars}`}>
              {[1, 2, 3].map((n) => (
                <span key={n} className={`star${n <= result.stars ? ' on' : ''}`} style={{ animationDelay: `${n * 0.14}s` }}>
                  ★
                </span>
              ))}
            </div>
            <div className="win-stats">
              <div>
                <b>{result.score}</b>
                <span>得分</span>
              </div>
              <div>
                <b>{fmtTime(result.timeMs / 1000)}</b>
                <span>用时</span>
              </div>
              <div>
                <b>×{result.comboMax}</b>
                <span>最高连击</span>
              </div>
            </div>
            {achTitles.length > 0 && <div className="new-ach">解锁成就：{achTitles.join('、')}</div>}
            <button className="btn-primary" onClick={goNext}>
              {nextId ? '下一关' : '返回关卡'}
            </button>
            <button className="btn-ghost" onClick={replay}>
              再玩一次
            </button>
          </div>
        </div>
      )}

      {status === 'won' && result && mode === 'daily' && (
        <div className="overlay show">
          <div className="panel win">
            <div className="win-badge">今日完成</div>
            <h2>{level.phrase}</h2>
            <div className="win-note">{level.note}</div>
            <div className={`stars big s${result.stars}`}>
              {[1, 2, 3].map((n) => (
                <span key={n} className={`star${n <= result.stars ? ' on' : ''}`} style={{ animationDelay: `${n * 0.14}s` }}>
                  ★
                </span>
              ))}
            </div>
            <div className="win-stats">
              <div>
                <b>{result.score}</b>
                <span>得分</span>
              </div>
              <div>
                <b>{fmtTime(result.timeMs / 1000)}</b>
                <span>用时</span>
              </div>
              <div>
                <b>×{result.comboMax}</b>
                <span>最高连击</span>
              </div>
            </div>
            <div className="board-msg">
              {boardState.phase === 'sending' && '正在提交成绩…'}
              {boardState.phase === 'done' && `已上榜，当前第 ${boardState.rank} 名 / 共 ${boardState.total} 人`}
              {boardState.phase === 'offline' && '排行榜暂时连不上，成绩已记在本地，下次进入时自动重试'}
            </div>
            <div className="name-edit">
              <span>上榜昵称</span>
              <input
                value={profile.name}
                maxLength={12}
                placeholder="无名侠"
                onChange={(ev) => setName(ev.target.value)}
                aria-label="上榜昵称"
              />
            </div>
            {achTitles.length > 0 && <div className="new-ach">解锁成就：{achTitles.join('、')}</div>}
            <button className="btn-primary" onClick={() => navigate('/daily?board=1')}>
              查看排行榜
            </button>
            <button className="btn-ghost" onClick={replay}>
              再玩一次
            </button>
            <button className="btn-link" onClick={() => navigate('/')}>
              返回首页
            </button>
          </div>
        </div>
      )}

      {status === 'failed' && (
        <div className="overlay show">
          <div className="panel">
            <h2>时间到！</h2>
            <div className="win-sub">
              已找到 {found.size} / {answers.length} 个字
            </div>
            <button className="btn-primary" onClick={replay}>
              再试一次
            </button>
            <button className="btn-ghost" onClick={goBack}>
              {mode === 'story' ? '返回关卡' : '返回首页'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const STORY_IDS = storyOrder;
