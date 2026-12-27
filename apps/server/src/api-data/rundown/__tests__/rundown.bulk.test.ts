import { parseBulkEventRows } from '../rundown.utils.js';

describe('parseBulkEventRows()', () => {
  it('accepts valid rows and defaults title and note', () => {
    const { rows, errors } = parseBulkEventRows([
      { duration: 600_000 },
      { title: 'Talk', duration: 300_000, note: 'intro', timeStart: 3_600_000 },
    ]);

    expect(errors).toStrictEqual([]);
    expect(rows).toStrictEqual([
      { title: '', note: '', duration: 600_000 },
      { title: 'Talk', note: 'intro', duration: 300_000, timeStart: 3_600_000 },
    ]);
  });

  it('reports invalid rows with their index', () => {
    const { rows, errors } = parseBulkEventRows([
      { title: 'Good', duration: 1_000 },
      null,
      { title: 'Bad duration', duration: -1 },
      { title: 'Missing duration' },
      { title: 42, duration: 1_000, note: 7 },
      { title: 'Bad start', duration: 1_000, timeStart: 86_400_000 },
      { title: 'Too long', duration: 86_400_000 },
    ]);

    expect(rows).toStrictEqual([{ title: 'Good', note: '', duration: 1_000 }]);
    expect(errors.map((error) => error.row)).toStrictEqual([1, 2, 3, 4, 5, 6]);
    expect(errors[0].message).toContain('object');
    expect(errors[1].message).toBe('Duration must be a valid time');
    expect(errors[2].message).toBe('Duration must be a valid time');
    expect(errors[3].message).toContain('Title must be text');
    expect(errors[3].message).toContain('Note must be text');
    expect(errors[4].message).toBe('Start must be a valid time');
    expect(errors[5].message).toBe('Duration must be a valid time');
  });
});
