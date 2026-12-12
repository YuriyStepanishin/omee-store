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
test('desktop renders 25 items per page with a partial last page', () => {
  assert.equal(catalogPageSize(true), 25);
  assert.deepEqual(productWindow(55, 1, 25, true), {
    start: 25,
    end: 50,
    page: 1,
    pageCount: 3,
    remaining: 5,
  });
  assert.equal(productWindow(55, 2, 25, true).end, 55);
});
test('compact mode accumulates pages without moving the first item', () => {
  assert.equal(catalogPageSize(false), 24);
  assert.equal(productWindow(55, 0, 0, false).end, 24);
  assert.equal(productWindow(55, 0, 48, false).start, 0);
  assert.equal(productWindow(55, 0, 48, false).end, 48);
  assert.equal(productWindow(55, 0, 72, false).remaining, 0);
});
test('shrinking result sets and zero results do not expose an empty out of range page', () => {
  assert.equal(productWindow(5, 9, 25, true).page, 0);
  assert.equal(productWindow(0, 9, 25, true).end, 0);
  assert.equal(productWindow(0, 9, 25, true).pageCount, 0);
});
