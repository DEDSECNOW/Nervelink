const showLoading = (show) => {
    const ind = document.getElementById('loading-indicator');
    if(ind) ind.style.display = show ? 'block' : 'none';
};

const convertFileToBase64 = (file) => new Promise((resolve, reject) => {
    if (!file) resolve(null);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
});

function renderNavbar(currentRole, activePage) {
    const nav = document.getElementById('nav-links');
    if (!nav) return;
    nav.innerHTML = `
        <a href="index.html" class="${activePage === 'index' ? 'active' : ''}">Status</a>
        <a href="social.html" class="${activePage === 'social' ? 'active' : ''}">Mundo</a>
        <a href="friends.html" class="${activePage === 'friends' ? 'active' : ''}">Links</a>
        <a href="#" id="logout-btn">Log-out</a>
    `;
    document.getElementById('logout-btn').addEventListener('click', async (e) => {
        e.preventDefault();
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = 'login.html';
    });
}

async function fetchUserOrRedirect() {
    const res = await fetch('/api/me');
    if (!res.ok) { window.location.href = 'login.html'; return null; }
    return await res.json();
}

// --- PÁGINA 1: DASHBOARD (INDEX) ---
async function loadDashboard() {
    const user = await fetchUserOrRedirect();
    if (!user) return;
    renderNavbar(user.role, 'index');

    document.getElementById('user-banner').src = user.banner;
    document.getElementById('user-avatar').src = user.avatar;
    document.getElementById('user-nickname').innerHTML = user.username.toLowerCase() === 'mui' ? `${user.nickname} <span class="badge-admin">ADMIN</span>` : user.nickname;
    document.getElementById('user-status').innerText = `● ${user.status}`;
    document.getElementById('user-bio').innerText = user.bio;
    document.getElementById('user-level').innerText = `LVL ${user.level}`;
    document.getElementById('user-xp-bar').style.width = `${user.xp}%`;

    document.getElementById('edit-nickname').value = user.nickname;
    document.getElementById('edit-bio').value = user.bio;
    document.getElementById('edit-status').value = user.status;

    if(user.role === 'admin') {
        document.getElementById('admin-level-group').style.display = 'block';
        document.getElementById('edit-level').value = user.level;
    }

    const avIn = document.getElementById('edit-avatar');
    const bnIn = document.getElementById('edit-banner');
    avIn.onchange = () => { if(avIn.files.length) document.getElementById('avatar-label').innerText = '✓ Imagem Carregada'; };
    bnIn.onchange = () => { if(bnIn.files.length) document.getElementById('banner-label').innerText = '✓ Banner Carregado'; };

    document.getElementById('profile-edit-form').onsubmit = async (e) => {
        e.preventDefault();
        showLoading(true);
        const bodyData = {
            nickname: document.getElementById('edit-nickname').value,
            bio: document.getElementById('edit-bio').value,
            status: document.getElementById('edit-status').value,
            avatar: avIn.files[0] ? await convertFileToBase64(avIn.files[0]) : null,
            banner: bnIn.files[0] ? await convertFileToBase64(bnIn.files[0]) : null
        };
        if(user.role === 'admin') bodyData.level = parseInt(document.getElementById('edit-level').value);

        await fetch('/api/user/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyData) });
        window.location.reload();
    };

    loadQuests();
    document.getElementById('quest-form').onsubmit = async (e) => {
        e.preventDefault();
        const title = document.getElementById('quest-title').value;
        await fetch('/api/quests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
        document.getElementById('quest-title').value = '';
        loadQuests();
    };
}

async function loadQuests() {
    const res = await fetch('/api/quests');
    const quests = await res.json();
    const container = document.getElementById('quests-container');
    container.innerHTML = '';
    quests.forEach(q => {
        const div = document.createElement('div');
        div.className = `quest-item ${q.completed ? 'completed' : ''}`;
        div.innerHTML = `<span>${q.title}</span><div>${!q.completed ? `<button class="btn-complete" onclick="completeQuest(${q.id})">Concluir</button>` : ''}<button class="btn-delete" onclick="deleteQuest(${q.id})">Deletar</button></div>`;
        container.appendChild(div);
    });
}
async function completeQuest(id) { await fetch(`/api/quests/${id}/complete`, { method: 'POST' }); loadDashboard(); }
async function deleteQuest(id) { await fetch(`/api/quests/${id}`, { method: 'DELETE' }); loadQuests(); }


// --- PÁGINA 2: CANAL DE TRANSMISSÃO (FEED / SOCIAL) ---
async function loadFeedPage() {
    const user = await fetchUserOrRedirect();
    if (!user) return;
    renderNavbar(user.role, 'social');

    const mediaInput = document.getElementById('post-media');
    mediaInput.onchange = () => { if(mediaInput.files.length) document.getElementById('post-media-label').innerText = `✓ Mídia Pronta`; };

    loadPosts(user);

    document.getElementById('post-form').onsubmit = async (e) => {
        e.preventDefault();
        showLoading(true);
        const file = mediaInput.files[0];
        let mediaBase64 = null; let mediaType = null;
        if (file) { mediaBase64 = await convertFileToBase64(file); mediaType = file.type.startsWith('video/') ? 'video' : 'image'; }

        const response = await fetch('/api/posts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: document.getElementById('post-content').value, media: mediaBase64, mediaType })
        });

        if(response.ok) {
            window.location.reload();
        } else {
            showLoading(false);
            alert("Falha ao sincronizar post.");
        }
    };
}

async function loadPosts(currentUser) {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    const container = document.getElementById('feed-container');
    container.innerHTML = '';

    if(posts.length === 0) {
        container.innerHTML = '<p style="font-size:12px; color:var(--text-muted); text-align:center; padding:20px;">Nenhum sinal no feed global até o momento.</p>';
        return;
    }

    posts.forEach(p => {
        let mediaHtml = '';
        if (p.media) {
            mediaHtml = p.media_type === 'video' ? `<div class="post-media-container"><video src="${p.media}" controls></video></div>` : `<div class="post-media-container"><img src="${p.media}"></div>`;
        }
        const admB = p.username.toLowerCase() === 'mui' ? '<span class="badge-admin">ADMIN</span>' : '';
        const div = document.createElement('div');
        div.className = 'post-card';
        div.innerHTML = `
            <div class="post-header">
                <img src="${p.avatar}" class="post-avatar">
                <div class="post-meta">
                    <span class="post-author">${p.nickname}</span>${admB}
                    <span class="post-level">LVL ${p.level}</span>
                    <span class="post-time">${new Date(p.created_at).toLocaleString('pt-BR')}</span>
                </div>
            </div>
            <div class="post-content" style="white-space: pre-wrap;">${p.content}</div>
            ${mediaHtml}
            ${p.user_id === currentUser.id || currentUser.role === 'admin' ? `<div class="post-footer"><button class="btn-delete" style="padding:3px 8px; font-size:10px;" onclick="deletePost(${p.id})">Excluir</button></div>` : ''}
        `;
        container.appendChild(div);
    });
}
async function deletePost(id) { await fetch(`/api/posts/${id}`, { method: 'DELETE' }); window.location.reload(); }


// --- PÁGINA 3: LINKS EXTERNOS (AMIGOS & DIRECT MESSAGES) ---
let activeChatFriendId = null;

async function loadFriendsPage() {
    const user = await fetchUserOrRedirect();
    if (!user) return;
    renderNavbar(user.role, 'friends');

    if(user.role === 'admin') document.getElementById('panel-title').innerText = 'GERENCIADOR DE DIRETÓRIOS [ROOT]';

    loadUsersList(user);
    loadFriendsList();

    document.getElementById('chat-form').onsubmit = async (e) => {
        e.preventDefault();
        const input = document.getElementById('chat-input-msg');
        await fetch('/api/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ receiver_id: activeChatFriendId, content: input.value })
        });
        input.value = '';
        renderChatMessages(activeChatFriendId, user.id);
    };

    document.getElementById('close-modal-btn').onclick = () => { document.getElementById('profile-modal').style.display = 'none'; };
}

