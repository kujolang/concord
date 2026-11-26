import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = process.env.KUJO_RUNTIME_BIN;
if (!runtime || !isAbsolute(runtime)) throw new Error('Set KUJO_RUNTIME_BIN to an absolute compatible Kujo executable.');
const modes = [[], ['--interpreter']];
for (const flags of modes) {
  const directory = await mkdtemp(join(tmpdir(), 'concord-native-tests-'));
  try {
    for (const path of ['README.md', 'kennel.toml', 'kujo.toml', 'concord.spec.yml', 'concord.kujo', 'src', 'tests', 'examples', 'docs']) {
      await cp(join(source, path), join(directory, path), { recursive: true });
    }
    // The fixed test driver is placed next to src for isolated module imports.
    await cp(join(source, 'tests/concord_tests.kujo'), join(directory, 'native-tests.kujo'));
    const result = spawnSync(runtime, ['run', '--isolated-imports', ...flags, 'native-tests.kujo'], { cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 2_000_000 });
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    assert.ifError(result.error);
    assert.equal(result.status, 0, `${flags.length ? 'interpreter' : 'VM'} assertions failed`);
    const summary = JSON.parse(result.stdout.trim().split('\n').at(-1));
    assert.equal(summary.passed, 106, 'Every registered assertion must execute');
    assert.equal(summary.failed, 0);
    const driver = (await readFile(join(directory, 'native-tests.kujo'), 'utf8')).replace(/\r\n/g, '\n');
    const negativeDriver = driver.replace('\ntest_common()\n', '\ncheck(false, "runner negative control")\ntest_common()\n');
    assert.notEqual(negativeDriver, driver, 'Negative-control assertion must be injected');
    await writeFile(join(directory, 'negative-control.kujo'), negativeDriver);
    // Fresh fixture names let the negative control exercise the full suite again.
    for (const path of ['.concord-recursive-fixture', '.concord-worktree-fixture', '.concord-cli-docs-fixture', '.concord-nested-docs-fixture', '.concord-oversized-fixture', '.concord-examples-fixture', '.concord-metadata-fixture', '.concord-snapshot-fixture']) await rm(join(directory, path), { recursive: true, force: true });
    const negative = spawnSync(runtime, ['run', '--isolated-imports', ...flags, 'negative-control.kujo'], { cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 2_000_000 });
    assert.ifError(negative.error);
    assert.equal(negative.status, 1, 'A failed assertion must produce a failing process');
    assert.equal(JSON.parse(negative.stdout.trim().split('\n').at(-1)).failed, 1);

    const fixture = join(directory, 'cli-fixture'); await mkdir(fixture);
    await writeFile(join(fixture, 'kennel.toml'), '[package]\nname="fixture"\nversion="1.0.0"\n[kujo]\nentry="tool.kujo"\n');
    await writeFile(join(fixture, 'tool.kujo'), 'write_file("project-executed.txt", "unexpected execution")\nsubcommand := "scan"\nif subcommand == "scan" { print("ok") }\n');
    await writeFile(join(fixture, 'README.md'), '# fixture\n![Version](https://img.shields.io/badge/version-9.0.0-black)\n```sh\nkujo run tool.kujo scan\n```\n');
    function invoke(args, status, target = fixture) {
      const result = spawnSync(runtime, ['run', '--isolated-imports', ...flags, 'concord.kujo', '--', ...args, ...(args[0] === 'version' ? [] : ['--dir', target])], { cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 2_000_000 });
      assert.ifError(result.error);
      assert.equal(result.status, status, `${args.join(' ')}: ${result.stderr} ${result.stdout}`);
      return result.stdout;
    }
    const packageVersion = (await readFile(join(directory, 'kennel.toml'), 'utf8')).match(/^version = "([^"]+)"/m)[1];
    assert.ok(invoke(['version'], 0).startsWith(`Concord v${packageVersion}\n`), 'CLI version must match the installed package');
    const scan = JSON.parse(invoke(['scan', '--format', 'json'], 1));
    assert.equal(scan.summary.highest_severity, 'high');
    assert.ok(scan.findings.some(item => item.id === 'version-inconsistency'));
    assert.ok(JSON.parse(invoke(['check', 'versions', '--format', 'json'], 3)).some(item => item.id === 'version-inconsistency'));
    assert.equal(JSON.parse(invoke(['report', '--format', 'json'], 0)).summary.highest_severity, 'high');
    assert.match(invoke(['scan'], 1), /# Concord Drift Report/);
    assert.match(invoke(['tasks'], 0), /# Concord Fix Tasks/);
    const output = join(directory, 'published-report.json');
    await writeFile(output, 'previous report');
    invoke(['scan', '--format', 'json', '--output', output], 1);
    assert.equal(JSON.parse(await readFile(output, 'utf8')).summary.highest_severity, 'high');
    assert.match(invoke(['scan', '--output', join(directory, 'missing-parent', 'report.md')], 2), /Could not write output/);
    if (process.platform !== 'win32') {
      const target = join(directory, 'separate-note.txt');
      const alias = join(directory, 'report-alias.md');
      await writeFile(target, 'separate report');
      await symlink(target, alias);
      invoke(['scan', '--output', alias], 1);
      assert.equal(await readFile(target, 'utf8'), 'separate report');
      assert.match(await readFile(alias, 'utf8'), /Concord Drift Report/);
    }

    const externalDocs = join(directory, 'separate-docs');
    await mkdir(externalDocs);
    await writeFile(join(externalDocs, 'activity.md'), '# Separate project documentation\n');
    await symlink(externalDocs, join(fixture, 'docs'), process.platform === 'win32' ? 'junction' : 'dir');
    const bounded = JSON.parse(invoke(['check', 'cli-docs', '--format', 'json'], 3));
    assert.ok(bounded.some(item => item.id === 'cli-docs-alignment-discovery-truncated'));
    assert.ok(bounded.every(item => !String(item.source_artifact).includes('activity.md')));

    const many = join(directory, 'entry-ceiling');
    const manyDocs = join(many, 'docs');
    await mkdir(manyDocs, {recursive:true});
    for (let index = 0; index <= 2048; index++) await writeFile(join(manyDocs, `sample-${index}.txt`), '');
    const ceiling = JSON.parse(invoke(['check', 'cli-docs', '--format', 'json'], 3, many));
    assert.ok(ceiling.some(item => item.id === 'cli-docs-alignment-discovery-truncated'));
    for (let index = 1001; index <= 2048; index++) await rm(join(manyDocs, `sample-${index}.txt`));
    await writeFile(join(many, 'README.md'), '# Paged docs fixture\n');
    await writeFile(join(many, 'main.kujo'), 'subcommand := "scan"\nif subcommand == "scan" { print("ok") }\n');
    await writeFile(join(manyDocs, 'z-last.md'), '```sh\nkujo run main.kujo publish\n```\n');
    const paged = JSON.parse(invoke(['check', 'cli-docs', '--format', 'json'], 3, many));
    assert.ok(paged.some(item => String(item.source_artifact).includes('z-last.md')));
    assert.ok(paged.every(item => item.id !== 'cli-docs-alignment-discovery-truncated'));

    const rootEntry = join(directory, 'parent-tool.kujo');
    const child = join(directory, 'child-project');
    await mkdir(child);
    await writeFile(rootEntry, 'subcommand := "export"\nif subcommand == "export" { print("parent") }\n');
    await writeFile(join(child, 'kennel.toml'), '[kujo]\nentry="../parent-tool.kujo"\n');
    await writeFile(join(child, 'main.kujo'), 'subcommand := "scan"\nif subcommand == "scan" { print("child") }\n');
    await writeFile(join(child, 'README.md'), '```sh\nkujo run main.kujo export\n```\n');
    const childCheck = JSON.parse(invoke(['check', 'cli-docs', '--format', 'json'], 3, child));
    assert.ok(childCheck.some(item => item.id.startsWith('cli-docs-') && String(item.target_artifact).endsWith('main.kujo')));
    if (process.platform !== 'win32') {
      const relativeReport = 'relative-report.json';
      const wrapped = spawnSync('bash', [join(source, 'kujo'), 'run', '--isolated-imports',
        ...flags, 'concord.kujo', '--', 'report', '--dir', 'cli-fixture', '--format', 'json',
        '--output', relativeReport], {cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 2_000_000});
      assert.ifError(wrapped.error);
      assert.equal(wrapped.status, 0, wrapped.stderr);
      assert.equal(JSON.parse(await readFile(join(directory, relativeReport), 'utf8')).summary.highest_severity, 'high');
    }
    await assert.rejects(access(join(directory, 'project-executed.txt')));
    await assert.rejects(access(join(fixture, 'project-executed.txt')));
    console.log(`${flags.length ? 'Interpreter' : 'VM'}: ${summary.passed} assertions, negative control and CLI contracts passed`);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
