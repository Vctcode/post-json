import { useRef, useState } from 'react';

export default function UploadForm({ onSubmit, isSubmitting }) {
  const formRef = useRef(null);
  const [fileName, setFileName] = useState('');

  const handleSubmit = e => {
    e.preventDefault();
    onSubmit(new FormData(formRef.current));
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit}>
      <div className="form-group full-width">
        <label>API Endpoint</label>
        <input type="url" name="endpoint" placeholder="https://api.example.com/v1/resource" required />
      </div>

      <div className="form-group full-width">
        <label>Authentication Token</label>
        <input type="text" name="authToken" placeholder="Bearer or API Key" />
      </div>

      <div className="form-group">
        <label>Delay (seconds)</label>
        <input type="number" name="delay" defaultValue={5} min="0" />
      </div>

      <div className="form-group">
        <label>Concurrency</label>
        <input type="number" name="concurrency" defaultValue={3} min="1" />
      </div>

      <div className="form-group">
        <label>Retries</label>
        <input type="number" name="retries" defaultValue={2} min="0" />
      </div>

      <div className="form-group">
        <label>Rate Limit (req/s)</label>
        <input type="number" name="rateLimit" defaultValue={0} min="0" />
      </div>

      <div className="form-group full-width">
        <label>Payload File (JSON Array)</label>
        <input
          type="file"
          name="jsonFile"
          accept="application/json"
          required
          onChange={e => setFileName(e.target.files[0]?.name || '')}
        />
        {fileName && <span className="file-name">Selected: {fileName}</span>}
      </div>

      <button type="submit" className="btn-primary" disabled={isSubmitting}>
        {isSubmitting ? 'Starting…' : 'Initialize Batch Job'}
      </button>
    </form>
  );
}
