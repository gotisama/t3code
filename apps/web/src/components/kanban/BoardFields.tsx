import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { useProjectModel } from "../chat/ProjectFields";
import { useBoardAccess } from "./useBoardActions";

export { projectKey, ProjectPicker, useChatImages as useBoardImages } from "../chat/ProjectFields";
export function useBoardModel(project: EnvironmentProject, current?: EnvironmentThreadShell) {
  const access = useBoardAccess(project.environmentId);
  return useProjectModel(project, access, current);
}
