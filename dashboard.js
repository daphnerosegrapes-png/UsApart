// ─── UsApart Dashboard ────────────────────────────────────────────────────────
// Talks to the server API — no more localStorage.

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    loadMe();
    loadLetters();
    initMoodPicker();
});

// ─── Load session data from /api/me ───────────────────────────────────────────
async function loadMe() {
    try {
        const res  = await fetch('/api/me');
        if (!res.ok) { window.location.href = '/'; return; } // not logged in
        const data = await res.json();

        setText('p1Name', capitalize(data.partner1 || 'Partner 1'));
        setText('p1City', capitalize(data.city1    || ''));
        setText('p2Name', capitalize(data.partner2 || 'Partner 2'));
        setText('p2City', capitalize(data.city2    || ''));
        setInitial('p1Avatar', data.partner1);
        setInitial('p2Avatar', data.partner2);

        if (data.ann) {
            const anniv = new Date(data.ann);
            const days  = Math.floor((new Date() - anniv) / 86400000);
            setText('daysTogether', days >= 0 ? days.toLocaleString() : '—');
            setText('streakDays',   days >= 0 ? days.toLocaleString() : '?');
            setText('anniversaryDate', anniv.toLocaleDateString('en-US', {
                year: 'numeric', month: 'long', day: 'numeric'
            }));
        }
    } catch (err) {
        console.error('Could not load session:', err);
    }
}

// ─── Letters ──────────────────────────────────────────────────────────────────
async function loadLetters() {
    try {
        const res  = await fetch('/api/letters');
        if (!res.ok) return;
        const data = await res.json();
        renderFeed(data.letters || []);
    } catch (err) {
        console.error('Could not load letters:', err);
    }
}

async function postLetter() {
    const textarea = document.getElementById('letterInput');
    const text = textarea.value.trim();
    if (!text) {
        textarea.focus();
        textarea.style.borderColor = 'var(--pink-500)';
        setTimeout(() => textarea.style.borderColor = '', 1000);
        return;
    }

    const mood    = document.querySelector('.mood-btn.active')?.dataset.mood || '💌';
    const sendBtn = document.querySelector('.send-btn');
    sendBtn.classList.add('loading');

    try {
        const res = await fetch('/api/letters', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ text, mood })
        });

        if (!res.ok) {
            const err = await res.json();
            alert(err.error || 'Could not send letter ♡');
            return;
        }

        textarea.value = '';
        loadLetters(); // refresh feed from server

    } catch (err) {
        console.error('Post letter error:', err);
    } finally {
        sendBtn.classList.remove('loading');
    }
}

async function deleteLetter(id) {
    try {
        await fetch(`/api/letters/${id}`, { method: 'DELETE' });
        loadLetters();
    } catch (err) {
        console.error('Delete error:', err);
    }
}

async function reactTo(id) {
    try {
        const res  = await fetch(`/api/letters/${id}/react`, { method: 'POST' });
        const data = await res.json();
        // Update just the reaction count in place
        const el = document.getElementById(`react-count-${id}`);
        if (el && data.reactions) el.textContent = data.reactions;
    } catch (err) {
        console.error('React error:', err);
    }
}

// ─── Render ───────────────────────────────────────────────────────────────────
function renderFeed(letters) {
    const feed    = document.getElementById('feed');
    const countEl = document.getElementById('feedCount');

    countEl.textContent = `${letters.length} letter${letters.length !== 1 ? 's' : ''}`;

    if (letters.length === 0) {
        feed.innerHTML = `
            <div class="letter-card empty-state">
                <div class="empty-icon">💌</div>
                <p>no letters yet... be the first to write something</p>
            </div>`;
        return;
    }

    feed.innerHTML = letters.map(letterHTML).join('');
}

function letterHTML(l) {
    const partner  = l.partner || 'p1';
    const author   = capitalize(l.author || 'Someone');
    const timeStr  = formatTime(l.created_at);
    const mood     = l.mood || '💌';
    const reactions = l.reactions || 0;

    return `
        <div class="letter-card" id="letter-${l.id}">
            <div class="letter-meta">
                <div class="letter-avatar ${partner}">${author.charAt(0)}</div>
                <span class="letter-name">${escHtml(author)}</span>
                <span class="letter-mood">${mood}</span>
                <span class="letter-time">${timeStr}</span>
            </div>
            <div class="letter-body">${escHtml(l.letter_text)}</div>
            <div class="letter-actions">
                <button class="react-btn" onclick="reactTo(${l.id})" title="Send love">
                    🩷 <span id="react-count-${l.id}">${reactions > 0 ? reactions : ''}</span>
                </button>
                <button class="react-btn" onclick="deleteLetter(${l.id})" title="Delete">🗑</button>
            </div>
        </div>`;
}

// ─── Mood picker ──────────────────────────────────────────────────────────────
function initMoodPicker() {
    document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });
}

// ─── Logout ───────────────────────────────────────────────────────────────────
async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function setText(id, value) {
    const el = document.getElementById(id);
    if (el && value) el.textContent = value;
}

function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

function setInitial(avatarId, name) {
    const el = document.getElementById(avatarId);
    if (!el || !name) return;
    el.textContent = name.charAt(0).toUpperCase();
    el.style.fontSize   = '1.05rem';
    el.style.fontWeight = '700';
}

function formatTime(iso) {
    if (!iso) return '';
    const d    = new Date(iso);
    const diff = Math.floor((new Date() - d) / 1000);
    if (diff < 60)    return 'just now';
    if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function escHtml(str) {
    return (str || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}