import { teamRequest } from "@/lib/team/api";

export async function PATCH(request: Request) {
  return teamRequest(request, "link");
}
