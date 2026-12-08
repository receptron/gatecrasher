import { isRepoRelative } from "./repoPath.js";

const PERMITTED_GLOB = /^[A-Za-z0-9_.\-/*@+]+$/;

export const isPermittedIncludeGlob = (glob: string): boolean => {
  if (!PERMITTED_GLOB.test(glob)) return false;
  const segments = glob.split("/");
  return isRepoRelative(glob) && !segments.includes("..") && !segments.includes(".");
};
