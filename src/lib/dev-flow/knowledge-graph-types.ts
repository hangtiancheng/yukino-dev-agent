export interface GraphNodeView {
  type: string;
  id: string;
  label: string;
}

export interface GraphEdgeView {
  id: string;
  fromType: string;
  fromId: string;
  toType: string;
  toId: string;
  relation: string;
  confidence: number;
  source: string;
  createdAt: Date;
}

export interface GraphSummary {
  repoId: string;
  nodeCount: number;
  edgeCount: number;
  relationCounts: Record<string, number>;
  nodes: GraphNodeView[];
  recentEdges: GraphEdgeView[];
}

export interface SubgraphResult {
  fromType: string;
  fromId: string;
  depth: number;
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
  truncated: boolean;
}
