import { expect, test } from 'vitest';
import { parseFilter } from './filterExpr';
import { getByPath, leafPaths, setIndex, shortPath, suggestPaths } from './path';

const message = { batch: { trays: [{ name: 'A' }, { name: 'B', weight: 5 }, { name: 'C' }] }, matrix: [{ row: [1, 2] }], id: 7 };
const paths = leafPaths(message);

test('one path for all elements of an array, with the fields of each of them', () => {
  expect(paths).toEqual(['batch.trays[0].name', 'batch.trays[0].weight', 'matrix[0].row[0]', 'id']);
});

test('any element can be read and filtered', () => {
  expect(getByPath(message, 'batch.trays[2].name')).toBe('C');
  expect(getByPath(message, 'batch.trays[9].name')).toBeUndefined();
  const filter = parseFilter('batch.trays[1].name == "B" && matrix[0].row[1] == 2');
  expect(filter.ok && filter.eval(message)).toBe(true);
});

test('an index is replaced by its position', () => {
  expect(setIndex('matrix[0].row[0]', 1, 12)).toBe('matrix[0].row[12]');
});

test('a short name keeps the index', () => {
  expect(shortPath('batch.trays[3].name')).toBe('trays[3].name');
  expect(shortPath('setting.top')).toBe('top');
  expect(shortPath('id')).toBe('id');
});

test('suggestions keep the typed index', () => {
  expect(suggestPaths(paths, 'batch.trays[3].na')).toEqual(['batch.trays[3].name']);
  expect(suggestPaths(paths, 'trays[12')).toEqual(['batch.trays[12].name', 'batch.trays[12].weight']);
  expect(suggestPaths(paths, 'row[')).toEqual(['matrix[0].row[0]']);
  expect(suggestPaths(paths, 'row[4')).toEqual(['matrix[0].row[4]']);
  expect(suggestPaths(paths, 'batch.trays[3].name')).toEqual([]);
  expect(suggestPaths(paths, 'batch.trays[].name')).toEqual([]);
});
