import { useState, useRef } from 'react';
import './YouTubeDownload.css';

export default function YouTubeDownload() {
  const [handle, setHandle] = useState('');
  const [maxVideos, setMaxVideos] = useState(10);
  const [status, setStatus] = useState('idle'); // idle | downloading | done | error
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const esRef = useRef(null);

  const handleDownload = () => {
    const input = handle.trim();
    if (!input) return;

    setStatus('downloading');
    setProgress(null);
    setResult(null);
    setErrorMsg('');

    const url = `/api/youtube/download?handle=${encodeURIComponent(input)}&maxVideos=${maxVideos}`;
    const es = new EventSource(url);
    esRef.current = es;

    es.addEventListener('progress', (e) => {
      setProgress(JSON.parse(e.data));
    });

    es.addEventListener('complete', (e) => {
      const data = JSON.parse(e.data);
      setResult(data);
      setStatus('done');
      es.close();
    });

    es.addEventListener('error', (e) => {
      try {
        const data = JSON.parse(e.data);
        setErrorMsg(data.message || 'Download failed');
      } catch {
        setErrorMsg('Connection lost. Please try again.');
      }
      setStatus('error');
      es.close();
    });
  };

  const handleStop = () => {
    esRef.current?.close();
    setStatus('idle');
  };

  const handleSaveJson = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.channelName || 'channel'}_videos.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pct =
    progress?.phase === 'downloading' && progress.total
      ? Math.round((progress.current / progress.total) * 100)
      : null;

  return (
    <div className="yt-download">
      <header className="yt-download-header">
        <h2>YouTube Channel Download</h2>
        <p className="yt-download-subtitle">
          Fetch video metadata &amp; transcripts from any YouTube channel
        </p>
      </header>

      <div className="yt-download-body">
        <div className="yt-form">
          <div className="yt-form-row">
            <input
              type="text"
              className="yt-input yt-input-url"
              placeholder="Channel URL or handle (e.g. @veritasium)"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && status !== 'downloading' && handleDownload()}
              disabled={status === 'downloading'}
            />
            <input
              type="number"
              className="yt-input yt-input-max"
              min={1}
              max={100}
              value={maxVideos}
              onChange={(e) => setMaxVideos(Math.min(100, Math.max(1, parseInt(e.target.value) || 1)))}
              disabled={status === 'downloading'}
              title="Max videos (1–100)"
            />
            {status === 'downloading' ? (
              <button className="yt-btn yt-btn-stop" onClick={handleStop}>
                Stop
              </button>
            ) : (
              <button
                className="yt-btn yt-btn-download"
                onClick={handleDownload}
                disabled={!handle.trim()}
              >
                Download Channel Data
              </button>
            )}
          </div>
        </div>

        {/* Progress bar */}
        {status === 'downloading' && (
          <div className="yt-progress-section">
            <div className="yt-progress-bar-track">
              <div
                className="yt-progress-bar-fill"
                style={{ width: pct != null ? `${pct}%` : '100%' }}
                data-indeterminate={pct == null ? '' : undefined}
              />
            </div>
            <p className="yt-progress-text">
              {progress?.phase === 'downloading'
                ? `Downloading ${progress.current}/${progress.total}: ${progress.title}`
                : progress?.message || 'Starting...'}
            </p>
          </div>
        )}

        {/* Error */}
        {status === 'error' && (
          <div className="yt-error">
            <strong>Error:</strong> {errorMsg}
          </div>
        )}

        {/* Result */}
        {status === 'done' && result && (
          <div className="yt-result">
            <div className="yt-result-header">
              <div>
                <h3>{result.channelName}</h3>
                <span className="yt-result-count">
                  {result.videos.length} video{result.videos.length !== 1 ? 's' : ''} downloaded
                </span>
              </div>
              <button className="yt-btn yt-btn-save" onClick={handleSaveJson}>
                Save JSON
              </button>
            </div>

            <div className="yt-result-list">
              {result.videos.map((v, i) => (
                <div key={i} className="yt-video-card">
                  <img src={v.thumbnail} alt="" className="yt-video-thumb" />
                  <div className="yt-video-info">
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noreferrer"
                      className="yt-video-title"
                    >
                      {v.title}
                    </a>
                    <div className="yt-video-meta">
                      <span>{v.publishDate}</span>
                      <span>{v.views?.toLocaleString()} views</span>
                      <span>{v.duration}</span>
                      {v.likes != null && <span>{v.likes.toLocaleString()} likes</span>}
                      {v.transcript && v.transcript !== '(not available)' && (
                        <span className="yt-has-transcript">Transcript</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
