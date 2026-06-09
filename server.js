// ═══════════════════════════════════════════════════════════
//  server.js — UsApart
// ═══════════════════════════════════════════════════════════
//
//  INSTALL DEPS — run once in terminal:
//  npm install express-session bcrypt
//
//  RUN DB SETUP QUERY once in psql / SQL Shell:
//
//  CREATE TABLE IF NOT EXISTS couple_spaces (
//    id                  SERIAL PRIMARY KEY,
//    partner1_username   VARCHAR(100) NOT NULL,
//    partner1_city       VARCHAR(100),
//    partner2_username   VARCHAR(100) NOT NULL,
//    partner2_city       VARCHAR(100),
//    anniversary_date    DATE,
//    password_hash       TEXT NOT NULL,
//    created_at          TIMESTAMP DEFAULT NOW()
//  );
//
//  CREATE TABLE IF NOT EXISTS love_letters (
//    id          SERIAL PRIMARY KEY,
//    couple_id   INT REFERENCES couple_spaces(id) ON DELETE CASCADE,
//    author      VARCHAR(100),
//    partner     VARCHAR(10) DEFAULT 'p1',
//    letter_text TEXT NOT NULL,
//    mood        VARCHAR(10) DEFAULT '💌',
//    reactions   INT DEFAULT 0,
//    created_at  TIMESTAMP DEFAULT NOW()
//  );
//
// ═══════════════════════════════════════════════════════════

const express = require('express');
const { Pool } = require('pg');
const path     = require('path');
const bcrypt   = require('bcrypt');
const session  = require('express-session');

const app = express();

// ── Middleware ───────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'usapart-secret-change-this-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,
        maxAge: 1000 * 60 * 60 * 24 * 7  // 7 days
    }
}));

// ── Database ─────────────────────────────────────────────
const pool = new Pool({
    user:     'postgres',
    host:     'localhost',
    database: 'studentdb',
    password: '1234',
    port:     5432,
});

pool.connect()
    .then(() => console.log('✅ Database connected'))
    .catch(err => console.error('❌ Database connection failed:', err.message));

// ── Helpers ───────────────────────────────────────────────
function requireLogin(req, res, next) {
    if (!req.session.coupleId) {
        // API calls get JSON; page requests get a redirect
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Not logged in' });
        }
        return res.redirect('/');
    }
    next();
}

function required(val) {
    return typeof val === 'string' && val.trim().length > 0;
}

// ═══════════════════════════════════════════════════════════
//  ROUTES — Pages
// ═══════════════════════════════════════════════════════════

