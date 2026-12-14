# Campus Connectivity Pilot

## Product hypothesis

Campus IT and facilities teams need a lightweight way to see where students are reporting connectivity or essential-service problems, when those observations were made, and whether more reports are arriving for the same area.

Fallback Atlas can support an **evidence-collection and briefing workflow** for that problem. It is not a network-monitoring replacement, help-desk ticket system, ISP diagnostic tool, or official incident source.

## Intended customer and users

- **Buyer:** university IT director, campus network administrator, facilities manager, or campus operations lead.
- **Contributors:** students, faculty, hostel staff, and other invited campus participants.
- **Operational use:** use recent reports to decide where a human technician should investigate. Do not use the summary to declare an outage without independent checks.

## First product slice

The Campus Operations Brief is a read-only view built on the existing Fallback Atlas APIs.

- Filters shared community reports to the selected map scope and a 24-hour, 7-day, or 30-day window.
- Summarizes submitted statuses, services, area labels, and observation freshness.
- Shows the latest allowed Android connectivity snapshot when the restricted feed is enabled for the exact area.
- Exports structured CSV rows for offline review.
- Excludes free-text report notes and coordinates from the export by design.

The brief never upgrades an unverified community report into a confirmed incident. “No reports” means there is no report evidence in the selected feed, not that the campus network is healthy.

## What this release does not provide

- Staff login, role-based access, or campus/tenant isolation.
- A private operator portal. The current endpoints are anonymous; hiding a URL or using an obscure staging URL is not access control.
- Verified incident resolution, ticket assignment, notification workflows, or integrations with campus help-desk systems.
- Independent reporter identity or reliable counts of distinct contributors.
- Network-wide Wi-Fi health. The current Android connectivity endpoint retains at most one latest row per allowed area and transport; it is a device snapshot, not a multi-device consensus.
- Guaranteed physical deletion. Current report and Wi-Fi feed windows are query filters; old rows may remain in Table Storage.

**Do not enable shared writes or invite real campus users on the unrestricted public deployment.** Before collecting operational campus data, add and verify server-enforced authentication and authorization, campus scoping, global abuse controls, moderation/removal, a physical retention process, and an incident-response contact. The existing connectivity area allowlist is a pilot guardrail, not authentication.

## Recommended pilot path

### Phase 0 — stakeholder discovery

Interview one campus IT or facilities owner. Validate:
- Which service failures are currently hard to detect (Wi-Fi, mobile data, broadband, power).
- How they locate faults today and what information helps a technician act.
- Which campus areas may be named publicly and which must remain private.
- Who is permitted to view, export, moderate, and delete observations.

Do not start by asking students to install an app or by collecting network identifiers.

### Phase 1 — secure staging

Before collecting real reports:
1. Create a separate staging deployment and non-production storage account.
2. Add authentication enforced by the API, not only by frontend controls.
3. Bind every record and query to one campus tenant; test cross-campus denial.
4. Add global and per-identity request limits, moderation, abuse reporting, and a tested physical-retention/deletion job.
5. Publish a short privacy notice and obtain campus approval for the data fields and retention period.
6. Keep Wi-Fi SSID scans off unless the campus explicitly approves the exposure of network names and approximate locations.

### Phase 2 — small, measured pilot

A proposed first pilot is one campus, 3–5 approved public areas, and a 14-day observation period. These are planning assumptions to validate with the campus owner, not product limits.

Review:
- Number of reports by service, area, and time window.
- Share of reports with valid timestamps and usable area labels.
- Time from a report arriving to a human acknowledging it (measured by the campus operator, not inferred by this application).
- Whether the brief helps technicians choose where to investigate.
- False, duplicate, stale, or privacy-invasive submissions.
- Storage growth, request volume, and support effort.

Do not claim measured response-time improvement or ROI until the campus supplies a baseline and the pilot records comparable before/after measurements.

### Phase 3 — paid implementation

A commercial engagement should be sold as a bounded campus workflow, not as “AI network monitoring”:

- Configure an approved campus map and area taxonomy.
- Deploy the secured tenant environment.
- Onboard a defined contributor cohort.
- Train the IT/facilities owner to review and export the evidence brief.
- Deliver a pilot findings report and a prioritized next-step plan.

Pricing should be quoted only after confirming deployment, security, support, and retention requirements. No public price or production SLA is claimed by this prototype.

## Data contract and export

The CSV contains:
- Generation timestamp.
- Record type (community_report or device_connectivity_observation).
- Area label, service, and submitted status.
- Observation timestamp and age at export.
- Source classification and, for device observations, Android's internet-validation boolean.

The CSV intentionally omits report notes, record IDs, precise coordinates, SSIDs, BSSIDs, MAC addresses, device IDs, and credentials. Area labels can still be sensitive; review them before sharing the export. Spreadsheet formula markers are neutralized in exported text cells.

## Acceptance gate for calling this a real campus pilot

Do not describe the product as pilot-ready until all of the following are true:
- API authentication and per-campus authorization have passing positive and negative tests.
- Anonymous submissions cannot bypass global abuse limits through area-label changes.
- A moderation and removal workflow is available to the campus owner.
- Physical retention and deletion are implemented and restore-tested.
- A campus owner has approved the data fields, public area labels, consent text, retention, and escalation path.
- At least one end-to-end test is completed with permissioned users in a non-production campus environment.
