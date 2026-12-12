import test from 'node:test';
import assert from 'node:assert/strict';
import { pageNumbers, productWindow, catalogPageSize } from '../src/utils/pagination.ts';
test('numbered pagination keeps the edges and the current page within reach', () => {
  assert.deepEqual(pageNumbers(1, 78), [1, 2, 3, 4, 'gap', 78]);
  assert.deepEqual(pageNumbers(19, 78), [1, 'gap', 18, 19, 20, 'gap', 78]);
  assert.deepEqual(pageNumbers(78, 78), [1, 'gap', 75, 76, 77, 78]);
  assert.deepEqual(pageNumbers(2, 4), [1, 2, 3, 4]);
  assert.deepEqual(pageNumbers(2, 5), [1, 2, 3, 4, 5]);
});
test('desktop renders 24 items per page with a partial last page', () => {
  assert.equal(catalogPageSize, 24);
  assert.deepEqual(productWindow(55, 1, 24, true), {
    start: 24,
    end: 48,
    page: 1,
    pageCount: 3,
    remaining: 7,
  });
  assert.equal(productWindow(55, 2, 24, true).end, 55);
  assert.equal(productWindow(48, 1, 24, true).pageCount, 2);
});
test('compact mode accumulates pages without moving the first item', () => {
  assert.equal(catalogPageSize, 24);
  assert.equal(productWindow(55, 0, 0, false).end, 24);
  assert.equal(productWindow(55, 0, 48, false).start, 0);
  assert.equal(productWindow(55, 0, 48, false).end, 48);
  assert.equal(productWindow(55, 0, 72, false).remaining, 0);
});
test('shrinking result sets and zero results do not expose an empty out of range page', () => {
  assert.equal(productWindow(5, 9, 24, true).page, 0);
  assert.equal(productWindow(0, 9, 24, true).end, 0);
  assert.equal(productWindow(0, 9, 24, true).pageCount, 0);
});
