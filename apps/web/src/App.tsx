import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useGame } from './store';
import { setSoundEnabled } from './audio';
import { flushPendingScores } from './sync';
import { levelById, storyOrder } from './data';
import Home from './screens/Home';
import LevelSelect from './screens/LevelSelect';
import Game from './screens/Game';
import Daily from './screens/Daily';
import Collection from './screens/Collection';
import Achievements from './screens/Achievements';

function GameRoute() {
  const { id } = useParams();
  const levels = useGame((s) => s.levels);
  const skipped = useGame((s) => s.skipped);
  if (!id || !levelById[id]) return <Navigate to="/levels" replace />;
  const i = storyOrder.indexOf(id);
  const prev = i > 0 ? storyOrder[i - 1] : null;
  const unlocked = !prev || !!levels[prev]?.cleared || !!skipped[prev];
  if (!unlocked) return <Navigate to="/levels" replace />;
  return <Game key={id} levelId={id} mode="story" />;
}

export default function App() {
  const sound = useGame((s) => s.settings.sound);
  useEffect(() => {
    setSoundEnabled(sound);
  }, [sound]);

  useEffect(() => {
    void flushPendingScores();
    const id = window.setInterval(() => void flushPendingScores(), 60000);
    const onOnline = () => void flushPendingScores();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/levels" element={<LevelSelect />} />
        <Route path="/play/:id" element={<GameRoute />} />
        <Route path="/daily" element={<Daily />} />
        <Route path="/collection" element={<Collection />} />
        <Route path="/achievements" element={<Achievements />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
