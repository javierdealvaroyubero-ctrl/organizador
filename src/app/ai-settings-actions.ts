"use server";

import { checkAi, setAiModel } from "@/server/ai/status";
import { guard } from "./guard";

export async function checkAiAction() { return guard((u) => checkAi(u), false); }
export async function setAiModelAction(model: string) { return guard((u) => setAiModel(u, model), false); }
