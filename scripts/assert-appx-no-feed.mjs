/**
 * windows-001 (S-win-001) CI belt: an .appx must never ship app-update.yml.
 *
 * app-update.yml is the electron-updater manifest: an installed app that
 * carries it self-updates from the GitHub release feed. Under Microsoft Store
 * (MSIX/APPX) package identity that is the client updating outside Store
 * control — certification requirement 10.2.5 territory — and `quitAndInstall`
 * against a containerised install is unsound anyway. The property is
 * invocation-dependent (electron-builder writes the manifest per target/config
 * combination, and `npm run package`-shaped builds of the same version have
 * embedded a working NSIS updater inside the Store package), so the belt reads
 * the ARCHIVE that ships rather than trusting the config that produced it.
 *
 * Usage:  node scripts/assert-appx-no-feed.mjs <package.appx> [more.appx ...]
 *
 * Fails loud (exit 1) on a manifest hit AND on any archive whose central
 * directory cannot be read or lists no entries — a belt that cannot see is not
 * a belt that passed. The zip is parsed directly (end-of-central-directory
 * record, ZIP64 when the 0xFFFF/0xFFFFFFFF sentinels are set, then the central
 * directory headers): entry NAMES are all this gate needs, and reading them
 * from the central directory means no inflate, no temp extraction and no
 * third-party dependency in a packaging leg.
 */

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const EOCD_SIG = 0x06054b50; // PK 05 06 — end of central directory
const EOCD64_LOC_SIG = 0x07064b50; // PK 06 07 — ZIP64 EOCD locator
const EOCD64_SIG = 0x06064b50; // PK 06 06 — ZIP64 EOCD record
const CEN_SIG = 0x02014b50; // PK 01 02 — central directory header

/** The electron-updater manifest a Store package must not carry. */
const FEED_MANIFEST = 'app-update.yml';

/** Locate the EOCD record by scanning back for its signature (comments ≤ 65535 bytes). */
function findEocd(buf, archive) {
  const start = buf.length - 22;
  if (start < 0) throw new Error(`${archive}: shorter than an end-of-central-directory record`);
  const floor = Math.max(0, start - 65535);
  for (let i = start; i >= floor; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  throw new Error(`${archive}: no end-of-central-directory record — not a readable zip`);
}

/** Entry count + central-directory offset, following the ZIP64 record when the 32-bit fields are sentinels. */
function centralDirectoryBounds(buf, eocd, archive) {
  let count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count !== 0xffff && offset !== 0xffffffff) return { count, offset };

  const locator = eocd - 20;
  if (locator < 0 || buf.readUInt32LE(locator) !== EOCD64_LOC_SIG) {
    throw new Error(`${archive}: ZIP64 sentinel without a ZIP64 end-of-central-directory locator`);
  }
  const eocd64 = Number(buf.readBigUInt64LE(locator + 8));
  if (eocd64 + 56 > buf.length || buf.readUInt32LE(eocd64) !== EOCD64_SIG) {
    throw new Error(`${archive}: ZIP64 end-of-central-directory record is missing or unreadable`);
  }
  return { count: Number(buf.readBigUInt64LE(eocd64 + 32)), offset: Number(buf.readBigUInt64LE(eocd64 + 48)) };
}

/** Every entry name in the archive's central directory. */
function zipEntryNames(buf, archive) {
  const eocd = findEocd(buf, archive);
  const { count, offset } = centralDirectoryBounds(buf, eocd, archive);
  const names = [];
  let p = offset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN_SIG) {
      throw new Error(`${archive}: central directory entry ${n} is not a header — archive truncated`);
    }
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    if (p + 46 + nameLen > buf.length) {
      throw new Error(`${archive}: central directory entry ${n} name runs past the archive`);
    }
    names.push(buf.toString('utf8', p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (names.length === 0) throw new Error(`${archive}: central directory lists zero entries`);
  return names;
}

/** Windows paths are case-insensitive and an archive may use either separator. */
function isFeedManifest(entry) {
  return basename(entry.replace(/\\/g, '/')).toLowerCase() === FEED_MANIFEST;
}

const archives = process.argv.slice(2);
if (archives.length === 0) {
  console.error(`ERROR: usage: node scripts/${basename(process.argv[1] ?? 'assert-appx-no-feed.mjs')} <package.appx> [...]`);
  console.error('ERROR: the belt refuses to run with nothing to inspect — an empty argument list is not a pass.');
  process.exit(1);
}

let failed = false;
for (const archive of archives) {
  let names;
  try {
    names = zipEntryNames(readFileSync(archive), archive);
  } catch (err) {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    failed = true;
    continue;
  }
  const hits = names.filter(isFeedManifest);
  if (hits.length > 0) {
    console.error(
      `ERROR: ${archive} ships the electron-updater manifest (${hits.join(', ')}) — ` +
        'a Store package must not self-update outside Store control (windows-001).'
    );
    failed = true;
    continue;
  }
  console.log(`OK: ${archive} carries no ${FEED_MANIFEST} (${names.length} archive entries inspected)`);
}

if (failed) process.exit(1);
