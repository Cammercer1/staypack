import { teamRequest } from "@/lib/team/api";

export async function POST(request: Request) {
  return teamRequest(request, "ownership");
}
