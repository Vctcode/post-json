const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { createObjectCsvWriter } = require('csv-writer');
const { getJob, sendLog } = require('./jobStore');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const responsesDir = path.join(__dirname, '..', 'responses');

function extractBodyMessage(data) {
  if (!data || typeof data !== 'object') return null;
  return data.message || data.error || data.desc || null;
}

function describeError(err) {
  if (err.response) {
    const status = `HTTP ${err.response.status}`;
    const bodyMessage = extractBodyMessage(err.response.data);
    const code = err.response.data?.code;

    if (bodyMessage) return code ? `${status} — ${bodyMessage} (${code})` : `${status} — ${bodyMessage}`;
    return err.response.statusText ? `${status} ${err.response.statusText}` : status;
  }
  return err.message || err.code || 'Unknown error';
}

function extractQuota(headers) {
  if (!headers) return null;

  const remaining = headers['x-ratelimit-remaining'] ?? headers['ratelimit-remaining'];
  const limit = headers['x-ratelimit-limit'] ?? headers['ratelimit-limit'];
  const reset = headers['x-ratelimit-reset'] ?? headers['ratelimit-reset'];

  if (remaining === undefined && limit === undefined) return null;

  return {
    remaining: remaining !== undefined ? Number(remaining) : null,
    limit: limit !== undefined ? Number(limit) : null,
    reset: reset !== undefined ? Number(reset) : null
  };
}

function getRetryDelayMs(err, attempt) {
  const retryAfter = err.response?.headers?.['retry-after'];

  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (!Number.isNaN(seconds)) return seconds * 1000;

    const dateMs = Date.parse(retryAfter);
    if (!Number.isNaN(dateMs)) return Math.max(0, dateMs - Date.now());
  }

  return Math.min(1000 * 2 ** attempt, 30000);
}

async function runJob(jobId, { payloads, endpoint, authToken, delay, concurrency, retries, rateLimit }) {
  const job = getJob(jobId);

  try {
    const headers = {
      AuthToken: authToken,
      'Content-Type': 'application/json'
    };

    const queue = payloads.map((payload, index) => ({ payload, index }));
    const responses = new Array(payloads.length);

    sendLog(jobId, { type: 'log', status: 'info', message: `Starting ${payloads.length} requests` });

    async function worker() {
      while (queue.length && !job.cancelled) {
        if (job.paused) {
          await sleep(1000);
          continue;
        }

        const item = queue.shift();
        if (!item) continue;

        const { payload, index } = item;
        let attempt = 0;
        let success = false;
        let responseData;
        let errorReason;
        let totalLength = payload ? JSON.stringify(payload).length : 0;

        while (attempt <= retries && !success) {
          try {
            const response = await axios.post(endpoint, payload, { headers });

            responseData = response.data;
            success = true;

            job.success++;

            const quota = extractQuota(response.headers);
            if (quota) sendLog(jobId, { type: 'quota', ...quota });
          } catch (err) {
            attempt++;
            errorReason = describeError(err);

            const quota = extractQuota(err.response?.headers);
            if (quota) sendLog(jobId, { type: 'quota', ...quota });

            if (attempt > retries) {
              job.failed++;
              responseData = err.response?.data ?? errorReason;
            } else if (err.response?.status === 429) {
              const waitMs = getRetryDelayMs(err, attempt);
              sendLog(jobId, { type: 'rateLimit', until: Date.now() + waitMs });
              sendLog(jobId, {
                type: 'log',
                status: 'warning',
                message: `Payload ${index + 1}: Rate limited — retrying in ${Math.round(waitMs / 1000)}s (attempt ${attempt}/${retries})`
              });
              await sleep(waitMs);
            }
          }
        }

        responses[index] = { request: payload, response: responseData, success };

        const completed = job.success + job.failed;
        const progress = Math.round((completed / payloads.length) * 100);

        sendLog(jobId, { type: 'progress', progress, success: job.success, failed: job.failed });
        sendLog(jobId, {
          type: 'log',
          status: success ? 'success' : 'failed',
          message: success
            ? `Payload ${index + 1}: Success`
            : `Payload ${index + 1}: Failed — ${errorReason}`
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

    if (job.cancelled) {
      sendLog(jobId, { type: 'log', status: 'info', message: 'Job cancelled by user' });
    }

    fs.mkdirSync(responsesDir, { recursive: true });

    const jsonPath = path.join(responsesDir, `${jobId}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(responses.filter(Boolean), null, 2));

    const csvWriter = createObjectCsvWriter({
      path: path.join(responsesDir, `${jobId}.csv`),
      header: [
        { id: 'success', title: 'SUCCESS' },
        { id: 'request', title: 'REQUEST' },
        { id: 'response', title: 'RESPONSE' }
      ]
    });

    await csvWriter.writeRecords(responses.filter(Boolean));

    sendLog(jobId, { type: 'done', json: `${jobId}.json`, csv: `${jobId}.csv` });
  } catch (err) {
    sendLog(jobId, { type: 'error', message: `Job failed: ${err.message || 'Unknown error'}` });
  }
}

module.exports = { runJob, responsesDir };
