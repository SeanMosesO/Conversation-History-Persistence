'use client';

import { useEffect, useRef, useState } from 'react';
import { useChat, type Message } from '@ai-sdk/react';

/*
 * Persistence Strategy:
 * (a) Chosen Option: Option A — Client-side persistence using browser localStorage with post-mount useEffect rehydration.
 * (b) Rationale: For MedBridge AI's MVP, localStorage preserves clinical consultation threads across hard refreshes with zero backend latency, zero database infrastructure overhead, and local-first privacy where patient queries remain on the user's device.
 * (c) Trade-off: Unlike Option B (server-side Postgres/KV), conversation history is tied to a single browser and device, cannot be synced across sessions or audited centrally, and is subject to browser storage limits (~5MB).
 */

const STORAGE_KEY = 'medbridge_ai_chat_history_v1';

/**
 * Type guard to validate parsed localStorage payloads before hydrating useChat state.
 * Prevents runtime crashes if storage is manually edited or corrupted.
 */
function isValidMessageArray(data: unknown): data is Message[] {
  if (!Array.isArray(data)) return false;

  return data.every(
    (item): item is Message =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Message).id === 'string' &&
      typeof (item as Message).role === 'string' &&
      (typeof (item as Message).content === 'string' ||
        Array.isArray((item as Message).parts))
  );
}

export default function ChatInterface() {
  const [isHydrated, setIsHydrated] = useState(false);
  const hasLoadedStorage = useRef(false);

  const {
    messages,
    setMessages,
    input,
    handleInputChange,
    handleSubmit,
    status,
  } = useChat({
    api: '/api/chat',
  });

  // 1. Cold-Start & Rehydration Path (runs once on client mount to avoid SSR hydration mismatch)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      // Cold-start path: nothing stored yet
      if (!raw) {
        hasLoadedStorage.current = true;
        setIsHydrated(true);
        return;
      }

      const parsed: unknown = JSON.parse(raw);

      if (isValidMessageArray(parsed)) {
        setMessages(parsed);
      } else {
        console.warn('[MedBridge AI] Corrupted chat history schema detected; resetting storage.');
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (error) {
      // Handles malformed JSON or blocked storage (e.g., strict private browsing modes)
      console.error('[MedBridge AI] Failed to parse stored conversation history:', error);
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage cleanup errors
      }
    } finally {
      hasLoadedStorage.current = true;
      setIsHydrated(true);
    }
  }, [setMessages]);

  // 2. Sync state updates back to localStorage after initial hydration completes
  useEffect(() => {
    if (!hasLoadedStorage.current) return;

    try {
      if (messages.length === 0) {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
      }
    } catch (error) {
      console.error('[MedBridge AI] Failed to persist messages to localStorage:', error);
    }
  }, [messages]);

  const handleClearHistory = () => {
    setMessages([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto p-4">
      <header className="flex items-center justify-between pb-4 border-b">
        <div>
          <h1 className="text-lg font-semibold">MedBridge AI Clinical Assistant</h1>
          <p className="text-xs text-slate-500">
            Session persisted locally in your browser
          </p>
        </div>
        {isHydrated && messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            className="text-xs px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-100"
          >
            Clear Session
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto py-4 space-y-4">
        {!isHydrated ? (
          <p className="text-sm text-slate-400">Restoring session...</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-slate-500">
            No prior consultation history. Ask a clinical workflow or triage question to begin.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`p-3 rounded-lg text-sm ${
                m.role === 'user'
                  ? 'bg-blue-600 text-white ml-auto max-w-[80%]'
                  : 'bg-slate-100 text-slate-900 mr-auto max-w-[85%]'
              }`}
            >
              <span className="block text-[11px] font-semibold uppercase opacity-70 mb-1">
                {m.role === 'user' ? 'Clinician' : 'MedBridge AI'}
              </span>
              <div className="whitespace-pre-wrap">{m.content}</div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="pt-3 border-t flex gap-2">
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Enter clinical query..."
          disabled={status === 'streaming' || status === 'submitted'}
          className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={status === 'streaming' || status === 'submitted' || !input.trim()}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}