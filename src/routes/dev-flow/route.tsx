import { createFileRoute, Outlet } from "@tanstack/react-router";

import { DevFlowProvider } from "@/features/dev-flow/components/provider";
import DevFlowShell from "@/features/dev-flow/components/shell";

export const Route = createFileRoute("/dev-flow")({
  component: DevFlowLayout,
});

function DevFlowLayout() {
  return (
    <DevFlowProvider>
      <DevFlowShell>
        <Outlet />
      </DevFlowShell>
    </DevFlowProvider>
  );
}
