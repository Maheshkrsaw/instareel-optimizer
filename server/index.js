const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const path = require('path');
const videoRoutes = require('./routes/videoRoutes');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve optimized videos for in-browser preview
app.use('/outputs', express.static(path.join(__dirname, 'outputs')));

// Connect to MongoDB (graceful fallback if local MongoDB isn't running yet)
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.warn('MongoDB not connected (skipping DB history):', err.message));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'InstaReel Optimizer API is running!' });
});

// Video routes
app.use('/api/videos', videoRoutes);

// Global error handler
app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || 'Something went wrong' });
});

const fs = require('fs');

// Auto-delete temporary videos older than 30 minutes (runs every 15 mins)
const cleanOldFiles = (dirPath, maxAgeMs = 30 * 60 * 1000) => {
  if (!fs.existsSync(dirPath)) return;
  const now = Date.now();
  fs.readdirSync(dirPath).forEach((file) => {
    if (file === '.gitkeep') return;
    const filePath = path.join(dirPath, file);
    const stats = fs.statSync(filePath);
    if (now - stats.mtimeMs > maxAgeMs) {
      fs.unlinkSync(filePath);
    }
  });
};

setInterval(() => {
  cleanOldFiles(path.join(__dirname, 'uploads'));
  cleanOldFiles(path.join(__dirname, 'outputs'));
}, 15 * 60 * 1000);

app.listen(PORT, '0.0.0.0', () => {  console.log(`Server running on http://localhost:${PORT}`);
});