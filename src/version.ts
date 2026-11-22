// Which build this is (the git commit, stamped at build time; "dev" if the build didn't stamp it).
export const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
