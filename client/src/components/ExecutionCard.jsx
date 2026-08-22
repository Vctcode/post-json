import { useEffect, useState } from 'react';

const STATUS_LABEL = {
  idle: 'Idle',
  uploading: 'Uploading…',
  running: 'Running',
  paused: 'Paused',
  done: 'Completed',
  error: 'Error',
  rateLimited: 'Rate Limited'
};

function useCountdown(untilTimestamp) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!untilTimestamp) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [untilTimestamp]);

  if (!untilTimestamp) return 0;
  return Math.max(0, Math.ceil((untilTimestamp - now) / 1000));
}

export default function ExecutionCard({ status, progress, success, failed, logs, downloads, error, rateLimitedUntil, quota, onPause, onResume, onCancel }) {
  const secondsLeft = useCountdown(rateLimitedUntil);
  const isRateLimited = status === 'running' && secondsLeft > 0;

  const canPause = status === 'running';
  const canResume = status === 'paused';
  const canCancel = status === 'running' || status === 'paused';

  const displayStatus = isRateLimited ? 'rateLimited' : status;

  return (
    <div className="execution-card">
      <div className="status-row">
        <h3 className="section-title">Execution</h3>
        <span className={`status-pill status-${displayStatus}`}>
          {isRateLimited ? `Rate Limited — resuming in ${secondsLeft}s` : (STATUS_LABEL[status] || status)}
        </span>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
        </div>
      )}

      {quota && (quota.remaining !== null || quota.limit !== null) && (
        <div className="quota-banner">
          Target API quota: {quota.remaining ?? '?'}{quota.limit !== null ? ` / ${quota.limit}` : ''} remaining
          {quota.reset !== null ? ` (resets in ${quota.reset}s)` : ''}
        </div>
      )}

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="stats-grid">
        <div className="stat-item">
          <span className="stat-value" style={{ color: 'var(--success)' }}>{success}</span>
          <span className="stat-label">Successful</span>
        </div>
        <div className="stat-item">
          <span className="stat-value" style={{ color: 'var(--error)' }}>{failed}</span>
          <span className="stat-label">Failed</span>
        </div>
      </div>

      <div className="controls">
        <button type="button" className="btn-small" onClick={onPause} disabled={!canPause}>Pause</button>
        <button type="button" className="btn-small" onClick={onResume} disabled={!canResume}>Resume</button>
        <button type="button" className="btn-small" id="cancelBtn" onClick={onCancel} disabled={!canCancel}>Cancel Job</button>
      </div>

      <h3 style={{ fontSize: '1rem', marginTop: 30 }}>Process Logs</h3>
      <div id="logs">
        {logs.length === 0 && <div className="log-empty">No activity yet — start a batch job to see live results here.</div>}
        {logs.map((entry, i) => (
          <div key={i} className={`log-entry log-${entry.status}`}>{entry.message}</div>
        ))}
      </div>

      {downloads && (
        <div id="downloads">
          <h3>Download Results</h3>
          <a href={`/api/download/${downloads.json}`}>JSON</a>{' '}
          <a href={`/api/download/${downloads.csv}`}>CSV</a>
        </div>
      )}
    </div>
  );
}
