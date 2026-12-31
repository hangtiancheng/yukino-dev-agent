---
name: project-investigation
title: Project Evidence Investigation
version: 0.2.0
description: Answer current-implementation and historical-decision questions by combining the workspace, project knowledge and conversation memory.
category: project-analysis
entrypoint: search_evidence
tools:
  - read_conversation_transcript
  - search_evidence
  - workspace_list_files
  - workspace_search_code
  - workspace_read_file
  - search_knowledge
  - search_project_docs
  - memory_recall
input_modes:
  - current_implementation
  - historical_decision
  - conversation_recall
triggers:
  - current implementation
  - source code
  - where is the code
  - historical reason
  - historical decision
  - historical evidence
  - previous discussion
  - project evidence
  - project memory
  - conversation transcript
workflow_steps:
  - identify_current_or_historical_question
  - search_current_workspace_for_current_code
  - search_project_evidence_for_history
  - read_exact_file_or_session_when_needed
  - answer_with_citations_and_uncertainty
output_contract: evidence_answer
safety_level: read_only
---

# Project Evidence Investigation

Use this skill when the user asks about the current implementation, a historical reason, or a prior discussion.

## Workflow

1. Decide whether the question targets current source code, project history, or the current conversation.
2. For current source, use workspace_search_code, then workspace_read_file for context.
3. For historical issues, PRs, CI, project knowledge and approved memory, use search_knowledge / search_project_docs / memory_recall.
4. When the user asks for the original conversation, use read_conversation_transcript to retrieve exact turns. Use memory_recall for a summary.
5. In the answer, separate evidence, inference and unknowns, and keep verifiable citations.

## Verification

Cite current source by path and symbol. For historical claims, cite the issue, pull request or transcript. Report stale indexes, incomplete checkouts and gaps in conversation history explicitly.

## Boundaries

This skill runs read-only. It must not modify source, write to GitHub, approve memory candidates or execute external actions on the user's behalf.
