export const isSafeRevision = (revision: string): boolean => revision.length > 0 && !revision.startsWith("-");
