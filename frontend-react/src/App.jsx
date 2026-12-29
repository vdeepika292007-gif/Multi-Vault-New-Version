import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotesPage } from './pages/NotesPage';
import { NoteEditorPage } from './pages/NoteEditorPage';
import { JournalPage } from './pages/JournalPage';
import { KnowledgeGraphPage } from './pages/KnowledgeGraphPage';
import { TagsPage } from './pages/TagsPage';
import { SettingsPage } from './pages/SettingsPage';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { ConfirmModal } from './components/ConfirmModal';

export function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--color-bg)',
        color: 'var(--color-text-secondary)',
        fontSize: 16
      }}>
        Initializing Multi Vault workspace...
      </div>
    );
  }

  return user ? <Workspace key={user.id} /> : <AuthPage />;

}

function Workspace() {
  const { logout } = useAuth();

  const [currentTab, setCurrentTab] = useState('dashboard');
  const [graphSelection, setGraphSelection] = useState(null);
  const [unsavedChanges, setUnsavedChanges] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const [showSignOut, setShowSignOut] = useState(false);
  const [editorOrigin, setEditorOrigin] = useState('notes');
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [activeTagFilter, setActiveTagFilter] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [searchVersion, setSearchVersion] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [toast, setToast] = useState(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
  };

  const navigate = (action) => {
    if (unsavedChanges) {
      setPendingNavigation(() => action);
    } else {
      action();
    }
  };

  const handleNewNote = (origin) => {
    if (activeNoteId === 'new' && currentTab === 'note-editor') return;
    navigate(() => {
      const originTab = currentTab === 'note-editor' ? editorOrigin : (origin || currentTab);
      setEditorOrigin(originTab);
      setActiveNoteId('new');
      setCurrentTab('note-editor');
    });
  };

  const handleOpenNote = (id, origin) => {
    const originTab = origin || (currentTab === 'note-editor' ? 'notes' : currentTab);
    setEditorOrigin(originTab);
    setActiveNoteId(id);
    setCurrentTab('note-editor');
  };

  const handleNoteSaved = ({ message = 'Note saved successfully.' }) => {
    setActiveNoteId(null);
    setCurrentTab(editorOrigin);
    setUnsavedChanges(false);
    showToast(message, 'success');
    setRefreshTrigger(prev => prev + 1);
  };

  const handleNoteEditorBack = () => {
    setActiveNoteId(null);
    setUnsavedChanges(false);
    setCurrentTab(editorOrigin);
  };

  const handleJournalSaved = ({ message = 'Journal entry saved successfully.' }) => {
    showToast(message, 'success');
    setRefreshTrigger(prev => prev + 1);
  };

  const handleJournalExit = () => {
    setUnsavedChanges(false);
    setCurrentTab('dashboard');
  };

  const handleSelectTag = (tag) => {
    setSubmittedSearch('');
    setActiveTagFilter(tag);
    setCurrentTab('notes');
  };

  const handleGlobalSearchSubmit = () => navigate(() => {
    setSubmittedSearch(globalSearch);
    setSearchVersion(value => value + 1);
    setActiveTagFilter('');
    setCurrentTab('notes');
  });

  const pageTitles = {
    dashboard: 'Workspace Dashboard',
    notes: 'All Notes',
    'note-editor': activeNoteId === 'new' ? 'New Note' : 'Edit Note',
    journal: 'Daily Journal',
    graph: 'Knowledge Graph',
    tags: 'Tags Overview',
    settings: 'Settings'
  };

  return (
    <div className="app-container" id="app-root-container">
      {/* Global Toast Notification */}
      {toast && (
        <div className="toast-container" id="toast-container" aria-live="polite">
          <div className={`toast toast-${toast.type}`} id="app-toast-alert" role="status">
            <span className="toast-icon" style={{ fontWeight: 700, fontSize: 16 }}>
              {toast.type === 'success' ? '✓' : '⚠'}
            </span>
            <span>{toast.message}</span>
            <button
              className="toast-close-btn"
              onClick={() => setToast(null)}
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(pendingNavigation)}
        title="Discard unsaved changes?"
        message="Your edits will be lost if you leave this page."
        confirmText="Discard changes"
        cancelText="Keep editing"
        isDanger
        onCancel={() => setPendingNavigation(null)}
        onConfirm={() => {
          setPendingNavigation(null);
          setUnsavedChanges(false);
          pendingNavigation?.();
        }}
      />
      <ConfirmModal
        isOpen={showSignOut}
        title="Sign out of Multi Vault?"
        message={unsavedChanges
          ? 'Signing out will discard your unsaved edits.'
          : 'This will end your session on this device.'}
        confirmText={unsavedChanges ? 'Discard and sign out' : 'Sign out'}
        isDanger={unsavedChanges}
        onCancel={() => setShowSignOut(false)}
        onConfirm={() => {
          setShowSignOut(false);
          logout();
        }}
      />
      {isSidebarOpen && <button className="sidebar-backdrop" type="button" onClick={() => setIsSidebarOpen(false)} aria-label="Close navigation overlay" />}
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        setTab={(tab) => navigate(() => {
          setCurrentTab(tab);
          if (tab === 'notes') {
            setActiveTagFilter('');
            setSubmittedSearch('');
            setSearchVersion(value => value + 1);
          }
        })}
        onNewNote={() => handleNewNote(currentTab)}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onSignOut={() => setShowSignOut(true)}
      />

      {/* Main Content Area */}
      <div className="app-main">
        <Header
          title={pageTitles[currentTab] || 'Multi Vault'}
          sidebarOpen={isSidebarOpen}
          onOpenSidebar={() => setIsSidebarOpen(true)}
          onNewNote={currentTab === 'graph' ? null : () => handleNewNote(currentTab)}
          searchQuery={globalSearch}
          setSearchQuery={setGlobalSearch}
          onSearchSubmit={handleGlobalSearchSubmit}
        />

        <main className="page-content" id="page-content-wrapper" key={currentTab}>
          {currentTab === 'dashboard' && (
            <DashboardPage
              onNewNote={(orig) => handleNewNote(orig || 'dashboard')}
              onOpenNote={(id, orig) => handleOpenNote(id, orig || 'dashboard')}
              onOpenJournal={() => setCurrentTab('journal')}
              onOpenGraph={() => setCurrentTab('graph')}
              onOpenNotes={() => { setActiveTagFilter(''); setCurrentTab('notes'); }}
              onOpenTags={() => setCurrentTab('tags')}
              refreshTrigger={refreshTrigger}
            />
          )}

          {currentTab === 'notes' && (
            <NotesPage
              key={searchVersion}
              onNewNote={(orig) => handleNewNote(orig || 'notes')}
              onOpenNote={(id, orig) => handleOpenNote(id, orig || 'notes')}
              onNoteDeleted={() => {
                setRefreshTrigger(prev => prev + 1);
                showToast('Note deleted successfully', 'success');
              }}
              initialTag={activeTagFilter}
              initialSearch={submittedSearch}
              refreshTrigger={refreshTrigger}
            />
          )}

          {currentTab === 'note-editor' && (
            <NoteEditorPage
              key={activeNoteId}
              noteId={activeNoteId}
              onDirtyChange={setUnsavedChanges}
              onBack={handleNoteEditorBack}
              onNoteSaved={handleNoteSaved}
            />
          )}

          {currentTab === 'journal' && (
            <JournalPage
              onJournalSaved={handleJournalSaved}
              onDirtyChange={setUnsavedChanges}
              onExit={handleJournalExit}
            />
          )}

          {currentTab === 'graph' && (
            <KnowledgeGraphPage
              selection={graphSelection}
              onSelect={setGraphSelection}
              onOpenNote={(id) => handleOpenNote(id, 'graph')}
              onNewNote={() => handleNewNote('graph')}
              refreshTrigger={refreshTrigger}
            />
          )}

          {currentTab === 'tags' && (
            <TagsPage
              onSelectTag={handleSelectTag}
              onNewNote={() => handleNewNote('tags')}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsPage onSignOut={() => setShowSignOut(true)} />
          )}

          {/* Fallback to Dashboard to guarantee no blank screen is ever displayed */}
          {!['dashboard', 'notes', 'note-editor', 'journal', 'graph', 'tags', 'settings'].includes(currentTab) && (
            <DashboardPage
              onNewNote={(orig) => handleNewNote(orig || 'dashboard')}
              onOpenNote={(id, orig) => handleOpenNote(id, orig || 'dashboard')}
              onOpenJournal={() => setCurrentTab('journal')}
              onOpenGraph={() => setCurrentTab('graph')}
              onOpenNotes={() => { setActiveTagFilter(''); setCurrentTab('notes'); }}
              onOpenTags={() => setCurrentTab('tags')}
              refreshTrigger={refreshTrigger}
            />
          )}
        </main>
      </div>
    </div>
  );
}
