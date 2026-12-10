---
doc_id: eng-release-process
title: Release Process
team: engineering
date: 2026-03-15
version: 2.3
---

# Release Process

## Deployments

### Deploy Windows

Production deploys are allowed Tuesday to Thursday between 10:00 and 15:00 UTC. There are no Friday deploys.

### Hotfixes

A hotfix may be deployed on any day with approval from the VP Engineering.

## Quality

### Code Review

Tier-1 services need two approving reviews. Other services need one. Continuous integration must be green before merging.

### Automatic Rollback

A release is rolled back automatically if the error rate rises above 2 percent within 15 minutes of the deploy.
