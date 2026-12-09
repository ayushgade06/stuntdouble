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
