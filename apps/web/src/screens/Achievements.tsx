import { useNavigate } from 'react-router-dom';
import { evaluateAchievements } from '@chaizi/core';
import { computeStats, useGame } from '../store';
import { fmtDateTime } from '../format';

export default function Achievements() {
  const navigate = useNavigate();
  const achievements = useGame((s) => s.achievements);
  const state = useGame.getState();
  const stats = computeStats(state);
  const list = evaluateAchievements(stats, achievements);
  const unlocked = list.filter((a) => a.unlocked).length;

  return (
    <div className="app page">
      <header className="sub-head">
        <button className="nav-btn" onClick={() => navigate('/')} aria-label="返回">
          <svg viewBox="0 0 32 32">
            <path d="M19.5 6 L9.5 16 L19.5 26" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="title-wrap">
          <h1 className="title page-title">成就</h1>
          <div className="subtitle">
            已解锁 {unlocked}/{list.length}
          </div>
        </div>
        <span className="head-spacer" />
      </header>

      <div className="page-scroll">
        <div className="ach-list">
          {list.map((a) => {
            const pct = Math.min(100, Math.round((a.progress / a.target) * 100));
            const at = achievements[a.id];
            return (
              <div key={a.id} className={`ach-card${a.unlocked ? ' on' : ''}`}>
                <div className="ach-medal" aria-hidden="true">
                  {a.unlocked ? '★' : '☆'}
                </div>
                <div className="ach-main">
                  <div className="ach-title">
                    <b>{a.title}</b>
                    {a.unlocked ? <span className="ach-date">{at ? fmtDateTime(at) + ' 解锁' : '已解锁'}</span> : <span className="ach-progress-num">{a.progress}/{a.target}</span>}
                  </div>
                  <div className="ach-desc">{a.desc}</div>
                  <div className="ach-bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
