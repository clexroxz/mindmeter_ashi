require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { predictStress } = require('./predictor');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Prediction Endpoint
app.post('/api/predict', async (req, res) => {
  try {
    const studentData = req.body;

    // Simple validation
    if (!studentData || typeof studentData !== 'object') {
      return res.status(400).json({ error: "Invalid request payload." });
    }

    // Call stress predictor engine
    const result = await predictStress(studentData);
    res.json(result);
  } catch (error) {
    console.error("Prediction endpoint error:", error);
    res.status(500).json({ error: "Internal server error occurred during analysis." });
  }
});

// Serve frontend home route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`MindMeter Server is running on: http://localhost:${PORT}`);
  console.log(`Mode: ${process.env.GEMINI_API_KEY ? 'Gemini AI Mode' : 'Local Fallback Mode (No API Key)'}`);
  console.log(`==================================================`);
});
