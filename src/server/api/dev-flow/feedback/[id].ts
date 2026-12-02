import {
  FeedbackNotFoundError,
  reviewFeedback,
  toFeedbackView,
} from "@/server/dev-flow/feedback";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { FeedbackReviewSchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";

async function PATCH(request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  const parsed = FeedbackReviewSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: parsed.error.issues.map((i) => i.message).join(", "),
    });
  }
  try {
    const feedback = await reviewFeedback(id, parsed.data);
    return ok(toFeedbackView(feedback));
  } catch (e) {
    if (e instanceof FeedbackNotFoundError) {
      return failRaw(404, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ PATCH }, { params: ["id"], cors: true });
