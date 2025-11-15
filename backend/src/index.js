import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { Pool } from 'pg';
import formidable from 'formidable';
import cloudinary from 'cloudinary';
import fs from 'fs';

dotenv.config();

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';
const DATABASE_URL = process.env.DATABASE_URL || null;

if(!DATABASE_URL){
  console.error('ERROR: DATABASE_URL is required');
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized:false } : false });

cloudinary.v2.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods:['GET','POST'] } });

const socketsByUser = new Map();
const onlineUsers = new Set();

async function db(query, params=[]){
  const client = await pool.connect();
  try{
    const res = await client.query(query, params);
    return res;
  }finally{
    client.release();
  }
}

async function generateUnique8(){
  for(let i=0;i<10;i++){
    const id8 = Math.floor(10000000 + Math.random()*90000000).toString();
    const r = await db('SELECT id FROM users WHERE id8=$1', [id8]);
    if(r.rowCount===0) return id8;
  }
  return (Math.floor(Date.now()%90000000)+10000000).toString().slice(0,8);
}

app.post('/api/auth/signup', async (req,res)=>{
  try{
    const { email, password, username, displayName } = req.body;
    if(!email || !password || !username) return res.status(400).json({error:'missing_fields'});
    const e = await db('SELECT id FROM users WHERE email=$1 OR username=$2', [email, username]);
    if(e.rowCount>0) return res.status(400).json({ error:'email_or_username_exists' });
    const pwHash = await bcrypt.hash(password, 10);
    const id8 = await generateUnique8();
    const insert = await db('INSERT INTO users (email, password_hash, username, display_name, id8) VALUES ($1,$2,$3,$4,$5) RETURNING id,email,username,display_name,id8', [email, pwHash, username, displayName||username, id8]);
    const user = insert.rows[0];
    await db('INSERT INTO user_stats (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user.id]);
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  }catch(e){
    console.error(e);
    res.status(500).json({ error: 'server_error' });
  }
});

app.post('/api/auth/login', async (req,res)=>{
  try{
    const { emailOrUsername, password } = req.body;
    const r = await db('SELECT id,email,password_hash,username,display_name,id8,avatar_url FROM users WHERE email=$1 OR username=$2', [emailOrUsername, emailOrUsername]);
    if(r.rowCount===0) return res.status(401).json({ error:'invalid_credentials' });
    const u = r.rows[0];
    const ok = await bcrypt.compare(password, u.password_hash);
    if(!ok) return res.status(401).json({ error:'invalid_credentials' });
    const token = jwt.sign({ id: u.id, email: u.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: u.id, email: u.email, username: u.username, displayName: u.display_name, id8: u.id8, avatar_url: u.avatar_url } });
  }catch(e){
    console.error(e);
    res.status(500).json({ error:'server_error' });
  }
});

function authMiddleware(req,res,next){
  const h = req.headers.authorization;
  if(!h) return res.status(401).json({ error:'no_token' });
  const token = h.split(' ')[1];
  try{
    const p = jwt.verify(token, JWT_SECRET);
    req.user = p;
    next();
  }catch(e){ return res.status(401).json({ error:'invalid_token' }); }
}

app.get('/api/users/me', authMiddleware, async (req,res)=>{
  const r = await db('SELECT id,email,username,display_name AS "displayName",id8,avatar_url FROM users WHERE id=$1', [req.user.id]);
  if(r.rowCount===0) return res.status(404).json({ error:'not_found' });
  res.json(r.rows[0]);
});

app.patch('/api/users/me', authMiddleware, async (req,res)=>{
  const { displayName } = req.body;
  await db('UPDATE users SET display_name=$1 WHERE id=$2', [displayName, req.user.id]);
  const r = await db('SELECT id,email,username,display_name AS "displayName",id8,avatar_url FROM users WHERE id=$1', [req.user.id]);
  res.json(r.rows[0]);
});

app.post('/api/upload/avatar', authMiddleware, async (req,res)=>{
  const form = formidable({ multiples:false });
  form.parse(req, async (err, fields, files) => {
    if(err) return res.status(400).json({ error:'invalid' });
    const file = files.avatar;
    if(!file) return res.status(400).json({ error:'no_file' });
    try{
      const result = await cloudinary.v2.uploader.upload(file.filepath, { folder: 'xo_avatars', public_id: undefined, overwrite:true });
      await db('UPDATE users SET avatar_url=$1 WHERE id=$2', [result.secure_url, req.user.id]);
      const r = await db('SELECT id,email,username,display_name AS "displayName",id8,avatar_url FROM users WHERE id=$1', [req.user.id]);
      res.json({ url: result.secure_url, user: r.rows[0] });
    }catch(e){
      console.error(e);
      res.status(500).json({ error:'upload_failed' });
    } finally {
      try{ if(file && file.filepath) fs.unlinkSync(file.filepath); }catch(e){}
    }
  });
});

app.post('/api/friends/add', authMiddleware, async (req,res)=>{
  const { identifier } = req.body;
  if(!identifier) return res.status(400).json({ error:'missing' });
  const t = await db('SELECT id,username,display_name,id8,avatar_url FROM users WHERE id8=$1 OR username=$2', [identifier, identifier]);
  if(t.rowCount===0) return res.status(404).json({ error:'not_found' });
  const target = t.rows[0];
  if(target.id === req.user.id) return res.status(400).json({ error:'cannot_add_self' });
  const a = req.user.id < target.id ? req.user.id : target.id;
  const b = req.user.id < target.id ? target.id : req.user.id;
  try{
    await db('INSERT INTO friendships (user_a, user_b) VALUES ($1,$2) ON CONFLICT DO NOTHING', [a,b]);
    res.json({ ok:true, friend: target });
  }catch(e){
    console.error(e);
    res.status(500).json({ error:'server_error' });
  }
});