app.get('/', (req, res) => {
    if (req.session.coupleId) return res.redirect('/dashboard');
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/dashboard', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// ═══════════════════════════════════════════════════════════
//  ROUTES — Auth
// ═══════════════════════════════════════════════════════════

// ── Register ──────────────────────────────────────────────
app.post('/api/register', async (req, res) => {
    try {
        const { p1, c1, p2, c2, ann, pass } = req.body;

        if (!required(p1) || !required(c1) || !required(p2) ||
            !required(c2) || !required(ann) || !required(pass)) {
            return res.status(400).json({ error: 'All fields are required ♡' });
        }
        if (pass.length < 4) {
            return res.status(400).json({ error: 'Password must be at least 4 characters' });
        }

        const exists = await pool.query(
            `SELECT id FROM couple_spaces
             WHERE LOWER(partner1_username)=$1 AND LOWER(partner2_username)=$2`,
            [p1.trim().toLowerCase(), p2.trim().toLowerCase()]
        );
        if (exists.rows.length > 0) {
            return res.status(409).json({ error: 'A space for this couple already exists. Try logging in ♡' });
        }

        const hash = await bcrypt.hash(pass, 10);
        const result = await pool.query(
            `INSERT INTO couple_spaces
                (partner1_username, partner1_city, partner2_username, partner2_city, anniversary_date, password_hash)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id`,
            [p1.trim(), c1.trim(), p2.trim(), c2.trim(), ann, hash]
        );

        req.session.coupleId = result.rows[0].id;
        req.session.partner1 = p1.trim();
        req.session.partner2 = p2.trim();
        req.session.city1    = c1.trim();
        req.session.city2    = c2.trim();
        req.session.ann      = ann;

        res.json({ success: true });

    } catch (err) {
        console.error('Register error:', err.message);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// ── Login ─────────────────────────────────────────────────
app.post('/api/login', async (req, res) => {
    try {
        const { p1, p2, pass } = req.body;

        if (!required(p1) || !required(p2) || !required(pass)) {
            return res.status(400).json({ error: 'All fields are required ♡' });
        }

        const result = await pool.query(
            `SELECT * FROM couple_spaces
             WHERE (LOWER(partner1_username)=$1 AND LOWER(partner2_username)=$2)
                OR (LOWER(partner1_username)=$2 AND LOWER(partner2_username)=$1)`,
            [p1.trim().toLowerCase(), p2.trim().toLowerCase()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'No space found for these names ♡' });
        }

        const couple = result.rows[0];
        const match  = await bcrypt.compare(pass, couple.password_hash);
        if (!match) {
            return res.status(401).json({ error: 'Wrong password ♡' });
        }

        req.session.coupleId = couple.id;
        req.session.partner1 = couple.partner1_username;
        req.session.partner2 = couple.partner2_username;
        req.session.city1    = couple.partner1_city;
        req.session.city2    = couple.partner2_city;
        req.session.ann      = couple.anniversary_date;

        res.json({ success: true });

    } catch (err) {
        console.error('Login error:', err.message);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// ── Logout ────────────────────────────────────────────────
app.post('/api/logout', (req, res) => {
    req.session.destroy(() => res.json({ success: true }));
});

// ── Get session info ──────────────────────────────────────
app.get('/api/me', requireLogin, (req, res) => {
    res.json({
        partner1: req.session.partner1,
        partner2: req.session.partner2,
        city1:    req.session.city1,
        city2:    req.session.city2,
        ann:      req.session.ann,
    });
});

// ═══════════════════════════════════════════════════════════
//  ROUTES — Love Letters
// ═══════════════════════════════════════════════════════════

// ── Post a letter ─────────────────────────────────────────
app.post('/api/letters', requireLogin, async (req, res) => {
    try {
        const { text, mood, author, partner } = req.body;

        if (!required(text)) {
            return res.status(400).json({ error: 'Letter cannot be empty ♡' });
        }

        const result = await pool.query(
            `INSERT INTO love_letters (couple_id, author, partner, letter_text, mood, created_at)
             VALUES ($1, $2, $3, $4, $5, NOW())
             RETURNING *`,
            [
                req.session.coupleId,
                author  || req.session.partner1,
                partner || 'p1',
                text.trim(),
                mood    || '💌'
            ]
        );

        res.json({ success: true, letter: result.rows[0] });

    } catch (err) {
        console.error('Letter save error:', err.message);
        res.status(500).json({ error: 'Could not save letter.' });
    }
});

// ── Get all letters ───────────────────────────────────────
app.get('/api/letters', requireLogin, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM love_letters
             WHERE couple_id = $1
             ORDER BY created_at DESC`,
            [req.session.coupleId]
        );
        res.json({ letters: result.rows });

    } catch (err) {
        console.error('Letter fetch error:', err.message);
        res.status(500).json({ error: 'Could not load letters.' });
    }
});

// ── Delete a letter ───────────────────────────────────────
app.delete('/api/letters/:id', requireLogin, async (req, res) => {
    try {
        const { id } = req.params;

        // Make sure the letter belongs to this couple
        const result = await pool.query(
            `DELETE FROM love_letters
             WHERE id = $1 AND couple_id = $2
             RETURNING id`,
            [id, req.session.coupleId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Letter not found ♡' });
        }

        res.json({ success: true });

    } catch (err) {
        console.error('Letter delete error:', err.message);
        res.status(500).json({ error: 'Could not delete letter.' });
    }
});

// ── React to a letter (increment heart count) ─────────────
app.post('/api/letters/:id/react', requireLogin, async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            `UPDATE love_letters
             SET reactions = reactions + 1
             WHERE id = $1 AND couple_id = $2
             RETURNING reactions`,
            [id, req.session.coupleId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Letter not found ♡' });
        }

        res.json({ success: true, reactions: result.rows[0].reactions });

    } catch (err) {
        console.error('React error:', err.message);
        res.status(500).json({ error: 'Could not save reaction.' });
    }
});

// ═══════════════════════════════════════════════════════════
//  START
// ═══════════════════════════════════════════════════════════
app.listen(3000, () => {
    console.log('💕 UsApart running on http://localhost:3000');
});