import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import CampusOperationsBrief from './CampusOperationsBrief';

const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      mode: 'pilot-disabled',
      ingestionEnabled: false,
      observations: [],
    }),
  });
});

afterEach(() => {
  cleanup();
  global.fetch = originalFetch;
});

function metricValue(container, label) {
  const card = Array.from(container.querySelectorAll('.campus-ops-metric'))
    .find((element) => element.textContent.includes(label));
  return card ? card.querySelector('strong')?.textContent : null;
}

test('shows status and service breakdown from shared campus reports', async () => {
  const now = Date.now();
  const reports = [
    {
      id: 'report-1',
      area: 'Academic Block',
      service: 'Mobile data',
      status: 'degraded',
      observedAt: new Date(now - 5 * 60 * 1000).toISOString(),
      shared: true,
      demo: false,
    },
    {
      id: 'report-2',
      area: 'Library',
      service: 'Power',
      status: 'down',
      observedAt: new Date(now - 10 * 60 * 1000).toISOString(),
      shared: true,
      demo: false,
    },
  ];

  const { container } = render(
    <CampusOperationsBrief
      area="Example campus"
      radiusKm={1}
      reports={reports}
      apiMode="shared"
    />
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(metricValue(container, 'Community reports')).toBe('2');
  expect(metricValue(container, 'Degraded / down signals')).toBe('2');
  expect(metricValue(container, 'Areas represented')).toBe('2');
  expect(container.querySelector('.campus-ops-status-breakdown').textContent).toContain('Working');
  expect(container.querySelector('.campus-ops-status-breakdown').textContent).toContain('Degraded');
  expect(container.querySelector('.campus-ops-status-breakdown').textContent).toContain('Down');
  expect(container.querySelector('.campus-ops-service-list').textContent).toContain('Mobile data');
  expect(container.querySelector('.campus-ops-service-list').textContent).toContain('Power');
  expect(container.querySelector('.campus-ops-area-list').textContent).toContain('Academic Block');
  expect(container.querySelector('.campus-ops-area-list').textContent).toContain('Library');
});

test('changes the time window without treating missing reports as a healthy status', async () => {
  const now = Date.now();
  const reports = [
    {
      id: 'recent',
      area: 'Library',
      service: 'Fixed broadband',
      status: 'working',
      observedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      shared: true,
      demo: false,
    },
    {
      id: 'older',
      area: 'Hostel Block',
      service: 'Mobile data',
      status: 'down',
      observedAt: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
      shared: true,
      demo: false,
    },
  ];

  const { container } = render(
    <CampusOperationsBrief
      area="Example campus"
      reports={reports}
      apiMode="shared"
    />
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(metricValue(container, 'Community reports')).toBe('1');
  fireEvent.click(container.querySelector('.campus-ops-range button:nth-child(2)'));
  expect(metricValue(container, 'Community reports')).toBe('2');

  const empty = render(
    <CampusOperationsBrief area="Empty campus" reports={[]} apiMode="shared" />
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(empty.container.textContent).toContain('Absence of reports does not mean the service is working');
});
