"use client";

// Provided by ModuleGate. Outside the shell (a guest on the 404 page) it holds every module.
import { createContext, useContext } from "react";

import { MODULE_KEYS, type AccountModule } from "./model";

export const ModulesContext = createContext<readonly AccountModule[]>(MODULE_KEYS);
export const useAccountModules = () => useContext(ModulesContext);
