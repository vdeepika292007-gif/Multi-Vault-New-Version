import bcrypt from 'bcryptjs';
import { buildKnowledgeGraph } from '../../../shared/knowledgeGraph.mjs';

// Client-side localStorage fallback for static deployments (e.g. GitHub Pages)
// when no Express backend is available.

const STORAGE_KEY = 'multivault_local_db_v1';
const DEMO_USER_ID = 'demo-vault-keeper';

function generateId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTag(tag) {
  if (!tag || typeof tag !== 'string') return '';
  return tag.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  for (const t of tags) {
    const norm = normalizeTag(t);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function createInitialDb() {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const note1Id = 'seed-note-welcome';
  const note2Id = 'seed-note-graph';
  const note3Id = 'seed-note-journal';

  return {
    users: [
      {
        _id: DEMO_USER_ID,
        name: 'Vault Keeper',
        email: 'vaultkeeper@multivault.app',
        preferences: {
          theme: 'obsidian',
          defaultSort: 'updatedAt_desc',
          graphShowSharedTags: true
        },
        createdAt: now
      }
    ],
    notes: [
      {
        _id: note1Id,
        userId: DEMO_USER_ID,
        title: 'Welcome to Multi Vault',
        content:
          'Multi Vault is your personal knowledge workspace. Link related ideas using [[Knowledge Graph Overview]] or explicit note links, organize with #tags, and reflect in your [[Daily Journal Workflow]].',
        resourceUrl: '',
        tags: ['getting-started', 'workspace'],
        linkedNoteIds: [note2Id, note3Id],
        createdAt: now,
        updatedAt: now
      },
      {
        _id: note2Id,
        userId: DEMO_USER_ID,
        title: 'Knowledge Graph Overview',
        content:
          'The Knowledge Graph connects notes via explicit links, [[wikilinks]], content title mentions, and shared #workspace tags.',
        resourceUrl: '',
        tags: ['graph', 'workspace'],
        linkedNoteIds: [note1Id],
        createdAt: now,
        updatedAt: now
      },
      {
        _id: note3Id,
        userId: DEMO_USER_ID,
        title: 'Daily Journal Workflow',
        content:
          'Use the Daily Journal to reflect on your day and capture ideas from your reading. The Reading Notes template is a useful starting point.',
        resourceUrl: '',
        tags: ['journal', 'getting-started'],
        linkedNoteIds: [note1Id],
        createdAt: now,
        updatedAt: now
      },
      ...[
        ['seed-note-reading', 'Reading Notes', 'Summarize the main argument and link it to [[Research Methods]].', ['research', 'templates'], '', ['seed-note-research']],
        ['seed-note-research', 'Research Methods', 'Record the question, source, evidence, and open issues for each project.', ['research', 'methods'], 'https://www.zotero.org/support/'],
        ['seed-note-source', 'Source Library', 'Keep references alongside the notes that cite them.', ['references'], 'https://www.zotero.org/support/', ['seed-note-reading']],
        ['seed-note-project', 'Project Ideas', 'Use [[Reading Notes|reading highlights]] to turn observations into experiments.', ['projects', 'research']],
        ['seed-note-weekly', 'Weekly Review', 'Revisit the Daily Journal Workflow and pick one idea to develop.', ['journal', 'templates']],
        ['seed-note-writing', 'Writing Prompts', 'What did I learn? Which questions are still open?', ['templates']]
      ].map(([_id, title, content, tags, resourceUrl = '', linkedNoteIds = []]) => ({
        _id, userId: DEMO_USER_ID, title, content, tags, resourceUrl, linkedNoteIds, createdAt: now, updatedAt: now
      }))
    ],
    journal: [
      {
        _id: 'seed-journal-today',
        userId: DEMO_USER_ID,
        entryDate: today,
        content: 'Initialized Multi Vault workspace and explored the starter notes.',
        linkedNoteIds: [note1Id],
        createdAt: now,
        updatedAt: now
      }
    ]
  };
}

function readDb() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.notes) && Array.isArray(parsed.journal)) {
        return parsed;
      }
    } catch {
      // Preserve the saved vault so it can be recovered.
    }
    throw makeError('The saved browser vault could not be read.', 500);
  }
  const initial = createInitialDb();
  writeDb(initial);
  return initial;
}

