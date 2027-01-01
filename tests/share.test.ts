import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareLink } from '../client/src/share.ts';

const at = (href: string) => new URL(href);

test('a link shared from localhost uses an address others can reach', () => {
  const lan = 'http://192.168.1.7:3000';
  assert.equal(shareLink(at('http://localhost:3000/?x=1'), lan, 'KTVB'), 'http://192.168.1.7:3000/?room=KTVB');
  assert.equal(shareLink(at('http://127.0.0.1:3000/'), lan, 'KTVB'), 'http://192.168.1.7:3000/?room=KTVB');
});

test('otherwise the link keeps the address you are using', () => {
  assert.equal(shareLink(at('https://paint.example/?room=OLDD#a'), 'http://10.0.0.2:3000', 'KTVB'), 'https://paint.example/?room=KTVB');
  assert.equal(shareLink(at('http://localhost:3000/'), null, 'KTVB'), 'http://localhost:3000/?room=KTVB');
});
