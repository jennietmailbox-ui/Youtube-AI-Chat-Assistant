#!/usr/bin/env node
const path = require('path');
const fs = require('fs');
const { downloadChannel } = require('../server/youtube');

(async () => {
  console.log('Downloading 10 videos from @veritasium...\n');

  const result = await downloadChannel('veritasium', 10, (p) => {
    if (p.phase === 'downloading') {
      process.stdout.write(`\r  [${p.current}/${p.total}] ${p.title.slice(0, 60).padEnd(60)}`);
    } else {
      console.log(' ', p.message);
    }
  });

  console.log('\n');

  const outPath = path.join(__dirname, '..', 'public', 'veritasium.json');
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(`Saved ${result.videos.length} videos to ${outPath}`);
})().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
