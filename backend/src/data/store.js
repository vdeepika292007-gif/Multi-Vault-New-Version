const fs = require('fs');
const crypto = require('crypto');
const { dbState, embeddedFile } = require('../config/db');
const User = require('../models/User');
const Note = require('../models/Note');
const JournalEntry = require('../models/JournalEntry');

function readEmbeddedData() {
  if (!fs.existsSync(embeddedFile)) return { users: [], notes: [], journal: [] };
  return JSON.parse(fs.readFileSync(embeddedFile, 'utf-8'));
}

function writeEmbeddedData(data) {
  const temporaryFile = `${embeddedFile}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(temporaryFile, embeddedFile);
}

function normalizeTag(tag) {
  if (!tag) return '';
  if (typeof tag === 'object' && tag !== null) {
    tag = tag.tag || tag.name || tag.label || tag.value || '';
  }
  if (typeof tag !== 'string') return '';
  return tag.trim().toLowerCase().replace(/^#+/, '');
}

function normalizeTags(tags) {
  if (!tags) return [];
  let rawList = [];
  if (Array.isArray(tags)) {
    rawList = tags;
  } else if (typeof tags === 'string') {
    rawList = tags.split(/[,;\s]+/);
  } else {
    return [];
  }

  const set = new Set();
  rawList.forEach(t => {
    if (!t) return;
    if (typeof t === 'object' && t !== null) {
      t = t.tag || t.name || t.label || t.value || '';
    }
    if (typeof t === 'string') {
      const parts = t.split(/[,;\s]+/);
      parts.forEach(p => {
        const norm = normalizeTag(p);
        if (norm) set.add(norm);
      });
    }
  });
  return Array.from(set);
}

// ---------------- USER OPERATIONS ----------------
async function findUserByEmail(email) {
  const normEmail = (email || '').trim().toLowerCase();
  if (dbState.mode === 'mongodb') {
    return await User.findOne({ email: normEmail });
  }
  const data = readEmbeddedData();
  return data.users.find(u => u.email.toLowerCase() === normEmail) || null;
}

async function findUserById(id) {
  if (dbState.mode === 'mongodb') {
    return await User.findById(id).select('-passwordHash');
  }
  const data = readEmbeddedData();
  const u = data.users.find(u => u._id === id || u.id === id);
  if (!u) return null;
  const { passwordHash, aiNextRequestAt, ...rest } = u;
  return rest;
}

async function createUser({ name, email, passwordHash, preferences }) {
  const normEmail = (email || '').trim().toLowerCase();
  if (dbState.mode === 'mongodb') {
    const user = new User({
      name: name.trim(),
      email: normEmail,
      passwordHash,
      preferences: preferences || {}
    });
    return await user.save();
  }
  const data = readEmbeddedData();
  if (data.users.some(u => u.email.toLowerCase() === normEmail)) {
    const err = new Error('Email is already registered');
    err.code = 11000;
    throw err;
  }
  const newUser = {
    _id: crypto.randomBytes(12).toString('hex'),
    name: name.trim(),
    email: normEmail,
    passwordHash,
    preferences: {
      theme: 'obsidian',
      defaultSort: 'updatedAt_desc',
      graphShowSharedTags: true,
      ...(preferences || {})
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  data.users.push(newUser);
  writeEmbeddedData(data);
  const { passwordHash: _, ...safeUser } = newUser;
  return safeUser;
}

async function updateUserPreferences(userId, preferences) {
  if (dbState.mode === 'mongodb') {
    const user = await User.findById(userId);
    if (!user) return null;
    user.preferences = { ...user.preferences, ...preferences };
    await user.save();
    return user.preferences;
  }
  const data = readEmbeddedData();
  const user = data.users.find(u => u._id === userId || u.id === userId);
  if (!user) return null;
  user.preferences = { ...(user.preferences || {}), ...preferences };
  user.updatedAt = new Date().toISOString();
  writeEmbeddedData(data);
  return user.preferences;
}

async function reserveAiRequest(userId, cooldownMs) {
  const now = Date.now();
  const next = new Date(now + cooldownMs);
  if (dbState.mode === 'mongodb') {
    const result = await User.updateOne(
      { _id: userId, $or: [{ aiNextRequestAt: { $exists: false } }, { aiNextRequestAt: { $lte: new Date(now) } }] },
      { $set: { aiNextRequestAt: next } },
      { timestamps: false }
    );
    return result.modifiedCount === 1;
  }
  const data = readEmbeddedData();
  const user = data.users.find(item => (item._id || item.id) === userId);
  if (!user || Date.parse(user.aiNextRequestAt) > now) return false;
  user.aiNextRequestAt = next.toISOString();
  writeEmbeddedData(data);
  return true;
}

// ---------------- NOTE OPERATIONS ----------------
async function findNotes(userId, { search = '', tag = '', sort = 'updatedAt_desc' }) {
  const normTag = normalizeTag(tag);
  const searchRegex = search.trim();

  if (dbState.mode === 'mongodb') {
    const query = { userId };
    if (normTag) {
      query.tags = normTag;
    }
    if (searchRegex) {
      query.$or = [
        { title: { $regex: searchRegex, $options: 'i' } },
        { content: { $regex: searchRegex, $options: 'i' } }
      ];
    }
    let sortObj = { updatedAt: -1 };
    if (sort === 'updatedAt_asc') sortObj = { updatedAt: 1 };
    else if (sort === 'title_asc') sortObj = { title: 1 };
    else if (sort === 'title_desc') sortObj = { title: -1 };
    else if (sort === 'createdAt_desc') sortObj = { createdAt: -1 };

    return await Note.find(query).sort(sortObj);
  }

  const data = readEmbeddedData();
  let list = data.notes.filter(n => String(n.userId) === String(userId));

  if (normTag) {
    list = list.filter(n => (n.tags || []).includes(normTag));
  }

  if (searchRegex) {
    const q = searchRegex.toLowerCase();
    list = list.filter(n =>
      (n.title && n.title.toLowerCase().includes(q)) ||
      (n.content && n.content.toLowerCase().includes(q))
    );
  }

  list.sort((a, b) => {
    if (sort === 'updatedAt_asc') return new Date(a.updatedAt) - new Date(b.updatedAt);
    if (sort === 'title_asc') return (a.title || '').localeCompare(b.title || '');
    if (sort === 'title_desc') return (b.title || '').localeCompare(a.title || '');
    if (sort === 'createdAt_desc') return new Date(b.createdAt) - new Date(a.createdAt);
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });

  return list;
}

async function findNoteById(userId, noteId) {
  if (dbState.mode === 'mongodb') {
    return await Note.findOne({ _id: noteId, userId });
  }
  const data = readEmbeddedData();
  return data.notes.find(n => (n._id === noteId || n.id === noteId) && String(n.userId) === String(userId)) || null;
}

async function createNote({ userId, title, content = '', resourceUrl = '', tags = [], linkedNoteIds = [] }) {
  const cleanTags = normalizeTags(tags);
  const cleanResourceUrl = (resourceUrl || '').trim();
  const cleanLinkedNoteIds = Array.isArray(linkedNoteIds)
    ? linkedNoteIds.map(id => String(id._id || id.id || id)).filter(Boolean)
    : [];

  if (dbState.mode === 'mongodb') {
    const note = new Note({
      userId,
      title: title.trim(),
      content: content || '',
      resourceUrl: cleanResourceUrl,
      tags: cleanTags,
      linkedNoteIds: cleanLinkedNoteIds
    });
    const saved = await note.save();
    // Maintain bidirectional references for target notes
    if (cleanLinkedNoteIds.length > 0) {
      await Note.updateMany(
        { _id: { $in: cleanLinkedNoteIds }, userId },
        { $addToSet: { linkedNoteIds: saved._id } }
      );
    }
    return saved;
  }

  const data = readEmbeddedData();
  const newNoteId = crypto.randomBytes(12).toString('hex');
  const newNote = {
    _id: newNoteId,
    userId: String(userId),
    title: title.trim(),
    content: content || '',
    resourceUrl: cleanResourceUrl,
    tags: cleanTags,
    linkedNoteIds: cleanLinkedNoteIds,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  data.notes.push(newNote);

  // Maintain bidirectional references in embedded storage
  if (cleanLinkedNoteIds.length > 0) {
    cleanLinkedNoteIds.forEach(targetId => {
      const target = data.notes.find(n => (n._id === targetId || n.id === targetId) && String(n.userId) === String(userId));
      if (target) {
        target.linkedNoteIds = target.linkedNoteIds || [];
        if (!target.linkedNoteIds.includes(newNoteId)) {
          target.linkedNoteIds.push(newNoteId);
        }
      }
    });
  }

  writeEmbeddedData(data);
  return newNote;
}

async function updateNote(userId, noteId, updates) {
  const cleanUpdates = {};
  if (updates.title !== undefined) cleanUpdates.title = updates.title.trim();
  if (updates.content !== undefined) cleanUpdates.content = updates.content;
  if (updates.resourceUrl !== undefined) cleanUpdates.resourceUrl = (updates.resourceUrl || '').trim();
  if (updates.tags !== undefined) cleanUpdates.tags = normalizeTags(updates.tags);
  if (updates.linkedNoteIds !== undefined) {
    cleanUpdates.linkedNoteIds = Array.isArray(updates.linkedNoteIds)
      ? updates.linkedNoteIds.map(id => String(id._id || id.id || id)).filter(Boolean)
      : [];
  }

  if (dbState.mode === 'mongodb') {
    const existing = await Note.findOne({ _id: noteId, userId });
    if (!existing) return null;

    if (cleanUpdates.linkedNoteIds !== undefined) {
      const prevLinked = (existing.linkedNoteIds || []).map(String);
      const newLinked = cleanUpdates.linkedNoteIds;
      const added = newLinked.filter(id => !prevLinked.includes(id));
      const removed = prevLinked.filter(id => !newLinked.includes(id));

      if (added.length > 0) {
        await Note.updateMany(
          { _id: { $in: added }, userId },
          { $addToSet: { linkedNoteIds: noteId } }
        );
      }
      if (removed.length > 0) {
        await Note.updateMany(
          { _id: { $in: removed }, userId },
          { $pull: { linkedNoteIds: noteId } }
        );
      }
    }

    return await Note.findOneAndUpdate(
      { _id: noteId, userId },
      { $set: cleanUpdates },
      { returnDocument: 'after', runValidators: true }
    );
  }

  const data = readEmbeddedData();
  const noteIndex = data.notes.findIndex(n => (n._id === noteId || n.id === noteId) && String(n.userId) === String(userId));
  if (noteIndex === -1) return null;

  if (cleanUpdates.linkedNoteIds !== undefined) {
    const prevLinked = (data.notes[noteIndex].linkedNoteIds || []).map(id => String(id._id || id.id || id));
    const newLinked = cleanUpdates.linkedNoteIds;
    const added = newLinked.filter(id => !prevLinked.includes(id));
    const removed = prevLinked.filter(id => !newLinked.includes(id));

    added.forEach(targetId => {
      const target = data.notes.find(n => (n._id === targetId || n.id === targetId) && String(n.userId) === String(userId));
      if (target) {
        target.linkedNoteIds = target.linkedNoteIds || [];
        if (!target.linkedNoteIds.includes(String(noteId))) {
          target.linkedNoteIds.push(String(noteId));
        }
      }
    });

    removed.forEach(targetId => {
      const target = data.notes.find(n => (n._id === targetId || n.id === targetId) && String(n.userId) === String(userId));
      if (target && target.linkedNoteIds) {
        target.linkedNoteIds = target.linkedNoteIds.filter(id => id !== String(noteId));
      }
    });
  }

  data.notes[noteIndex] = {
    ...data.notes[noteIndex],
    ...cleanUpdates,
    updatedAt: new Date().toISOString()
  };
  writeEmbeddedData(data);
  return data.notes[noteIndex];
}

async function deleteNote(userId, noteId) {
  if (dbState.mode === 'mongodb') {
    await Note.updateMany(
      { userId, linkedNoteIds: noteId },
      { $pull: { linkedNoteIds: noteId } }
    );
    return await Note.findOneAndDelete({ _id: noteId, userId });
  }

  const data = readEmbeddedData();
  const initialLength = data.notes.length;
  data.notes = data.notes.filter(n => !((n._id === noteId || n.id === noteId) && String(n.userId) === String(userId)));
  if (data.notes.length < initialLength) {
    // Clean up references to deleted note in remaining notes
    data.notes.forEach(n => {
      if (n.linkedNoteIds) {
        n.linkedNoteIds = n.linkedNoteIds.filter(id => String(id) !== String(noteId));
      }
    });
    writeEmbeddedData(data);
    return true;
  }
  return false;
}

// ---------------- TAG OPERATIONS ----------------
async function getTags(userId) {
  let notes = [];
  if (dbState.mode === 'mongodb') {
    notes = await Note.find({ userId }).select('tags');
  } else {
    const data = readEmbeddedData();
    notes = data.notes.filter(n => String(n.userId) === String(userId));
  }

  const tagCounts = {};
  notes.forEach(note => {
    (note.tags || []).forEach(tag => {
      const norm = normalizeTag(tag);
      if (norm) {
        tagCounts[norm] = (tagCounts[norm] || 0) + 1;
      }
    });
  });

  return Object.keys(tagCounts)
    .sort()
    .map(tag => ({ tag, count: tagCounts[tag] }));
}

// ---------------- JOURNAL OPERATIONS ----------------
async function getJournalEntry(userId, entryDate) {
  if (dbState.mode === 'mongodb') {
    return await JournalEntry.findOne({ userId, entryDate });
  }
  const data = readEmbeddedData();
  return data.journal.find(j => String(j.userId) === String(userId) && j.entryDate === entryDate) || null;
}

async function getJournalHistory(userId) {
  if (dbState.mode === 'mongodb') {
    return await JournalEntry.find({ userId }).sort({ entryDate: -1 }).limit(30);
  }
  const data = readEmbeddedData();
  const list = data.journal.filter(j => String(j.userId) === String(userId));
  list.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  return list.slice(0, 30);
}

async function upsertJournalEntry(userId, entryDate, content, linkedNoteIds = []) {
  const cleanLinked = Array.isArray(linkedNoteIds) ? linkedNoteIds : [];
  if (dbState.mode === 'mongodb') {
    return await JournalEntry.findOneAndUpdate(
      { userId, entryDate },
      { $set: { content: content || '', linkedNoteIds: cleanLinked } },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }

  const data = readEmbeddedData();
  const index = data.journal.findIndex(j => String(j.userId) === String(userId) && j.entryDate === entryDate);
  const now = new Date().toISOString();

  if (index !== -1) {
    data.journal[index].content = content || '';
    data.journal[index].linkedNoteIds = cleanLinked;
    data.journal[index].updatedAt = now;
    writeEmbeddedData(data);
    return data.journal[index];
  } else {
    const newEntry = {
      _id: crypto.randomBytes(12).toString('hex'),
      userId: String(userId),
      entryDate,
      content: content || '',
      linkedNoteIds: cleanLinked,
      createdAt: now,
      updatedAt: now
    };
    data.journal.push(newEntry);
    writeEmbeddedData(data);
    return newEntry;
  }
}

// ---------------- DASHBOARD METRICS ----------------
async function getDashboardMetrics(userId) {
  let notes = [];
  let journalCount = 0;
  let todayJournal = null;
  const todayStr = new Date().toISOString().slice(0, 10);

  if (dbState.mode === 'mongodb') {
    notes = await Note.find({ userId }).sort({ updatedAt: -1 });
    journalCount = await JournalEntry.countDocuments({ userId });
    todayJournal = await JournalEntry.findOne({ userId, entryDate: todayStr });
  } else {
    const data = readEmbeddedData();
    notes = (data.notes || []).filter(n => String(n.userId) === String(userId));
    notes.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const userJournal = (data.journal || []).filter(j => String(j.userId) === String(userId));
    journalCount = userJournal.length;
    todayJournal = userJournal.find(j => j.entryDate === todayStr) || null;
  }

  const tagSet = new Set();
  notes.forEach(n => {
    (n.tags || []).forEach(t => {
      const norm = normalizeTag(t);
      if (norm) tagSet.add(norm);
    });
  });

  return {
    noteCount: notes.length,
    tagCount: tagSet.size,
    journalCount,
    hasTodayJournal: !!todayJournal,
    recentNotes: notes.slice(0, 5).map(n => ({
      _id: n._id || n.id,
      title: n.title,
      tags: n.tags || [],
      updatedAt: n.updatedAt,
      contentSnippet: (n.content || '').slice(0, 120)
    }))
  };
}

// Helpers for dynamic knowledge graph relationship detection
async function getGraphData(userId, filters = {}, options = {}) {
  const { buildKnowledgeGraph } = await import('../../../shared/knowledgeGraph.mjs');
  let notes;
  let user;
  if (dbState.mode === 'mongodb') {
    [notes, user] = await Promise.all([
      Note.find({ userId }).select('_id title content resourceUrl tags linkedNoteIds createdAt updatedAt').lean(),
      User.findById(userId).select('preferences').lean()
    ]);
  } else {
    const data = readEmbeddedData();
    notes = data.notes.filter(note => String(note.userId) === String(userId));
    user = data.users.find(item => String(item._id || item.id) === String(userId));
  }
  return buildKnowledgeGraph(notes, filters, normalizeTags, {
    ...options,
    defaultSharedTags: user?.preferences?.graphShowSharedTags !== false
  });
}

module.exports = {
  findUserByEmail,
  findUserById,
  reserveAiRequest,
  createUser,
  updateUserPreferences,
  findNotes,
  findNoteById,
  createNote,
  updateNote,
  deleteNote,
  getTags,
  getJournalEntry,
  getJournalHistory,
  upsertJournalEntry,
  getDashboardMetrics,
  getGraphData,
  normalizeTag,
  normalizeTags
};
