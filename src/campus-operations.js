const DEFAULT_WINDOW_HOURS = 24;

function toTimestamp(value) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp) ? timestamp : null;
}

function reportTimestamp(report) {
  return toTimestamp(report && (report.observedAt || report.createdAt));
}

function ageMinutesAt(timestamp, nowMs) {
  return Math.max(0, (nowMs - timestamp) / 60000);
}

export function selectRecentReports(reports, now = Date.now(), windowHours = DEFAULT_WINDOW_HOURS) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeWindowHours = Number.isFinite(Number(windowHours))
    ? Math.min(24 * 30, Math.max(1, Number(windowHours)))
    : DEFAULT_WINDOW_HOURS;
  const cutoff = safeNow - safeWindowHours * 60 * 60 * 1000;

  return (Array.isArray(reports) ? reports : [])
    .filter((report) => report && report.shared === true && report.demo !== true)
    .map((report) => {
      const timestamp = reportTimestamp(report);
      return timestamp === null
        ? null
        : { ...report, _observedAtMs: timestamp, _ageMinutes: ageMinutesAt(timestamp, safeNow) };
    })
    // Future-dated or invalid timestamps are excluded rather than presented as fresh.
    .filter((report) => report && report._observedAtMs <= safeNow && report._observedAtMs >= cutoff)
    .sort((a, b) => b._observedAtMs - a._observedAtMs);
}

export function summarizeReports(reports) {
  const items = Array.isArray(reports) ? reports : [];
  const byStatus = { working: 0, degraded: 0, down: 0 };
  const byService = {};
  const locations = new Map();

  for (const report of items) {
    if (Object.prototype.hasOwnProperty.call(byStatus, report.status)) {
      byStatus[report.status] += 1;
    }

    const service = String(report.service || 'Unknown');
    byService[service] = (byService[service] || 0) + 1;

    const area = String(report.area || 'Unspecified area').trim() || 'Unspecified area';
    const key = area.toLocaleLowerCase('en');
    const current = locations.get(key) || {
      area,
      reports: 0,
      down: 0,
      degraded: 0,
      latestObservedAtMs: 0,
    };
    current.reports += 1;
    if (report.status === 'down') current.down += 1;
    if (report.status === 'degraded') current.degraded += 1;
    current.latestObservedAtMs = Math.max(current.latestObservedAtMs, report._observedAtMs || 0);
    locations.set(key, current);
  }

  const locationBreakdown = Array.from(locations.values())
    .sort((a, b) => b.down - a.down || b.degraded - a.degraded || b.reports - a.reports || a.area.localeCompare(b.area));

  return {
    total: items.length,
    byStatus,
    byService,
    locationCount: locations.size,
    attentionCount: byStatus.down + byStatus.degraded,
    latestObservedAtMs: items.reduce(
      (latest, report) => Math.max(latest, report._observedAtMs || 0),
      0,
    ),
    locationBreakdown,
  };
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Prevent spreadsheet formula execution when a field begins with a formula marker.
  if (/^[\\s\\u0000-\\u001f]*[=+\\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function csvRow(values) {
  return values.map(csvCell).join(',');
}

export function buildOperationsCsv(reports, connectivityObservations, now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const generatedAt = new Date(safeNow).toISOString();
  const headers = [
    'generated_at',
    'record_type',
    'area',
    'service',
    'status',
    'observed_at',
    'age_minutes',
    'source',
    'internet_validated',
  ];
  const rows = [csvRow(headers)];

  for (const report of Array.isArray(reports) ? reports : []) {
    if (!report || report.shared !== true || report.demo === true) continue;
    const timestamp = reportTimestamp(report);
    if (timestamp === null || timestamp > safeNow) continue;
    rows.push(csvRow([
      generatedAt,
      'community_report',
      report.area,
      report.service,
      report.status,
      new Date(timestamp).toISOString(),
      Math.floor(ageMinutesAt(timestamp, safeNow)),
      'community_submitted_unverified',
      '',
    ]));
  }

  for (const observation of Array.isArray(connectivityObservations) ? connectivityObservations : []) {
    if (!observation) continue;
    const timestamp = toTimestamp(observation.observedAt);
    if (timestamp === null || timestamp > safeNow || safeNow - timestamp > 15 * 60 * 1000) continue;
    const service = observation.service === 'wifi'
      ? 'Wi-Fi internet'
      : observation.service === 'mobile-data'
        ? 'Mobile data internet'
        : '';
    if (!service || !['working', 'degraded', 'down'].includes(observation.status)) continue;
    rows.push(csvRow([
      generatedAt,
      'device_connectivity_observation',
      observation.area,
      service,
      observation.status,
      new Date(timestamp).toISOString(),
      Math.floor(ageMinutesAt(timestamp, safeNow)),
      'android_connectivity_agent_single_latest_observation',
      observation.internetValidated === true ? 'true' : 'false',
    ]));
  }

  return rows.join('\\r\\n') + '\\r\\n';
}

export function formatAge(timestamp, now = Date.now()) {
  const value = typeof timestamp === 'number' ? timestamp : toTimestamp(timestamp);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (value === null || !Number.isFinite(value)) return 'Time unavailable';
  const minutes = Math.max(0, Math.floor(((Number.isFinite(nowMs) ? nowMs : Date.now()) - value) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' hr ago';
  return Math.floor(minutes / 1440) + ' day(s) ago';
}
