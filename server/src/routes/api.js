const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { createJob, getJob } = require('../jobStore');
const { runJob, responsesDir } = require('../jobRunner');

const router = express.Router();

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({ dest: uploadsDir, limits: { fileSize: 10 * 1024 * 1024 } });

router.get('/logs/:jobId', (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.status(404).end();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  job.clients.push(res);

  req.on('close', () => {
    job.clients = job.clients.filter(c => c !== res);
  });
});

router.post('/upload', upload.single('jsonFile'), async (req, res) => {
  const endpoint = req.body.endpoint;

  if (!endpoint) {
    return res.status(400).json({ error: 'API endpoint is required' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'A JSON payload file is required' });
  }

  let payloads;
  try {
    const rawData = fs.readFileSync(req.file.path);
    payloads = JSON.parse(rawData);
  } catch (err) {
    return res.status(400).json({ error: 'Uploaded file is not valid JSON' });
  }

  if (!Array.isArray(payloads) || payloads.length === 0) {
    return res.status(400).json({ error: 'JSON file must contain a non-empty array of payloads' });
  }

  const authToken = req.body.authToken;
  const delay = (parseInt(req.body.delay, 10) || 0) * 1000;
  const concurrency = Math.max(1, parseInt(req.body.concurrency, 10) || 3);
  const retries = Math.max(0, parseInt(req.body.retries, 10) || 0);
  const rateLimit = Math.max(0, parseInt(req.body.rateLimit, 10) || 0);

  const jobId = uuidv4();
  createJob(jobId);

  res.json({ jobId });

  runJob(jobId, { payloads, endpoint, authToken, delay, concurrency, retries, rateLimit });
});

router.post('/jobs/:jobId/pause', (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.sendStatus(404);
  job.paused = true;
  res.sendStatus(200);
});

router.post('/jobs/:jobId/resume', (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.sendStatus(404);
  job.paused = false;
  res.sendStatus(200);
});

router.post('/jobs/:jobId/cancel', (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.sendStatus(404);
  job.cancelled = true;
  res.sendStatus(200);
});

router.get('/download/:file', (req, res) => {
  const file = path.join(responsesDir, path.basename(req.params.file));
  res.download(file);
});

module.exports = router;
