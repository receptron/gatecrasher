const resolveSegments = (segments: string[]): string[] =>
  segments.reduce<string[]>((kept, segment) => {
    if (segment === "" || segment === ".") return kept;
    const last = kept.at(-1);
    if (segment === ".." && last !== undefined && last !== "..") return kept.slice(0, -1);
    return [...kept, segment];
  }, []);

export const normalizePath = (file: string): string => {
  const unified = file.replaceAll("\\", "/");
  const root = unified.startsWith("/") ? "/" : "";
  const joined = resolveSegments(unified.split("/")).join("/");
  return root + joined || ".";
};

export const isRepoRelative = (file: string): boolean => {
  const normalized = normalizePath(file);
  const outside = normalized === "." || normalized === ".." || normalized.startsWith("../");
  return !(outside || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized));
};
