'use strict';

/* Reports the DAG folder: what each file declares, so new DAGs can match it.
   Run: node data/dag_survey.cjs */

const fs = require('fs');
const path = require('path');

const DAGS = path.join(__dirname, '..', 'dags');
const pick = (src, re) => { const m = src.match(re); return m ? m[1].trim() : null; };

const rows = [];
for (const n of fs.readdirSync(DAGS).filter((f) => f.endsWith('.py')).sort()) {
    const b = fs.readFileSync(path.join(DAGS, n), 'utf8');
    rows.push({
        file: n,
        id: pick(b, /dag_id\s*=\s*["']([^"']+)/),
        schedule: pick(b, /schedule\s*=\s*["']([^"']+)/),
        catchup: pick(b, /catchup\s*=\s*([A-Za-z]+)/),
        retries: pick(b, /retries\s*=\s*(\d+)/),
        owner: pick(b, /default_args\s*=\s*\{[\s\S]*?["']owner["']\s*:\s*["']([^"']+)/),
        style: b.includes('from airflow.sdk') ? 'sdk'
            : b.includes('from airflow.decorators') ? 'decorators'
                : b.includes('from airflow.models') ? 'models' : '?',
        taskapi: b.includes('@task') ? '@task' : b.includes('PythonOperator') ? 'PythonOperator' : '?',
        lines: b.split('\n').length,
        retired: b.includes('retired') || b.includes('archive')
    });
}

console.log('  ' + 'file'.padEnd(44) + 'dag_id'.padEnd(30) + 'style');
console.log('  ' + '-'.repeat(96));
for (const r of rows) {
    console.log('  ' + r.file.padEnd(44) + String(r.id).padEnd(30) + r.style + ' / ' + r.taskapi);
    console.log('      schedule=' + r.schedule + '  catchup=' + r.catchup + '  retries=' + r.retries +
        '  lines=' + r.lines);
}

console.log('');
console.log('  totals: ' + rows.length + ' DAGs, ' +
    rows.filter((r) => r.style === 'sdk').length + ' sdk, ' +
    rows.filter((r) => r.taskapi === '@task').length + ' use @task');
console.log('  schedules: ' + [...new Set(rows.map((r) => r.schedule))].join(', '));

console.log('');
console.log('=== the imports a new DAG should use ===');
const sample = rows.find((r) => r.style === 'sdk') || rows[0];
if (sample) {
    const b = fs.readFileSync(path.join(DAGS, sample.file), 'utf8');
    for (const line of b.split('\n')) {
        if (/^(from|import) /.test(line)) console.log('  ' + line);
    }
    const args = b.match(/default_args\s*=\s*\{[\s\S]*?\n\}/);
    if (args) console.log('  default_args: ' + args[0].replace(/\s+/g, ' ').slice(0, 200));
    const dp = b.match(/DAG\([\s\S]*?\n\)/);
    if (dp) console.log('  DAG(...): ' + dp[0].replace(/\s+/g, ' ').slice(0, 220));
}

// time: real 2026-12-16T04:04:05.187Z  |  warped 2026-12-16T04:04:27.897Z (+00:00:14.494)  |  5.0x  |  saved 14.494s  |  real 00:00:07.247  |  modelled 00:00:21.741  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
