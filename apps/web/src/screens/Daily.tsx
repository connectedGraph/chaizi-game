import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, dailyLevelId, dateKey, msUntilNextLocalMidnight } from '@chaizi/core';
import { dailyPool, levelById } from '../data';
import { useGame } from '../store';
import { fetchLeaderboard, type LeaderboardData } from '../api';
import { flushPendingScores } from '../sync';
import { fmtDateCN, fmtFullDateCN, fmtTime } from '../format';
import { sfxClick } from '../audio';
import Game from './Game';

function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LeaderboardPanel({ date, onClose }: { date: string; onClose: () => void }) {
  const clientId = useGame((s) => s.profile.clientId);
  const best = useGame((s) => s.daily.best[date]);
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setState('loading');
    fetchLeaderboard(date, clientId)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setState('ok');
      })
      .catch(() => {
        if (alive) setState('error');
      });
    return () => {
      alive = false;
    };
  }, [date, clientId, tick]);

  return (
    <div className="overlay show" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="panel board-panel">
        <div className="win-badge">每日一题</div>
        <h2>今日排行榜</h2>
        <div className="win-note">
          {fmtFullDateCN(date)} · {state === 'ok' && data ? `${data.total} 人参与` : '全服同题'}
        </div>
        {state === 'loading' && <div className="lb-msg">加载中…</div>}
        {state === 'error' && (
          <div className="lb-msg">
            排行榜暂时不可用（API 未启动或网络异常）
            {best && (
              <div className="lb-local">
                本机今日最佳：{best.score} 分 · 用时 {fmtTime(best.timeMs / 1000)}
              </div>
            )}
          </div>
        )}
        {state === 'ok' && data && (
          <>
            {data.entries.length === 0 ? (
              <div className="lb-msg">今天还没有人上榜，来抢第一名。</div>
            ) : (
              <ol className="lb-list">
                {data.entries.map((e) => (
                  <li key={`${e.rank}-${e.name}-${e.score}`} className={`${e.mine ? 'mine' : ''}${e.rank <= 3 ? ` top top${e.rank}` : ''}`}>
                    <span className="lb-rank">{e.rank}</span>
                    <span className="lb-name">
                      {e.name}
                      {e.mine && <em>我</em>}
                    </span>
                    <span className="lb-score">{e.score}</span>
                    <span className="lb-time">{fmtTime(e.timeMs / 1000)}</span>
                  </li>
                ))}
              </ol>
            )}
            {data.me && !data.entries.some((e) => e.mine) && (
              <div className="lb-me">我的排名：第 {data.me.rank} 名 · {data.me.score} 分</div>
            )}
            {!data.me && best && <div className="lb-local">本机今日最佳：{best.score} 分 · 用时 {fmtTime(best.timeMs / 1000)}</div>}
          </>
        )}
        <button className="btn-ghost" onClick={() => setTick((t) => t + 1)}>
          刷新
        </button>
        <button className="btn-primary" onClick={onClose}>
          关闭
        </button>
      </div>
    </div>
  );
}

export default function Daily() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const boardOpen = params.get('board') === '1';
  const now = useNow(30000);
  const today = dateKey(now);
  const levelId = dailyLevelId(today, dailyPool);
  const level = levelById[levelId];
  const [playing, setPlaying] = useState(false);

  const daily = useGame((s) => s.daily);
  const profile = useGame((s) => s.profile);
  const setName = useGame((s) => s.setName);
  const pendingCount = useGame((s) => s.pending.length);

  useEffect(() => {
    void flushPendingScores();
  }, []);

  // Opening the board from the win overlay keeps this screen mounted, so stop the session view.
  useEffect(() => {
    if (boardOpen) setPlaying(false);
  }, [boardOpen]);

  const todayDone = daily.completed.includes(today);
  const streakAlive = daily.lastDate === today || daily.lastDate === addDays(today, -1);
  const streak = streakAlive ? daily.streak : 0;
  const best = daily.best[today];
  const remainMs = useMemo(() => msUntilNextLocalMidnight(now), [now]);

  const closeBoard = useCallback(() => {
    params.delete('board');
    setParams(params, { replace: true });
  }, [params, setParams]);

  if (playing) {
    return <Game key={today} levelId={levelId} mode="daily" date={today} />;
  }

  return (
    <div className="app page daily-page">
      <header className="sub-head">
        <button className="nav-btn" onClick={() => navigate('/')} aria-label="返回">
          <svg viewBox="0 0 32 32">
            <path d="M19.5 6 L9.5 16 L19.5 26" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="title-wrap">
          <h1 className="title page-title">每日一题</h1>
          <div className="subtitle">{fmtDateCN(today)} · 全服同题</div>
        </div>
        <span className="head-spacer" />
      </header>

      <div className="daily-body">
        <div className="daily-card">
          <div className="daily-top">
            <span className={`daily-status${todayDone ? ' done' : ''}`}>{todayDone ? '今日已完成' : '今日题目'}</span>
            <span className="daily-streak">连胜 {streak} 天</span>
          </div>
          <div className="daily-phrase">
            {level.chars.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <div className="daily-note">
            {level.note} · 找出 {level.answers.length} 个字
          </div>
          {best && (
            <div className="daily-best">
              今日最佳：{best.score} 分 · 用时 {fmtTime(best.timeMs / 1000)} · {best.stars} 星
            </div>
          )}
          <div className="daily-clock">
            距刷新 <b>{fmtCountdown(remainMs)}</b>
          </div>
        </div>

        <div className="daily-name">
          <label htmlFor="nick">上榜昵称</label>
          <input
            id="nick"
            value={profile.name}
            maxLength={12}
            placeholder="无名侠"
            onChange={(ev) => setName(ev.target.value)}
          />
        </div>

        <button
          className="btn-primary"
          onClick={() => {
            sfxClick();
            setPlaying(true);
          }}
        >
          {todayDone ? '再挑战一次' : '开始挑战'}
        </button>
        <button
          className="btn-ghost"
          onClick={() => {
            sfxClick();
            setParams({ board: '1' });
          }}
        >
          查看排行榜
        </button>
        {pendingCount > 0 && <div className="lb-local">有 {pendingCount} 条成绩待同步，联网后自动重试</div>}
      </div>

      {boardOpen && <LeaderboardPanel date={today} onClose={closeBoard} />}
    </div>
  );
}
