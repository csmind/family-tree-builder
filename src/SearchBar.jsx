import { useState, useRef, useEffect, useCallback } from 'react';
import { useReactFlow } from '@xyflow/react';

export default function SearchBar({ nodes }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const inputRef = useRef(null);
  const { setCenter } = useReactFlow();

  // Cmd+K / Ctrl+K to open
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen(true);
        setTimeout(() => inputRef.current?.focus(), 100);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
        setQuery('');
        setResults([]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Search
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const q = query.toLowerCase();
    const matches = nodes
      .filter(n => n.data.name?.toLowerCase().includes(q))
      .slice(0, 10);
    setResults(matches);
  }, [query, nodes]);

  const navigateTo = useCallback((node) => {
    setCenter(
      node.position.x + 50,
      node.position.y + 50,
      { zoom: 1.2, duration: 800 }
    );
    setIsOpen(false);
    setQuery('');
    setResults([]);
  }, [setCenter]);

  if (!isOpen) {
    return (
      <button
        onClick={() => { setIsOpen(true); setTimeout(() => inputRef.current?.focus(), 100); }}
        style={{
          position: 'absolute',
          top: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          background: '#1e293b',
          border: '1px solid #334155',
          borderRadius: 8,
          padding: '8px 16px',
          color: '#94a3b8',
          fontSize: 13,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        🔍 بحث... <kbd style={{ background: '#0f172a', padding: '2px 6px', borderRadius: 4, fontSize: 11 }}>⌘K</kbd>
      </button>
    );
  }

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 30,
      background: 'rgba(0,0,0,0.6)',
      display: 'flex',
      justifyContent: 'center',
      paddingTop: 80,
    }} onClick={() => { setIsOpen(false); setQuery(''); }}>
      <div
        style={{
          width: 480,
          maxHeight: 400,
          background: '#1e293b',
          borderRadius: 12,
          border: '1px solid #334155',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          overflow: 'hidden',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #334155' }}>
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="ابحث عن شخص..."
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#e2e8f0',
              fontSize: 16,
              direction: 'rtl',
            }}
          />
        </div>
        {results.length > 0 && (
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            {results.map(node => (
              <button
                key={node.id}
                onClick={() => navigateTo(node)}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid #1e293b22',
                  color: '#e2e8f0',
                  textAlign: 'right',
                  cursor: 'pointer',
                  direction: 'rtl',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 14,
                }}
                onMouseEnter={e => e.target.style.background = '#334155'}
                onMouseLeave={e => e.target.style.background = 'transparent'}
              >
                <span style={{
                  width: 24, height: 24, borderRadius: '50%',
                  background: node.data.gender === 'male' ? '#4A90D9' : '#D94A8C',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, flexShrink: 0,
                }}>
                  {node.data.gender === 'male' ? '♂' : '♀'}
                </span>
                <span>{node.data.name}</span>
                {node.data.dates && (
                  <span style={{ color: '#64748b', fontSize: 12, marginRight: 'auto' }}>
                    {node.data.dates}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        {query && results.length === 0 && (
          <div style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
            لا توجد نتائج
          </div>
        )}
      </div>
    </div>
  );
}
