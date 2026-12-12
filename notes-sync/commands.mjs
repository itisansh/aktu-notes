import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SYNC_SCRIPT = join(ROOT, 'sync.mjs');
const COMPRESS_SCRIPT = join(ROOT, 'compress.mjs');

export const COMMANDS = [
  {
    alias: 'init',
    command: 'node notes-sync/sync.mjs --init-folders',
    shortcut: 'node notes-sync/commands.mjs init',
    script: SYNC_SCRIPT,
    args: ['--init-folders'],
    description: 'Create/update all 4-year syllabus folders inside Windows (Documents\\aktu-notes-library).'
  },
  {
    alias: 'compress',
    command: 'node notes-sync/compress.mjs',
    shortcut: 'node notes-sync/commands.mjs compress',
    script: COMPRESS_SCRIPT,
    args: [],
    description: 'Optimize all local PDFs using Ghostscript (gs) at 300 DPI (or smaller presets only when > 25 MiB).'
  },
  {
    alias: 'preview',
    command: 'node notes-sync/sync.mjs --dry-run',
    shortcut: 'node notes-sync/commands.mjs preview',
    script: SYNC_SCRIPT,
    args: ['--dry-run'],
    description: 'Validate all PDFs, generate manifest/materials.json, and show changes without uploading.'
  },
  {
    alias: 'doctor',
    command: 'node notes-sync/sync.mjs --doctor',
    shortcut: 'node notes-sync/commands.mjs doctor',
    script: SYNC_SCRIPT,
    args: ['--doctor'],
    description: 'Validate local PDFs, syllabus JSON catalogs, and test Render SSH connectivity.'
  },
  {
    alias: 'upload',
    command: 'node notes-sync/sync.mjs',
    shortcut: 'node notes-sync/commands.mjs upload',
    script: SYNC_SCRIPT,
    args: [],
    description: 'Upload new or edited PDFs to Render disk and update MongoDB (keeps deleted files on Render).'
  },
  {
    alias: 'full',
    command: 'node notes-sync/sync.mjs --full',
    shortcut: 'node notes-sync/commands.mjs full',
    script: SYNC_SCRIPT,
    args: ['--full'],
    description: 'Force re-upload and re-import every local PDF to Render disk and MongoDB.'
  },
  {
    alias: 'prune-preview',
    command: 'node notes-sync/sync.mjs --prune --dry-run',
    shortcut: 'node notes-sync/commands.mjs prune-preview',
    script: SYNC_SCRIPT,
    args: ['--prune', '--dry-run'],
    description: 'Preview which locally deleted PDFs would be archived in MongoDB and deleted from Render.'
  },
  {
    alias: 'prune',
    command: 'node notes-sync/sync.mjs --prune',
    shortcut: 'node notes-sync/commands.mjs prune',
    script: SYNC_SCRIPT,
    args: ['--prune'],
    description: 'Sync uploads AND permanently archive + delete locally removed PDFs from Render disk.'
  }
];

export function resolveCommand(alias) {
  return COMMANDS.find((item) => item.alias === alias) || null;
}

export function printCommands() {
  console.log('AKTU Notes — PDF Sync Commands (run from /home/itisansh/projects/aktu-notes)\n');
  for (const item of COMMANDS) {
    console.log(`• ${item.alias}`);
    console.log(`  What it does : ${item.description}`);
    console.log(`  Direct cmd   : ${item.command}`);
    console.log(`  Shortcut     : ${item.shortcut}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  const target = arg ? resolveCommand(arg) : null;
  if (!arg || arg === '--help' || arg === '-h' || arg === 'help') {
    printCommands();
  } else if (target) {
    const res = spawnSync(process.execPath, [target.script, ...target.args, ...process.argv.slice(3)], {
      stdio: 'inherit'
    });
    process.exitCode = res.status ?? 1;
  } else {
    console.error(`Unknown shortcut "${arg}".\n`);
    printCommands();
    process.exitCode = 1;
  }
}
