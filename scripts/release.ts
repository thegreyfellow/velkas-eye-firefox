import { readFileSync, writeFileSync } from 'fs';
import { execSync } from 'child_process';

const root = new URL('..', import.meta.url).pathname;
const bump = process.argv[2];

if (!bump || !['--patch', '--minor', '--major'].includes(bump)) {
  console.error('Usage: bun run release <--patch|--minor|--major>');
  process.exit(1);
}

const pkgPath = `${root}package.json`;
const manifestPath = `${root}manifest.json`;

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const parts = pkg.version.split('.').map(Number);
if (parts.length !== 3 || parts.some(isNaN)) {
  console.error(`Invalid current version: ${pkg.version}`);
  process.exit(1);
}

const [major, minor, patch] = parts;

let version: string;
if (bump === '--major') version = `${major + 1}.0.0`;
else if (bump === '--minor') version = `${major}.${minor + 1}.0`;
else version = `${major}.${minor}.${patch + 1}`;

pkg.version = version;
manifest.version = version;

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log(`Bumped version: ${parts.join('.')} → ${version}`);

execSync('bun run package', { cwd: root, stdio: 'inherit' });

execSync(`git add -A && git commit -m "Release v${version}" && git tag -a v${version} -m "v${version}"`, {
  cwd: root,
  stdio: 'inherit',
});

console.log(`\nReleased v${version}. Package: velkas-eye.zip, Tag: v${version}`);
