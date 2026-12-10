export function GET() {
  return Response.json({
    success: true,
    data: { application: "Teamly", status: "ok" },
  });
}
