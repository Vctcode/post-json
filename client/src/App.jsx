import { useJobStream } from './hooks/useJobStream.js';
import UploadForm from './components/UploadForm.jsx';
import ExecutionCard from './components/ExecutionCard.jsx';

export default function App() {
  const job = useJobStream();

  return (
    <div className="container">
      <h2>Bulk Payload Sender</h2>
      <p className="subtitle">Automated API testing and bulk data ingestion tool.</p>

      <UploadForm onSubmit={job.start} isSubmitting={job.status === 'uploading'} />

      <ExecutionCard
        status={job.status}
        progress={job.progress}
        success={job.success}
        failed={job.failed}
        logs={job.logs}
        downloads={job.downloads}
        error={job.error}
        rateLimitedUntil={job.rateLimitedUntil}
        quota={job.quota}
        onPause={job.pause}
        onResume={job.resume}
        onCancel={job.cancel}
      />
    </div>
  );
}
