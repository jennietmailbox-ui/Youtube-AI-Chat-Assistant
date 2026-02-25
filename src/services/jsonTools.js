// ── Tool declarations (sent to Gemini for function calling) ──────────────────

export const JSON_TOOL_DECLARATIONS = [
  {
    name: 'compute_stats_json',
    description:
      'Calculate descriptive statistics (mean, median, std, min, max) for a numeric field across all videos in the loaded YouTube channel JSON data. Use when the user asks about averages, ranges, or distributions of views, likes, duration, etc.',
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description:
            'Numeric field to compute stats for. One of: views, likes, commentCount, durationSeconds.',
        },
      },
      required: ['field'],
    },
  },
  {
    name: 'play_video',
    description:
      'Display a clickable video card for a specific video from the loaded YouTube channel data. The card shows the thumbnail and title; clicking opens the video on YouTube. Use when the user asks to "play", "open", "show", or "watch" a video. Supports "play the first video", "play the most viewed video", etc.',
    parameters: {
      type: 'OBJECT',
      properties: {
        index: {
          type: 'NUMBER',
          description:
            'Zero-based index in the videos array. "first video" = 0, "third video" = 2.',
        },
        sort_by: {
          type: 'STRING',
          description:
            'Sort by this field before selecting. Use with position. E.g. sort_by="views" + position="top" for most viewed.',
        },
        position: {
          type: 'STRING',
          description: '"top" for highest, "bottom" for lowest. Used with sort_by.',
        },
      },
    },
  },
  {
    name: 'plot_metric_vs_time',
    description:
      'Create an interactive time-series chart plotting a numeric metric against publish date for all videos in the loaded YouTube channel data. The chart is enlargeable and downloadable. Use when the user asks for a chart, plot, or graph of views/likes/duration over time.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric: {
          type: 'STRING',
          description:
            'Numeric field to plot on the Y axis. One of: views, likes, commentCount, durationSeconds.',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'generateImage',
    description:
      'Generate a new image using a text prompt and an anchor image the user has uploaded to the chat. The uploaded image is automatically used as a visual reference. Use when the user attaches an image and asks to create, modify, redesign, or generate a variation. If no image is attached, generates from text alone.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: {
          type: 'STRING',
          description:
            'Detailed description of the image to generate. Reference the anchor image and describe desired changes, style, colors, composition, etc.',
        },
      },
      required: ['prompt'],
    },
  },
];

// ── Tool executor ────────────────────────────────────────────────────────────

const median = (sorted) =>
  sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];

export function executeJsonTool(toolName, args, videos) {
  switch (toolName) {
    case 'compute_stats_json': {
      const field = args.field;
      const vals = videos
        .map((v) => parseFloat(v[field]))
        .filter((v) => !isNaN(v));
      if (!vals.length)
        return { error: `No numeric values for field "${field}"` };

      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sorted = [...vals].sort((a, b) => a - b);
      const variance =
        vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;

      return {
        field,
        count: vals.length,
        mean: +mean.toFixed(2),
        median: +median(sorted).toFixed(2),
        std: +Math.sqrt(variance).toFixed(2),
        min: Math.min(...vals),
        max: Math.max(...vals),
      };
    }

    case 'play_video': {
      let video;
      if (args.sort_by && args.position) {
        const sorted = [...videos].sort((a, b) => {
          const av = parseFloat(a[args.sort_by]) || 0;
          const bv = parseFloat(b[args.sort_by]) || 0;
          return args.position === 'top' ? bv - av : av - bv;
        });
        video = sorted[0];
      } else if (args.index != null) {
        video = videos[Math.max(0, Math.min(args.index, videos.length - 1))];
      } else {
        video = videos[0];
      }

      if (!video) return { error: 'Video not found' };

      return {
        _renderType: 'video_card',
        title: video.title,
        url: video.url,
        thumbnail: video.thumbnail,
        views: video.views,
        likes: video.likes,
        duration: video.duration,
        publishDate: video.publishDate ? video.publishDate.slice(0, 10) : null,
      };
    }

    case 'plot_metric_vs_time': {
      const metric = args.metric;
      const data = videos
        .filter((v) => v.publishDate && v[metric] != null)
        .map((v) => ({
          date: v.publishDate.slice(0, 10),
          value: parseFloat(v[metric]) || 0,
          title: v.title,
        }))
        .sort((a, b) => new Date(a.date) - new Date(b.date));

      if (!data.length)
        return { error: `No data for metric "${metric}"` };

      return { _renderType: 'metric_chart', metric, data };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

// ── YouTube channel JSON summary utilities ───────────────────────────────────

export function buildJsonSummary(data) {
  const videos = data.videos || [];
  if (!videos.length) return '';

  const channelName = data.channelName || 'Unknown Channel';
  const fields = Object.keys(videos[0]);

  const lines = [
    `**YouTube Channel: "${channelName}" — ${videos.length} videos**`,
    '',
    `Available fields: ${fields.join(', ')}`,
  ];

  const numericFields = ['views', 'likes', 'commentCount', 'durationSeconds'];
  const stats = [];
  for (const field of numericFields) {
    const vals = videos
      .map((v) => parseFloat(v[field]))
      .filter((v) => !isNaN(v));
    if (vals.length >= 2) {
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      stats.push(
        `  • "${field}": mean=${Math.round(mean).toLocaleString()}, min=${Math.min(...vals).toLocaleString()}, max=${Math.max(...vals).toLocaleString()}, n=${vals.length}`
      );
    }
  }
  if (stats.length) {
    lines.push('', '**Numeric field statistics:**');
    lines.push(...stats);
  }

  lines.push('', '**All videos (by index):**');
  videos.forEach((v, i) => {
    const date = v.publishDate ? v.publishDate.slice(0, 10) : 'N/A';
    const views = v.views != null ? v.views.toLocaleString() : 'N/A';
    lines.push(
      `  ${i + 1}. "${v.title}" — ${date} — ${views} views — ${v.duration || 'N/A'}`
    );
  });

  return lines.join('\n');
}

// Compact JSON for Gemini context — omits full transcripts / long descriptions
export function buildSlimJson(data) {
  const videos = (data.videos || []).map((v) => ({
    title: v.title,
    url: v.url,
    duration: v.duration,
    durationSeconds: v.durationSeconds,
    publishDate: v.publishDate ? v.publishDate.slice(0, 10) : null,
    views: v.views,
    likes: v.likes,
    commentCount: v.commentCount,
    thumbnail: v.thumbnail,
    description: v.description ? v.description.slice(0, 300) : '',
    hasTranscript: !!(v.transcript && v.transcript !== '(not available)'),
  }));
  return JSON.stringify({ channelName: data.channelName, videos }, null, 1);
}