async function loadUsersList(currentUser) {
    const res = await fetch('/api/users');
    const users = await res.json();
    const container = document.getElementById('users-list-container');
    container.innerHTML = '';
    users.forEach(u => {
        const admB = u.username.toLowerCase() === 'mui' ? '<span class="badge-admin">ADMIN</span>' : '';
        const div = document.createElement('div');
        div.className = 'player-item';
        div.innerHTML = `<span class="clickable-user" onclick="inspectUserProfile(${u.id})"><strong>${u.nickname}</strong>${admB} <span class="post-level">LVL ${u.level}</span></span>
        ${currentUser.role === 'admin' && u.id !== currentUser.id ? `<button class="btn-delete" style="padding:2px 6px; background:var(--neon-red);" onclick="adminDeleteUser(${u.id})">Expulsar</button>` : ''}`;
        container.appendChild(div);
    });
}

async function adminDeleteUser(id) { if(confirm("Deletar conta permanentemente do banco?")) { await fetch(`/api/admin/users/${id}`, { method: 'DELETE' }); loadFriendsPage(); } }

async function inspectUserProfile(id) {
    const me = await fetch('/api/me').then(r => r.json());
    const target = await fetch(`/api/users/${id}`).then(r => r.json());

    document.getElementById('modal-banner').src = target.banner;
    document.getElementById('modal-avatar').src = target.avatar;
    document.getElementById('modal-nickname').innerHTML = target.username.toLowerCase() === 'mui' ? `${target.nickname} <span class="badge-admin">ADMIN</span>` : target.nickname;
    document.getElementById('modal-status').innerText = `● ${target.status}`;
    document.getElementById('modal-bio').innerText = target.bio;
    document.getElementById('modal-level').innerText = `NÍVEL OPERACIONAL: ${target.level}`;

    const addBtn = document.getElementById('modal-add-friend-btn');
    const dmBtn = document.getElementById('modal-dm-btn');

    if(me.id === target.id) {
        addBtn.style.display = 'none'; dmBtn.style.display = 'none';
    } else {
        addBtn.style.display = 'block'; dmBtn.style.display = 'block';
        addBtn.onclick = async () => {
            await fetch('/api/friends', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ friend_id: target.id }) });
            alert(`Link estabelecido com ${target.nickname}!`);
            loadFriendsList();
        };
        dmBtn.onclick = () => {
            document.getElementById('profile-modal').style.display = 'none';
            openPrivateChat(target.id, target.nickname);
        };
    }
    document.getElementById('profile-modal').style.display = 'flex';
}

