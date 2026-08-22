import { useCallback, useRef, useState } from 'react';

const initialState = {
  jobId: null,
  status: 'idle', // idle | uploading | running | paused | done | error
  progress: 0,
  success: 0,
  failed: 0,
  logs: [],
  downloads: null,
  error: null,
  rateLimitedUntil: null,
  quota: null
};

export function useJobStream() {
  const [state, setState] = useState(initialState);
  const eventSourceRef = useRef(null);

  const start = useCallback(async formData => {
    eventSourceRef.current?.close();
    setState({ ...initialState, status: 'uploading' });

    let response;
    try {
      response = await fetch('/api/upload', { method: 'POST', body: formData });
    } catch (err) {
      setState(prev => ({ ...prev, status: 'error', error: 'Could not reach the server. Check your connection and try again.' }));
      return;
    }

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      // ignore, handled by response.ok check below
    }

    if (!response.ok) {
      setState(prev => ({ ...prev, status: 'error', error: data?.error || `Upload failed (${response.status})` }));
      return;
    }

    const jobId = data.jobId;
    setState(prev => ({ ...prev, jobId, status: 'running' }));

    const eventSource = new EventSource(`/api/logs/${jobId}`);
    eventSourceRef.current = eventSource;

    eventSource.onmessage = event => {
      const message = JSON.parse(event.data);

      setState(prev => {
        if (message.type === 'log') {
          return { ...prev, logs: [...prev.logs, { status: message.status || 'info', message: message.message }] };
        }
        if (message.type === 'progress') {
          return { ...prev, progress: message.progress, success: message.success, failed: message.failed };
        }
        if (message.type === 'rateLimit') {
          return { ...prev, rateLimitedUntil: message.until };
        }
        if (message.type === 'quota') {
          return { ...prev, quota: { remaining: message.remaining, limit: message.limit, reset: message.reset } };
        }
        if (message.type === 'error') {
          eventSource.close();
          return {
            ...prev,
            status: 'error',
            error: message.message,
            logs: [...prev.logs, { status: 'failed', message: message.message }]
          };
        }
        if (message.type === 'done') {
          eventSource.close();
          return { ...prev, status: 'done', downloads: { json: message.json, csv: message.csv } };
        }
        return prev;
      });
    };

    eventSource.onerror = () => {
      eventSource.close();
      setState(prev => (prev.status === 'running' || prev.status === 'paused'
        ? { ...prev, status: 'error', error: 'Lost connection to the server while the job was running.' }
        : prev));
    };
  }, []);

  const pause = useCallback(async () => {
    if (!state.jobId) return;
    const response = await fetch(`/api/jobs/${state.jobId}/pause`, { method: 'POST' });
    if (response.ok) setState(prev => ({ ...prev, status: 'paused' }));
  }, [state.jobId]);

  const resume = useCallback(async () => {
    if (!state.jobId) return;
    const response = await fetch(`/api/jobs/${state.jobId}/resume`, { method: 'POST' });
    if (response.ok) setState(prev => ({ ...prev, status: 'running' }));
  }, [state.jobId]);

  const cancel = useCallback(async () => {
    if (!state.jobId) return;
    await fetch(`/api/jobs/${state.jobId}/cancel`, { method: 'POST' });
  }, [state.jobId]);

  return { ...state, start, pause, resume, cancel };
}
