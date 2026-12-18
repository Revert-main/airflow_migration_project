'use strict';

/**
 * What the assistant is allowed to know about. Each entry is a real place on this
 * machine, and the id is what the UI shows next to a citation, so the names matter:
 * "server", "ps1", "gs", "ms" are the layers the user actually talks about.
 *
 * Missing roots are reported, not fatal — a new box with none of these still gets
 * an index, and the build log says which layers were absent so nothing pretends.
 */

const path = require('path');
const os = require('os');
const fs = require('fs');

const HOME = os.homedir();

function firstExisting(candidates) {
    for (const c of candidates) {
        try { if (c && fs.existsSync(c)) return c; } catch (e) { /* keep looking */ }
    }
    return null;
}

const PROJECT = firstExisting([
    'F:\\Users\\User\\airflow_migration_project',
    path.join(HOME, 'airflow_migration_project'),
    process.env.WT_PROJECT_ROOT
]) || 'F:\\Users\\User\\airflow_migration_project';

/* Narrow sources first: they are subsets of the project root, and `build` keeps the
   first source to claim a file. Listing them in this order is what stops the same
   paragraph being cited three times in one answer. */
  const sources = [
      { id: 'server', label: 'portal server', root: path.join(PROJECT, 'chocolate_server') },
      { id: 'web', label: 'portal web pages', root: path.join(PROJECT, 'pages') },
      { id: 'dags', label: 'airflow dags', root: path.join(PROJECT, 'dags') },
      { id: 'data', label: 'scripts + data helpers', root: path.join(PROJECT, 'data') },
      { id: 'dags_retired', label: 'retired dags', root: path.join(PROJECT, 'dags_archive') },
      /* The assistant's predecessor used to be listed here as its own source so the
         assistant could answer "what is the difference between whoisthis and
         whatisthis". It was a lie: the root was the same `pages` folder the `web`
         source already claims, and `build` gives a file to the first source that wants
         it, so it indexed zero of the 8211 chunks and only added a layer to the panel.
         The old page itself is still indexed — under `web`, which is where it lives. */
      {
          id: 'ps1', label: 'powershell automation', root: PROJECT, onlyTop: true,
          onlyExt: ['.ps1', '.psm1', '.psd1', '.cmd', '.bat']
      },
      {
          id: 'docs', label: 'project documentation', root: PROJECT, onlyTop: true,
          onlyExt: ['.md', '.mdx', '.txt', '.rst']
      }
  ];

/* The running Airflow config is the single most asked-about file on this box.
   It used to be read through \\wsl.localhost\Ubuntu-26.04\... at require time.
   That UNC call is synchronous and blocks the whole portal whenever the WSL VM
   is wedged (measured 2026-11-26: existsSync hung >10s, server.cjs never bound
   port 80). Controlled localhost modal instead: data/airflow_live/live.conf is
   generated from the 8091 pod snapshot by data/make_live_modal.cjs and is always
   on F:, so nothing blocks at require. The Windows config/airflow.cfg is marked
   STALE in its own header and must never be labelled LIVE. WT_AIRFLOW_LIVE_ROOT
   can point at a fresh modal when one is exported. No UNC path is touched here. */
const LIVE_ROOT = process.env.WT_AIRFLOW_LIVE_ROOT
    || path.join(PROJECT, 'data', 'airflow_live');
const LIVE_OK = (() => {
    try { return fs.existsSync(LIVE_ROOT) && fs.statSync(LIVE_ROOT).isDirectory(); }
    catch (e) { return false; }
})();
if (LIVE_OK) {
    sources.push({
        id: 'live', label: 'LIVE airflow pod 8091 (local modal)', root: LIVE_ROOT,
        maxDepth: 2, onlyExt: ['.cfg', '.conf']
    });
}

/* Whole-project roots are added when they exist: every other project on the box. */
const EXTRA = ['ai_studio', 'gen-lang-client-project', 'build', 'airflow', 'source'];
for (const name of EXTRA) {
    const root = path.join(HOME, name);
    if (fs.existsSync(root)) sources.push({ id: 'proj:' + name, label: 'project ' + name, root, maxDepth: 6 });
}

module.exports = sources;
module.exports.PROJECT_ROOT = PROJECT;

// time: real 2026-12-16T04:04:03.900Z  |  warped 2026-12-16T04:04:24.035Z (+00:00:11.919)  |  5.0x  |  saved 11.919s  |  real 00:00:05.960  |  modelled 00:00:17.879  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
