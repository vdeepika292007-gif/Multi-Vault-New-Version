import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { JournalIcon, CheckIcon, LinkIcon } from '../components/Icons';
import { ConfirmModal } from '../components/ConfirmModal';

export function JournalPage({ onJournalSaved, onExit, onDirtyChange }) {
  const getTodayDate = () => new Date().toISOString().slice(0, 10);

  const [currentDate, setCurrentDate] = useState(getTodayDate());
  const [content, setContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [linkedNoteIds, setLinkedNoteIds] = useState([]);
  const [initialLinkedNoteIds, setInitialLinkedNoteIds] = useState([]);
  
  const [allNotesList, setAllNotesList] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadedDate, setLoadedDate] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'dirty' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [pendingDate, setPendingDate] = useState(null);
  const isDirty = content !== initialContent ||
    JSON.stringify(linkedNoteIds) !== JSON.stringify(initialLinkedNoteIds);
  const ready = loadedDate === currentDate;

  useEffect(() => {
    let active = true;
    setErrorMessage('');
    Promise.all([api.getJournalEntry(currentDate), api.getJournalHistory(), api.getNotes()])
      .then(([entryRes, histRes, notesRes]) => {
        if (!active) return;
        const entryContent = entryRes.entry?.content || '';
        const entryLinked = entryRes.entry?.linkedNoteIds || [];
        setContent(entryContent);
        setInitialContent(entryContent);
        setLinkedNoteIds(entryLinked);
        setInitialLinkedNoteIds(entryLinked);
        setSaveStatus('saved');
        setHistory(histRes.history || []);
        setAllNotesList(notesRes.notes || []);
        setLoadedDate(currentDate);
      })
      .catch(err => {
        if (active) setErrorMessage(err.message || 'Failed to load journal entry.');
      });
    return () => { active = false; };
  }, [currentDate]);

  useEffect(() => {
    onDirtyChange?.(isDirty && ready);
    if (ready) setSaveStatus(isDirty ? 'dirty' : 'saved');
  }, [isDirty, ready, onDirtyChange]);

  useEffect(() => {
    if (!isDirty || !ready) return;
    const protectEdits = event => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protectEdits);
    return () => window.removeEventListener('beforeunload', protectEdits);
  }, [isDirty, ready]);

  const handleDateChange = (newDate) => {
    if (!newDate || newDate === currentDate || isSaving) return;
    if (isDirty && ready) setPendingDate(newDate);
    else setCurrentDate(newDate);
  };

  const handleStepDay = (delta) => {
    const d = new Date(currentDate + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    handleDateChange(`${yyyy}-${mm}-${dd}`);
  };

  const handleToggleLinkedNote = (noteId) => {
    if (linkedNoteIds.includes(noteId)) {
      setLinkedNoteIds(linkedNoteIds.filter(id => id !== noteId));
    } else {
      setLinkedNoteIds([...linkedNoteIds, noteId]);
    }
  };

  const handleSave = async () => {
    if (isSaving || !ready) return;

    try {
      setIsSaving(true);
      setSaveStatus('saving');
      setErrorMessage('');

      const { entry } = await api.saveJournalEntry(currentDate, content, linkedNoteIds);

      setInitialContent(content);
      setInitialLinkedNoteIds(linkedNoteIds);
      setSaveStatus('saved');
      setIsSaving(false);

      setHistory(items => [entry, ...items.filter(item => item.entryDate !== entry.entryDate)]
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate)));

      // Notify parent to refresh dashboard statistics immediately and show toast
      if (onJournalSaved) {
        onJournalSaved({
          date: currentDate,
          message: 'Journal entry saved successfully.'
        });
      }
    } catch (err) {
      setIsSaving(false);
      setSaveStatus('error');
      // Content preserved intact
      setErrorMessage(err.message || 'Failed to save journal entry. Please retry.');
    }
  };

  const handleExitAttempt = () => {
    if (isDirty && ready) {
      setShowExitConfirm(true);
    } else if (onExit) {
      onExit();
    }
  };

  const formattedDate = new Date(currentDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  const isToday = currentDate === getTodayDate();

  return (
    <div id="journal-page" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Date navigation and Toolbar */}
      <div className="card" style={{
        padding: '16px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 16
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button
            id="journal-prev-day-btn"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleStepDay(-1)}
            title="Previous Day"
          >
            ← Prev
          </button>

          <input
            id="journal-date-picker"
            type="date"
            className="input-text"
            value={currentDate}
            onChange={(e) => handleDateChange(e.target.value)}
            style={{ width: 140, height: 34, padding: '4px 8px', fontSize: 13 }}
          />

          <button
            id="journal-next-day-btn"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleStepDay(1)}
            title="Next Day"
          >
            Next →
          </button>

          {!isToday && (
            <button
              id="journal-jump-today-btn"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleDateChange(getTodayDate())}
              style={{ fontSize: 12, color: 'var(--color-primary-hover)' }}
            >
              Jump to Today
            </button>
          )}
        </div>

        {/* Save status, Done action, & manual save */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span id="journal-save-status" style={{
            fontSize: 12,
            color:
              saveStatus === 'saved' ? 'var(--color-success)' :
              saveStatus === 'saving' ? 'var(--color-warning)' :
              saveStatus === 'dirty' ? 'var(--color-text-muted)' : 'var(--color-danger)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'currentColor' }} />
            {saveStatus === 'saved' && 'Saved'}
            {saveStatus === 'saving' && 'Saving entry...'}
            {saveStatus === 'dirty' && 'Unsaved edits'}
            {saveStatus === 'error' && 'Failed to save'}
          </span>

          {onExit && (
            <button
              id="journal-done-btn"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleExitAttempt}
              title="Return to previous view"
            >
              Done
            </button>
          )}

          <button
            id="journal-save-btn"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSave}
            disabled={isSaving || !ready}
          >
            <CheckIcon size={14} />
            <span>{isSaving ? 'Saving...' : 'Save Entry'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="alert alert-error" id="journal-error-alert" role="alert">
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Journal Layout: Editor + History Drawer */}
      <div className="journal-layout">
        {/* Distraction-free Editor */}
        <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <JournalIcon size={20} color="var(--color-primary)" />
            <h2 style={{ fontSize: 20 }}>{formattedDate}</h2>
          </div>

          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: 0 }}>
            {isToday ? "Today's daily entry. Record your focus, decisions, and personal learnings." : `Journal archive entry for ${currentDate}.`}
          </p>

          <textarea
            id="journal-content-textarea"
            aria-label="Journal entry"
            disabled={!ready || isSaving}
            className="textarea-input"
            placeholder="Write your daily thoughts, milestones, obstacles, and reflections here..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            style={{
              minHeight: 380,
              fontSize: 15,
              lineHeight: 1.6,
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)'
            }}
          />

          {/* Related Notes Connection for Journal Entries */}
          {allNotesList.length > 0 && (
            <div style={{
              marginTop: 10,
              paddingTop: 16,
              borderTop: '1px solid var(--color-border)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <LinkIcon size={15} color="var(--color-primary)" />
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
                  Link to Related Notes (optional)
                </span>
                <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                  ({linkedNoteIds.length} linked)
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 120, overflowY: 'auto' }}>
                {allNotesList.map((note) => {
                  const nid = note._id || note.id;
                  const isLinked = linkedNoteIds.includes(nid);
                  return (
                    <button
                      key={nid}
                      type="button"
                      id={`journal-link-note-${nid}`}
                      className={`btn btn-sm ${isLinked ? 'btn-primary' : 'btn-secondary'}`}
                      disabled={!ready || isSaving}
                      aria-pressed={isLinked}
                      onClick={() => handleToggleLinkedNote(nid)}
                      style={{ fontSize: 12 }}
                    >
                      {isLinked ? '✓ ' : '+ '} {note.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Journal History Sidebar */}
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Recent Entries</span>
            <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontWeight: 400 }}>
              ({history.length})
            </span>
          </h3>

          {history.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>No journal history yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {history.map((h) => {
                const isActive = h.entryDate === currentDate;
                return (
                  <button
                    type="button"
                    key={h.entryDate}
                    id={`journal-history-${h.entryDate}`}
                    disabled={isSaving}
                    onClick={() => handleDateChange(h.entryDate)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: isActive ? 'var(--color-primary-soft)' : 'var(--color-surface-raised)',
                      border: `1px solid ${isActive ? 'rgba(139, 92, 246, 0.4)' : 'var(--color-border)'}`,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{
                      fontWeight: 600,
                      fontSize: 13,
                      color: isActive ? 'var(--color-primary-hover)' : 'var(--color-text)',
                      marginBottom: 2
                    }}>
                      {h.entryDate} {h.entryDate === getTodayDate() ? '(Today)' : ''}
                    </div>
                    <div style={{
                      fontSize: 12,
                      color: 'var(--color-text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {h.content || 'Empty entry'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Discard Unsaved Changes Modal */}
      <ConfirmModal
        isOpen={showExitConfirm || Boolean(pendingDate)}
        title="Unsaved Changes"
        message="Your edits to this journal entry will be lost."
        confirmText="Discard changes"
        cancelText="Keep Editing"
        isDanger={true}
        onConfirm={() => {
          setShowExitConfirm(false);
          if (pendingDate) {
            setCurrentDate(pendingDate);
            setPendingDate(null);
          } else if (onExit) onExit();
        }}
        onCancel={() => { setShowExitConfirm(false); setPendingDate(null); }}
      />
    </div>
  );
}
