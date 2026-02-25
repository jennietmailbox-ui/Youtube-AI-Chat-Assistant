const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  Cookie: 'CONSENT=YES+1',
};

// Robustly extract a JSON variable from YouTube HTML (handles nested braces in strings)
function extractJsonVar(html, varName) {
  const patterns = [
    new RegExp(`var\\s+${varName}\\s*=\\s*`),
    new RegExp(`${varName}\\s*=\\s*`),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;

    const start = match.index + match[0].length;
    let depth = 0;
    let inStr = false;
    let esc = false;

    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (esc) { esc = false; continue; }
      if (c === '\\' && inStr) { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '{' || c === '[') depth++;
      if (c === '}' || c === ']') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(html.slice(start, i + 1)); } catch { break; }
        }
      }
    }
  }
  return null;
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseViewCount(text) {
  if (!text) return 0;
  const cleaned = text.replace(/[^0-9.KMBkmb]/g, '');
  const num = parseFloat(cleaned);
  if (isNaN(num)) return 0;
  const upper = cleaned.toUpperCase();
  if (upper.includes('B')) return Math.round(num * 1e9);
  if (upper.includes('M')) return Math.round(num * 1e6);
  if (upper.includes('K')) return Math.round(num * 1e3);
  return parseInt(text.replace(/[^0-9]/g, '')) || 0;
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Resolve channel handle/URL → channel page data ──────────────────────────

async function resolveChannel(input) {
  let handle = input.trim();
  const urlMatch = handle.match(/youtube\.com\/(@[\w.-]+)/);
  if (urlMatch) handle = urlMatch[1];
  handle = handle.replace(/^@/, '');

  const url = `https://www.youtube.com/@${handle}/videos`;
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
  if (!res.ok) throw new Error(`Channel not found (HTTP ${res.status})`);
  const html = await res.text();

  const data = extractJsonVar(html, 'ytInitialData');
  if (!data) throw new Error('Could not parse channel page data');

  const channelName =
    data.metadata?.channelMetadataRenderer?.title ||
    data.header?.c4TabbedHeaderRenderer?.title ||
    handle;

  return { channelName, initialData: data };
}

// ── Extract video list from channel page data ────────────────────────────────

function extractVideosFromInitialData(data, maxVideos) {
  const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const videosTab = tabs.find(
    (t) => t.tabRenderer?.title === 'Videos' || t.tabRenderer?.selected
  );
  if (!videosTab) return { videos: [], continuation: null };

  const contents =
    videosTab.tabRenderer?.content?.richGridRenderer?.contents || [];
  const videos = [];
  let continuation = null;

  for (const item of contents) {
    if (videos.length >= maxVideos) break;

    const renderer = item.richItemRenderer?.content?.videoRenderer;
    if (renderer) {
      videos.push({
        videoId: renderer.videoId,
        title: renderer.title?.runs?.[0]?.text || '',
        publishedTime: renderer.publishedTimeText?.simpleText || '',
        viewCountText:
          renderer.viewCountText?.simpleText ||
          renderer.viewCountText?.runs?.map((r) => r.text).join('') ||
          '',
        duration: renderer.lengthText?.simpleText || '',
      });
    }

    const cont =
      item.continuationItemRenderer?.continuationEndpoint?.continuationCommand
        ?.token;
    if (cont) continuation = cont;
  }
  return { videos, continuation };
}

async function fetchContinuation(token) {
  const res = await fetch(
    'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
    {
      method: 'POST',
      headers: { ...HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: {
          client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' },
        },
        continuation: token,
      }),
    }
  );
  if (!res.ok) return { videos: [], continuation: null };

  const data = await res.json();
  const actions = data.onResponseReceivedActions || [];
  const items =
    actions[0]?.appendContinuationItemsAction?.continuationItems || [];
  const videos = [];
  let continuation = null;

  for (const item of items) {
    const renderer = item.richItemRenderer?.content?.videoRenderer;
    if (renderer) {
      videos.push({
        videoId: renderer.videoId,
        title: renderer.title?.runs?.[0]?.text || '',
        publishedTime: renderer.publishedTimeText?.simpleText || '',
        viewCountText: renderer.viewCountText?.simpleText || '',
        duration: renderer.lengthText?.simpleText || '',
      });
    }
    const cont =
      item.continuationItemRenderer?.continuationEndpoint?.continuationCommand
        ?.token;
    if (cont) continuation = cont;
  }
  return { videos, continuation };
}

