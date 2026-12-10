import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge, panel, percept } from '../judge.js';

const answers = panel().map((question) => {
  const values = question.type === 'choice'
    ? question.choices.map((choice) => choice.value)
    : question.levels.map((_, i) => i);
  return {
    name: question.name,
    probabilities: values.map((value, i) => ({ value, probability: i === 0 ? 1 : 0 })).reverse(),
  };
});

test('decodes named API probabilities independently of ordering', () => {
  const eye = percept(answers);
  assert.equal(eye.hue, 0);
  assert.equal(eye.saturation, 0.05);
  assert.ok(Math.abs(eye.width - 0.03) < 1e-10);
  assert.deepEqual(eye.shape, [0.05, 0.1, 0, 0, 0, 0.1]);
  assert.deepEqual(eye.surface, [0.05, 0.07, 0, 0]);
  assert.throws(() => percept(answers.slice(0, -1)), /Incomplete/);
  const invalid = structuredClone(answers);
  invalid[0].probabilities[0].probability = NaN;
  assert.throws(() => percept(invalid), /Invalid/);
});

test('judges one image through the local proxy without credentials in the browser', async (t) => {
  const photo = 'data:image/jpeg;base64,/9j/2Q==';
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/judge');
    assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload.input, [{ role: 'user', content: [{ type: 'input_image', image_url: photo }] }]);
    assert.deepEqual(payload.questions, panel());
    return Response.json({ answers, usage: { total_tokens: 42 } });
  });
  assert.deepEqual((await judge(photo)).percept, percept(answers));
  assert.equal(fetch.mock.callCount(), 1);
});
