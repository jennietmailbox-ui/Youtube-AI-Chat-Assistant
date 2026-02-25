import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('chatapp_user');
    if (!saved) return null;
    try { return JSON.parse(saved); } catch { return { username: saved, firstName: '', lastName: '' }; }
  });

  const handleLogin = (userObj) => {
    localStorage.setItem('chatapp_user', JSON.stringify(userObj));
    setUser(userObj);
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    setUser(null);
  };

  if (user) {
    return <Chat user={user} onLogout={handleLogout} />;
  }
  return <Auth onLogin={handleLogin} />;
}

export default App;
