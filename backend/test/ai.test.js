require('./configure-test-storage');

const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const mongoose = require('mongoose');
const { app } = require('../src/server');
const { connectDB } = require('../src/config/db');

async function run() {
  await connectDB();
  const api = app.listen(0);
  let received;
  const provider = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received = JSON.parse(Buffer.concat(chunks).toString());
    const { candidates } = JSON.parse(received.input);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      object: 'response',
      status: 'completed',
      output: [{ type: 'message', content: [{
        type: 'output_text',
        text: JSON.stringify({ suggestions: [
          { noteId: candidates[0].noteId, reason: 'Both notes develop the orbital navigation idea.' },
          { noteId: candidates[0].noteId, reason: 'Duplicate result.' },
          { noteId: 'ffffffffffffffffffffffff', reason: 'Unknown result.' }
        ] })
      }] }]
    }));
  });
  provider.listen(0, '127.0.0.1');
  await new Promise(resolve => provider.once('listening', resolve));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${provider.address().port}/v1`;
  process.env.OPENAI_MODEL = 'gpt-5.4-mini';
  delete process.env.OPENAI_API_KEY;
  delete process.env.VAULT_AI_ALLOWED_EMAILS;
  const url = `http://localhost:${api.address().port}/api`;

  async function request(path, { token, body } = {}) {
    const response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: response.status, data: await response.json() };
  }

  try {
    const email = `ai-check-${Date.now()}@example.test`;
    const { data: { token } } = await request('/auth/register', {
      body: { name: 'AI test', email, password: 'IsolatedTestPassword' }
    });
    assert.equal((await request('/ai/status')).status, 401);
    assert.deepEqual(await request('/ai/status', { token }), {
      status: 200, data: { status: 'not_configured' }
    });

    process.env.OPENAI_API_KEY = 'mock-provider-key';
    process.env.VAULT_AI_ALLOWED_EMAILS = 'another@example.test';
    assert.equal((await request('/ai/status', { token })).data.status, 'restricted');
    assert.equal((await request('/ai/connections', { token, body: {} })).status, 403);
    process.env.VAULT_AI_ALLOWED_EMAILS = email;
    assert.equal((await request('/ai/status', { token })).data.status, 'ready');

    const { data: { note: selected } } = await request('/notes', {
      token, body: { title: 'Orbital navigation', content: 'Study paths through a star field.' }
    });
    assert.deepEqual((await request('/ai/connections', { token, body: { noteId: selected._id } })).data, { suggestions: [] });
    assert.equal(received, undefined);

    const { data: { note: related } } = await request('/notes', {
      token, body: { title: 'Star field maps', content: 'Map paths for orbital navigation.' }
    });
    const { data: { token: other } } = await request('/auth/register', {
      body: { name: 'Other vault', email: `other-${email}`, password: 'IsolatedTestPassword' }
    });
    const { data: { note: outside } } = await request('/notes', {
      token: other, body: { title: 'Private other vault', content: 'This must never reach the provider.' }
    });
    assert.equal((await request('/ai/connections', { token, body: { noteId: outside._id } })).status, 404);
    assert.equal(received, undefined);

    const response = await request('/ai/connections', { token, body: { noteId: selected._id } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.data.suggestions, [{
      noteId: related._id, title: related.title, reason: 'Both notes develop the orbital navigation idea.'
    }]);
    assert.equal(received.store, false);
    assert.deepEqual(JSON.parse(received.input).candidates.map(note => note.noteId), [related._id]);
    assert.equal((await request('/ai/connections', { token, body: { noteId: selected._id } })).status, 429);
    console.log('AI suggestions passed configuration, authorization, vault isolation, output validation, and cooldown checks.');
  } finally {
    api.close();
    provider.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
