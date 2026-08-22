const jobs = {};

function createJob(jobId) {
  jobs[jobId] = {
    clients: [],
    paused: false,
    cancelled: false,
    success: 0,
    failed: 0
  };
  return jobs[jobId];
}

function getJob(jobId) {
  return jobs[jobId];
}

function sendLog(jobId, message) {
  const job = jobs[jobId];
  if (!job) return;

  job.clients.forEach(client => {
    client.write(`data: ${JSON.stringify(message)}\n\n`);
  });
}

module.exports = { createJob, getJob, sendLog };
