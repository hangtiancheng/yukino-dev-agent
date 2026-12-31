---
name: safety-draft
title: Safety Draft
version: 0.2.0
description: Detect risky external sends or GitHub writes and produce a human-reviewable action draft instead of executing the write.
category: safety
entrypoint: create_action_draft
tools:
  - create_action_draft
  - memory_recall
input_modes:
  - write_intent_from_chat
  - external_send_intent
triggers:
  - comment
  - reply
  - label
  - close issue
  - create issue
  - send report
  - external send
  - write
workflow_steps:
  - detect_write_or_send_intent
  - classify_action_risk
  - draft_human_reviewable_output
  - require_confirmation
output_contract: SafetyDraft
safety_level: guarded_write_draft
---

# Safety Draft

Use this skill when the user asks to comment, reply, label, close an issue, create an issue, send a report, or perform any write outside the conversation.

## Workflow

1. Detect the external write or send intent.
2. Classify the action risk and identify sensitive context.
3. Produce a human-reviewable draft via create_action_draft (never call GitHub directly).
4. Explain why human confirmation is required and which tool or human step completes the action after approval.
5. Stop before any external action is executed.

## Verification

Show the repository, target, proposed content and side effects before requesting confirmation. Execution requires the admin token in the Drafts dialog. Never ask for a token in chat. A send_report draft records a local result only.

## Boundaries

This skill never executes a write directly; it only returns a draft and a confirmation requirement.
