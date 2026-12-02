export const KNOWLEDGE_TYPES = ["sop", "document", "diagnostic-case"] as const;
export type KnowledgeType = (typeof KNOWLEDGE_TYPES)[number];

export function isKnowledgeType(v: unknown): v is KnowledgeType {
  return (
    typeof v === "string" && (KNOWLEDGE_TYPES as readonly string[]).includes(v)
  );
}
