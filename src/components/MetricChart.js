import React, { useState, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts';

const LABEL = {
  views: 'Views',
  likes: 'Likes',
  commentCount: 'Comments',
  durationSeconds: 'Duration (s)',
};

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="mc-tooltip">
      <p className="mc-tooltip-title">{d.title}</p>
      <p>{d.date} &mdash; {Number(d.value).toLocaleString()}</p>
    </div>
  );
}

function downloadChartAsPng(svgEl, filename) {
  const svgData = new XMLSerializer().serializeToString(svgEl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.onload = () => {
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    ctx.scale(2, 2);
    ctx.fillStyle = '#1e1e3a';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename;
    a.click();
  };
  img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
}

export default function MetricChart({ data, metric }) {
  const [enlarged, setEnlarged] = useState(false);
  const inlineRef = useRef(null);
  const modalRef = useRef(null);

  const label = LABEL[metric] || metric;

  const handleDownload = () => {
    const container = enlarged ? modalRef.current : inlineRef.current;
    const svg = container?.querySelector('svg');
    if (svg) downloadChartAsPng(svg, `${metric}_vs_time.png`);
  };

  const chart = (h) => (
    <ResponsiveContainer width="100%" height={h}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#3a3a5c" />
        <XAxis dataKey="date" tick={{ fill: '#aaa', fontSize: 11 }} />
        <YAxis tick={{ fill: '#aaa', fontSize: 11 }} tickFormatter={(v) => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : v} />
        <Tooltip content={<CustomTooltip />} />
        <Line type="monotone" dataKey="value" stroke="#818cf8" strokeWidth={2} dot={{ r: 4, fill: '#818cf8' }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  );

  return (
    <div className="mc-wrap">
      <div className="mc-header">
        <span className="mc-label">{label} over time</span>
        <div className="mc-actions">
          <button onClick={() => setEnlarged(true)} title="Enlarge">&#x26F6;</button>
          <button onClick={handleDownload} title="Download PNG">&#x2B07;</button>
        </div>
      </div>
      <div ref={inlineRef} className="mc-body">{chart(220)}</div>

      {enlarged && (
        <div className="lightbox-overlay" onClick={() => setEnlarged(false)}>
          <div className="lightbox-body lightbox-chart" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setEnlarged(false)}>&times;</button>
            <h3 className="lightbox-title">{label} over time</h3>
            <div ref={modalRef} className="mc-body-lg">{chart(420)}</div>
            <button className="lightbox-dl" onClick={handleDownload}>Download PNG</button>
          </div>
        </div>
      )}
    </div>
  );
}
