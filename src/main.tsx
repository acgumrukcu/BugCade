import '@fontsource/jersey-10';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/style.css';

createRoot(document.getElementById('root')!).render(<App />);

// Geliştirme sunucusunda konsoldan denemek için: bugcade.store.getState(), bugcade.game()
if (import.meta.env.DEV) {
  void import('./game/store').then((m) => Object.assign(window, { bugcade: { store: m.useStore, game: () => m.game } }));
}
