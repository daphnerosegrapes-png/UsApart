// app.js — shared utilities loaded by index.html
// (dashboard.js handles everything on the dashboard page)

// Redirect to dashboard if already logged in
// (server also handles this, but this prevents flash)
fetch('/api/me')
    .then(res => { if (res.ok) window.location.href = '/dashboard'; })
    .catch(() => {}); // not logged in, stay on page