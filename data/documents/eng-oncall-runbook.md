---
doc_id: eng-oncall-runbook
title: On-Call Runbook
team: engineering
date: 2026-03-01
version: 1.1
---

# On-Call Runbook

## Rotation

### Schedule

On-call is a weekly rotation with a primary and a secondary engineer. Handover happens every Monday at 10:00 UTC.

### Allowance

The on-call allowance is 250 USD per week for the primary and 100 USD per week for the secondary.

## Incidents

### Severity Levels

SEV1 is a full outage and must be acknowledged within 5 minutes. SEV2 is a major degradation with a 15 minute response. SEV3 is handled the next business day.

### Escalation

If the primary does not acknowledge a page within 10 minutes, the secondary is paged. After 20 minutes without acknowledgement the engineering manager is paged.

### Postmortems

A blameless postmortem is written within 5 business days for every SEV1 and SEV2 incident.
