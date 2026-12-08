# InstaReel Optimizer

A full-stack MERN + FFmpeg web application that prevents Instagram from aggressively re-encoding and blurring high-bitrate 4K Reels by smartly transcoding videos to Instagram's optimal playback specifications.

## Key Features
- **Drag & Drop Upload:** Instant client-side validation (`.mp4`, `.mov`) with local video preview and real-time upload progress tracking.
- **Deep Metadata Inspection:** Uses `ffprobe` to extract resolution, bitrate, FPS, codec, and duration before processing.
- **Smart FFmpeg Transcoding:**
  - Downscales 4K/oversized videos to `1080px` max width without upscaling smaller clips (`scale='min(1080,iw)':-2`).
  - Transcodes to `H.264` (`libx264`) with `yuv420p` pixel format and `AAC 128k` audio.
  - Dynamically calculates target bitrate for a ~18 MB footprint, clamped between `3500k` and `7500k` via VBV rate control (`-maxrate` / `-bufsize`).
  - Applies `-movflags +faststart` for instant progressive web streaming.
- **Before vs. After Comparison:** Displays side-by-side size, resolution, bitrate, and codec metrics with an in-browser preview player and one-click download.
- **Persistence & Auto-Cleanup:** Logs optimization analytics in MongoDB and automatically purges temporary media files every 15 minutes.

## Tech Stack
- **Frontend:** React (Vite), Axios, Lucide Icons, Custom CSS
- **Backend:** Node.js, Express.js, Multer (Disk Streaming), Fluent-FFmpeg (`ffmpeg` + `ffprobe`)
- **Database:** MongoDB & Mongoose

## Local Setup
1. Ensure **Node.js** and **FFmpeg** are installed on your system.
2. Start Backend:
   ```bash
   cd server
   npm install
   npm run dev


Start Frontend:

Bash
cd client
npm install
npm run dev



