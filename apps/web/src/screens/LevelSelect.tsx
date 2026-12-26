import { useNavigate } from 'react-router-dom';
import { chapters, levelById, storyOrder, TOTAL_STARS } from '../data';
import { computeStats, useGame } from '../store';
import { sfxClick } from '../audio';

function Stars({ n }: { n: number }) {
  return (
    <span className={`stars s${n}`}>
      {[1, 2, 3].map((k) => (
        <span key={k} className={`star${k <= n ? ' on' : ''}`}>
          ★
        </span>
      ))}
    </span>
  );
}

export default function LevelSelect() {
  const navigate = useNavigate();
  const levels = useGame((s) => s.levels);
  const skipped = useGame((s) => s.skipped);
  const stats = computeStats(useGame.getState());

  function unlocked(id: string): boolean {
    const i = storyOrder.indexOf(id);
    if (i <= 0) return true;
    const prev = storyOrder[i - 1];
    return !!levels[prev]?.cleared || !!skipped[prev];
  }

  return (
    <div className="app page">
      <header className="sub-head">
        <button className="nav-btn" onClick={() => navigate('/')} aria-label="返回">
          <svg viewBox="0 0 32 32">
            <path d="M19.5 6 L9.5 16 L19.5 26" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="title-wrap">
          <h1 className="title page-title">闯关</h1>
          <div className="subtitle">
            {stats.completedLevels}/{storyOrder.length} 关 · {stats.totalStars}/{TOTAL_STARS} 星
          </div>
        </div>
        <span className="head-spacer" />
      </header>

      <div className="page-scroll">
        {chapters.map((ch, ci) => (
          <section key={ch.name} className="chapter">
            <h2>
              <span className="chapter-no">第{ci + 1}章</span>
              {ch.name}
            </h2>
            <div className="lv-grid">
              {ch.levels.map((id) => {
                const lv = levelById[id];
                const res = levels[id];
                const can = unlocked(id);
                return (
                  <button
                    key={id}
                    className={`lv-card${can ? '' : ' locked'}${res?.cleared ? ' cleared' : ''}`}
                    disabled={!can}
                    onClick={() => {
                      if (!can) return;
                      sfxClick();
                      navigate(`/play/${id}`);
                    }}
                  >
                    <span className="lv-phrase">{can ? lv.phrase : '？？？'}</span>
                    <span className="lv-note">{can ? lv.note : '先完成上一关'}</span>
                    <span className="lv-foot">
                      {can ? (
                        res?.cleared ? (
                          <Stars n={res.stars} />
                        ) : (
                          <span className="lv-todo">未通关</span>
                        )
                      ) : (
                        <span className="lv-lock">未解锁</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
