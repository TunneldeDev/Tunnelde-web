import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, matchesSearch, parseSearch, readSearch, writeSearch } from '../src/lib/search.ts';

const quick = {
  id: 'quick-commands',
  names: ['Quick Commands', '快捷命令'],
  descriptions: ['Save named shell commands', '保存常用 Shell 命令'],
  author: 'TunneldeDev',
  tags: ['commands', 'ssh'],
  tagNames: ['命令', 'SSH'],
  category: 'workflow',
  runtime: 'frontend',
};

test('matches catalog queries in English and Chinese, including qualifiers and phrases', () => {
  for (const q of ['quick', '@plugin:quick', '@PLUGIN:"QUICK COMMANDS"', 'QuIcK-CoMmAnDs', '"Quick Commands"',
    '“快捷命令”', 'Ｑｕｉｃｋ', '@id:quick-commands', '@tag:命令 @author:tunnel', '@runtime:frontend', '@name:', '  ']) {
    assert.ok(matchesSearch(quick, { ...emptyState, q }), q);
  }
  for (const q of ['"Commands Quick"', '@name:quick-commands', '@plugin:prettier', 'quick nonexistent',
    '@tag:frontend', '@unknown:quick']) {
    assert.equal(matchesSearch(quick, { ...emptyState, q }), false, q);
  }
});

test('composes free text, field qualifiers, category, tag and runtime', () => {
  const filters = { q: 'quick @tag:ssh', category: 'workflow', tag: 'commands', runtime: 'frontend' };
  assert.ok(matchesSearch(quick, filters));
  assert.equal(matchesSearch(quick, { ...filters, tag: 'command' }), false);
  assert.equal(matchesSearch(quick, { ...filters, category: 'files' }), false);
  assert.equal(matchesSearch(quick, { ...filters, runtime: 'node' }), false);
  assert.deepEqual(parseSearch('@name:"Quick Com'), [{ field: 'name', term: 'quick com' }]);
});

test('reads shareable URL state and clears filters independently from unrelated params', () => {
  const choices = { category: ['workflow'], tag: ['ssh'], runtime: ['frontend'] };
  const initial = new URLSearchParams('q=%40plugin%3Aquick&category=WORKFLOW&tag=ssh&runtime=invalid&ref=nav');
  const selected = readSearch(initial, choices);
  assert.deepEqual(selected, { q: '@plugin:quick', category: 'workflow', tag: 'ssh', runtime: '' });
  assert.deepEqual(readSearch(writeSearch(initial, selected), choices), selected);
  assert.equal(writeSearch(initial, emptyState).toString(), 'ref=nav');
  assert.equal(readSearch(new URLSearchParams({ q: 'a'.repeat(500) }), choices).q.length, 300);
});