function writeDb(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function makeError(message, status = 400, code) {
  const err = new Error(message);
  err.status = status;
  if (code) err.code = code;
  return err;
}

function makeToken(userId) {
  return `local:${userId}`;
}

function getAuthenticatedUser(db, token) {
  if (!token || !token.startsWith('local:')) {
    throw makeError('Authentication required', 401, 'UNAUTHORIZED');
  }
  const userId = token.slice('local:'.length);
  const user = db.users.find((u) => u._id === userId);
  if (!user) {
    throw makeError('Session expired or user not found', 401, 'UNAUTHORIZED');
  }
  return user;
}

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    preferences: user.preferences || {
      theme: 'obsidian',
      defaultSort: 'updatedAt_desc',
      graphShowSharedTags: true
    },
    createdAt: user.createdAt
  };
}

export async function handleLocalRequest(endpoint, options = {}, token = '') {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body || {};
  const [path, queryStr = ''] = endpoint.split('?');
  const query = new URLSearchParams(queryStr);
  const db = readDb();

  if (path === '/auth/demo' && method === 'POST') {
    const user = db.users.find(item => item._id === DEMO_USER_ID);
    return { token: makeToken(user._id), user: publicUser(user) };
  }

  // Auth routes
  if (path === '/auth/register' && method === 'POST') {
    const { name, email, password } = body;
    if (!name || !String(name).trim()) throw makeError('Name is required', 400);
    if (!email || !/^\S+@\S+\.\S+$/.test(String(email).trim())) {
      throw makeError('A valid email address is required', 400);
    }
    if (!password || String(password).length < 6) {
      throw makeError('Password must be at least 6 characters long', 400);
    }
    const normEmail = String(email).trim().toLowerCase();
    const passwordHash = await bcrypt.hash(String(password), 10);
    const currentDb = readDb();
    if (currentDb.users.some((u) => u.email === normEmail)) {
      throw makeError('An account with this email already exists', 409);
    }
    const newUser = {
      _id: generateId(),
      name: String(name).trim(),
      email: normEmail,
      passwordHash,
      preferences: { theme: 'obsidian', defaultSort: 'updatedAt_desc', graphShowSharedTags: true },
      createdAt: new Date().toISOString()
    };
    currentDb.users.push(newUser);
    writeDb(currentDb);
    return { message: 'Account registered successfully', token: makeToken(newUser._id), user: publicUser(newUser) };
  }

  if (path === '/auth/login' && method === 'POST') {
    const { email, password } = body;
    if (!email || !password) throw makeError('Email and password are required', 400);
    const normEmail = String(email).trim().toLowerCase();
    const user = db.users.find(item => item.email === normEmail);
    const matches = user?.passwordHash
      ? await bcrypt.compare(String(password), user.passwordHash)
      : user?.password === String(password);
    if (!matches) throw makeError('Invalid email or password credentials', 401);
    if (user.password) {
      const passwordHash = await bcrypt.hash(String(password), 10);
      const currentDb = readDb();
      const currentUser = currentDb.users.find(item => item._id === user._id);
      if (currentUser?.password === user.password) {
        currentUser.passwordHash = passwordHash;
        delete currentUser.password;
        writeDb(currentDb);
      }
    }
    return { message: 'Logged in successfully', token: makeToken(user._id), user: publicUser(user) };
  }

  if (path === '/auth/logout' && method === 'POST') {
    return { message: 'Logged out successfully' };
  }

  if (path === '/auth/me' && method === 'GET') {
    const user = getAuthenticatedUser(db, token);
    return { user: publicUser(user) };
  }

  const user = getAuthenticatedUser(db, token);

  // Notes routes
  if (path === '/notes' && method === 'GET') {
    const search = (query.get('search') || '').trim().toLowerCase();
    const tag = normalizeTag(query.get('tag') || '');
    const sort = query.get('sort') || 'updatedAt_desc';

    let notes = db.notes.filter((n) => n.userId === user._id);
    if (search) {
      notes = notes.filter(
        (n) =>
          (n.title || '').toLowerCase().includes(search) ||
          (n.content || '').toLowerCase().includes(search) ||
          (n.tags || []).some((t) => t.includes(search))
      );
    }
    if (tag) {
      notes = notes.filter((n) => (n.tags || []).includes(tag));
    }

    notes.sort((a, b) => {
      if (sort === 'updatedAt_asc') return new Date(a.updatedAt) - new Date(b.updatedAt);
      if (sort === 'title_asc') return (a.title || '').localeCompare(b.title || '');
      if (sort === 'title_desc') return (b.title || '').localeCompare(a.title || '');
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });

    return { notes, total: notes.length, filters: { search, tag, sort } };
  }

  if (path === '/notes' && method === 'POST') {
    if (!body.title || !String(body.title).trim()) throw makeError('Note title is required', 400);
    const now = new Date().toISOString();
    const linkedIds = Array.isArray(body.linkedNoteIds) ? body.linkedNoteIds.map(String) : [];
    const newNote = {
      _id: generateId(),
      userId: user._id,
      title: String(body.title).trim(),
      content: body.content || '',
      resourceUrl: (body.resourceUrl || '').trim(),
      tags: normalizeTags(body.tags),
      linkedNoteIds: linkedIds,
      createdAt: now,
      updatedAt: now
    };
    db.notes.push(newNote);
    linkedIds.forEach((tid) => {
      const target = db.notes.find((n) => n._id === tid && n.userId === user._id);
      if (target && !target.linkedNoteIds.includes(newNote._id)) {
        target.linkedNoteIds.push(newNote._id);
      }
    });
    writeDb(db);
    return { message: 'Note created successfully', note: newNote };
  }

  if (path.startsWith('/notes/')) {
    const noteId = path.slice('/notes/'.length);
    const noteIndex = db.notes.findIndex((n) => n._id === noteId && n.userId === user._id);
    if (noteIndex === -1) throw makeError('Note not found or access denied', 404);

    if (method === 'GET') {
      return { note: db.notes[noteIndex] };
    }
    if (method === 'PATCH' || method === 'PUT') {
      if (body.title !== undefined && !String(body.title).trim()) {
        throw makeError('Title cannot be empty', 400);
      }
      const existing = db.notes[noteIndex];
      const updated = {
        ...existing,
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.content !== undefined ? { content: body.content } : {}),
        ...(body.resourceUrl !== undefined ? { resourceUrl: String(body.resourceUrl || '').trim() } : {}),
        ...(body.tags !== undefined ? { tags: normalizeTags(body.tags) } : {}),
        ...(body.linkedNoteIds !== undefined
          ? { linkedNoteIds: Array.isArray(body.linkedNoteIds) ? body.linkedNoteIds.map(String) : [] }
          : {}),
        updatedAt: new Date().toISOString()
      };
      db.notes[noteIndex] = updated;
      writeDb(db);
      return { message: 'Note updated successfully', note: updated };
    }
    if (method === 'DELETE') {
      db.notes.splice(noteIndex, 1);
      db.notes.forEach((n) => {
        if (n.userId === user._id && Array.isArray(n.linkedNoteIds)) {
          n.linkedNoteIds = n.linkedNoteIds.filter((id) => id !== noteId);
        }
      });
      writeDb(db);
      return { message: 'Note deleted successfully', id: noteId };
    }
  }

  // Tags route
  if (path === '/tags' && method === 'GET') {
    const tagCounts = {};
    db.notes
      .filter((n) => n.userId === user._id)
      .forEach((n) => {
        (n.tags || []).forEach((t) => {
          const norm = normalizeTag(t);
          if (norm) tagCounts[norm] = (tagCounts[norm] || 0) + 1;
        });
      });
    const tags = Object.keys(tagCounts)
      .sort()
      .map((tag) => ({ tag, count: tagCounts[tag] }));
    return { tags, totalTags: tags.length };
  }

  // Journal routes
  if (path === '/journal' && method === 'GET') {
    const date = query.get('date');
    if (date) {
      const entry = db.journal.find((j) => j.userId === user._id && j.entryDate === date);
      return { entry: entry || { entryDate: date, content: '', isNew: true } };
    }
    const history = db.journal
      .filter((j) => j.userId === user._id)
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
      .slice(0, 30);
    return { history, totalEntries: history.length };
  }

  if (path.startsWith('/journal/')) {
    const date = path.slice('/journal/'.length);
    if (method === 'GET') {
      const entry = db.journal.find((j) => j.userId === user._id && j.entryDate === date);
      return { entry: entry || { entryDate: date, content: '', isNew: true } };
    }
    if (method === 'PUT') {
      const now = new Date().toISOString();
      const idx = db.journal.findIndex((j) => j.userId === user._id && j.entryDate === date);
      const linkedNoteIds = Array.isArray(body.linkedNoteIds) ? body.linkedNoteIds : [];
      if (idx !== -1) {
        db.journal[idx] = {
          ...db.journal[idx],
          content: body.content || '',
          linkedNoteIds,
          updatedAt: now
        };
        writeDb(db);
        return { message: 'Journal entry saved successfully', entry: db.journal[idx] };
      }
      const newEntry = {
        _id: generateId(),
        userId: user._id,
        entryDate: date,
        content: body.content || '',
        linkedNoteIds,
        createdAt: now,
        updatedAt: now
      };
      db.journal.push(newEntry);
      writeDb(db);
      return { message: 'Journal entry saved successfully', entry: newEntry };
    }
  }

  // Dashboard & Graph routes
  if (path === '/dashboard' && method === 'GET') {
    const userNotes = db.notes
      .filter((n) => n.userId === user._id)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const userJournal = db.journal.filter((j) => j.userId === user._id);
    const todayStr = new Date().toISOString().slice(0, 10);
    const tagSet = new Set();
    userNotes.forEach((n) => (n.tags || []).forEach((t) => tagSet.add(t)));

    return {
      noteCount: userNotes.length,
      tagCount: tagSet.size,
      journalCount: userJournal.length,
      hasTodayJournal: userJournal.some((j) => j.entryDate === todayStr),
      recentNotes: userNotes.slice(0, 5).map((n) => ({
        _id: n._id,
        title: n.title,
        tags: n.tags || [],
        updatedAt: n.updatedAt,
        contentSnippet: (n.content || '').slice(0, 120)
      }))
    };
  }

  if (path === '/graph' && method === 'GET') {
    const userNotes = db.notes.filter((n) => n.userId === user._id);
    const filters = Object.fromEntries(['explicit', 'contentMentions', 'sharedTags', 'sharedResources']
      .filter(key => query.has(key)).map(key => [key, query.get(key) === 'true']));
    return buildKnowledgeGraph(userNotes, filters, normalizeTags, {
      compact: query.get('compact') === 'true',
      defaultSharedTags: user.preferences?.graphShowSharedTags !== false
    });
  }

  // Settings routes
  if (path === '/settings' && method === 'GET') {
    return { settings: user.preferences };
  }

  if (path === '/settings' && method === 'PATCH') {
    user.preferences = {
      ...user.preferences,
      ...(body.theme !== undefined ? { theme: body.theme } : {}),
      ...(body.defaultSort !== undefined ? { defaultSort: body.defaultSort } : {}),
      ...(body.graphShowSharedTags !== undefined
        ? { graphShowSharedTags: Boolean(body.graphShowSharedTags) }
        : {})
    };
    writeDb(db);
    return { message: 'Settings updated successfully', settings: user.preferences };
  }

  throw makeError(`Endpoint not found: ${method} ${path}`, 404, 'ROUTE_NOT_FOUND');
}
