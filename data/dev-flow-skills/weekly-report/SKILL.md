---
name: weekly-report
title: Weekly Engineering Report
version: 0.2.0
description: Generate a repository engineering weekly report from the issues, pull requests and CI runs in a requested window.
category: reporting
entrypoint: generate_weekly_report
tools:
  - generate_weekly_report
  - list_issues
  - list_pulls
  - list_ci_runs
input_modes:
  - repository_activity_window
  - report_request_from_chat
triggers:
  - weekly report
  - engineering summary
  - activity summary
  - project health
  - repository report
workflow_steps:
  - collect_activity_window
  - summarize_issue_and_pr_flow
  - summarize_ci_health
  - identify_risks_and_next_actions
  - persist_report_to_archive
output_contract: WeeklyReportResponse
safety_level: read_only
---

# Weekly Engineering Report

Use this skill when the user asks for a weekly report, engineering summary, activity summary or project-health overview.

## Workflow

1. Constrain issues, pull requests and workflow runs to the user-requested time window (list_issues / list_pulls / list_ci_runs).
2. Summarize completed work, open risks and CI health.
3. Produce a Markdown report suitable for a team sync.
4. Use generate_weekly_report for a requested full report. Summarize the returned evidence and indicate whether the report was archived.

## Verification

Include the date range, repository, counts and supporting issue or PR numbers. Distinguish a successful report generation from a successful knowledge-base write. Note any incomplete sync window.

## Boundaries

This skill only reads structured facts inside the requested window and drafts an internal report. Sending the report externally must first go through the safety-draft skill.
