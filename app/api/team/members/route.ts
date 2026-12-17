import { teamRequest } from "@/lib/team/api";

export async function PATCH(request: Request) {
  return teamRequest(request, "role");
}

export async function DELETE(request: Request) {
  return teamRequest(request, "remove");
}
