// Run: npm test  (node --experimental-strip-types). Asserts the pure logic the screens rely on.
import assert from 'node:assert/strict'
import { tc, margin, stuntSentence, laneGroups, worstMargin, tickStep } from './format.ts'
import { parseMd } from './md.ts'

assert.equal(tc(11800), '00:11.800')
assert.equal(tc(61005), '01:01.005')
assert.equal(margin(-262, 'ms'), '−262 ms')
assert.equal(margin(38, 'ms'), '+38 ms')
assert.equal(
  stuntSentence({ type: 'stuck', channel: 'can0', can_id: 0x120, start_ms: 11800, duration_ms: 180 }),
  'Freeze can0 frame 0x120 at its last value for 180 ms from 00:11.800.',
)
assert.deepEqual(laneGroups(['radar_distance', 'true_distance', 'true_ttc', 'brake']), [
  { key: 'distance', signals: ['true_distance', 'radar_distance'] },
  { key: 'ttc', signals: ['true_ttc'] },
  { key: 'brake', signals: ['brake'] },
])
assert.equal(worstMargin({ props: [
  { name: 'a', type: 'response', verdict: 'pass', margin: 40, margin_unit: 'ms', first_violation_ms: null, latency_ms: 110, vacuous: false, triggers: 1, violations: 0 },
  { name: 'b', type: 'bound', verdict: 'fail', margin: -3, margin_unit: 'm', first_violation_ms: 5, latency_ms: null, vacuous: false, triggers: 1, violations: 1 },
] }, null)?.name, 'b')
assert.equal(worstMargin({ props: [
  { name: 'a', type: 'response', verdict: 'pass', margin: 40, margin_unit: 'ms', first_violation_ms: null, latency_ms: 110, vacuous: false, triggers: 1, violations: 0 },
  { name: 'r4', type: 'bound', verdict: 'pass', margin: 0, margin_unit: '', first_violation_ms: null, latency_ms: null, vacuous: false, triggers: 0, violations: 0 },
] }, null)?.name, 'a')
assert.equal(tickStep(30000), 5000)

const md = parseMd([
  '# Report', '', 'Found **1** cut in `aeb`. [x](javascript:alert(1))', '',
  '| take | verdict |', '|---|---:|', '| 07 | fail |', '', '- one', '- two', '', '```yaml', 'a: 1', '```',
].join('\n'))
assert.deepEqual(md.map((b) => b.t), ['h', 'p', 'table', 'ul', 'code'])
assert.ok(!JSON.stringify(md).includes('javascript:'), 'unsafe link must be dropped')
assert.equal(md[2].t === 'table' && md[2].align[1], 'right')

console.log('selfcheck ok')

// ---- derive.ts / highlight.ts ----
import { stuntCli, takeCommand, cutSceneId, parseBench, parseCodelab, elapsed, parseJson } from './derive.ts'
import { highlight } from './highlight.ts'
import { readFileSync } from 'node:fs'

assert.equal(stuntCli({ type: 'stuck', channel: 'can0', can_id: 0x120, start_ms: 14380, duration_ms: 120 }),
  'type=stuck,channel=can0,can_id=0x120,start_ms=14380,duration_ms=120')
assert.equal(takeCommand({ scene_id: 'aeb', sut: '/b/aebd', seed: '8388262126954591330', stunts: [{ type: 'delay', channel: 'can0', start_ms: 1, duration_ms: 2, delay_ms: 125 }] }),
  'sd take run aeb --target sim --sut /b/aebd --seed 8388262126954591330 --stunt "type=delay,channel=can0,start_ms=1,duration_ms=2,delay_ms=125"')
assert.equal(cutSceneId({ cut_path: '~\\cuts\\aeb-highway-r1-x.scene.yaml' }), 'aeb-highway-r1-x')
assert.equal(elapsed('2026-12-09T11:40:17.419+00:00', '2026-12-09T11:41:13.106+00:00'), '55.7 s')

const bench = parseBench(readFileSync(new URL('../../docs/demo/bench.md', import.meta.url), 'utf8'))
assert.deepEqual(bench.rows.map((r) => [r.strategy, r.found, r.of, r.median]), [['random', 3, 5, 9], ['agent', 5, 5, 1]])
assert.deepEqual(bench.rows[0].perSeed, [null, 29, null, 3, 9])

const lab = parseCodelab(readFileSync(new URL('../../docs/codelab/fake-a-sensor.md', import.meta.url), 'utf8'))
assert.equal(lab.meta.id, 'fake-a-sensor')
assert.ok(lab.steps.length >= 10 && lab.steps[0].title === 'Overview' && lab.steps[0].duration === '3:00')
assert.ok(!lab.steps.some((s) => s.title.startsWith('include')), 'headings inside code fences are not steps')

assert.deepEqual(highlight('int x = 0x1F; // hi', 'c').filter((t) => t.c).map((t) => t.c), ['kw', 'num', 'com'])
assert.equal(highlight('a: 1', 'yaml')[0].c, 'key')

// 64-bit seeds survive parsing exactly
assert.equal((parseJson('{"seed": 8388262126954591330, "budget": 12}') as { seed: string }).seed, '8388262126954591330')

console.log('selfcheck (derive) ok')
