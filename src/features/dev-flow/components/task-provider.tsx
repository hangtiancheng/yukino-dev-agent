import {
  createContext,
  useCallback,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import { useDevFlow } from "./provider";

import type { ChatTurn } from "@/features/dev-flow/pages/chat";
import type {
  LiveTaskState,
  ObservationView,
  PlanResponse,
  RunDetailView,
} from "@/features/dev-flow/pages/workflow-runs";

interface RepoTasks {
  activeConversationId: string | null;
  turns: ChatTurn[];
  input: string;
  controller: AbortController | null;
  convReloadKey: number;
  goal: string;
  planning: boolean;
  loadingDetail: boolean;
  executing: boolean;
  plan: PlanResponse | null;
  liveTasks: Record<string, LiveTaskState>;
  liveObservation: ObservationView | null;
  liveReplans: number;
  memo: string | null;
  detail: RunDetailView | null;
  runsReloadKey: number;
}

const initial: RepoTasks = {
  activeConversationId: null,
  turns: [],
  input: "",
  controller: null,
  convReloadKey: 0,
  goal: "",
  planning: false,
  loadingDetail: false,
  executing: false,
  plan: null,
  liveTasks: {},
  liveObservation: null,
  liveReplans: 0,
  memo: null,
  detail: null,
  runsReloadKey: 0,
};

type Tasks = Map<string, RepoTasks>;
const TaskContext = createContext<
  [Tasks, Dispatch<SetStateAction<Tasks>>] | null
>(null);

// The root owns these states so a stream can finish with its page unmounted.
// No transcript or stream handle is shared across browser tabs or SSR requests.
export function DevFlowTaskProvider({ children }: { children: ReactNode }) {
  const state = useState<Tasks>(() => new Map());
  return <TaskContext.Provider value={state}>{children}</TaskContext.Provider>;
}

export function useRepoTaskState<K extends keyof RepoTasks>(
  key: K,
): [RepoTasks[K], Dispatch<SetStateAction<RepoTasks[K]>>] {
  const { repoId } = useDevFlow();
  const context = useContext(TaskContext);
  if (!context) {
    throw new Error("useRepoTaskState requires DevFlowTaskProvider");
  }
  const [tasks, setTasks] = context;
  const update = useCallback(
    (action: SetStateAction<RepoTasks[K]>) => {
      if (!repoId) {
        return;
      }
      setTasks((previous) => {
        const repo = previous.get(repoId) ?? initial;
        const next = typeof action === "function" ? action(repo[key]) : action;
        if (Object.is(next, repo[key])) {
          return previous;
        }
        return new Map(previous).set(repoId, { ...repo, [key]: next });
      });
    },
    [key, repoId, setTasks],
  );
  return [(tasks.get(repoId) ?? initial)[key], update];
}