async function loadFriendsList() {
    const res = await fetch('/api/friends');
    const friends = await res.json();
    const container = document.getElementById('friends-list-container');
    container.innerHTML = friends.length === 0 ? '<p style="font-size:12px; color:var(--text-muted);">Nenhum canal ativo.</p>' : '';
    friends.forEach(f => {
        const div = document.createElement('div');
        div.className = 'player-item';
        div.innerHTML = `<span>${f.nickname} <span class="post-level">LVL ${f.level}</span></span>
        <button style="padding:3px 8px; background:#111; border:1px solid var(--border-color);" onclick="openPrivateChat(${f.id}, '${f.nickname}')">Sinal DM</button>`;
        container.appendChild(div);
    });
}

async function openPrivateChat(friendId, friendName) {
    const me = await fetch('/api/me').then(r => r.json());
    activeChatFriendId = friendId;
    document.getElementById('dm-title').innerText = `SINAL PRIVADO COM [${friendName.toUpperCase()}]`;
    document.getElementById('dm-panel').style.display = 'block';
    renderChatMessages(friendId, me.id);
    
    clearInterval(window.chatInterval);
    window.chatInterval = setInterval(() => renderChatMessages(friendId, me.id), 4000);
}

async function renderChatMessages(friendId, myId) {
    if(activeChatFriendId !== friendId) return;
    const msgs = await fetch(`/api/messages/${friendId}`).then(r => r.json());
    const container = document.getElementById('chat-messages-container');
    container.innerHTML = '';
    msgs.forEach(m => {
        const div = document.createElement('div');
        div.className = 'msg-line';
        const label = m.sender_id === myId ? '<span class="sender me">&lt;Você&gt;:</span>' : '<span class="sender">&lt;Alvo&gt;:</span>';
        div.innerHTML = `${label} <span>${m.content}</span>`;
        container.appendChild(div);
    });
    container.scrollTop = container.scrollHeight;
}

// --- LOGIN & REGISTER ---
if (document.getElementById('login-form')) {
    document.getElementById('login-form').onsubmit = async (e) => {
        e.preventDefault();
        const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: document.getElementById('username').value, password:  document.getElementById('password').value }) });
        if (res.ok) window.location.href = 'index.html'; else alert('Credenciais inválidas.');
    };
}
if (document.getElementById('register-form')) {
    document.getElementById('register-form').onsubmit = async (e) => {
        e.preventDefault();
        const res = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: document.getElementById('username').value, password:  document.getElementById('password').value }) });
        if (res.ok) window.location.href = 'login.html'; else alert('Erro ao registrar.');
    };
}