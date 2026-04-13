import { readFileSync, writeFileSync } from 'fs';
import { execSync } from 'child_process';

const root = new URL('..', import.meta.url).pathname;
const version = process.argv[2];

if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: bun run release <version>  (e.g. 1.0.2)');
  process.exit(1);
}

const pkgPath = `${root}package.json`;
const manifestPath = `${root}manifest.json`;

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

if (pkg.version === version) {
  console.error(`Version ${version} is already the current version.`);
  process.exit(1);
}

pkg.version = version;
manifest.version = version;

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log(`Bumped version to ${version}`);

execSync('bun run package', { cwd: root, stdio: 'inherit' });

execSync(`git add -A && git commit -m "Release v${version}" && git tag -a v${version} -m "v${version}"`, {
  cwd: root,
  stdio: 'inherit',
});

console.log(`\nReleased v${version}. Package: velkas-eye.zip, Tag: v${version}`);
