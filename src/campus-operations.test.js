import {
  buildOperationsCsv,
  formatAge,
  selectRecentReports,
  summarizeReports,
} from './campus-operations';

const NOW = Date.parse('2026-12-14T12:00:00.000Z');

function report(overrides = {}) {
  return {
    id: 'report-1',
    area: 'Academic Block',
    service: 'Mobile data',
    status: 'degraded',
    observedAt: '2026-12-14T11:45:00.000Z',
    shared: true,
    demo: false,
    ...overrides,
  };
}

test('selects only shared, non-demo reports inside the requested time range', () => {
  const result = selectRecentReports([
    report(),
    report({ id: 'old', observedAt: '2026-12-13T10:00:00.000Z' }),
    report({ id: 'future', observedAt: '2026-12-14T12:05:00.000Z' }),
    report({ id: 'invalid', observedAt: 'not-a-date' }),
    report({ id: 'local', shared: false }),
    report({ id: 'demo', demo: true }),
  ], NOW, 24);

  expect(result.map((item) => item.id)).toEqual(['report-1']);
  expect(result[0]._ageMinutes).toBe(15);
});

test('summarizes statuses, services and area distribution without calling reports verified incidents', () => {
  const items = [
    { ...report(), _observedAtMs: NOW - 60_000 },
    { ...report({ id: '2', status: 'down', service: 'Power' }), _observedAtMs: NOW - 120_000 },
    { ...report({ id: '3', area: 'Library', status: 'working' }), _observedAtMs: NOW - 180_000 },
    { ...report({ id: '4', area: 'library', status: 'degraded' }), _observedAtMs: NOW - 240_000 },
  ];

  const summary = summarizeReports(items);
  expect(summary.total).toBe(4);
  expect(summary.byStatus).toEqual({ working: 1, degraded: 2, down: 1 });
  expect(summary.byService).toEqual({ 'Mobile data': 3, Power: 1 });
  expect(summary.locationCount).toBe(2);
  expect(summary.attentionCount).toBe(3);
  expect(summary.locationBreakdown[0].area).toBe('Academic Block');
  expect(summary.locationBreakdown[0].down).toBe(1);
});

test('exports structured report and fresh device fields while excluding notes and coordinates', () => {
  const csv = buildOperationsCsv([
    report({
      area: 'Academic Block',
      note: 'Private student name and phone should never be exported',
      latitude: 24.5,
      longitude: 73.7,
    }),
  ], [
    {
      area: 'Academic Block',
      service: 'wifi',
      status: 'working',
      internetValidated: true,
      observedAt: '2026-12-14T11:59:00.000Z',
    },
    {
      area: 'Academic Block',
      service: 'mobile-data',
      status: 'down',
      internetValidated: false,
      observedAt: '2026-12-14T11:20:00.000Z',
    },
  ], NOW);

  expect(csv).toContain('community_report');
  expect(csv).toContain('device_connectivity_observation');
  expect(csv).toContain('Wi-Fi internet');
  expect(csv).toContain('true');
  expect(csv).not.toContain('Private student name');
  expect(csv).not.toContain('24.5');
  expect(csv).not.toContain('73.7');
  // The 40-minute-old device observation is outside the 15-minute feed.
  expect(csv).not.toContain('Mobile data internet');
  expect(csv.split('\r\n').filter(Boolean).length).toBe(3);
});

test('protects exported text from spreadsheet formula injection', () => {
  const directFormula = buildOperationsCsv([
    report({ area: '=HYPERLINK("https://example.invalid","click")' }),
  ], [], NOW);
  const whitespaceFormula = buildOperationsCsv([
    report({ area: '  =HYPERLINK("https://example.invalid","click")' }),
  ], [], NOW);

  expect(directFormula).toContain('"' + "'=HYPERLINK");
  expect(whitespaceFormula).toContain('"' + "'  =HYPERLINK");
});

test('formats report age with a non-negative, human-readable label', () => {
  expect(formatAge(NOW - 90_000, NOW)).toBe('1 min ago');
  expect(formatAge(NOW - 3_600_000, NOW)).toBe('1 hr ago');
  expect(formatAge('not-a-date', NOW)).toBe('Time unavailable');
});
