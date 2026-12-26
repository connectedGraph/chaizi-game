import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ACHIEVEMENTS, addDays, dateKey } from '@chaizi/core';
import { TOTAL_COLLECTIBLE, TOTAL_STARS, storyOrder, levelNumber } from '../data';
import { computeStats, useGame } from '../store';
import { flushPendingScores } from '../sync';
import { sfxClick } from '../audio';

export default function Home() {
  const navigate = useNavigate();
  const levels = useGame((s) => s.levels);
  const skipped = useGame((s) => s.skipped);
  const achievements = useGame((s) => s.achievements);
  const daily = useGame((s) => s.daily);
  const settings = useGame((s) => s.settings);
  const setSetting = useGame((s) => s.setSetting);
  const resetProgress = useGame((s) => s.resetProgress);
  const stats = computeStats(useGame.getState());
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    void flushPendingScores();
  }, []);

  const today = dateKey(new Date());
  const todayDone = daily.completed.includes(today);
  const streakAlive = daily.lastDate === today || daily.lastDate === addDays(today, -1);
  const streak = streakAlive ? daily.streak : 0;
  const nextId = storyOrder.find((id) => !levels[id]?.cleared && !skipped[id]) ?? storyOrder[0];
  const completed = stats.completedLevels;
  const achCount = Object.keys(achievements).length;

  return (
    <div className="app home">
      <div className="home-hero">
        <div className="logo-tile" aria-hidden="true">
          <span>拆</span>
        </div>
        <h1>拆字大王</h1>
        <p>点选大字里的笔画，拼出藏起来的汉字</p>
      </div>

      <div className="stat-strip">
        <div className="stat-cell">
          <b>
            {stats.totalStars}
            <small>/{TOTAL_STARS}</small>
          </b>
          <span>星星</span>
        </div>
        <div className="stat-cell">
          <b>
            {stats.collectedCount}
            <small>/{TOTAL_COLLECTIBLE}</small>
          </b>
          <span>字库</span>
        </div>
        <div className="stat-cell">
          <b>
            {streak}
            <small> 天</small>
          </b>
          <span>每日连胜</span>
        </div>
      </div>

      <div className="home-actions">
        <button
          className="big-btn primary"
          onClick={() => {
            sfxClick();
            navigate(`/play/${nextId}`);
          }}
        >
          <span className="big-btn-main">{completed === 0 ? '开始闯关' : `继续闯关 · 第${levelNumber(nextId)}关`}</span>
          <span className="big-btn-sub">{completed}/{storyOrder.length} 关已通关</span>
        </button>

        <div className="home-row">
          <button
            className="mid-btn daily"
            onClick={() => {
              sfxClick();
              navigate('/daily');
            }}
          >
            <span className="mid-title">每日一题</span>
            <span className="mid-sub">{todayDone ? `今日已完成 · 连胜 ${streak} 天` : '全服同题 · 每日 0 点刷新'}</span>
            {todayDone && <span className="dot-done">✓</span>}
          </button>
          <button
            className="mid-btn"
            onClick={() => {
              sfxClick();
              navigate('/levels');
            }}
          >
            <span className="mid-title">关卡列表</span>
            <span className="mid-sub">3 章 · {storyOrder.length} 关</span>
          </button>
        </div>

        <div className="home-row">
          <button
            className="mid-btn"
            onClick={() => {
              sfxClick();
              navigate('/collection');
            }}
          >
            <span className="mid-title">字库收集</span>
            <span className="mid-sub">
              已收录 {stats.collectedCount}/{TOTAL_COLLECTIBLE}
            </span>
          </button>
          <button
            className="mid-btn"
            onClick={() => {
              sfxClick();
              navigate('/achievements');
            }}
          >
            <span className="mid-title">成就</span>
            <span className="mid-sub">
              已解锁 {achCount}/{ACHIEVEMENTS.length}
            </span>
          </button>
        </div>
      </div>

      <div className="home-foot">
        <button
          className={`toggle${settings.sound ? ' on' : ''}`}
          onClick={() => setSetting('sound', !settings.sound)}
        >
          <span className="switch" />音效
        </button>
        <button
          className={`toggle${settings.vibrate ? ' on' : ''}`}
          onClick={() => setSetting('vibrate', !settings.vibrate)}
        >
          <span className="switch" />震动
        </button>
        <button className="link-btn" onClick={() => setConfirmReset(true)}>
          重置进度
        </button>
      </div>

      {confirmReset && (
        <div className="overlay show" onClick={(ev) => ev.target === ev.currentTarget && setConfirmReset(false)}>
          <div className="panel">
            <h2>重置全部进度？</h2>
            <div className="win-sub">星星、字库、成就和每日记录都会清空，无法恢复。</div>
            <button
              className="btn-danger"
              onClick={() => {
                resetProgress();
                setConfirmReset(false);
              }}
            >
              确认重置
            </button>
            <button className="btn-ghost" onClick={() => setConfirmReset(false)}>
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
