const COMMON_STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'with', 'from', 'this', 'that', 'have', 'what', 'some', 'note', 'notes', 'tags'
]);

function escapeRegex(string) {
  return string.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');
}

function cleanNoteTitle(title) {
  if (!title || typeof title !== 'string') return '';
  return title
    .replace(/\s+(?:copy\s*(?:title|content|code|note)?|\(?copy\)?)$/i, '')
    .replace(/^[#\s]+/, '')
    .trim();
}

function isMeaningfulTitle(title) {
  if (!title || typeof title !== 'string') return false;
  const clean = cleanNoteTitle(title);
  if (clean.length < 2) return false;
  if (clean.length === 2) {
    // Recognize uppercase acronyms like AI, ML, UI, UX, OS, DB
    return clean === clean.toUpperCase() && !COMMON_STOP_WORDS.has(clean.toLowerCase());
  }
  const words = clean.split(/\s+/);
  if (words.length === 1 && COMMON_STOP_WORDS.has(words[0].toLowerCase())) {
    return false;
  }
  return true;
}

function getTitleCandidates(title) {
  if (!title || typeof title !== 'string') return [];
  const clean = cleanNoteTitle(title);
  if (!clean || !isMeaningfulTitle(clean)) return [];

  const candidates = new Set();
  candidates.add(clean);

  // 1. Strip common qualification suffixes (e.g., "Fundamentals", "Explained", "Basics", "Overview", "Notes")
  const stripped = clean.replace(
    /\s+(?:fundamentals|explained|basics|overview|introduction|guide|notes|tutorial|cheatsheet|handbook|reference|concepts|principles)$/i,
    ''
  ).trim();
  if (stripped && isMeaningfulTitle(stripped) && stripped !== clean) {
    candidates.add(stripped);
  }

  // 2. Subtitle prefix before colon or hyphen (e.g. "Topic: Subtitle" -> "Topic")
  const prefix = clean.split(/[:\-–—]/)[0].trim();
  if (prefix && isMeaningfulTitle(prefix) && prefix !== clean) {
    candidates.add(prefix);
  }

  // 3. Recognized uppercase abbreviations for multi-word titles (e.g. "Artificial Intelligence" -> "AI")
  const words = clean.split(/\s+/).filter(w => !COMMON_STOP_WORDS.has(w.toLowerCase()));
  if (words.length >= 2 && words.length <= 3) {
    const acronym = words.map(w => w[0].toUpperCase()).join('');
    if (acronym.length === 2 && ['AI', 'ML', 'DL', 'NN', 'CV', 'NLP', 'RL', 'OS', 'UI', 'UX', 'DB', 'IP', 'QA'].includes(acronym)) {
      candidates.add(acronym);
    }
  }

  return Array.from(candidates);
}


function prepareNote(note, normalizeTags) {
  const id = String(note._id || note.id);
  const rawTitle = note.title || 'Untitled Note';
  const title = cleanNoteTitle(rawTitle) || rawTitle;
  const content = note.content || '';
  const resourceUrl = (note.resourceUrl || '').trim();
  const tags = normalizeTags(note.tags);
  const links = Array.isArray(note.linkedNoteIds) ? note.linkedNoteIds : [];
  const linkedNoteIds = links.filter(Boolean).map(link => link.toHexString?.() || String(link._id || link.id || link));
  const candidates = getTitleCandidates(rawTitle);
  const wikiLinks = new Set();
  const prose = content.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, target) => {
    wikiLinks.add(target.trim().toLowerCase());
    return ' ';
  });
  return {
    node: { id, title, rawTitle, content, resourceUrl, tags, linkedNoteIds,
      createdAt: note.createdAt, updatedAt: note.updatedAt, linkCount: 0 },
    wikiLinks,
    wikiTargets: [id, rawTitle, title, ...candidates].map(value => value.toLowerCase()),
    linked: new Set(linkedNoteIds),
    tags: new Set(tags),
    prose,
    patterns: candidates.map(value => {
      const acronym = /^[A-Z]{2,4}$/.test(value);
      return [value, new RegExp('(?<![\\p{L}\\p{N}_])' + escapeRegex(value) + '(?![\\p{L}\\p{N}_])', acronym ? 'u' : 'iu')];
    })
  };
}

