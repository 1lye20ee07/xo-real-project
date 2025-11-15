import React, { useEffect, useState } from 'react'; import AuthModal from './components/AuthModal'; import Lobby from './components/Lobby'; import { io } from 'socket.io-client'; const API = import.meta.env.VITE_API_URL || 'http://localhost:4000'; const WS = import.meta.env.VITE_WS_URL || 'http://localhost:4000';

export default function App(){ const [token,setToken]=useState(localStorage.getItem('token')||null); const [socket,setSocket]=useState(null); const [user,setUser]=useState(null);

  useEffect(()=>{ if(token){ fetch(`${API}/api/users/me`, { headers:{ Authorization:'Bearer '+token } }).then(r=>r.json()).then(d=>{ if(d.id) setUser(d); else { setToken(null); localStorage.removeItem('token'); } }); const s = io(WS, { auth:{ token } }); s.on('connect', ()=> console.log('connected')); s.on('invite:received', (p)=> alert('دعوة من: '+p.from)); setSocket(s); return ()=> s.close(); } },[token]);

  if(!token) return <AuthModal onAuth={(t)=>{ localStorage.setItem('token',t); setToken(t); }} />;
  return <Lobby socket={socket} user={user} token={token} />;
}
