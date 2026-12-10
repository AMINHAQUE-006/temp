import { authenticate, errorResponse } from "@/lib/api/server";
import { dispatch } from "@/lib/api/dispatch";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request, context) {
  try {
    const actor = await authenticate(request);
    const { path } = await context.params;
    const data = await dispatch(request, actor, path);
    if (data instanceof Response) return data;
    const created =
      request.method === "POST" &&
      [
        "employees",
        "departments",
        "leave/requests",
        "leave/types",
        "files",
      ].includes(path.join("/"));
    return Response.json(
      { success: true, data },
      {
        status: created ? 201 : 200,
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Authorization",
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
