import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { GraphIcon, NotesIcon, SearchIcon, LinkIcon, TagIcon, ExternalLinkIcon, CloseIcon, PlusIcon } from '../components/Icons';
import { GraphSuggestions } from '../components/GraphSuggestions';
import { GraphViewport } from '../components/GraphViewport';
import './knowledgeGraph.css';

const RELATIONSHIPS = [
  { id: 'explicit', label: 'Note links', color: '#b18cff', count: 'explicit' },
  { id: 'content-mention', label: 'Mentions', color: '#e7ad70', count: 'contentMentions' },
  { id: 'shared-tag', label: 'Shared tags', color: '#55d6bb', count: 'sharedTags' },
  { id: 'shared-resource', label: 'Shared sources', color: '#77a8fa', count: 'sharedResources' }
];
const COLORS = Object.fromEntries(RELATIONSHIPS.map(({ id, color }) => [id, color]));
const MAP_LIMIT = 140;
const EMPTY_GRAPH = { nodes: [], allEdges: [], counts: {} };

function NoteInspector({ node, connections, onSelect, onOpenNote, aiStatus }) {
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!node) return;
    const controller = new AbortController();
    api.getNote(node.id, controller.signal).then(
      ({ note }) => { if (!controller.signal.aborted) setDetail({ id: node.id, note }); },
      error => { if (!controller.signal.aborted) setDetail({ id: node.id, error: error.message }); }
    );
    return () => controller.abort();
  }, [node?.id]);

  const selected = node && detail?.id === node.id ? detail : null;
  return (
    <aside className="graph-inspector" aria-label="Note inspector">
      <div className="graph-inspector-header">
        <h3>Note inspector</h3>
        {node && <button type="button" className="btn btn-ghost btn-sm" aria-label="Clear selected note" onClick={() => onSelect(null)}><CloseIcon size={16} /></button>}
      </div>
      {node ? (
        <div className="graph-inspector-content" key={node.id}>
          <div className="graph-note-emblem"><NotesIcon size={20} /></div>
          <h2>{node.title}</h2>
          <div className="graph-tags">{node.tags.map(tag => <span className="tag-badge" key={tag}>#{tag}</span>)}</div>
          <p className="graph-preview">{selected?.error || (selected ? selected.note.content?.trim().slice(0, 220) || 'This note has no body text.' : 'Loading note preview…')}</p>
          <button type="button" className="btn btn-secondary graph-open-note" onClick={() => onOpenNote(node.id)}>
            Open note <ExternalLinkIcon size={14} />
          </button>
          <GraphSuggestions note={node} status={aiStatus} onSelect={onSelect} getSuggestions={api.suggestGraphConnections} />
          <div className="graph-related">
            <h4>Connections <span>{connections.length}</span></h4>
            {connections.length ? connections.map(({ note, edge, reasons }) => (
              <button type="button" key={note.id} className="graph-related-note" onClick={() => onSelect(note.id)}>
                <span className="graph-dot" style={{ '--dot': COLORS[edge.type] }} />
                <span><strong>{note.title}</strong><small>{reasons.map(reason => reason.label).join(' · ')}</small></span>
                <span aria-hidden="true">›</span>
              </button>
            )) : <p>No connections under the current filters.</p>}
          </div>
        </div>
      ) : (
        <div className="graph-inspector-empty">
          <div className="graph-note-emblem"><NotesIcon size={22} /></div>
          <h4>Explore a note</h4>
          <p>Select a note to preview it and see what connects it to the rest of your vault.</p>
        </div>
      )}
    </aside>
  );
}

export function KnowledgeGraphPage({ onOpenNote, onNewNote, refreshTrigger, selection, onSelect }) {
  const { user, token } = useAuth();
  const sharedTags = user?.preferences?.graphShowSharedTags !== false;
  const [filters, setFilters] = useState(() => ({
    explicit: true, 'content-mention': true, 'shared-tag': sharedTags, 'shared-resource': sharedTags
  }));
  const [graph, setGraph] = useState(EMPTY_GRAPH);
  const [status, setStatus] = useState({ loading: true });
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [view, setView] = useState('map');
  const [spatial, setSpatial] = useState(true);
  const [aiStatus, setAiStatus] = useState(token.startsWith('local:') ? 'demo' : 'loading');

  useEffect(() => {
    if (token.startsWith('local:')) return;
    const controller = new AbortController();
    api.getAiStatus(controller.signal).then(
      result => { if (!controller.signal.aborted) setAiStatus(result.status); },
      () => { if (!controller.signal.aborted) setAiStatus('unavailable'); }
    );
    return () => controller.abort();
  }, [token, retry]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ loading: true });
    api.getGraph({ compact: true }, controller.signal).then(
      data => {
        if (controller.signal.aborted) return;
        setGraph(data);
        setStatus({ loading: false });
      },
      error => {
        if (!controller.signal.aborted) setStatus({ error: error.message });
      }
    );
    return () => controller.abort();
  }, [refreshTrigger, retry]);

  const nodeMap = useMemo(() => new Map(graph.nodes.map(node => [node.id, node])), [graph]);
  const term = query.trim().toLowerCase();
  const visibleNodes = useMemo(() => graph.nodes.filter(node =>
    !term || node.title.toLowerCase().includes(term) ||
    node.tags.some(tag => tag.includes(term.replace(/^#/, '')))
  ), [graph, term]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map(node => node.id)), [visibleNodes]);
  const layoutEdges = useMemo(() => graph.allEdges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target)), [graph, visibleIds]);
  const activeEdges = useMemo(() => graph.allEdges.flatMap(edge => {
    const reasons = edge.reasons.filter(reason => filters[reason.type]);
    return reasons.length ? [{ ...edge, type: reasons[0].type, reasons }] : [];
  }), [graph, filters]);
  const visibleEdges = activeEdges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target));
  const connections = selection ? activeEdges
    .filter(edge => edge.source === selection || edge.target === selection)
    .map(edge => ({ edge, reasons: edge.reasons, note: nodeMap.get(edge.source === selection ? edge.target : edge.source) }))
    .sort((a, b) => a.note.title.localeCompare(b.note.title)) : [];
  const crowded = visibleNodes.length > MAP_LIMIT;
  const tags = new Set(graph.nodes.flatMap(node => node.tags));
  const presentList = view === 'list' || crowded;
  const chosen = nodeMap.get(selection);

  function selectNote(id) {
    if (id && !visibleIds.has(id)) setQuery('');
    onSelect(id);
  }

  return (
    <section className="knowledge-page" id="knowledge-graph-page">
      <div className="graph-heading">
        <div>
          <h2>Explore your vault</h2>
          <p>Follow the connections between your notes, topics, and sources.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onNewNote}><PlusIcon size={16} /> New note</button>
      </div>

      {!status.loading && !status.error && graph.nodes.length > 0 && (
        <div className="graph-metrics">
          {[
            { label: 'Notes', value: graph.nodes.length, Icon: NotesIcon, tone: 'violet' },
            { label: 'Visible connections', value: visibleEdges.length, Icon: LinkIcon, tone: 'mint' },
            { label: 'Tags', value: tags.size, Icon: TagIcon, tone: 'amber' }
          ].map(({ label, value, Icon, tone }) => (
            <div className="graph-metric" key={label}><span className={`metric-icon ${tone}`}><Icon size={18} /></span>
              <span><strong>{value}</strong><span>{label}</span></span>
            </div>
          ))}
        </div>
      )}

      {status.loading ? <div className="graph-state" role="status"><GraphIcon size={28} /><h3>Loading connections…</h3></div>
        : status.error ? <div className="graph-state" role="alert"><GraphIcon size={28} /><h3>Couldn’t load your graph</h3><p>{status.error}</p><button className="btn btn-secondary" onClick={() => setRetry(value => value + 1)}>Try again</button></div>
        : !graph.nodes.length ? <div className="graph-state"><GraphIcon size={34} /><h3>Your graph starts with a note</h3><p>Add a note, then use tags or links to connect it to others.</p><button className="btn btn-primary" onClick={onNewNote}><PlusIcon size={16} /> Create a note</button></div>
        : <div className="graph-workspace">
          <div className="graph-main">
            <div className="graph-toolbar">
              <label className="graph-search"><SearchIcon size={17} /><input type="search" aria-label="Search graph notes or tags" placeholder="Find notes or tags…" value={query} onChange={event => setQuery(event.target.value)} /></label>
              <div className="graph-view-controls">
                <div className="graph-segment" role="group" aria-label="Graph view">
                  <button type="button" aria-pressed={!presentList} disabled={crowded} onClick={() => setView('map')}><GraphIcon size={15} /> Map</button>
                  <button type="button" aria-pressed={presentList} onClick={() => setView('list')}><NotesIcon size={15} /> List</button>
                </div>
                {!presentList && <button type="button" className="graph-spatial" aria-pressed={spatial} onClick={() => setSpatial(value => !value)}>◇ 3D</button>}
              </div>
            </div>

            <div className="graph-filters" role="group" aria-label="Relationship filters">
              {RELATIONSHIPS.map(rule => (
                <button key={rule.id} type="button" className="graph-filter" aria-pressed={filters[rule.id]}
                  onClick={() => setFilters(current => ({ ...current, [rule.id]: !current[rule.id] }))}>
                  <span className="graph-dot" style={{ '--dot': rule.color }} />{rule.label}
                  <small>{graph.counts[rule.count] || 0}</small>
                </button>
              ))}
            </div>

            {!visibleNodes.length ? <div className="graph-state compact"><SearchIcon size={25} /><h3>No matching notes</h3><button className="btn btn-secondary" onClick={() => setQuery('')}>Clear search</button></div>
              : presentList ? <div className="graph-list">
                {crowded && <p className="graph-list-hint">Search by title or tag to map up to {MAP_LIMIT} notes at a time.</p>}
                {visibleNodes.map(node => (
                  <button key={node.id} className="graph-list-note" type="button" aria-pressed={node.id === selection} onClick={() => selectNote(node.id)}>
                    <NotesIcon size={17} /><span><strong>{node.title}</strong><small>{node.tags.map(tag => '#' + tag).join(' · ')}</small></span><span aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
              : <GraphViewport nodes={visibleNodes} edges={visibleEdges} layoutEdges={layoutEdges} selectedId={visibleIds.has(selection) ? selection : null}
                onSelect={selectNote} spatial={spatial} colors={COLORS} />}
          </div>
          <NoteInspector aiStatus={aiStatus} node={chosen} connections={connections} onSelect={selectNote} onOpenNote={onOpenNote} />
        </div>}
    </section>
  );
}
