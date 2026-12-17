import { teamRequest } from "@/lib/team/api";

export async function POST(request: Request) {
  return teamRequest(request, "invite");
}

export async function DELETE(request: Request) {
  return teamRequest(request, "cancel");
}
