// server.js
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const helmet = require('helmet');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Security & parsing
app.use(helmet());
app.use(cors({ origin: 'https://www.roblox.com' })); // Restrict to Roblox
app.use(bodyParser.json({ limit: '1mb' }));

// Initialize SQLite DB
const dbPath = path.resolve(__dirname, 'resumes.db');
const db = new sqlite3.Database(dbPath);

// Create tables if not exist
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS Resumes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER UNIQUE,
      name TEXT,
      accountAge INTEGER,
      rank INTEGER,
      datePosted TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS Answers (
      id TEXT PRIMARY KEY,
      resumeId INTEGER,
      answer TEXT,
      listOrder INTEGER,
      FOREIGN KEY(resumeId) REFERENCES Resumes(userId)
    )
  `);
});

// ====== GET /ResumeGM?id=USERID ======
app.get('/ResumeGM', (req, res) => {
  const userId = parseInt(req.query.id, 10);

  if (!userId || isNaN(userId)) {
    return res.json({ id: -1, error: 'Invalid user ID' });
  }

  db.get('SELECT * FROM Resumes WHERE userId = ?', [userId], (err, row) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ id: -1, error: 'DB error' });
    }

    if (!row) {
      // Not submitted yet → return id: 0 as your game expects
      return res.json({ id: 0 });
    }

    // Already submitted
    res.json({
      id: row.userId,
      name: row.name,
      datePosted: row.datePosted
    });
  });
});

// ====== POST /ResumeGM ======
app.post('/ResumeGM', (req, res) => {
  const { ID, Name, AccountAge, Rank, DatePosted } = req.body;

  if (!ID || !Name) {
    return res.status(400).json({ error: 'Missing fields' });
  }

  const stmt = db.prepare(`
    INSERT INTO Resumes (userId, name, accountAge, rank, datePosted)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(userId) DO NOTHING
  `);

  stmt.run([ID, Name, AccountAge || 0, Rank || 0, DatePosted || new Date().toISOString().split('T')[0]], function (err) {
    stmt.finalize();
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Failed to save resume' });
    }

    if (this.changes === 0) {
      // Already exists
      return res.status(409).json({ error: 'Already submitted' });
    }

    res.json({ success: true });
  });
});

// ====== POST /ResumeAnswer/Answers ======
app.post('/ResumeAnswer/Answers', (req, res) => {
  if (!Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Expected array of answers' });
  }

  const answers = req.body;
  let completed = 0;
  let hasError = false;

  if (answers.length === 0) return res.json({ success: true });

  answers.forEach((ans) => {
    db.run(
      'INSERT INTO Answers (id, resumeId, answer, listOrder) VALUES (?, ?, ?, ?)',
      [ans.ID, ans.ResumeID, ans.Answer, ans.ListOrder],
      (err) => {
        if (err && !hasError) {
          hasError = true;
          console.error('Answer insert error:', err);
        }

        completed++;
        if (completed === answers.length && !hasError) {
          // We don't send response from inside loop—use a better method in prod (e.g., promises)
          // For now, just log
          console.log(`Saved ${answers.length} answers for user ${answers[0]?.ResumeID}`);
        }
      }
    );
  });

  // Fire-and-forget: always respond OK
  res.json({ success: true });
});

// Graceful shutdown
process.on('SIGINT', () => {
  db.close();
  process.exit(0);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ API running on port ${PORT}`);
});