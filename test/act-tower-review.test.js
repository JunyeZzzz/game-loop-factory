// SB.5c. Replay the recorded facts without replaying four nights for every
// negative case. Only the full two-map examples require a map transition.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { towerGame } from '../scripts/tower-nights.mjs';
import { towerReport } from '../scripts/tower-review.mjs';
import { assessReceipt, digest, inspectReceipt, receipt, verifyReceipt } from '../scripts/review-receipt.mjs';

for (const id of ['oasis', 'snowpost']) {
  const game = towerGame(id);
  const { results } = JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/tower/' + id + '.json', import.meta.url)));
  const record = { work: game.camp.title, version: results[0].revision, checks: ['defence', 'nextNight'], plays: ['td'] };
  const { row, error } = verifyReceipt(results, record);
  assert.ifError(error);
  const replay = change => {
    const copy = structuredClone(row.evidence);
    change?.(copy);
    return receipt(row.runtime, towerReport(game, copy));
  };

  test(id + ' separates an idle hero from both four-night strategies and both input devices', () => {
    assert.equal(row.fingerprint, digest(game));
    assert.deepEqual(row, replay());
    assert.deepEqual(row.limits, []);
    const { gaps, observations } = assessReceipt(results, record);
    assert.deepEqual(gaps, []);
    assert.deepEqual(observations.map((o) => o.key), id === 'snowpost' ? ['defence'] : []);
    if (id === 'snowpost') assert.match(observations[0].fact, /主角原地不打.*40\/40/);
    assert.equal(row.evidence.towers[0].held, id === 'snowpost');
    assert.ok(row.evidence.nights.every(r => r.held));
    assert.ok(row.evidence.hero.every(r => r.held));
    assert.notDeepEqual(row.evidence.hero[3].tree, row.evidence.nights[3].tree);
    assert.ok(row.evidence.hero[3].hero.power > row.evidence.nights[3].hero.power);
    assert.ok(row.evidence.hero[3].ours < row.evidence.nights[3].ours);
  });

  test(id + ' cannot substitute a victory fixture for combat, a different map, spending or a reloaded save', () => {
    for (const [change, reason] of [
      [e => delete e.towers, /不出手/],
      [e => e.nights.pop(), /换图/],
      [e => { e.hero[3].map = game.camp.name; }, /换图/],
      [e => { e.nights[2].put = 0; }, /布防/],
      [e => { e.hero[3].tree = []; }, /丢失已有强化/],
      [e => { e.nights[3].gold.start++; e.nights[3].gold.left++; }, /结余/],
      [e => { e.hero = e.nights; }, /人物投入/],
      [e => delete e.controls.desktop.fresh, /desktop/],
      [e => delete e.controls.touch.seededVictory.reopened, /touch/],
      [e => { e.controls.touch.fingerprint = digest(game.camp); }, /touch/],
    ]) {
      const changed = replay(change);
      assert.match(changed.limits.join(), reason);
      const gaps = inspectReceipt([changed], { ...record, version: changed.revision });
      assert.ok(gaps.includes('试跑有未覆盖项'));
    }
  });
}
