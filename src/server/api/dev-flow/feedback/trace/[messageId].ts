import {
  feedbackTrace,
  FeedbackNotFoundError,
  toFeedbackView,
} from "@/server/dev-flow/feedback";
import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { messageId: string }) {
  try {
    const { messageId } = routeParams;
    const trace = await feedbackTrace(messageId);
    return ok({
      ...trace,
      feedback: trace.feedback ? toFeedbackView(trace.feedback) : null,
    });
  } catch (e) {
    if (e instanceof FeedbackNotFoundError) {
      return failRaw(404, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["messageId"], cors: true });
