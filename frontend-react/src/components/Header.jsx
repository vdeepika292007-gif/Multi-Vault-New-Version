import React from 'react';
import { MenuIcon, SearchIcon, PlusIcon } from './Icons';

export function Header({ title, onOpenSidebar, sidebarOpen, onNewNote, searchQuery, setSearchQuery, onSearchSubmit }) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && onSearchSubmit) {
      onSearchSubmit();
    }
  };

  return (
    <header className="app-header" id="app-header">
      <div className="header-title">
        <button
          id="mobile-menu-toggle"
          className="btn btn-ghost btn-sm"
          onClick={onOpenSidebar}
          aria-label="Open navigation menu"
          aria-expanded={sidebarOpen}
          aria-controls="main-sidebar"
          style={{ padding: 6 }}
        >
          <MenuIcon size={20} />
        </button>
        <h1>{title}</h1>
      </div>

      <div className="header-actions">
        {/* Global Search Bar */}
        <div className="header-search">
          <SearchIcon size={16} color="var(--color-text-muted)" />
          <input
            id="global-search-input"
            type="search"
            aria-label="Search the vault"
            className="input-text"
            placeholder="Search vault..."
            value={searchQuery || ''}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            style={{
              paddingLeft: 34,
              paddingRight: 12,
              height: 36,
              fontSize: 13,
              backgroundColor: 'var(--color-surface-raised)'
            }}
          />
        </div>

        {/* Quick New Note Button */}
        {onNewNote && <button
          id="header-new-note-btn"
          aria-label="New note"
          className="btn btn-primary btn-sm"
          onClick={onNewNote}
        >
          <PlusIcon size={14} />
          <span>New note</span>
        </button>}
      </div>
    </header>
  );
}
