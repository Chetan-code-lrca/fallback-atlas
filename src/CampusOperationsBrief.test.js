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
  jest.useRealTimers();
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

test('clears previous-area device observations immediately while the next area is loading', async () => {
  let resolveOldRequest;
  global.fetch = jest.fn()
    .mockImplementationOnce(() => new Promise((resolve) => {
      resolveOldRequest = resolve;
    }))
    .mockImplementationOnce(() => new Promise(() => {}));

  const props = {
    reports: [],
    apiMode: 'shared',
    radiusKm: 1,
  };
  const { container, rerender } = render(
    <CampusOperationsBrief {...props} area="Old Campus" />
  );
  expect(global.fetch).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveOldRequest({
      ok: true,
      status: 200,
      json: async () => ({
        ingestionEnabled: true,
        observations: [{
          area: 'Old Campus',
          service: 'wifi',
          status: 'working',
          internetValidated: true,
          observedAt: new Date().toISOString(),
        }],
      }),
    });
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(container.querySelector('.campus-ops-device-list').textContent).toContain('Wi-Fi internet');
  expect(container.textContent).toContain('Old Campus');
  expect(container.querySelector('.campus-ops-export').disabled).toBe(false);

  rerender(<CampusOperationsBrief {...props} area="New Campus" />);

  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(container.textContent).not.toContain('Old Campus');
  expect(container.textContent).toContain('Checking the restricted device feed');
  expect(container.querySelector('.campus-ops-export').disabled).toBe(true);
});

test('expires reports and device observations while the brief remains open', async () => {
  jest.useFakeTimers();
  const startedAt = Date.now();
  const reports = [{
    id: 'expires-with-window',
    area: 'Library',
    service: 'Power',
    status: 'down',
    observedAt: new Date(startedAt - (24 * 60 - 1) * 60 * 1000).toISOString(),
    shared: true,
    demo: false,
  }];
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      ingestionEnabled: true,
      observations: [{
        area: 'Example campus',
        service: 'wifi',
        status: 'working',
        internetValidated: true,
        observedAt: new Date(startedAt - 14 * 60 * 1000).toISOString(),
      }],
    }),
  });

  const { container } = render(
    <CampusOperationsBrief
      area="Example campus"
      reports={reports}
      apiMode="shared"
    />
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(metricValue(container, 'Community reports')).toBe('1');
  expect(container.textContent).toContain('Wi-Fi internet');
  expect(container.querySelector('.campus-ops-export').disabled).toBe(false);

  await act(async () => {
    jest.advanceTimersByTime(2 * 60 * 1000);
  });

  expect(metricValue(container, 'Community reports')).toBe('0');
  expect(container.textContent).not.toContain('Wi-Fi internet');
  expect(container.querySelector('.campus-ops-export').disabled).toBe(true);
});
