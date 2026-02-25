import React, { useState } from 'react';

export default function GeneratedImage({ imageData, mimeType, prompt }) {
  const [enlarged, setEnlarged] = useState(false);
  const src = `data:${mimeType};base64,${imageData}`;

  const handleDownload = (e) => {
    e.stopPropagation();
    const a = document.createElement('a');
    a.href = src;
    a.download = 'generated_image.png';
    a.click();
  };

  return (
    <div className="gi-wrap">
      <img
        src={src}
        alt={prompt}
        className="gi-img"
        onClick={() => setEnlarged(true)}
        title="Click to enlarge"
      />
      <div className="gi-actions">
        <button onClick={() => setEnlarged(true)}>&#x26F6; Enlarge</button>
        <button onClick={handleDownload}>&#x2B07; Download</button>
      </div>

      {enlarged && (
        <div className="lightbox-overlay" onClick={() => setEnlarged(false)}>
          <div className="lightbox-body" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setEnlarged(false)}>&times;</button>
            <img src={src} alt={prompt} className="lightbox-image" />
            <button className="lightbox-dl" onClick={handleDownload}>Download</button>
          </div>
        </div>
      )}
    </div>
  );
}
