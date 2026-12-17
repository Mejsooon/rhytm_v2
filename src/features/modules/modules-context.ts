"use client";

// Moduły na koncie dla ekranów w powłoce; podaje je ModuleGate. Poza powłoką (gość na 404) są wszystkie.
import { createContext, useContext } from "react";

import { MODULE_KEYS, type AccountModule } from "./model";

export const ModulesContext = createContext<readonly AccountModule[]>(MODULE_KEYS);
export const useAccountModules = () => useContext(ModulesContext);
