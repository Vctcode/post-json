const express = require('express');
const multer = require('multer');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { createObjectCsvWriter } = require('csv-writer');

const app = express();
const port = 3000;

const upload = multer({ dest: 'uploads/', linits: { fileSize: 10 * 1024 * 1024 } });

app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.set('view engine', 'ejs');

const jobs = {};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function sendLog(jobId, message) {
  const job = jobs[jobId];
  if (!job) return;

  job.clients.forEach(client => {
    client.write(`data: ${JSON.stringify(message)}\n\n`);
  });
}

app.get('/', (req, res) => {
  res.render('index');
});

app.get('/logs/:jobId', (req, res) => {
  const { jobId } = req.params;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  if (!jobs[jobId]) return res.end();

  jobs[jobId].clients.push(res);

  req.on('close', () => {
    jobs[jobId].clients = jobs[jobId].clients.filter(c => c !== res);
  });
});

app.post('/upload', upload.single('jsonFile'), async (req, res) => {

  const endpoint = req.body.endpoint;
  const authToken = req.body.authToken;
  const delay = (parseInt(req.body.delay) || 5) * 1000;
  const concurrency = parseInt(req.body.concurrency) || 3;
  const retries = parseInt(req.body.retries) || 2;
  const rateLimit = parseInt(req.body.rateLimit) || 0;

  const jobId = uuidv4();

  jobs[jobId] = {
    clients: [],
    paused: false,
    cancelled: false,
    success: 0,
    failed: 0,
    progress: 0
  };

  res.json({ jobId });

  const filePath = path.join(__dirname, req.file.path);
  const rawData = fs.readFileSync(filePath);
  const payloads = JSON.parse(rawData);

  const headers = {
    'AuthToken': authToken,
    'Content-Type': 'application/json'
  };

  const queue = [...payloads];
  const responses = [];

  sendLog(jobId, { type: "log", message: `Starting ${payloads.length} requests` });

  async function worker() {

    while (queue.length && !jobs[jobId].cancelled) {

      if (jobs[jobId].paused) {
        await sleep(1000);
        continue;
      }

      const payload = queue.shift();
      let attempt = 0;
      let success = false;
      let responseData;

      while (attempt <= retries && !success) {

        try {

          const response = await axios.post(endpoint, payload, { headers });

          responseData = response.data;
          success = true;

          jobs[jobId].success++;

        } catch (err) {

          attempt++;

          if (attempt > retries) {
            jobs[jobId].failed++;
            responseData = err.response?.data || err.message;
          }

        }

      }

      responses.push({
        request: payload,
        response: responseData,
        success
      });

      const completed = jobs[jobId].success + jobs[jobId].failed;
      const progress = Math.round((completed / payloads.length) * 100);

      sendLog(jobId, {
        type: "progress",
        progress,
        success: jobs[jobId].success,
        failed: jobs[jobId].failed
      });

      sendLog(jobId, {
        type: "log",
        message: `Processed ${completed} / ${payloads.length}`
      });

      if (delay) await sleep(delay);
      if (rateLimit) await sleep(1000 / rateLimit);

    }

  }

  await Promise.all(
    Array(concurrency)
      .fill()
      .map(() => worker())
  );

  const responsesDir = path.join(__dirname, 'responses');
  fs.mkdirSync(responsesDir, { recursive: true });

  const jsonPath = path.join(responsesDir, `${jobId}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(responses, null, 2));

  const csvWriter = createObjectCsvWriter({
    path: path.join(responsesDir, `${jobId}.csv`),
    header: [
      { id: 'success', title: 'SUCCESS' },
      { id: 'request', title: 'REQUEST' },
      { id: 'response', title: 'RESPONSE' }
    ]
  });

  await csvWriter.writeRecords(responses);

  sendLog(jobId, {
    type: "done",
    json: `${jobId}.json`,
    csv: `${jobId}.csv`
  });

});

app.post('/pause/:jobId', (req, res) => {
  jobs[req.params.jobId].paused = true;
  res.sendStatus(200);
});

app.post('/resume/:jobId', (req, res) => {
  jobs[req.params.jobId].paused = false;
  res.sendStatus(200);
});

app.post('/cancel/:jobId', (req, res) => {
  jobs[req.params.jobId].cancelled = true;
  res.sendStatus(200);
});

app.get('/download/:file', (req, res) => {
  const file = path.join(__dirname, 'responses', req.params.file);
  res.download(file);
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});