async function getChannelVideos(initialData, maxVideos) {
  let { videos, continuation } = extractVideosFromInitialData(
    initialData,
    maxVideos
  );

  while (videos.length < maxVideos && continuation) {
    await delay(400);
    const more = await fetchContinuation(continuation);
    videos = [...videos, ...more.videos];
    continuation = more.continuation;
  }
  return videos.slice(0, maxVideos);
}

// ── Get detailed metadata for a single video ─────────────────────────────────

async function getVideoDetails(videoId) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) return null;
  const html = await res.text();

  const player = extractJsonVar(html, 'ytInitialPlayerResponse');
  const details = player?.videoDetails || {};
  const micro = player?.microformat?.playerMicroformatRenderer || {};

  let likes = null;
  let commentCount = null;
  try {
    const initData = extractJsonVar(html, 'ytInitialData');
    const primary =
      initData?.contents?.twoColumnWatchNextResults?.results?.results
        ?.contents || [];
    for (const section of primary) {
      const btns =
        section.videoPrimaryInfoRenderer?.videoActions?.menuRenderer
          ?.topLevelButtons || [];
      for (const btn of btns) {
        const vm =
          btn.segmentedLikeDislikeButtonViewModel?.likeButtonViewModel
            ?.likeButtonViewModel?.toggleButtonViewModel
            ?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel;
        if (vm?.title) {
          const n = vm.title.replace(/[^0-9]/g, '');
          if (n) likes = parseInt(n);
        }
      }
      const ce =
        section.itemSectionRenderer?.contents?.[0]
          ?.commentsEntryPointHeaderRenderer;
      if (ce?.commentCount?.simpleText) {
        commentCount = parseInt(
          ce.commentCount.simpleText.replace(/[^0-9]/g, '')
        );
      }
    }
  } catch (_) {}

  return {
    title: details.title || '',
    description: details.shortDescription || '',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    duration: formatDuration(parseInt(details.lengthSeconds || '0')),
    durationSeconds: parseInt(details.lengthSeconds || '0'),
    publishDate: micro.publishDate || '',
    views: parseInt(details.viewCount || '0'),
    likes,
    commentCount,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

// ── Transcript via youtube-transcript (ESM package, dynamic import) ──────────

async function getTranscript(videoId) {
  try {
    const { YoutubeTranscript } = await import('youtube-transcript');
    const items = await YoutubeTranscript.fetchTranscript(videoId);
    return items.map((t) => t.text).join(' ');
  } catch (_) {
    return null;
  }
}

// ── Main orchestrator ────────────────────────────────────────────────────────

async function downloadChannel(handle, maxVideos, onProgress) {
  onProgress({ phase: 'resolving', message: `Looking up channel "${handle}"...` });
  const { channelName, initialData } = await resolveChannel(handle);

  onProgress({ phase: 'listing', message: `Found "${channelName}". Fetching video list...` });
  const videoList = await getChannelVideos(initialData, maxVideos);

  if (!videoList.length) throw new Error('No videos found on this channel');

  onProgress({
    phase: 'listed',
    total: videoList.length,
    message: `Found ${videoList.length} videos. Downloading metadata & transcripts...`,
  });

  const results = [];
  for (let i = 0; i < videoList.length; i++) {
    const v = videoList[i];
    onProgress({
      phase: 'downloading',
      current: i + 1,
      total: videoList.length,
      title: v.title,
    });

    let videoData;
    try {
      videoData = await getVideoDetails(v.videoId);
    } catch (_) {
      videoData = null;
    }

    let transcript;
    try {
      transcript = await getTranscript(v.videoId);
    } catch (_) {
      transcript = null;
    }

    if (videoData) {
      results.push({ ...videoData, transcript: transcript || '(not available)' });
    } else {
      results.push({
        title: v.title,
        description: '',
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
        duration: v.duration,
        durationSeconds: null,
        publishDate: v.publishedTime,
        views: parseViewCount(v.viewCountText),
        likes: null,
        commentCount: null,
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        transcript: transcript || '(not available)',
      });
    }

    if (i < videoList.length - 1) await delay(700);
  }

  return { channelName, videos: results };
}

module.exports = { downloadChannel };
