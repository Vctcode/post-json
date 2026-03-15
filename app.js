const express = require('express');
const multer = require('multer');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
const port = 3000;

// === Setup storage for file uploads ===
const upload = multer({ dest: 'uploads/' });

// === Middleware ===
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');

// === Routes ===
app.get('/', (req, res) => {
  res.render('index');
});

app.post('/upload', upload.single('jsonFile'), async (req, res) => {
  const endpoint = req.body.endpoint;
  const authToken = req.body.authToken;

  if (!req.file) {
    return res.status(400).send('No file uploaded');
  }

  const filePath = path.join(__dirname, req.file.path);
  console.log(filePath)
  let payloads;

  try {
    const rawData = fs.readFileSync(filePath, 'utf8');
    payloads = JSON.parse(rawData);
    if (!Array.isArray(payloads)) throw new Error('JSON is not an array');
  } catch (err) {
    return res.status(400).send(`Invalid JSON: ${err.message}`);
  }

  const headers = {
    'AuthToken': authToken,
    'Content-Type': 'application/json'
  };

  const responses = [];

  for (let i = 0; i < payloads.length; i++) {
    const payload = payloads[i];
    try {
      const response = await axios.post(endpoint, payload, { headers });
      responses.push({
        index: i,
        request: payload,
        status: response.status,
        response: response.data
      });
    } catch (err) {
      responses.push({
        index: i,
        request: payload,
        error: err.message,
        status: err.response?.status || 'N/A',
        response: err.response?.data || 'No response body'
      });
    }
      await new Promise(resolve => setTimeout(resolve, 7000));
      console.log(`Processed request ${i + 1} of ${payloads.length}`);
  }

  // === Construct the filename based on the count and parent folder ===
  const count = payloads.length;  // Number of requests sent
  const parentFolder = path.basename(path.dirname(req.file.path));
  const filename = `response-${count}${parentFolder}.json`;  

  // Save responses to a file
  // const outputPath = path.join(__dirname, 'responses', `response-${Date.now()}.json`);
  const outputPath = path.join(__dirname, 'responses', filename);
  fs.writeFileSync(outputPath, JSON.stringify(responses, null, 2));

  // res.render('results', { responses, outputFile: path.basename(outputPath) });
  res.render('results', { responses, outputFile: filename });
});

app.get('/download/:filename', (req, res) => {
  const file = path.join(__dirname, 'responses', req.params.filename);
  res.download(file);
});

// === Start server ===
app.listen(port, () => {
  console.log(`App running at http://localhost:${port}`);
});
