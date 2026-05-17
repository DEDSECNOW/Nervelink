const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');

const app = express();
const db = new sqlite3.Database(path.join(__dirname, 'database.db'));

// Limite elástico para aguentar as strings Base64 otimizadas vindas de fotos locais
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

app.use(session({
    secret: 'nervelink-ultra-secure-core-key',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

let memoryPosts = [];
let memoryQuests = [];
let memoryFriends = [];
let memoryMessages = [];

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, nickname TEXT,
        avatar TEXT, banner TEXT, bio TEXT, status TEXT, xp INTEGER DEFAULT 0, level INTEGER DEFAULT 1, role TEXT DEFAULT 'user'
    )`);
});

const checkAuth = (req, res, next) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Desconectado' });
    next();
};

// --- AUTH ---
app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if(!username || !password) return res.status(400).json({ error: 'Dados incompletos' });
    try {
        const hash = await bcrypt.hash(password, 10);
        const role = username.toLowerCase() === 'mui' ? 'admin' : 'user';
        const dAv = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=150';
        const dBn = 'https://images.unsplash.com/photo-1614850523459-c2f4c699c52e?w=800';
        
        db.run(`INSERT INTO users (username, password, nickname, avatar, banner, bio, status, role) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [username, hash, username, dAv, dBn, 'Link Start no NerveLink.', 'Online', role], (err) => {
                if (err) return res.status(400).json({ error: 'Usuário já registrado' });
                res.json({ success: true });
            });
    } catch { res.status(500).json({ error: 'Falha interna' }); }
});

app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Acesso negado' });
        req.session.userId = user.id;
        req.session.role = user.role;
        res.json({ success: true });
    });
});

app.post('/api/auth/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/users/me', checkAuth, (req, res) => {
    db.get(`SELECT id, username, nickname, avatar, banner, bio, status, xp, level, role FROM users WHERE id = ?`, [req.session.userId], (err, u) => res.json(u));
});

app.get('/api/users/all', checkAuth, (req, res) => {
    db.all(`SELECT id, username, nickname, avatar, level, role FROM users`, [], (err, rows) => res.json(rows));
});

app.get('/api/users/find/:id', checkAuth, (req, res) => {
    db.get(`SELECT id, username, nickname, avatar, banner, bio, status, level, role FROM users WHERE id = ?`, [req.params.id], (err, u) => res.json(u));
});

app.put('/api/users/update', checkAuth, (req, res) => {
    const { nickname, bio, status, avatar, banner, level } = req.body;
    db.get(`SELECT * FROM users WHERE id = ?`, [req.session.userId], (err, u) => {
        const nNick = nickname || u.nickname;
        const nBio = bio !== undefined ? bio : u.bio;
        const nStat = status || u.status;
        const nAv = avatar || u.avatar;
        const nBn = banner || u.banner;
        const nLvl = (req.session.role === 'admin' && level !== undefined) ? level : u.level;

        db.run(`UPDATE users SET nickname=?, bio=?, status=?, avatar=?, banner=?, level=? WHERE id=?`,
            [nNick, nBio, nStat, nAv, nBn, nLvl, req.session.userId], () => res.json({ success: true }));
    });
});

app.delete('/api/admin/kick/:id', checkAuth, (req, res) => {
    if (req.session.role !== 'admin') return res.status(403).json({ error: 'Não autorizado' });
    const targetId = parseInt(req.params.id);
    db.run(`DELETE FROM users WHERE id = ?`, [targetId], () => {
        memoryPosts = memoryPosts.filter(p => p.user_id !== targetId);
        memoryQuests = memoryQuests.filter(q => q.user_id !== targetId);
        memoryFriends = memoryFriends.filter(f => f.user_id !== targetId && f.friend_id !== targetId);
        memoryMessages = memoryMessages.filter(m => m.sender_id !== targetId && m.receiver_id !== targetId);
        res.json({ success: true });
    });
});

