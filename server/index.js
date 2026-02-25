require('dotenv').config();
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI;
const DB = 'chatapp';

let db;

async function connect() {
  const client = await MongoClient.connect(URI);
  db = client.db(DB);
  console.log('MongoDB connected');
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family:sans-serif;padding:2rem;background:#00356b;color:white;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0">
        <div style="text-align:center">
          <h1>Chat API Server</h1>
          <p>Backend is running. Use the React app at <a href="http://localhost:3000" style="color:#ffd700">localhost:3000</a></p>
          <p><a href="/api/status" style="color:#ffd700">Check DB status</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await db.collection('users').countDocuments();
    const sessionsCount = await db.collection('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = String(username).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await db.collection('users').insertOne({
      username: name,
      password: hashed,
      firstName: firstName ? String(firstName).trim() : '',
      lastName: lastName ? String(lastName).trim() : '',
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await db.collection('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({ ok: true, username: name, firstName: user.firstName || '', lastName: user.lastName || '' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await db
      .collection('sessions')
      .find({ username })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      sessions.map((s) => ({
        id: s._id.toString(),
        agent: s.agent || null,
        title: s.title || null,
        createdAt: s.createdAt,
        messageCount: (s.messages || []).length,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const { title } = req.body;
    const result = await db.collection('sessions').insertOne({
      username,
      agent: agent || null,
      title: title || null,
      createdAt: new Date().toISOString(),
      messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    await db.collection('sessions').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { title } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls, csvName, jsonName } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageData && {
        imageData: Array.isArray(imageData) ? imageData : [imageData],
      }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
      ...(csvName && { csvName }),
      ...(jsonName && { jsonName }),
    };
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(session_id) },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const doc = await db
      .collection('sessions')
      .findOne({ _id: new ObjectId(session_id) });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData
        ? Array.isArray(m.imageData)
          ? m.imageData
          : [m.imageData]
        : [];
      return {
        id: `${doc._id}-${i}`,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        images: arr.length
          ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType }))
          : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
        csvName: m.csvName || undefined,
        jsonName: m.jsonName || undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Image generation ─────────────────────────────────────────────────────────

const GEMINI_KEY = process.env.REACT_APP_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';

app.post('/api/generate-image', express.json({ limit: '20mb' }), async (req, res) => {
  const { prompt, anchorImage, anchorMimeType } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt is required' });
  if (!GEMINI_KEY) return res.status(500).json({ error: 'API key not configured' });

  const hasAnchor = !!anchorImage;

  // When anchor image provided → Gemini first (supports reference images)
  // Text-only → Imagen first (faster, higher quality text-to-image)
  const models = hasAnchor
    ? ['gemini-2.0-flash-exp-image-generation', 'imagen-4.0-generate-001']
    : ['imagen-4.0-generate-001', 'gemini-2.0-flash-exp-image-generation'];

  const errors = [];

  for (const model of models) {
    try {
      const isImagen = model.startsWith('imagen');
      const url = isImagen
        ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${GEMINI_KEY}`
        : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`;

      let body;
      if (isImagen) {
        const instance = { prompt };
        if (hasAnchor) instance.image = { bytesBase64Encoded: anchorImage };
        body = { instances: [instance], parameters: { sampleCount: 1 } };
      } else {
        const parts = [{ text: prompt }];
        if (hasAnchor) {
          parts.push({ inlineData: { mimeType: anchorMimeType || 'image/png', data: anchorImage } });
        }
        body = {
          contents: [{ parts }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        };
      }

      console.log(`[Image] Trying ${model} (anchor=${hasAnchor})…`);
      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!apiRes.ok) {
        const errText = await apiRes.text();
        console.log(`[Image] ${model} → ${apiRes.status}: ${errText.slice(0, 150)}`);
        errors.push(`${model}: ${apiRes.status}`);
        continue;
      }

      const data = await apiRes.json();

      if (isImagen) {
        const img = data.predictions?.[0];
        if (img?.bytesBase64Encoded) {
          console.log(`[Image] ${model} → success`);
          return res.json({ imageData: img.bytesBase64Encoded, mimeType: img.mimeType || 'image/png' });
        }
        console.log(`[Image] ${model} → no image in prediction`);
        errors.push(`${model}: no image in response`);
        continue;
      }

      const resParts = data.candidates?.[0]?.content?.parts || [];
      const imagePart = resParts.find((p) => p.inlineData);
      if (imagePart) {
        console.log(`[Image] ${model} → success`);
        return res.json({ imageData: imagePart.inlineData.data, mimeType: imagePart.inlineData.mimeType || 'image/png' });
      }

      console.log(`[Image] ${model} → 200 but no image in response`);
      errors.push(`${model}: no image in response`);
    } catch (err) {
      console.log(`[Image] ${model} → error: ${err.message}`);
      errors.push(`${model}: ${err.message}`);
    }
  }

  res.status(502).json({ error: `All image models failed: ${errors.join('; ')}` });
});

// ── YouTube channel download (SSE) ───────────────────────────────────────────

const { downloadChannel } = require('./youtube');

app.get('/api/youtube/download', async (req, res) => {
  const handle = req.query.handle;
  const maxVideos = Math.min(Math.max(parseInt(req.query.maxVideos) || 10, 1), 100);

  if (!handle) return res.status(400).json({ error: 'handle is required' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await downloadChannel(handle, maxVideos, (progress) => {
      send('progress', progress);
    });
    send('complete', result);
  } catch (err) {
    send('error', { message: err.message });
  }

  res.end();
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
