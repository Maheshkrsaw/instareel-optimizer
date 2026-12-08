import { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import {
  UploadCloud,
  Film,
  X,
  Sparkles,
  Activity,
  Download,
  CheckCircle2,
} from 'lucide-react';
import './App.css';

const API_BASE = 'http://localhost:5000';

function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState('');

  const [isInspecting, setIsInspecting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [serverFileId, setServerFileId] = useState('');
  const [originalSpecs, setOriginalSpecs] = useState(null);

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [transcodeProgress, setTranscodeProgress] = useState(0);
  const [optimizedData, setOptimizedData] = useState(null);
  const [history, setHistory] = useState([]);

  const fileInputRef = useRef(null);
  const pollIntervalRef = useRef(null);

  const fetchHistory = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/videos/history`);
      setHistory(res.data);
    } catch {
      // Ignore if MongoDB isn't running
    }
  };

  useEffect(() => {
    fetchHistory();
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  const validateAndSetFile = (file) => {
    setError('');
    if (!file) return;

    const validExtensions = ['.mp4', '.mov'];
    const isValid = validExtensions.some((ext) => file.name.toLowerCase().endsWith(ext));

    if (!isValid) {
      setError('Unsupported format. Please upload an .mp4 or .mov video file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setOriginalSpecs(null);
    setOptimizedData(null);
    setServerFileId('');
    setUploadProgress(0);
    setTranscodeProgress(0);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    validateAndSetFile(e.dataTransfer.files[0]);
  };

  const handleFileChange = (e) => validateAndSetFile(e.target.files[0]);

  const handleRemoveFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    setSelectedFile(null);
    setPreviewUrl('');
    setError('');
    setOriginalSpecs(null);
    setOptimizedData(null);
    setServerFileId('');
    setUploadProgress(0);
    setTranscodeProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleInspectVideo = async () => {
    if (!selectedFile) return;
    setError('');
    setIsInspecting(true);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('video', selectedFile);

    try {
      const res = await axios.post(`${API_BASE}/api/videos/inspect`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(percent);
        },
      });

      setServerFileId(res.data.fileId);
      setOriginalSpecs(res.data.specs);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to inspect video.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleOptimizeVideo = async () => {
    if (!serverFileId) return;
    setError('');
    setIsOptimizing(true);
    setTranscodeProgress(0);

    try {
      const startRes = await axios.post(`${API_BASE}/api/videos/optimize`, {
        fileId: serverFileId,
        originalName: selectedFile?.name,
      });

      const { jobId } = startRes.data;

      // Poll backend every 1 second for live FFmpeg progress
      pollIntervalRef.current = setInterval(async () => {
        try {
          const statusRes = await axios.get(`${API_BASE}/api/videos/status/${jobId}`);
          const job = statusRes.data;

          setTranscodeProgress(job.progress || 0);

          if (job.status === 'completed') {
            clearInterval(pollIntervalRef.current);
            setOptimizedData(job.result);
            setIsOptimizing(false);
            fetchHistory();
          } else if (job.status === 'failed') {
            clearInterval(pollIntervalRef.current);
            setError(job.error || 'Video optimization failed.');
            setIsOptimizing(false);
          }
        } catch {
          clearInterval(pollIntervalRef.current);
          setError('Lost connection while checking optimization progress.');
          setIsOptimizing(false);
        }
      }, 1000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start optimization.');
      setIsOptimizing(false);
    }
  };

  const formatFileSize = (bytes) => (bytes / (1024 * 1024)).toFixed(2) + ' MB';

  const needsOptimization =
    originalSpecs &&
    (originalSpecs.width > 1080 ||
      originalSpecs.bitrateKbps > 7500 ||
      originalSpecs.codec !== 'h264');

  return (
    <div className="app-container">
      <header className="header">
        <div className="badge">
          <Sparkles size={14} /> Smart Instagram Reel Engine
        </div>
        <h1>InstaReel Optimizer</h1>
        <p>
          Stop Instagram from blurring your 4K edits. Compress and transcode your Reels
          to Instagram&apos;s exact sweet-spot bitrate and codec specs.
        </p>
      </header>

      {!selectedFile ? (
        <div
          className={`dropzone ${isDragging ? 'dragging' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current.click()}
        >
          <UploadCloud size={48} className="dropzone-icon" />
          <h3>Drag & drop your Reel video here</h3>
          <p>Supports .MP4 and .MOV files • Click to browse</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp4,.mov,video/mp4,video/quicktime"
            onChange={handleFileChange}
            hidden
          />
        </div>
      ) : (
        <div className="preview-card">
          <div className="file-header">
            <div className="file-meta">
              <Film size={24} color="#dd2a7b" />
              <div>
                <div className="file-name">{selectedFile.name}</div>
                <div className="file-size">Original Size: {formatFileSize(selectedFile.size)}</div>
              </div>
            </div>
            <button
              className="btn-secondary"
              onClick={handleRemoveFile}
              disabled={isInspecting || isOptimizing}
            >
              <X size={16} /> Remove
            </button>
          </div>

          {!optimizedData && <video src={previewUrl} controls className="video-player" />}

          {!originalSpecs && (
            <button
              className="btn-primary"
              onClick={handleInspectVideo}
              disabled={isInspecting}
            >
              <Activity size={18} />
              {isInspecting ? 'Uploading & Inspecting...' : 'Inspect Video Metadata'}
            </button>
          )}

          {isInspecting && (
            <div className="progress-wrapper">
              <div className="progress-label">
                <span>Uploading to FFprobe...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="progress-bar-bg">
                <div className="progress-bar-fill" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}

          {originalSpecs && !optimizedData && (
            <div className="specs-section">
              <div className="specs-title">Original Video Metadata</div>
              <div className="specs-grid">
                <div className="spec-box">
                  <div className="spec-label">Resolution</div>
                  <div className="spec-value">{originalSpecs.resolution}</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Bitrate</div>
                  <div className="spec-value">{originalSpecs.bitrateKbps} kbps</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Frame Rate</div>
                  <div className="spec-value">{originalSpecs.fps} fps</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Codec</div>
                  <div className="spec-value">{originalSpecs.codec.toUpperCase()}</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Duration</div>
                  <div className="spec-value">{originalSpecs.duration}s</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">File Size</div>
                  <div className="spec-value">{originalSpecs.sizeMB} MB</div>
                </div>
              </div>

              {needsOptimization && (
                <div className="warning-banner">
                  Instagram will likely re-encode and blur this video because it exceeds
                  1080px width, 7500 kbps bitrate, or uses a non-H.264 codec.
                </div>
              )}

              <button
                className="btn-primary"
                onClick={handleOptimizeVideo}
                disabled={isOptimizing}
              >
                <Sparkles size={18} />
                {isOptimizing
                  ? `Transcoding with FFmpeg... (${transcodeProgress}%)`
                  : 'Optimize for Instagram Reels'}
              </button>

              {isOptimizing && (
                <div className="progress-wrapper">
                  <div className="progress-label">
                    <span>Encoding H.264 + Smart Bitrate...</span>
                    <span>{transcodeProgress}%</span>
                  </div>
                  <div className="progress-bar-bg">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${transcodeProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {optimizedData && (
            <div className="comparison-section">
              <div className="comparison-header">
                <div className="specs-title" style={{ marginBottom: 0 }}>
                  Before vs. After Comparison
                </div>
                <div className="savings-pill">
                  <CheckCircle2 size={16} />
                  {optimizedData.savingsPercent >= 0
                    ? `${optimizedData.savingsPercent}% Smaller`
                    : 'Optimized for Clarity'}
                </div>
              </div>

              <div className="comparison-grid">
                <div className="compare-card">
                  <h4>Before (Original)</h4>
                  <div className="compare-row">
                    <span>File Size</span>
                    <strong>{optimizedData.originalSpecs.sizeMB} MB</strong>
                  </div>
                  <div className="compare-row">
                    <span>Resolution</span>
                    <strong>{optimizedData.originalSpecs.resolution}</strong>
                  </div>
                  <div className="compare-row">
                    <span>Bitrate</span>
                    <strong>{optimizedData.originalSpecs.bitrateKbps} kbps</strong>
                  </div>
                  <div className="compare-row">
                    <span>Codec</span>
                    <strong>{optimizedData.originalSpecs.codec.toUpperCase()}</strong>
                  </div>
                </div>

                <div className="compare-card optimized">
                  <h4>After (Instagram Ready)</h4>
                  <div className="compare-row">
                    <span>File Size</span>
                    <strong>{optimizedData.optimizedSpecs.sizeMB} MB</strong>
                  </div>
                  <div className="compare-row">
                    <span>Resolution</span>
                    <strong>{optimizedData.optimizedSpecs.resolution}</strong>
                  </div>
                  <div className="compare-row">
                    <span>Bitrate</span>
                    <strong>{optimizedData.optimizedSpecs.bitrateKbps} kbps</strong>
                  </div>
                  <div className="compare-row">
                    <span>Codec</span>
                    <strong>{optimizedData.optimizedSpecs.codec.toUpperCase()}</strong>
                  </div>
                </div>
              </div>

              <div className="specs-title">Optimized Video Preview</div>
              <video
                src={`${API_BASE}${optimizedData.previewUrl}`}
                controls
                className="video-player"
              />

              <a
                href={`${API_BASE}${optimizedData.downloadUrl}`}
                download={optimizedData.outputFileName}
                className="btn-download"
              >
                <Download size={18} /> Download Instagram-Ready Reel
              </a>
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="history-card">
          <div className="specs-title">Recent Optimizations</div>
          {history.map((job) => (
            <div key={job._id} className="history-item">
              <span>{job.originalName}</span>
              <span style={{ color: '#86efac' }}>
                {job.originalSizeMB} MB → {job.optimizedSizeMB} MB ({job.savingsPercent}% saved)
              </span>
            </div>
          ))}
        </div>
      )}

      {error && <div className="error-box">{error}</div>}

      <footer className="app-footer">
        <p>
          Built with MERN &amp; FFmpeg by <strong>MAHESH</strong> • Full-Stack Software Engineer
        </p>
        <div className="footer-links">
          <a href="https://github.com/Maheshkrsaw" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href="https://www.linkedin.com/in/maheshmahi07/" target="_blank" rel="noreferrer">
            LinkedIn
          </a>
          <a href="mailto:your-email@example.com">Contact</a>
        </div>
      </footer>
    </div>
  );
}

export default App;