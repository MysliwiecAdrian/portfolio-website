const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ghpages = require('gh-pages');

// The main page's files in /solar/ keep their names between deploys, so tag each link with a hash of its contents.
// Browsers then fetch a changed file straight away instead of reusing an old copy.
const page = path.join('build', 'index.html');
fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/(src|href)="(solar\/[\w-]+\.(?:js|css))"/g, (_, attr, file) => {
  const hash = crypto.createHash('sha1').update(fs.readFileSync(path.join('build', file))).digest('hex').slice(0, 8);
  return `${attr}="${file}?v=${hash}"`;
}));

ghpages.publish('build', {
  dotfiles: true,
  add: true,  // <--- This avoids the massive "git rm" command that causes ENAMETOOLONG
  message: 'Deploy portfolio site',
}, (err) => {
  if (err) {
    console.error('🚨 Deploy failed:', err);
  } else {
    console.log('✅ Deploy complete!');
  }
});