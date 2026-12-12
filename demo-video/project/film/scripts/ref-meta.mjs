// Research only: public metadata (title, channel, views, publish date, length) from YouTube watch pages.
const ids = process.argv.slice(2);
for (const id of ids) {
  const h = await (await fetch(`https://www.youtube.com/watch?v=${id}`, {headers: {'accept-language': 'en-US'}})).text();
  const g = (re) => (h.match(re) || [])[1];
  console.log([id, g(/"title":"((?:[^"\\]|\\.)*)","lengthSeconds"/), g(/"author":"((?:[^"\\]|\\.)*)"/), g(/"viewCount":"(\d+)"/), g(/"publishDate":"([^"]+)"/), g(/"lengthSeconds":"(\d+)"/)].join(' | '));
}
