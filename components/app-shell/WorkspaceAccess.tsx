"use client";

import { createContext, useContext } from "react";
import type { AgencyRole } from "@/lib/types";
import { managesOffice } from "@/lib/auth/permissions";

export const Access = createContext<{ role?: AgencyRole; billing?: boolean }>({});

export function useOfficeManager() {
  return managesOffice(useContext(Access).role);
}
