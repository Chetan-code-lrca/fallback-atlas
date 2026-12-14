import React, { useEffect, useMemo, useState } from 'react';
import {
  buildOperationsCsv,
  formatAge,
  selectRecentReports,
  summarizeReports,
} from './campus-operations';
import './CampusOperationsBrief.css';

const RANGE_OPTIONS = [
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 24 * 7 },
  { label: '30 days', hours: 24 * 30 },
];

const SERVICE_LABELS = {
  wifi: 'Wi-Fi internet',
  'mobile-data': 'Mobile data internet',
};

const STATUS_LABELS = {
  working: 'Working',
  degraded: 'Degraded',
  down: 'Down',
};

function StatusTag({ status }) {
  return (
    <span className={'campus-ops-status campus-ops-status-' + status}>
      {STATUS_LABELS[status] || 'Unknown'}
    </span>
  );
}

export function scopeConnectivityState(connectivity, selectedArea) {
  const area = String(selectedArea || '').trim();
  if (connectivity && connectivity.area === area) return connectivity;
  return {
    area,
    state: area ? 'loading' : 'disabled',
    enabled: false,
    observations: [],
    message: '',
  };
}

function exportFile(content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'fallback-atlas-campus-operations-brief-' +
    new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export default function CampusOperationsBrief({
  area,
  radiusKm = 1,
  reports = [],
  refreshToken = 0,
  apiMode = 'checking',
  onRefresh,
}) {
  const [windowHours, setWindowHours] = useState(24);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const selectedArea = String(area || '').trim();
  const [connectivity, setConnectivity] = useState({
    area: '',
    state: 'loading',
    enabled: false,
    observations: [],
    message: '',
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedArea) {
      setConnectivity({
        area: selectedArea,
        state: 'disabled',
        enabled: false,
        observations: [],
        message: 'Select a campus or public area to inspect its connectivity observations.',
      });
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    const params = new URLSearchParams({ area: selectedArea });
    setConnectivity({
      area: selectedArea,
      state: 'loading',
      enabled: false,
      observations: [],
      message: '',
    });

    fetch('/api/connectivity-observations?' + params.toString(), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    }).then(async (response) => {
      let payload = {};
      try {
        payload = await response.json();
      } catch (error) {
        payload = {};
      }

      if (cancelled) return;
      if (!response.ok) {
        setConnectivity({
          area: selectedArea,
          state: 'unavailable',
          enabled: false,
          observations: [],
          message: payload.message || 'Connectivity observations could not be loaded.',
        });
        return;
      }

      const enabled = payload.ingestionEnabled === true;
      setConnectivity({
        area: selectedArea,
        state: enabled ? 'ready' : 'disabled',
        enabled,
        observations: Array.isArray(payload.observations) ? payload.observations : [],
        message: enabled
          ? ''
          : 'The restricted Android connectivity feed is not enabled for this exact area label.',
      });
    }).catch((error) => {
      if (cancelled || (error && error.name === 'AbortError')) return;
      setConnectivity({
        area: selectedArea,
        state: 'unavailable',
        enabled: false,
        observations: [],
        message: 'Connectivity observations are temporarily unavailable.',
      });
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedArea, refreshToken]);

  // Never reuse a device snapshot whose area differs from the current selection.
  const activeConnectivity = scopeConnectivityState(connectivity, selectedArea);

  const recentReports = useMemo(
    () => selectRecentReports(reports, nowMs, windowHours),
    [reports, nowMs, windowHours],
  );
  const summary = useMemo(() => summarizeReports(recentReports), [recentReports]);

  const connectivityObservations = useMemo(() => activeConnectivity.observations
    .filter((item) => {
      const timestamp = Date.parse(String(item.observedAt || ''));
      return Number.isFinite(timestamp) &&
        timestamp <= nowMs &&
        nowMs - timestamp <= 15 * 60 * 1000 &&
        Object.prototype.hasOwnProperty.call(STATUS_LABELS, item.status) &&
        Object.prototype.hasOwnProperty.call(SERVICE_LABELS, item.service);
    })
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)),
  [activeConnectivity.observations, nowMs]);

  const exportCount = recentReports.length + connectivityObservations.length;
  const latestRows = recentReports.slice(0, 8);
  const hasSharedBackend = apiMode === 'shared';

  function handleExport() {
    // Re-apply both time gates at one timestamp, not only at render time.
    const exportNow = Date.now();
    const exportReports = selectRecentReports(reports, exportNow, windowHours);
    const exportConnectivity = activeConnectivity.observations.filter((item) => {
      const timestamp = Date.parse(String(item.observedAt || ''));
      return Number.isFinite(timestamp) &&
        timestamp <= exportNow &&
        exportNow - timestamp <= 15 * 60 * 1000 &&
        Object.prototype.hasOwnProperty.call(STATUS_LABELS, item.status) &&
        Object.prototype.hasOwnProperty.call(SERVICE_LABELS, item.service);
    });
    const csv = buildOperationsCsv(exportReports, exportConnectivity, exportNow);
    exportFile(csv);
  }

  return (
    <section className="campus-ops panel" id="campus-operations" aria-labelledby="campus-ops-title">
      <div className="campus-ops-header">
        <div className="campus-ops-intro">
          <span className="section-kicker">CAMPUS PILOT · READ-ONLY</span>
          <h2 id="campus-ops-title">Campus operations brief</h2>
          <p>
            Turn recent community observations into a compact evidence brief for campus facilities
            and IT teams. This view summarizes submitted signals; it does not monitor infrastructure
            directly or confirm an outage.
          </p>
          <div className="campus-ops-scope">
            <span>Current map scope</span>
            <strong>{area || 'No area selected'}</strong>
            <span>· {Number(radiusKm) || 1} km radius where coordinates are available</span>
          </div>
        </div>

        <div className="campus-ops-actions">
          <div className="campus-ops-range" role="group" aria-label="Report time range">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.hours}
                type="button"
                className={windowHours === option.hours ? 'active' : ''}
                aria-pressed={windowHours === option.hours}
                onClick={() => setWindowHours(option.hours)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="campus-ops-action-buttons">
            <button className="campus-ops-refresh" type="button" onClick={onRefresh}>
              Refresh data
            </button>
            <button
              className="campus-ops-export"
              type="button"
              onClick={handleExport}
              disabled={exportCount === 0}
              title="Exports structured fields only; free-text notes and coordinates are excluded."
            >
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {!hasSharedBackend && (
        <div className="campus-ops-banner campus-ops-banner-muted" role="status">
          <strong>Shared reporting is not active.</strong>
          <span>
            {apiMode === 'local' || apiMode === 'unavailable'
              ? 'This brief only uses shared API records. Local browser reports and demo markers are excluded.'
              : 'The application is still checking the shared reporting service.'}
          </span>
        </div>
      )}

      <div className="campus-ops-metrics">
        <article className="campus-ops-metric">
          <span>Community reports</span>
          <strong>{summary.total}</strong>
          <small>In the selected time range</small>
        </article>
        <article className="campus-ops-metric campus-ops-metric-attention">
          <span>Degraded / down signals</span>
          <strong>{summary.attentionCount}</strong>
          <small>Submitted reports requiring human review</small>
        </article>
        <article className="campus-ops-metric">
          <span>Areas represented</span>
          <strong>{summary.locationCount}</strong>
          <small>Distinct submitted area labels</small>
        </article>
        <article className="campus-ops-metric">
          <span>Latest community signal</span>
          <strong className="campus-ops-latest">
            {summary.latestObservedAtMs ? formatAge(summary.latestObservedAtMs) : '—'}
          </strong>
          <small>{summary.latestObservedAtMs ? 'Based on observation time' : 'No timestamped reports in range'}</small>
        </article>
      </div>

      <div className="campus-ops-status-breakdown" aria-label="Community report status totals">
        <div className="campus-ops-status-total">
          <span className="campus-ops-status campus-ops-status-working">Working</span>
          <strong>{summary.byStatus.working}</strong>
        </div>
        <div className="campus-ops-status-total">
          <span className="campus-ops-status campus-ops-status-degraded">Degraded</span>
          <strong>{summary.byStatus.degraded}</strong>
        </div>
        <div className="campus-ops-status-total">
          <span className="campus-ops-status campus-ops-status-down">Down</span>
          <strong>{summary.byStatus.down}</strong>
        </div>
      </div>

      <div className="campus-ops-grid">
        <section className="campus-ops-subpanel" aria-labelledby="campus-connectivity-title">
          <div className="campus-ops-subheading">
            <div>
              <span className="section-kicker">DEVICE SNAPSHOT</span>
              <h3 id="campus-connectivity-title">Connectivity observations</h3>
            </div>
            <span className="campus-ops-freshness">15-minute feed</span>
          </div>

          {activeConnectivity.state === 'loading' && (
            <p className="campus-ops-empty">Checking the restricted device feed…</p>
          )}
          {activeConnectivity.state === 'unavailable' && (
            <p className="campus-ops-empty" role="status">{activeConnectivity.message}</p>
          )}
          {activeConnectivity.state === 'disabled' && (
            <p className="campus-ops-empty" role="status">
              {activeConnectivity.message || 'Automated connectivity observations are not enabled for this area.'}
            </p>
          )}
          {activeConnectivity.state === 'ready' && connectivityObservations.length === 0 && (
            <p className="campus-ops-empty">
              No device observations are currently fresh for this area.
            </p>
          )}
          {activeConnectivity.state === 'ready' && connectivityObservations.length > 0 && (
            <div className="campus-ops-device-list">
              {connectivityObservations.map((item) => (
                <article className="campus-ops-device-row" key={item.service}>
                  <div>
                    <strong>{SERVICE_LABELS[item.service]}</strong>
                    <small>{item.internetValidated ? 'Android reports validated internet' : 'Android has not validated internet'}</small>
                    <small>{item.area} · {formatAge(item.observedAt)}</small>
                  </div>
                  <StatusTag status={item.status} />
                </article>
              ))}
            </div>
          )}
          <p className="campus-ops-note">
            This feed keeps at most one latest observation per area and transport. It is a device
            snapshot, not a multi-device vote or an ISP-grade measurement.
          </p>
        </section>

        <section className="campus-ops-subpanel" aria-labelledby="campus-area-summary-title">
          <div className="campus-ops-subheading">
            <div>
              <span className="section-kicker">REPORT DISTRIBUTION</span>
              <h3 id="campus-area-summary-title">Areas with the most signals</h3>
            </div>
          </div>

          {summary.locationBreakdown.length === 0 ? (
            <p className="campus-ops-empty">
              No shared community reports in this time range. Absence of reports does not mean the
              service is working.
            </p>
          ) : (
            <div className="campus-ops-area-list">
              {summary.locationBreakdown.slice(0, 5).map((item) => (
                <article className="campus-ops-area-row" key={item.area.toLocaleLowerCase('en')}>
                  <div>
                    <strong>{item.area}</strong>
                    <small>
                      {item.reports} report(s) · {item.down} down · {item.degraded} degraded
                    </small>
                  </div>
                  <span>{item.reports}</span>
                </article>
              ))}
            </div>
          )}

          {Object.keys(summary.byService).length > 0 && (
            <div className="campus-ops-service-mix">
              <span className="section-kicker">REPORTS BY SERVICE</span>
              <div className="campus-ops-service-list">
                {Object.entries(summary.byService)
                  .sort((left, right) => right[1] - left[1])
                  .map(([service, count]) => (
                    <div className="campus-ops-service-row" key={service}>
                      <span>{service}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="campus-ops-subpanel campus-ops-table-panel" aria-labelledby="campus-latest-title">
        <div className="campus-ops-subheading">
          <div>
            <span className="section-kicker">SOURCE RECORDS</span>
            <h3 id="campus-latest-title">Latest community reports</h3>
          </div>
          <span className="campus-ops-table-count">{recentReports.length} in range</span>
        </div>
        {latestRows.length === 0 ? (
          <p className="campus-ops-empty">
            Nothing to display yet. Shared reports appear here after a participant submits an
            observation and shared storage is configured.
          </p>
        ) : (
          <div className="campus-ops-table-wrap">
            <table className="campus-ops-table">
              <thead>
                <tr>
                  <th scope="col">Area</th>
                  <th scope="col">Service</th>
                  <th scope="col">Submitted status</th>
                  <th scope="col">Observed</th>
                </tr>
              </thead>
              <tbody>
                {latestRows.map((report, index) => (
                  <tr key={report.id || report._observedAtMs + '-' + index}>
                    <td>{report.area || 'Unspecified area'}</td>
                    <td>{report.service || 'Unknown'}</td>
                    <td><StatusTag status={report.status} /></td>
                    <td>{formatAge(report._observedAtMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="campus-ops-disclosure">
        <strong>Read this before using the brief operationally.</strong>
        <ul>
          <li>Community reports are anonymous, self-submitted observations. They are not independently verified incidents.</li>
          <li>The feed is limited to the selected map scope, a rolling 30-day query window, and at most 250 report rows. Older rows may remain in storage.</li>
          <li>This dashboard has no campus staff authentication or private tenant boundary. It is a demonstration/pilot view, not a private IT admin portal.</li>
          <li>CSV export excludes free-text notes and coordinates. Review area labels before sharing because they may still reveal sensitive locations.</li>
        </ul>
      </div>
    </section>
  );
}
