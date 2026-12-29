const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { findNoteById, findNotes, reserveAiRequest } = require('../data/store');
const { chooseCandidates, suggestConnections } = require('../services/graphSuggestions');

const router = express.Router();
const COOLDOWN_MS = 20_000;

function aiStatus(user) {
  if (!process.env.OPENAI_API_KEY?.trim()) return 'not_configured';
  const allowed = (process.env.VAULT_AI_ALLOWED_EMAILS || '').toLowerCase().split(',').map(email => email.trim()).filter(Boolean);
  return allowed.length && !allowed.includes(user.email.toLowerCase()) ? 'restricted' : 'ready';
}

router.use(authenticateToken);

router.get('/status', (req, res) => {
  res.json({ status: aiStatus(req.user) });
});

router.post('/connections', async (req, res, next) => {
  const status = aiStatus(req.user);
  if (status !== 'ready') {
    return res.status(status === 'restricted' ? 403 : 503).json({
      error: status === 'restricted' ? 'AI suggestions are unavailable for this account.' : 'Add an OpenAI API key to the vault server to enable suggestions.',
      code: status === 'restricted' ? 'AI_RESTRICTED' : 'AI_NOT_CONFIGURED'
    });
  }
  const { noteId } = req.body || {};
  if (typeof noteId !== 'string' || !/^[a-f\d]{24}$/i.test(noteId)) {
    return res.status(400).json({ error: 'Select a saved note to get suggestions.' });
  }

  try {
    const note = await findNoteById(req.user.id, noteId);
    if (!note) return res.status(404).json({ error: 'Note not found.' });
    const candidates = chooseCandidates(note, await findNotes(req.user.id, {}));
    if (!candidates.length) return res.json({ suggestions: [] });
    if (!await reserveAiRequest(req.user.id, COOLDOWN_MS)) {
      res.set('Retry-After', String(COOLDOWN_MS / 1000));
      return res.status(429).json({ error: 'Please wait a few seconds before asking for more suggestions.' });
    }

    try {
      return res.json({ suggestions: await suggestConnections(note, candidates) });
    } catch (error) {
      if (error.status === 401 || error.status === 403 || error.status === 404) {
        return res.status(503).json({ error: 'Check the OpenAI key and model configured on the vault server.' });
      }
      if (error.status === 429) {
        const quota = error.type === 'insufficient_quota' || error.code === 'insufficient_quota' ||
          /billing|spend_limit|usage_limit|balance/.test(error.code || '');
        return res.status(503).json(quota
          ? { error: 'OpenAI usage is blocked by billing or a spending limit. Check the API project’s billing settings.', code: 'AI_QUOTA' }
          : { error: 'OpenAI is rate limited. Please try again shortly.', code: 'AI_RATE_LIMITED' });
      }
      return res.status(502).json({ error: 'OpenAI couldn’t complete the suggestions. Try again shortly.' });
    }
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