app.get('/api/friends', authMiddleware, async (req,res)=>{
  const r = await db(`SELECT u.id,u.username,u.display_name as "displayName",u.id8,u.avatar_url FROM users u
    JOIN friendships f ON ( (f.user_a = $1 AND f.user_b = u.id) OR (f.user_b = $1 AND f.user_a = u.id) )
    WHERE u.id != $1`, [req.user.id]);
  res.json(r.rows);
});

app.post('/api/invites/send', authMiddleware, async (req,res)=>{
  const { toUserId } = req.body;
  if(!toUserId) return res.status(400).json({ error:'missing' });
  try{
    await db('INSERT INTO invites (from_user,to_user) VALUES ($1,$2)', [req.user.id, toUserId]);
    const socketId = socketsByUser.get(toUserId);
    if(socketId) io.to(socketId).emit('invite:received', { from: req.user.id });
    res.json({ ok:true });
  }catch(e){ console.error(e); res.status(500).json({ error:'server_error' }); }
});

io.use((socket,next)=>{
  const token = socket.handshake.auth?.token;
  if(!token) return next(new Error('no_token'));
  try{
    const payload = jwt.verify(token, JWT_SECRET);
    socket.user = payload;
    next();
  }catch(e){ next(new Error('invalid_token')); }
});

io.on('connection', socket=>{
  const uid = socket.user.id;
  socketsByUser.set(uid, socket.id);
  onlineUsers.add(uid);
  socket.join(`user_${uid}`);
  io.emit('presence:update', Array.from(onlineUsers));

  socket.on('invite:send', async ({ toUserId })=>{
    await db('INSERT INTO invites (from_user,to_user) VALUES ($1,$2)', [uid, toUserId]);
    const targetSocket = socketsByUser.get(toUserId);
    if(targetSocket) io.to(targetSocket).emit('invite:received', { from: uid });
  });

  socket.on('game:create', async ({ opponentId })=>{
    const gameId = uuidv4();
    await db('INSERT INTO games (id, player_x, player_o, board, turn, status) VALUES ($1,$2,$3,$4,$5,$6)', [gameId, uid, opponentId, JSON.stringify(Array(9).fill(null)), 'X', 'playing']);
    socket.join(`game_${gameId}`);
    const targetSocket = socketsByUser.get(opponentId);
    if(targetSocket){
      io.to(targetSocket).emit('game:started', { gameId, players: { X: uid, O: opponentId } });
      io.to(socket.id).emit('game:started', { gameId, players: { X: uid, O: opponentId } });
      io.sockets.sockets.get(targetSocket)?.join(`game_${gameId}`);
    } else {
      socket.emit('error', { message:'opponent not online' });
    }
  });

  socket.on('game:move', async ({ gameId, index, symbol })=>{
    const g = await db('SELECT board, turn, status FROM games WHERE id=$1', [gameId]);
    if(g.rowCount===0) return;
    const game = g.rows[0];
    if(game.status !== 'playing') return;
    const board = Array.isArray(game.board) ? game.board : JSON.parse(game.board || '[]');
    if(board[index]) return;
    board[index] = symbol;
    await db('INSERT INTO moves (game_id, player, cell_index, symbol) VALUES ($1,$2,$3,$4)', [gameId, socket.user.id, index, symbol]);
    const winner = checkWinner(board);
    let status = 'playing'; let result = null;
    if(winner){ status = 'ended'; result = winner === 'draw' ? 'draw' : winner; }
    await db('UPDATE games SET board=$1, turn=$2, status=$3, result=$4, updated_at=now() WHERE id=$5', [JSON.stringify(board), symbol === 'X' ? 'O' : 'X', status, result, gameId]);
    io.to(`game_${gameId}`).emit('game:update', { board, index, symbol, by: socket.user.id, winner: result });
    if(result && result !== 'draw'){
      const rgame = await db('SELECT player_x, player_o FROM games WHERE id=$1', [gameId]);
      const players = rgame.rows[0];
      const winnerId = result === 'X' ? players.player_x : players.player_o;
      const loserId = result === 'X' ? players.player_o : players.player_x;
      await db('UPDATE user_stats SET wins = wins + 1 WHERE user_id=$1', [winnerId]);
      await db('UPDATE user_stats SET losses = losses + 1 WHERE user_id=$1', [loserId]);
    }
  });

  socket.on('game:rematch', async ({ gameId })=>{
    const r = await db('SELECT player_x, player_o FROM games WHERE id=$1', [gameId]);
    if(r.rowCount===0) return;
    const p = r.rows[0];
    const newGameId = uuidv4();
    await db('INSERT INTO games (id, player_x, player_o, board, turn, status) VALUES ($1,$2,$3,$4,$5,$6)', [newGameId, p.player_x, p.player_o, JSON.stringify(Array(9).fill(null)), 'X', 'playing']);
    io.to(`game_${newGameId}`).emit('game:started', { gameId: newGameId, players: { X: p.player_x, O: p.player_o } });
  });

  socket.on('disconnect', ()=>{
    socketsByUser.delete(uid);
    onlineUsers.delete(uid);
    io.emit('presence:update', Array.from(onlineUsers));
  });
});

function checkWinner(b){
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for(const [a,c,d] of lines){
    if(b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  }
  if(b.every(x=>x)) return 'draw';
  return null;
}

server.listen(PORT, ()=> console.log('XO backend listening on', PORT));
