import { teamRequest } from "@/lib/team/api";

export async function GET(request: Request) {
  return teamRequest(request, "list");
}
