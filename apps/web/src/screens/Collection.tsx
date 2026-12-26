import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, collectibleChars, TOTAL_COLLECTIBLE } from '../data';
import { useGame } from '../store';
import { fmtDateTime } from '../format';
import { sfxClick } from '../audio';

type Filter = 'all' | 'owned' | 'missing' | 'radical';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'owned', label: '已收录' },
  { key: 'missing', label: '未收录' },
  { key: 'radical', label: '部件' },
];

export default function Collection() {
  const navigate = useNavigate();
  const owned = useGame((s) => s.collection);
  const [filter, setFilter] = useState<Filter>('all');
  const [active, setActive] = useState<string | null>(null);

  const chars = useMemo(() => {
    const list = [...collectibleChars];
    list.sort((a, b) => {
      const oa = owned[a] !== undefined ? 0 : 1;
      const ob = owned[b] !== undefined ? 0 : 1;
      if (oa !== ob) return oa - ob;
      if (oa === 0) return owned[b] - owned[a];
      return a.localeCompare(b, 'zh-Hans-CN');
    });
    return list.filter((ch) => {
      if (filter === 'owned') return owned[ch] !== undefined;
      if (filter === 'missing') return owned[ch] === undefined;
      if (filter === 'radical') return collection[ch].r === 'radical';
      return true;
    });
  }, [filter, owned]);

  const count = Object.keys(owned).filter((ch) => collection[ch]).length;
  const pct = Math.round((count / TOTAL_COLLECTIBLE) * 100);
  const meta = active ? collection[active] : null;

  return (
    <div className="app page">
      <header className="sub-head">
        <button className="nav-btn" onClick={() => navigate('/')} aria-label="返回">
          <svg viewBox="0 0 32 32">
            <path d="M19.5 6 L9.5 16 L19.5 26" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="title-wrap">
          <h1 className="title page-title">字库</h1>
          <div className="subtitle">
            已收录 {count}/{TOTAL_COLLECTIBLE}
          </div>
        </div>
        <span className="head-spacer" />
      </header>

      <div className="page-scroll">
        <div className="progress">
          <div className="progress-bar">
            <i style={{ width: `${pct}%` }} />
          </div>
          <span>{pct}%</span>
        </div>
        <div className="filter-row">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              className={`chip${filter === f.key ? ' on' : ''}`}
              onClick={() => {
                sfxClick();
                setFilter(f.key);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="col-grid">
          {chars.map((ch) => {
            const has = owned[ch] !== undefined;
            const m = collection[ch];
            return (
              <button
                key={ch}
                className={`col-cell${has ? '' : ' missing'}${m.r === 'radical' ? ' radical' : ''}`}
                onClick={() => {
                  sfxClick();
                  setActive(ch);
                }}
              >
                <b>{has ? ch : '？'}</b>
                <span>{has ? m.p : '未收录'}</span>
              </button>
            );
          })}
        </div>
        {chars.length === 0 && <div className="empty-tip">这里还没有字，去关卡里找找看。</div>}
      </div>

      {active && meta && (
        <div className="overlay show" onClick={(ev) => ev.target === ev.currentTarget && setActive(null)}>
          <div className="panel col-detail">
            <div className={`col-big${owned[active] === undefined ? ' missing' : ''}${meta.r === 'radical' ? ' radical' : ''}`}>
              {owned[active] !== undefined ? active : '？'}
            </div>
            <h2>{owned[active] !== undefined ? `${active} · ${meta.p}` : '尚未收录'}</h2>
            <div className="col-tags">
              <span className={`tag${meta.r === 'radical' ? ' rare' : ''}`}>{meta.r === 'radical' ? '部件 · 稀有' : '常用字'}</span>
              {owned[active] !== undefined && <span className="tag">收录于 {fmtDateTime(owned[active])}</span>}
            </div>
            <dl className="col-info">
              <div>
                <dt>拆解来源</dt>
                <dd>{meta.from}</dd>
              </div>
              <div>
                <dt>出现关卡</dt>
                <dd>{meta.levels.join('、')}</dd>
              </div>
              {meta.g && (
                <div>
                  <dt>英文释义</dt>
                  <dd>{meta.g}</dd>
                </div>
              )}
            </dl>
            {owned[active] === undefined && <div className="win-sub">在关卡里想出由它组成的笔画并提交，即可收录。</div>}
            <button className="btn-primary" onClick={() => setActive(null)}>
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
