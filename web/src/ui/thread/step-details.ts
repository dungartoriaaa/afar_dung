import { createContext, type Accessor } from "solid-js";

import type { StepDetail } from "../../model/types";

/** Fetches a finished tool row's output for the open thread; absent where there is none to ask. */
export const StepDetails = createContext<(stepId: string) => Accessor<StepDetail>>();