const connectionRules = [
  { type: 'explicit', label: 'Note links', description: 'Links chosen in the editor or written as [[wikilinks]].' },
  { type: 'content-mention', label: 'Mentions', description: 'A note title or recognized abbreviation appears in another note.' },
  { type: 'shared-tag', label: 'Shared tags', description: 'Notes with at least one tag in common.' },
  { type: 'shared-resource', label: 'Shared sources', description: 'Notes that reference the same URL.' }
];

export function buildKnowledgeGraph(rawNotes, filters, normalizeTags, { compact = false, defaultSharedTags = true } = {}) {
  const activeFilters = {
    explicit: filters.explicit ?? true,
    contentMentions: filters.contentMentions ?? true,
    sharedTags: filters.sharedTags ?? defaultSharedTags,
    sharedResources: filters.sharedResources ?? filters.sharedTags ?? defaultSharedTags
  };
  const enabled = {
    explicit: activeFilters.explicit,
    'content-mention': activeFilters.contentMentions,
    'shared-tag': activeFilters.sharedTags,
    'shared-resource': activeFilters.sharedResources
  };
  const notes = rawNotes.map(note => prepareNote(note, normalizeTags));
  const allEdges = [];
  const counts = { explicit: 0, contentMentions: 0, sharedTags: 0, sharedResources: 0, total: 0 };

  for (let i = 0; i < notes.length; i++) {
    const a = notes[i];
    for (let j = i + 1; j < notes.length; j++) {
      const b = notes[j];
      const reasons = [];
      if (a.linked.has(b.node.id) || b.linked.has(a.node.id)) {
        reasons.push({ type: 'explicit', label: 'Explicit note link' });
      }
      if (b.wikiTargets.some(target => a.wikiLinks.has(target)) ||
          a.wikiTargets.some(target => b.wikiLinks.has(target))) {
        reasons.push({ type: 'explicit', label: 'Wikilink [[cross-reference]]' });
      }
      const mention = b.patterns.find(([, pattern]) => pattern.test(a.prose)) ||
        a.patterns.find(([, pattern]) => pattern.test(b.prose));
      if (mention) reasons.push({ type: 'content-mention', label: `Mentioned "${mention[0]}" in content` });
      const sharedTags = b.node.tags.filter(tag => a.tags.has(tag));
      if (sharedTags.length) {
        reasons.push({ type: 'shared-tag', label: `Shared tags: #${sharedTags.join(', #')}` });
      }
      if (a.node.resourceUrl && a.node.resourceUrl === b.node.resourceUrl) {
        reasons.push({ type: 'shared-resource', label: `Shared reference URL: ${a.node.resourceUrl}` });
      }
      if (!reasons.length) continue;

      const types = [...new Set(reasons.map(reason => reason.type))];
      counts.total++;
      if (types.includes('explicit')) counts.explicit++;
      if (types.includes('content-mention')) counts.contentMentions++;
      if (types.includes('shared-tag')) counts.sharedTags++;
      if (types.includes('shared-resource')) counts.sharedResources++;
      const activeReason = reasons.find(reason => enabled[reason.type]);
      const primary = activeReason || reasons[0];
      const edge = {
        id: JSON.stringify([a.node.id, b.node.id].sort()),
        source: a.node.id, target: b.node.id,
        type: primary.type, types, label: primary.label, sharedTags, reasons,
        visible: Boolean(activeReason)
      };
      if (!compact) edge.allReasons = reasons.map(reason => reason.label);
      allEdges.push(edge);
      if (activeReason) {
        a.node.linkCount++;
        b.node.linkCount++;
      }
    }
  }

  const nodes = notes.map(({ node }) => {
    if (!compact) return node;
    const { id, title, tags, updatedAt, linkCount } = node;
    return { id, title, tags, updatedAt, linkCount };
  });
  const result = { nodes, allEdges, counts, filters: activeFilters, connectionRules };
  if (!compact) result.edges = allEdges.filter(edge => edge.visible);
  return result;
}
