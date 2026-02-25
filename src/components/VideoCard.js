import React from 'react';

export default function VideoCard({ title, url, thumbnail, views, likes, duration, publishDate }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="vc-card"
    >
      <img src={thumbnail} alt="" className="vc-thumb" />
      <div className="vc-info">
        <span className="vc-title">{title}</span>
        <div className="vc-meta">
          {publishDate && <span>{publishDate}</span>}
          {duration && <span>{duration}</span>}
          {views != null && <span>{Number(views).toLocaleString()} views</span>}
          {likes != null && <span>{Number(likes).toLocaleString()} likes</span>}
        </div>
      </div>
      <span className="vc-play">&#9654;</span>
    </a>
  );
}
