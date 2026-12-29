import React, { useEffect, useRef, useState } from 'react';

export function GraphSuggestions({ note, status, onSelect, getSuggestions }) {
  const [result, setResult] = useState({});
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  async function generate() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult({ loading: true });
    try {
      const { suggestions } = await getSuggestions(note.id, controller.signal);
      if (!controller.signal.aborted) setResult({ suggestions });
    } catch (error) {
      if (!controller.signal.aborted) setResult({ error: error.message });
    }
  }

  const message = {
    demo: 'Sign in to a vault account to use AI suggestions.',
    not_configured: 'Add an OpenAI API key on the server to enable suggestions.',
    restricted: 'AI suggestions are unavailable for this account.',
    unavailable: 'The AI service is unavailable. Reload the graph to try again.'
  }[status];

  return (
    <section className="graph-ai" aria-label="AI suggestions">
      <h4><span aria-hidden="true">✧</span> AI suggestions</h4>
      {status === 'ready' ? <>
        <p>OpenAI compares excerpts from this note and up to 12 others in your vault.</p>
        <button type="button" className="btn btn-secondary btn-sm graph-ai-action" onClick={generate} disabled={result.loading}>
          {result.loading ? 'Finding connections…' : 'Suggest connections'}
        </button>
        {result.loading && <span className="graph-ai-progress" role="status" aria-label="Finding connections" />}
        {result.error && <p role="alert" className="graph-ai-error">{result.error}</p>}
        {result.suggestions && <div aria-live="polite">
          {result.suggestions.length ? result.suggestions.map(suggestion => (
            <button type="button" key={suggestion.noteId} className="graph-related-note" onClick={() => onSelect(suggestion.noteId)}>
              <span className="graph-dot" style={{ '--dot': '#cfacf9' }} />
              <span><strong>{suggestion.title}</strong><small>{suggestion.reason}</small></span>
              <span aria-hidden="true">›</span>
            </button>
          )) : <p>No new connections found for this note.</p>}
        </div>}
      </> : <p>{message || 'Checking AI availability…'}</p>}
    </section>
  );
}