// --- FEED TRANSMISSÃO ---
app.get('/api/posts', checkAuth, (req, res) => {
    db.all(`SELECT id, username, nickname, avatar, level, role FROM users`, [], (err, users) => {
        const userMap = {};
        users.forEach(u => { userMap[u.id] = u; });

        const populatedPosts = memoryPosts.map(p => {
            const author = userMap[p.user_id] || { username: 'Desconectado', nickname: 'Desconectado', avatar: '', level: 1, role: 'user' };
            return {
                ...p,
                username: author.username,
                nickname: author.nickname,
                avatar: author.avatar,
                level: author.level,
                role: author.role
            };
        });
        res.json(populatedPosts);
    });
});

app.post('/api/posts', checkAuth, (req, res) => {
    const { content, media_url, media_type } = req.body;
    memoryPosts.unshift({
        id: Date.now(),
        user_id: req.session.userId,
        content: content,
        media_url: media_url || null,
        media_type: media_type || 'image',
        created_at: new Date().toISOString()
    });
    res.json({ success: true });
});

app.delete('/api/posts/:id', checkAuth, (req, res) => {
    memoryPosts = memoryPosts.filter(p => p.id !== parseInt(req.params.id));
    res.json({ success: true });
});

// --- QUESTS ---
app.get('/api/quests', checkAuth, (req, res) => {
    res.json(memoryQuests.filter(q => q.user_id === req.session.userId));
});

app.post('/api/quests', checkAuth, (req, res) => {
    memoryQuests.push({ id: Date.now(), user_id: req.session.userId, title: req.body.title, completed: 0 });
    res.json({ success: true });
});

app.delete('/api/quests/:id', checkAuth, (req, res) => {
    memoryQuests = memoryQuests.filter(q => q.id !== parseInt(req.params.id));
    res.json({ success: true });
});

app.post('/api/quests/complete/:id', checkAuth, (req, res) => {
    const quest = memoryQuests.find(q => q.id === parseInt(req.params.id));
    if(quest) quest.completed = 1;
    db.get(`SELECT xp, level FROM users WHERE id = ?`, [req.session.userId], (err, u) => {
        let nXp = u.xp + 35; let nLvl = u.level;
        while(nXp >= 100) { nXp -= 100; nLvl += 1; }
        db.run(`UPDATE users SET xp = ?, level = ? WHERE id = ?`, [nXp, nLvl, req.session.userId], () => res.json({ success: true }));
    });
});

// --- LINKS / DM (CORRIGIDO ALINHAMENTO DE IDS) ---
app.get('/api/friends', checkAuth, (req, res) => {
    const myFriendIds = memoryFriends.filter(f => f.user_id === req.session.userId).map(f => f.friend_id);
    db.all(`SELECT id, username, nickname, avatar, level FROM users`, [], (err, rows) => {
        res.json(rows.filter(r => myFriendIds.includes(r.id)));
    });
});

app.post('/api/friends', checkAuth, (req, res) => {
    const friendId = parseInt(req.body.friend_id);
    if(friendId === req.session.userId) return res.status(400).json({ error: 'auto' });
    if(!memoryFriends.some(f => f.user_id === req.session.userId && f.friend_id === friendId)) {
        memoryFriends.push({ user_id: req.session.userId, friend_id: friendId });
        memoryFriends.push({ user_id: friendId, friend_id: req.session.userId });
    }
    res.json({ success: true });
});

app.get('/api/messages/:id', checkAuth, (req, res) => {
    const targetId = parseInt(req.params.id);
    const myId = req.session.userId;
    res.json(memoryMessages.filter(m => (m.sender_id === myId && m.receiver_id === targetId) || (m.sender_id === targetId && m.receiver_id === myId)));
});

app.post('/api/messages', checkAuth, (req, res) => {
    memoryMessages.push({
        sender_id: req.session.userId,
        receiver_id: parseInt(req.body.receiver_id),
        content: req.body.content,
        created_at: new Date().toISOString()
    });
    res.json({ success: true });
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, '../public/index.html')));
app.listen(3000, () => console.log('⚡ [NerveLink Core] Ativo em http://localhost:3000'));