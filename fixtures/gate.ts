import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RECORDING_FILE } from '../src/record.ts';
import type { Group, Report } from '../src/report.ts';
import { startAngularFixture } from './server.ts';

const root = resolve(import.meta.dirname, '..');

async function directories(path: string) {
  return (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

async function fixtureSources() {
  const recordings = join(root, 'recordings');
  const sources: string[] = [];
  for (const source of await directories(recordings)) {
    const folder = join(recordings, source);
    let unreadable: string | undefined;
    for (const id of await directories(folder)) {
      const path = join(folder, id, RECORDING_FILE);
      try {
        const { suite } = JSON.parse(await readFile(path, 'utf8'));
        if (typeof suite !== 'string') throw new Error('missing suite');
        if (suite === 'fixture') {
          sources.push(source);
          unreadable = undefined;
          break;
        }
      } catch (error) {
        unreadable ??= `${id}/${RECORDING_FILE}: ${(error as Error).message}`;
      }
    }
    if (unreadable) {
      console.error(`FAIL  ${source}: cannot identify suite in ${unreadable}`);
      process.exitCode = 1;
    }
  }
  if (!sources.length) throw new Error('No fixture recordings found under recordings/.');
  return sources;
}

function ariaMismatch(report: Report) {
  if (report.result !== 'fail' || report.cases.some((item) => item.error || item.lock || item.steps.length !== item.stepCount)) return false;
  const differences = report.distinct?.differences ?? [];
  const wrongAttribute = ({ path, example }: Group) =>
    path.endsWith('.aria-expanded') && example.expected === 'true' && example.actual === 'false';
  return differences.some((d) => d.layer === 'accessibility' && wrongAttribute(d)) && differences.every((d) =>
    ((d.layer === 'accessibility' || d.layer === 'dom') && wrongAttribute(d)) ||
    (d.layer === 'accessibility' && d.path.endsWith('.expanded') && d.kind === 'missing' && d.example.expected === true)
  );
}

async function gate(cwd: string, source: string, url: string, seeded = false) {
  const label = seeded ? `${source} (?bug=aria)` : source;
  const child = spawn(process.execPath, [join(root, 'src/cli.ts'), 'gate', 'fixture', '--source', source, '--url', url], {
    cwd, stdio: ['ignore', 'ignore', 'inherit'],
  });
  const [code, signal] = await once(child, 'close');
  const path = join(cwd, 'reports', source, 'report.json');
  const report: Report | undefined = await readFile(path, 'utf8').then(JSON.parse).catch(() => undefined);
  if (code === 0 && !seeded && report?.result === 'pass') {
    console.log(`PASS  ${label}: ${report.cases.length} passed`);
    return true;
  }
  let reason = signal ? `gate stopped by ${signal}` : `gate exited ${code}`;
  if (code === 0) reason = seeded ? 'gate passed with the seeded bug' : 'gate did not produce a passing report';
  if (code === 1) {
    if (report && seeded && ariaMismatch(report)) {
      console.log(`PASS  ${label}: gate detected aria-expanded true → false`);
      return true;
    }
    const failed = report?.cases.find((item) => item.result === 'fail');
    if (failed) {
      const step = failed.steps.find((step) => step.result === 'fail');
      const difference = step && Object.values(step.layers).flatMap((layer) => layer.first)[0];
      reason = `${failed.id}: ${failed.lock?.[0] ?? failed.error ?? difference?.path ?? 'case failed'}`;
    }
    if (seeded) reason = `expected the aria-expanded mismatch, got ${reason}`;
  }
  console.error(`FAIL  ${label}: ${reason}`);
  return false;
}

async function main() {
  const fixture = await startAngularFixture();
  try {
    const sources = await fixtureSources();
    // The CLI replaces reports/<source>. Keep its output separate from reports in the clone.
    const cwd = await mkdtemp(join(tmpdir(), 'angular-anything-fixture-'));
    try {
      for (const name of ['cases', 'recordings']) await symlink(join(root, name), join(cwd, name), 'junction');
      let firstPassing: string | undefined;
      for (const source of sources) {
        if (await gate(cwd, source, fixture.url)) firstPassing ??= source;
        else process.exitCode = 1;
      }
      if (firstPassing) {
        if (!(await gate(cwd, firstPassing, `${fixture.url}/?bug=aria`, true))) process.exitCode = 1;
      } else {
        console.error('Cannot check ?bug=aria because no source passed the clean gate.');
      }
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  } finally {
    await fixture.close();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
