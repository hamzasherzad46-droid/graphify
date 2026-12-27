/**
 * Turns the web build into a folder that works from any address, for the private preview page.
 *
 *   npm run preview:web && node scripts/build-preview.mjs
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const from = 'dist/web';
const to = 'dist/preview';
rmSync(to, { recursive: true, force: true });
mkdirSync(join(to, 'files'), { recursive: true });

const files = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile())
  .map((file) => join(file.parentPath, file.name).slice(from.length));
const html = files.find((file) => file.endsWith('/index.html'));
const wanted = files.filter((file) => /\.(?:js|jpg|png|ico|mp3)$/.test(file));
// The preview page can only load its own fonts when they're part of the code.
const fonts = files.filter((file) => file.endsWith('.ttf'));

// Long folders become one, and names lose the "@" that some addresses can't carry.
const short = (file) => `files/${basename(file).replace(/@/g, '-')}`;
if (new Set(wanted.map(short)).size !== wanted.length) throw new Error('Two files would share a name');

// Longest first, so one path is never mistaken for the start of another.
const paths = [...wanted].sort((a, b) => b.length - a.length);
const relative = (text) => paths.reduce((all, file) => all.replaceAll(`"${file}"`, `"${short(file)}"`), text);
const withFonts = (code) =>
  fonts.reduce(
    (all, file) =>
      all.replaceAll(`"${file}"`, () => `"data:font/ttf;base64,${readFileSync(join(from, file)).toString('base64')}"`),
    code,
  );

for (const file of wanted) {
  if (!file.endsWith('.js')) copyFileSync(join(from, file), join(to, short(file)));
  else {
    const code = withFonts(relative(readFileSync(join(from, file), 'utf8')));
    const left = code.match(/"\/(?:assets|_expo)\/[^"]*"/g);
    if (left) throw new Error(`Still points at the top of the site: ${left.join(', ')}`);
    writeFileSync(join(to, short(file)), code);
  }
}

const about =
  'A private preview of Everwell, a daily companion app for older adults in the UK. It has five tabs: Today with a clock and one thing to do, Exercise, Reminders, Scams with the latest and trickiest scams, and Tech help. The health content and scam news are drafts that nobody has approved.';
const page = relative(readFileSync(join(from, html), 'utf8')).replace(
  '<title>Everwell</title>',
  `<title>Everwell preview</title>\n    <meta name="claude:search" content="${about}" />`,
);
if (/(?:src|href)="\//.test(page) || !page.includes('claude:search')) throw new Error('The page has changed shape');
writeFileSync(join(to, 'index.html'), page);
console.log(`${wanted.length + 1} files in ${to}`);
