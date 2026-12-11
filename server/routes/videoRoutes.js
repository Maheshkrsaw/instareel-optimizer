const express = require('express');
const multer = require('multer');
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const OptimizationJob = require('../models/OptimizationJob');

const router = express.Router();

// In-memory store for tracking active FFmpeg jobs
const activeJobs = new Map();

// Ensure uploads and outputs directories exist on startup (Git doesn't track empty folders)
const uploadsDir = path.join(__dirname, '../uploads');
const outputsDir = path.join(__dirname, '../outputs');
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(outputsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '../uploads'));
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    cb(null, `${Date.now()}-${cleanName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.mp4' || ext === '.mov') {
      cb(null, true);
    } else {
      cb(new Error('Only .mp4 and .mov files are allowed on the server.'));
    }
  },
});

const parseFps = (fpsString) => {
  if (!fpsString) return 0;
  const parts = fpsString.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    return den ? Math.round((num / den) * 100) / 100 : 0;
  }
  return Number(fpsString) || 0;
};

const parseTimemarkToSeconds = (timemark) => {
  if (!timemark) return 0;
  const parts = timemark.split(':');
  if (parts.length !== 3) return 0;
  return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
};

const probeVideo = (filePath) => {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return reject(err);
      const videoStream = metadata.streams.find((s) => s.codec_type === 'video');
      if (!videoStream) return reject(new Error('No video stream found.'));

      const formatBitrate = Number(metadata.format.bit_rate) || 0;
      const streamBitrate = Number(videoStream.bit_rate) || formatBitrate;
      const stats = fs.statSync(filePath);

      resolve({
        duration: Number(metadata.format.duration || 0).toFixed(1),
        width: videoStream.width,
        height: videoStream.height,
        resolution: `${videoStream.width}x${videoStream.height}`,
        bitrateKbps: Math.round(streamBitrate / 1000),
        fps: parseFps(videoStream.r_frame_rate),
        codec: videoStream.codec_name,
        sizeBytes: stats.size,
        sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
      });
    });
  });
};

// POST /api/videos/inspect
router.post('/inspect', upload.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded.' });
  }

  try {
    const specs = await probeVideo(req.file.path);
    res.json({
      fileId: req.file.filename,
      originalName: req.file.originalname,
      specs,
    });
  } catch (err) {
    console.error('FFprobe error:', err);
    res.status(500).json({ error: 'Failed to read video metadata.' });
  }
});

// POST /api/videos/optimize (Starts background FFmpeg job & returns jobId immediately)
router.post('/optimize', async (req, res) => {
  const { fileId, originalName } = req.body;
  if (!fileId) {
    return res.status(400).json({ error: 'Missing fileId.' });
  }

  const safeFileId = path.basename(fileId);
  const inputPath = path.join(__dirname, '../uploads', safeFileId);

  if (!fs.existsSync(inputPath)) {
    return res.status(404).json({ error: 'Uploaded file not found on server.' });
  }

  const outputFileName = `optimized-${safeFileId.replace(/\.(mov|mp4)$/i, '')}.mp4`;
  const outputPath = path.join(__dirname, '../outputs', outputFileName);
  const jobId = `job_${Date.now()}`;

  try {
    const originalSpecs = await probeVideo(inputPath);
    const durationSec = Math.max(Number(originalSpecs.duration), 1);

    const targetTotalKilobits = 18 * 8192;
    const rawVideoBitrate = Math.floor(targetTotalKilobits / durationSec) - 128;
    const targetBitrateKbps = Math.max(3500, Math.min(7500, rawVideoBitrate));

    activeJobs.set(jobId, { status: 'processing', progress: 0, result: null, error: null });

    // Return immediately so the HTTP request never times out
    res.status(202).json({ jobId });

    // Run FFmpeg asynchronously in background
    ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .audioBitrate('128k')
      .outputOptions([
        `-vf scale='min(1080,iw)':-2`,
        '-pix_fmt yuv420p',
        '-preset veryfast', // 2x-3x faster transcoding!
        '-threads 0',       // Use all available CPU cores
        `-b:v ${targetBitrateKbps}k`,
        `-maxrate ${targetBitrateKbps}k`,
        `-bufsize ${targetBitrateKbps * 2}k`,
        '-movflags +faststart',
      ])
      .on('progress', (progress) => {
        const currentSec = parseTimemarkToSeconds(progress.timemark);
        const percent = Math.min(99, Math.max(1, Math.round((currentSec / durationSec) * 100)));
        activeJobs.set(jobId, { status: 'processing', progress: percent, result: null, error: null });
      })
      .on('end', async () => {
        try {
          const optimizedSpecs = await probeVideo(outputPath);
          const savingsPercent = Math.round(
            ((originalSpecs.sizeBytes - optimizedSpecs.sizeBytes) / originalSpecs.sizeBytes) * 100
          );

          if (mongoose.connection.readyState === 1) {
            await OptimizationJob.create({
              originalName: originalName || safeFileId,
              originalSizeMB: Number(originalSpecs.sizeMB),
              optimizedSizeMB: Number(optimizedSpecs.sizeMB),
              originalResolution: originalSpecs.resolution,
              optimizedResolution: optimizedSpecs.resolution,
              originalBitrateKbps: originalSpecs.bitrateKbps,
              optimizedBitrateKbps: optimizedSpecs.bitrateKbps,
              savingsPercent,
            });
          }

          activeJobs.set(jobId, {
            status: 'completed',
            progress: 100,
            error: null,
            result: {
              message: 'Video optimized successfully!',
              outputFileName,
              previewUrl: `/outputs/${outputFileName}`,
              downloadUrl: `/api/videos/download/${outputFileName}`,
              originalSpecs,
              optimizedSpecs,
              savingsPercent,
            },
          });
        } catch (err) {
          activeJobs.set(jobId, {
            status: 'failed',
            progress: 0,
            result: null,
            error: 'Failed to inspect optimized video.',
          });
        }
      })
      .on('error', (err) => {
        console.error('FFmpeg optimization error:', err);
        activeJobs.set(jobId, {
          status: 'failed',
          progress: 0,
          result: null,
          error: 'Video optimization failed.',
        });
      })
      .save(outputPath);
  } catch (err) {
    console.error('Job start error:', err);
    res.status(500).json({ error: 'Could not start optimization job.' });
  }
});

// GET /api/videos/status/:jobId (Frontend polls this for live progress)
router.get('/status/:jobId', (req, res) => {
  const job = activeJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found.' });
  }
  res.json(job);
});

// GET /api/videos/download/:filename
router.get('/download/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(__dirname, '../outputs', safeName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Optimized file not found.' });
  }

  res.download(filePath, safeName);
});

// GET /api/videos/history
router.get('/history', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json([]);
    }
    const jobs = await OptimizationJob.find().sort({ createdAt: -1 }).limit(5);
    res.json(jobs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load history.' });
  }
});

module.exports = router;